# Architecture

## The idea

A memory store can say which notes look like this fault. It can't say which of those fixes lasted. Secondknock keeps the two questions apart:

- **Meko** finds candidates by meaning.
- **Postgres** decides which candidates may be given as advice, from follow-up records.

Every fix has a reference such as `SK-4T7QWN` at the start of its memory text. The reference survives sharing, where Meko gives the memory a new home, so a search result can always be joined to its record. A result with no record is never given as a fix.

```
Technician ─ describes fault ─▶ Safety rules ─▶ Bench agent
                                                   │
                              context_search ◀─────┤
                              (private, shared,    │
                               guides, past talk)  │
                                                   ▼
                                   join on reference in Postgres
                                   reject, rank, or warn
                                                   │
                    advice + record + trace ◀──────┘
                                                   
Repair logged ─▶ private memory (memory_add) + follow-up due in 14 days
Day 14 ─▶ customer or technician answers ─▶ record and state updated
Held ─▶ second person approves ─▶ memory_promote ─▶ shared with everyone
Came back ─▶ state becomes failed ─▶ shown as a warning, never as advice
```

## What each Meko feature does here

| Feature | Use |
| --- | --- |
| `context_search` | One call searches private fixes, shared fixes, guides and past conversations before any advice. |
| `memory_add` | Saves each new fix as a private memory. |
| `memory_promote` | Shares a fix, only after it held and a second person approved it. |
| Knowledge base | Holds our guides and the makers' manuals people add, used when no fix has a record. |
| Accounts and roles | A technician can bring their own key. Private fixes then sit in their own account, and the workshop's key does the sharing. |
| `conversation_add_message` | Keeps each job with its reasoning and plan, so a decision can be read back in Meko. |
| `artifact_put` | Stores the one-page repair card. |
| `track_token_usage` | Records tokens for first-time and repeat faults separately. |

### Four things we had to design around

1. **Meko learns from conversations by itself.** Saved conversations are mined for memories, and those have no outcome. They show up in search like any other memory. Secondknock rejects them as "a note with no follow-up record". A saved conversation is treated the same way: it is dropped if it is about another kind of device, if it led nowhere, if the fix it suggested came back, or if that fix is another technician's and not proven yet.
2. **Sharing can't be undone from the app.** Only the datapack's owner or a maintainer can delete a shared memory, by hand on Meko's site. So approval happens before `memory_promote`, the approver sees the exact text, and a fix that later fails is lowered in Postgres while its text stays in Meko.
3. **A failed call can look like an empty one.** Meko returns errors as `{"error", "detail"}` without the MCP error flag. The client reads every reply, and the app says "past repairs could not be searched", not "nothing found". When Meko can't be reached at all, a finished repair is still saved in the database and sent on the next daily run. When Meko drops the session, the client opens a new one and repeats the call.
4. **The free allowance never refills.** On 29 December 2026 Meko's pricing page gave a free account 500 searches for good, and its reference gave 1,000. A demo anyone can open could use them up in a day. [src/lib/memory/demo.ts](../src/lib/memory/demo.ts) counts each search in Postgres. Past the day's limit, or when Meko is down, the same notes are searched in a copy the site keeps, and the trace says so. Visitors' notes go into Meko and are deleted at night. Their approvals are never passed on to `memory_promote`, and their conversations aren't saved there, because Meko would learn from them.

### Search quality and tokens

