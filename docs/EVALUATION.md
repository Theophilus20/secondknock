# Evaluation

**This is a simulation.** The 48 tickets, the customers, the 14-day waits and which fix lasts are all made up. The agent follows fixed rules, not a language model. Search is the local word-matching stand-in, not Meko. It tests one question: does waiting for outcomes give better advice than remembering everything?

## Setup

- 16 faults on lamps, solar kits, inverters and phones, each described in 3 different wordings. Files: [data/faults.json](../data/faults.json), [data/tickets.json](../data/tickets.json).
- For 6 of the faults, the popular fix fails after a week.
- Every kind of memory gets the same tickets, in the same order, with the same random draws. Runs differ only in memory.
- Repeat faults are the ones that count: the first time a fault appears, no memory can help.

| Memory | What it does |
| --- | --- |
| No memory | The technician works alone. |
| Save every fix | Keeps every repair for everyone and follows the fix noted most often. |
| Save every fix, trust the newest | The same, but follows the latest note. A stronger baseline, because the second try after a comeback is usually better than the first. |
| Secondknock | The app's own code: private until checked, shared after approval, dropped after comebacks. |

## Results

48 tickets, 10 repeats, repeat faults only:

| Memory | Advice that would have lasted | Range | Bad popular fix repeated, of 32 | Right memory in top three | Steps, first / repeat |
| --- | --- | --- | --- | --- | --- |
| No memory | 50.9% | 46.9 to 56.3 | 10.0 | | 3.4 / 3.4 |
| Save every fix | 53.1% | 40.6 to 68.8 | 6.0 | 82.8% | 4.8 / 3.7 |
| Trust the newest | 57.2% | 40.6 to 71.9 | 4.7 | 83.8% | 4.8 / 3.8 |
| **Secondknock** | **64.7%** | 56.3 to 75.0 | 4.3 | 87.2% | 4.7 / 4.3 |

The same tickets played four times in a row, about six months of work, 3 repeats:

| Memory | Advice that would have lasted | Range | Bad popular fix repeated, of 176 | Right memory in top three | Steps, first / repeat |
| --- | --- | --- | --- | --- | --- |
| No memory | 48.9% | 47.2 to 50.6 | 56.3 | | 3.4 / 3.4 |
| Save every fix | 65.3% | 59.7 to 70.5 | 27.3 | 96.4% | 4.7 / 3.1 |
| Trust the newest | 76.5% | 73.3 to 79.5 | 16.7 | 96.8% | 4.8 / 3.1 |
| **Secondknock** | **86.2%** | 84.1 to 88.6 | 6.0 | 97.5% | 4.7 / 3.5 |

What we take from it:

- Waiting for outcomes helps, and helps more as follow-ups come back. In 48 tickets the ranges overlap. Over the longer run they don't.
- It costs steps. Secondknock takes more steps on repeat faults than the other memories, because the full checks are still done when nothing matches or the fix isn't proven yet.
- The longer run reuses the same wordings, so search is easier there for every kind of memory.

## The guess that matters most

A technician checks whether a note's stated cause is what they see before following it. We assumed they spot a wrong cause 80% of the time. With other values (48 tickets, 5 repeats, repeat faults):

| Wrong causes spotted | No memory | Save every fix | Trust the newest | Secondknock |
| --- | --- | --- | --- | --- |
| 50% | 50.0% | 45.6% | 47.5% | 58.1% |
| 80% (used above, 10 repeats) | 50.9% | 53.1% | 57.2% | 64.7% |
| 100% | 50.0% | 59.4% | 62.5% | 66.3% |

The lead shrinks as technicians get better at spotting a wrong cause. The other assumptions are in `WORLD` in [scripts/eval.ts](../scripts/eval.ts). We didn't vary them.

## What changed along the way

We changed the app and the simulation after seeing results, so here is every version.

