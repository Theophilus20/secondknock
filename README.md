<picture><source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg"><img src="docs/logo.svg" width="72" alt=""></picture>

# Secondknock

Repair advice that shows whether each fix was still working 14 days later.

A technician taps the device and what it does, or says it in their own words. Secondknock searches past repairs before it answers, shows how many times each fix lasted, and says where the advice came from. The device opens up on screen with the part to repair in orange. You can turn it and move its parts. Fourteen days after a repair, the customer or the technician answers one question: did it hold? Only fixes that held, and that a second person approved, are shared with everyone. A shared fix that starts coming back turns into a warning.

It covers small solar lamps, solar home kits, the battery side of inverters, and phones. It doesn't help with mains wiring, gas, medical devices or vehicle brakes, and it stops the job if a battery is swollen, leaking or burning.

Built for ContextCon, with [Meko](https://mekodata.ai) as the memory.

## Try it

You need Node.js 22 or newer.

```sh
npm install
npm run dev
```

Open http://localhost:3310 and choose one of the sample people. No accounts or keys are needed: without them the app uses a local database, a word-matching stand-in for Meko, and fixed rules in place of a model. "How it works" says where fixes are kept.

Things to try:

1. Tap Solar lamp, sign in as Amara, then tap "Won't charge". One fix held 9 of 11 times. Another is listed as one that came back. Open "Why this advice?" to see what was searched and rejected.
2. Choose "I did something else" and log a new repair. Sign in as Luis and search for the same fault: Luis isn't offered it, because it has no outcome yet.
3. As Amara, open Follow-ups, press "Jump 7 days" twice and answer that it held.
4. Sign in as Luis and approve it under Approvals. Everyone is now offered it.

The local database lives in `~/.secondknock/pg`. Delete that folder to start again. It opens for one program at a time, so stop `npm run dev` before running the scripts below against it.

## Run it for real

Copy `.env.example` to `.env` and fill it in.

| Setting | What it is for |
| --- | --- |
| `MEKO_API_KEY`, `MEKO_DATAPACK_ID` | The shared memory. Create the key in Meko under Settings, API Keys. |
| `DATABASE_URL` | Any Postgres database, for follow-ups, approvals and customers. Without it they are kept on this computer. |
| `SESSION_SECRET` | 32 or more random characters. Required with `DATABASE_URL`. |
| `APP_URL` | The public address used in follow-up links. |
| `CRON_SECRET` | Protects the daily job at `/api/cron/second-knock`. |
| Claude credentials | Optional. Lets a model read messy descriptions. See below. |

```sh
npm run check:meko                     # with only a key, lists your datapacks. With both, tries every call the app makes
npm run seed -- --manuals              # uploads the repair guides
npm run add-technician -- "Grace"      # prints a six-digit code once
npm run build && npm start
```

Add at least two technicians. Nobody can approve a fix they logged themselves, or one that only their own repairs have proved.

To use Claude on your own machine:

```sh
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

With `ant auth login`, also set `SECONDKNOCK_AGENT=claude`. On a server, use a key. The default model is `claude-opus-5-6`, which needs 30-day data retention on your Anthropic account. If a request is declined by a safety check, it is retried on a fallback model.

### Daily job

`vercel.json` runs the job once a day on Vercel. Anywhere else, run `npm run second-knock` from a scheduler. It opens the follow-ups that fell due, saves any fix Meko missed, and lowers fixes that came back. It never messages a customer: the technician sends the link.

### Load the sample data into Meko

```sh
npm run seed                  # sample fixes, kept private
npm run seed -- --promote     # also shares the approved ones
```

Meko can't undo sharing, so use a separate datapack for `--promote`. Set `SECONDKNOCK_DEMO=1` to allow the sample sign-in and the demo clock. The clock is off with a Meko key until you do, so a simulated 14 days can't end in a fix shared for good.

## Test it

```sh
npm test                # rules, safety, privacy, and the life of a fix from log to comeback
npm run typecheck
npm run eval            # the comparison, about a minute, free
```

[docs/EVALUATION.md](docs/EVALUATION.md) explains the comparison and its limits. Raw results are in [results](results).

`npm run measure:meko` measures Meko's own search. It uses about 80 calls of your quota, and deletes the notes it saves.

## How it is built

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) covers how Meko is used and why outcomes live in Postgres.

The devices were modelled for this project in [src/three/models.js](src/three/models.js) and are drawn live with three.js. A still picture from the same model shows first, and stays if the browser can't draw in 3D. After changing a model, `npm run art` redraws the stills and `node art/logo.mjs` redraws the logo files. Both use Chrome or Edge.

## Known limits

- One Meko key is one Meko user. Privacy between technicians is enforced by this app, not by Meko.
- Voice notes use the browser's own speech recognition, so they aren't available in every browser, and some browsers send the audio to their maker.
- The repair guides are general sheets written for this project, not makers' manuals.
- The interface is in English, Spanish, French, Portuguese, Swahili, Arabic and Hindi. No native speaker has checked the translations yet. A repair stays in the language it was logged in.
- The pictures show a typical device of each kind, not the exact model on the bench.

MIT licence.
