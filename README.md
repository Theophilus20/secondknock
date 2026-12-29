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
5. Log a repair with a photo and tap the spot where the fault was. The photo is shared only if the approver lets it through.
6. Change the language at the top. The sample repairs come translated. For a new one, tap the link under the steps.

The local database lives in `~/.secondknock/pg`. Delete that folder to start again. It opens for one program at a time, so stop `npm run dev` before running the scripts below against it.

## Run it for real

Copy `.env.example` to `.env` and fill it in.

| Setting | What it is for |
| --- | --- |
| `MEKO_API_KEY`, `MEKO_DATAPACK_ID` | The shared memory. Create the key in Meko under Settings, API Keys. |
| `DATABASE_URL` | Any Postgres database, for follow-ups, approvals and customers. Without it they are kept on this computer. |
| `SESSION_SECRET` | 32 or more random characters. Required with `DATABASE_URL`. |
| `APP_URL` | The public address used in follow-up links. Not needed on Vercel. |
| `CRON_SECRET` | Protects the daily job at `/api/cron/second-knock`. |
| Claude credentials | Optional. Lets a model read messy descriptions. See below. |

```sh
npm run check:meko                     # with only a key, lists your datapacks. With both, tries every call the app makes
npm run seed -- --manuals              # uploads the repair guides, or replaces them with newer ones
npm run add-technician -- "Grace"      # prints a six-digit code once
npm run build && npm start
```

Add at least two technicians. Nobody can approve a fix they logged themselves, or one that only their own repairs have proved.

### Give each technician their own private memory

Meko keeps private notes apart by account, and one key is one account. So that a colleague's key can't read a technician's unproven fixes:

1. In Meko, invite the technician to the datapack as a member. The role is called contributor.
2. They create a key in their own Meko account.
3. They paste it in Secondknock under Settings.

Notes they saved earlier move across. The key is encrypted before it is stored and is never shown again. If you change `SESSION_SECRET`, everyone has to connect again. Sharing a fix still goes through the workshop's key, because only the datapack's owner or a maintainer may do that.

### Add a maker's manual

Open Manuals, choose a PDF or text file, and fill in the maker. The file is read on your device and only its words are saved, page by page. Its pages are offered for that maker's devices only, with the page number and a link to where it came from. Add only manuals you're allowed to share.

The app comes with four general sheets and four on particular makers: Victron, Luminous, Sun King and d.light. Those repeat what each source says in our own words and link to it.

To use Claude on your own machine:

```sh
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

With `ant auth login`, also set `SECONDKNOCK_AGENT=claude`. On a server, use a key. The default model is `claude-opus-5-6`, which needs 30-day data retention on your Anthropic account. If a request is declined by a safety check, it is retried on a fallback model.

### Put a demo online with Vercel

These commands link the project, add a Postgres database from Neon, set three settings and deploy. Vercel asks you to sign in and to accept Neon's terms.

```sh
npx vercel login
npx vercel link --yes --project secondknock
npx vercel integration add neon --no-env-pull
npx vercel env add SESSION_SECRET --environment production --sensitive --yes --value $(node -p "crypto.randomBytes(32).toString('hex')")
npx vercel env add CRON_SECRET --environment production --sensitive --yes --value $(node -p "crypto.randomBytes(32).toString('hex')")
npx vercel env add SECONDKNOCK_DEMO --environment production --no-sensitive --yes --value 1
npx vercel --prod
```

With `SECONDKNOCK_DEMO=1` the site fills itself with the sample repairs on the first visit, and the daily job clears whatever visitors typed. It never clears a database that has a real technician in it. Open `/api/health` on the site to see whether a setting is missing or Meko refuses the key. Vercel tells the app its own address, so `APP_URL` is only needed for a domain of your own.

To let visitors search the real Meko, put the sample fixes there once, from your own computer, then add `MEKO_API_KEY` and `MEKO_DATAPACK_ID` in Vercel and redeploy:

```sh
npm run seed -- --manuals
npm run seed -- --demo        # adds six made-up fixes as private notes, which can be deleted
```

Adding `--share` to the second line also moves the four approved ones into Meko's shared memory, for good. The site finds them either way. Use a datapack that has no real repairs in it. Visitors' notes are saved in Meko and deleted at night, and what they share is only shared on the site. Meko's free allowance never refills, so the demo asks Meko 20 times a day and 300 times in all, then searches its own copy of the same notes. Change this with `DEMO_MEKO_PER_DAY` and `DEMO_MEKO_IN_ALL`. "Why this advice?" says which of the two answered.

### Daily job

`vercel.json` runs the job once a day on Vercel. Anywhere else, run `npm run second-knock` from a scheduler. It opens the follow-ups that fell due, saves any fix Meko missed, and lowers fixes that came back. It never messages a customer: the technician sends the link.

### Load the sample data into Meko

```sh
npm run seed                  # sample fixes, kept private
npm run seed -- --promote     # also shares the approved ones
```

This is for trying the app on your own computer. The app can't undo sharing, so use a separate datapack for `--promote`. Set `SECONDKNOCK_DEMO=1` to allow the sample sign-in and the demo clock. The clock is off with a Meko key until you do, so a simulated 14 days can't end in a fix shared for good.

## Test it

```sh
npm test                # rules, safety, privacy, and the life of a fix from log to comeback
npm run typecheck
# The same tests on a real Postgres. This deletes everything in that database.
TEST_DATABASE_URL=postgres://... SESSION_SECRET=... npx tsx --test --test-concurrency=1 test/*.test.ts
npm run eval            # the comparison, about a minute, free
```

[docs/EVALUATION.md](docs/EVALUATION.md) explains the comparison and its limits. Raw results are in [results](results).

`npm run measure:meko` measures Meko's own search. It uses about 80 calls of your quota, and deletes the notes it saves.

## How it is built

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) covers how Meko is used and why outcomes live in Postgres.

The devices were modelled for this project in [src/three/models.js](src/three/models.js) and are drawn live with three.js. A still picture from the same model shows first, and stays if the browser can't draw in 3D. After changing a model, `npm run art` redraws the stills and `node art/logo.mjs` redraws the logo files. Both use Chrome or Edge.

## What it can't do yet

- **Privacy inside Meko needs a second key.** A technician who connects their own Meko key keeps unproven fixes in their own account. Those who don't share the workshop's key, and there only this app keeps them apart. Two accounts have been tested against a stand-in server, not yet with two real Meko accounts.
- **Voice needs a browser that can listen.** Chrome and Edge can turn speech into text on the device for some languages. A browser with no speech recognition, such as Firefox, has no microphone button.
- **Scanned manuals can't be read.** A PDF needs words you can select. The app says so when it has none.
- **No native speaker has read the translations.** Anyone signed in can correct a line, and a second person has to agree.
- **The 3D device is a typical one.** The real one is shown beside it once somebody has logged that repair with a photo.

MIT licence.
