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
| Knowledge base | Holds the repair guides, used when no fix has a record. |
| `conversation_add_message` | Keeps each job with its reasoning and plan, so a decision can be read back in Meko. |
| `artifact_put` | Stores the one-page repair card. |
| `track_token_usage` | Records tokens for first-time and repeat faults separately. |

### Three things we had to design around

1. **Meko learns from conversations by itself.** Saved conversations are mined for memories, and those have no outcome. They show up in search like any other memory. Secondknock rejects them as "a note with no follow-up record". A saved conversation is treated the same way: it is dropped if it is about another kind of device, if it led nowhere, if the fix it suggested came back, or if that fix is another technician's and not proven yet.
2. **Sharing can't be undone.** So approval happens before `memory_promote`, the approver sees the exact text, and a fix that later fails is lowered in Postgres while its text stays in Meko.
3. **A failed call can look like an empty one.** Meko returns errors as `{"error", "detail"}` without the MCP error flag. The client reads every reply, and the app says "past repairs could not be searched", not "nothing found". When Meko can't be reached at all, a finished repair is still saved in the database and sent on the next daily run. When Meko drops the session, the client opens a new one and repeats the call.

### Search quality and tokens

- When a repair is logged under an existing fix, the new customer's wording is saved under that fix's reference. In the simulation this was the difference between finding a proven fix on about 40% of repeat jobs and beating every other kind of memory. The numbers are in [EVALUATION.md](EVALUATION.md).
- A result has to clear a relevance floor and come close to the best result from the same source. The two kinds of memory score differently, so each carries its own limits. On Meko a fix also gets credit for the words it shares with the complaint. How those limits were set is in [EVALUATION.md](EVALUATION.md#how-meko-scores).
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
- One Meko key is one Meko user, so Meko can't separate technicians. The app does, in the join.

## The screens

The first page is the tool: device, symptom, answer, log. Each step has its own address, so the phone's Back button works, but typed text never goes in the address.

- Every symptom sends the same English search text whatever language the page is in, so a fix logged in one language is found from all of them. The list is `SYMPTOMS` in [src/lib/devices.ts](../src/lib/devices.ts), and a test checks where each one leads.
- The lit part is worked out from the words of the fix. If no part is named, nothing is lit.
- Counts beside a symptom are follow-up answers in the database.

## Tables

`device`, `fix`, `followup` and `approval` carry the trust record. `repair` lets one fix be used many times. `customer` is private. `job` and `trace` hold what was asked and why the answer was given. `model_usage` holds token counts. The schema is plain Postgres, in [db/schema.sql](../db/schema.sql).