- When a repair is logged under an existing fix, the new customer's wording is saved under that fix's reference. In the simulation this was the difference between finding a proven fix on about 40% of repeat jobs and beating every other kind of memory. The numbers are in [EVALUATION.md](EVALUATION.md).
- A result has to clear a relevance floor and come close to the best result from the same source. The two kinds of memory score differently, so each carries its own limits. On Meko a fix also gets credit for the words it shares with the complaint, and needs at least one. How those limits were set is in [EVALUATION.md](EVALUATION.md#how-meko-scores).
- An answer needs two Meko calls: one opens a conversation, one searches. Timed on their own on 28 December 2026 they took about 0.4 and 1.2 seconds. The finished turn is filed after the answer has gone out.
- Not measured yet: tokens per job. Once Claude is in use, tokens are stored in `model_usage` and sent to `track_token_usage`, with first-time and repeat faults kept apart.

## The three agents

| Agent | When | What |
| --- | --- | --- |
| Bench | On request | Asks up to three questions, searches, advises, logs the repair. |
| Second knock | Daily | Opens the follow-ups that fell due. A person sends the link. |
| Foreman | Daily, and on the Approvals page | Lines up fixes to approve, spots duplicates, saves anything Meko missed, updates states. |

Only Bench can use a model. The other two are plain code, because they apply rules. When Claude is in use it chooses what to ask, what to search for and which fix matches this fault. It can't change a record, call a fix proven, or pick a fix that wasn't in the search results. If the model fails, the fixed rules answer.

## Trust rules

| State | Meaning | Who is offered it |
| --- | --- | --- |
| Unproven | No approval yet | Only those who logged a repair with it |
| Proven | Held at least once, and approved by a second person | Everyone |
| Failed | Came back at least as often as it held | Nobody. Shown as a warning |
| Merged | Folded into an older fix | Nobody |

- "Held" counts only from day 14. "It came back" counts on any day.
- Proven fixes come first. Within a group, the score is how well the fix matches the fault times the low end of the 95% interval for its success rate. One success out of one scores 0.21, nine of eleven scores 0.52.
- Two technicians can log the same repair separately, and it counts as one fix. Neither can approve it on their own repairs alone: at least one that held has to be someone else's.
- One job counts once, however many times it is saved. The customer is asked about the device they brought in, which can differ from the one the fix was first logged on.
- State is worked out again from the records after every answer, so a shared fix can fall and recover.

## Safety and privacy

- Danger words are checked in code, in all seven languages, before any search or model call. They stop the job, also when the danger only shows across two answers. A repair whose steps handle a swollen or leaking battery isn't saved. Tapping "Swollen, leaking, smoking or smells burnt" stops it on the spot, without a request to the server.
- Warnings are shown above the steps on a phone, and beside the picture on a wide screen.
- Customer names and phone numbers live in one private table. Phone numbers, in Latin, Arabic or Hindi digits, and email addresses are removed from everything typed, before it reaches Meko or the model. A customer's name is removed from the repair text once it is entered in the name field. A name typed into the fault description can't be recognised, so the form asks for it to be left out.
- Another technician's unproven fix appears in a trace by reference only, and its text can't return through a saved conversation.
- Follow-up links are signed. Opening one changes nothing, and each can be answered once.
- Meko keeps private memories apart by account, and one key is one account. We checked whether giving each technician their own `agent_id` under one key would do the same. It doesn't: each could search the other's notes. So a technician can connect a key of their own. Their fixes, wordings and conversations then go to their own account, and a search asks both accounts. Without a key of their own, the app keeps technicians apart in the join.
- Everyone in a datapack can read its saved conversations. An unproven fix is named there by its reference, without its cause or steps.
- A technician's key is encrypted with AES-256-GCM, under a key made from `SESSION_SECRET`, and is never sent back to a browser.
- A photo is made smaller in the browser and loses its place, time and camera details there and again on the server. It stays in Postgres and isn't sent to Meko. Only its owner sees it until a second person has looked at it and shared it.
- Before listening, the app says where the voice will go and waits for a choice. If the browser can do the work on the device, that choice comes first.

## Manuals

A manual is read in the browser and uploaded as text, one section per page, with the device and maker in every heading. Meko cuts documents into pieces, so the marks have to be in each one. When no fix has a record, the pages for that maker come first, then our general sheets. A page about another maker's device is dropped, because its lights and codes mean something else there. With no model given, a maker's page comes last and is named as such. Pages about the mains side are dropped, as this app doesn't cover it. A search for a fault often misses the maker's page, because the complaint doesn't say who made the device. So when the advice will come from a guide and there are pages on that maker, a second search asks for them by name, and only pages that talk about the same fault are kept.

When a guide gets a new version, the old one is removed only after the new one has arrived.

## Languages

- A repair remembers the language it was written in. A reader can have it translated on their device where the browser offers that, or open it in Google Translate. The original is always one tap away.
- A translation that changes a figure is thrown away, because 3.2 V read as 32 V is dangerous.
- When a repair isn't in English, a line of English repair words is added to its memory text. In our tests Meko's search scored the same complaint at 0.57 in English and 0.33 in Arabic, and found nothing in Swahili or Hindi.
- The wording of the app can be corrected by anyone signed in. The change shows for everyone once a second person agrees. Safety warnings are listed first.

## The screens

The first page is the tool: device, symptom, answer, log. Each step has its own address, so the phone's Back button works, but typed text never goes in the address.

- Every symptom sends the same English search text whatever language the page is in, so a fix logged in one language is found from all of them. The list is `SYMPTOMS` in [src/lib/devices.ts](../src/lib/devices.ts), and a test checks where each one leads.
- The lit part is worked out from the words of the fix. If no part is named, nothing is lit.
- Counts beside a symptom are follow-up answers in the database.

## Tables

`device`, `fix`, `followup` and `approval` carry the trust record. `repair` lets one fix be used many times. `customer` is private. `meko_key` holds the encrypted keys, `photo` the pictures, `manual` who added which manual, and `wording` the corrected translations. `job` and `trace` hold what was asked and why the answer was given. `model_usage` holds token counts. `demo_ask` and `demo_note` are used only by a public demo. The schema is plain Postgres, in [db/schema.sql](../db/schema.sql).