1. **First run: level.** Secondknock 52.1%, no memory 49.0%. Technicians followed notes for the wrong fault without checking, in every version with memory. We added the cause check for all of them, made a warning about a popular fix worth as much as having seen it fail, and changed the app's ranking so that a longer record for a poor match no longer beats the right fix. [Raw results](../results/first-run).
2. **Second run: ahead on 48 tickets, behind over the longer run.** Secondknock 69.1%, trust the newest 76.5%. The app was right about 97% of the time when it had a fix to offer for the fault, but it had one on only about 40% of repeat jobs. It kept a fix's first description and threw away how later customers described the same fault. Now each new wording is saved under the fix's reference. [Raw results](../results/second-run).
3. **Third run: ahead on both.** The baselines gave the same numbers as in the second run. Only Secondknock changed. [Raw results](../results/third-run).
4. **Fourth run: a leak closed.** We found that a saved conversation could show another technician's unproven fix, and closed that. Secondknock's "top three" went from 87.8% to 87.5% on 48 tickets. The other figures in the first two tables stayed the same. [Raw results](../results/fourth-run).
5. **Fifth run: one repair, two technicians.** Two technicians can log the same repair separately. The second one couldn't find it again until it was approved, and now can. Secondknock went from 85.8% to 86.2% over the longer run, from 58.8% to 58.1% with half the wrong causes spotted, and takes 4.3 steps instead of 4.2 on repeat faults. That is 20 changed rows out of 6,144, so read it as no real change. [Raw results](../results/fifth-run).
6. **Sixth run: the results above.** Conversations now leave out the details of a fix that isn't shared, and guides are kept with their maker. Every figure above stayed the same except Secondknock's "top three", which went from 87.5% to 87.2% and from 97.7% to 97.5%.

The tickets were written before the first run and haven't been edited since. The search word list got words for five more languages after the third run. That changed none of the 1,920 rows behind the first table.

## How Meko scores

On 28 December 2026 we saved 16 private notes in Meko, one for each fault in the ticket set, and searched with 32 complaints worded differently from the notes. Every answer is in [results/meko-raw.json](../results/meko-raw.json).

- Meko put the right fix first 27 times out of 32, and in the top three 31 times, among notes for the same device.
- Its scores are close together. The right fix scored 0.27 to 0.59 and the best wrong one 0.15 to 0.58, so the score alone can't tell "found it" from "nothing here fits".

That second point matters more here than in most apps, because a new shop has few notes and the right fix is often missing. With the limit we used at first, a wrong fix would have been offered in most of those cases. So on Meko a fix now needs a higher score, and gets credit for sharing words with the complaint:

| Limit | Right fix first | Wrong fix first | Nothing, use the guide | Wrong fix offered when the right one is missing |
| --- | --- | --- | --- | --- |
| Score of 0.3 | 26 | 4 | 2 | 26 of 32 |
| Score plus 0.5 × shared words, at least 0.5, with a word shared (used) | 22 | 2 | 8 | 6 of 32 |

We chose to say nothing more often in exchange for being wrong less often. The limits were picked on these same 32 complaints, so expect somewhat worse on new ones. `npm test` recomputes the table from the saved answers.

This limit was changed on 29 December, when a dim lamp was offered a charging-port fix because both notes were about a lamp. The words for the device were never meant to count, and a mistake in the code had let them. With that repaired, shared words can weigh more and at least one is required. Before, the last row read 17, 2, 13 and 7 of 32.

Meko also leaves out a guide whose meaning is too far from the question. Two of our 18 buttons got no guide that way, and naming the device in the question brought the right page back at 0.99. So when there is no fix and no guide, the app asks the guides once more with the device named.

These are typed complaints. A tapped symptom always searches with the same English sentence, in every language. We typed one complaint in each of six other languages. Spanish, Portuguese and Arabic found the right fix first. French was offered a wrong one. Swahili and Hindi found nothing, so tap a symptom in those languages.

## What this doesn't show

- **How a language model does.** `npm run eval -- --agent claude --yes` runs the same jobs with Claude and records tokens and seconds. It costs money and hasn't been run, so there are no token results yet.
- **How the full comparison comes out on Meko.** It ran on the local stand-in. Meko's search is measured on its own below.
- **Whether real customers answer.** We assumed 80% do.

## Run it again

```sh
npm run eval                                            # 3 repeats, about a minute
npm run eval -- --repeats 10                            # the first table
npm run eval -- --rounds 4 --repeats 3 --out longer     # the second table
npm run eval -- --spots 0.5 --repeats 5 --out spots-50  # the third
npm run eval -- --spots 1 --repeats 5 --out spots-100
```

The draws are fixed, so the numbers come out the same each time.
