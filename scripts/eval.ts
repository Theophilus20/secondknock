/**
 * Runs the same 48 tickets in the same order against each kind of memory.
 *
 *   npm run eval                              fixed rules, free, repeatable
 *   npm run eval -- --rounds 4 --out longer   the same tickets, four times over
 *   npm run eval -- --spots 0.5 --out spots-50   a technician who misses half the wrong causes
 *   npm run eval -- --agent claude --yes      a real model, which costs money
 *
 * The customer, the workshop and the calendar are simulated. Search, records, follow-ups, approval
 * and ranking are the app's own code.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { bench, rulesReasoner, type BenchReply } from "../src/lib/agents/bench";
import { setSimulatedDays } from "../src/lib/clock";
import { openLocal, type Db } from "../src/lib/db";
import { answerFollowup, CATEGORY_NAME, decide, logRepair } from "../src/lib/fixes";
import { LocalMemory, rankDocs } from "../src/lib/memory/local";
import type { Category } from "../src/lib/safety";
import { claudeChooser, type Chooser, type Evidence, type Offer } from "./eval-claude";

export interface Fault {
  id: string;
  category: Category;
  brand: string;
  model: string;
  cause: string;
  popular: string;
  lasts: string;
  checks: number;
  finding: string;
}
export interface Ticket { id: string; fault: string; day: number; text: string }

const load = <T>(p: string) => JSON.parse(readFileSync(p, "utf8")) as T;
const { faults, actions } = load<{ faults: Fault[]; actions: Record<Category, Record<string, string>> }>("data/faults.json");
const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };

/** A longer run plays the same tickets again, one round after another. */
const once = load<{ tickets: Ticket[] }>("data/tickets.json").tickets;
const rounds = Number(arg("rounds") ?? 1);
const ROUND_DAYS = 48;
const tickets = Array.from({ length: rounds }, (_, r) =>
  once.map((t) => ({ ...t, id: r ? `${t.id}.${r + 1}` : t.id, day: t.day + r * ROUND_DAYS })),
).flat();
const faultOf = new Map(faults.map((f) => [f.id, f]));

const ARMS = ["none", "everything", "everything_newest", "secondknock"] as const;
type Arm = (typeof ARMS)[number];

/** Assumptions about the simulated world. Every arm shares them, and the same dice. */
const WORLD = {
  popularFirst: 0.75, // how often a technician with no memory tries the popular fix first
  betterSecondTry: 0.6, // how often someone who knows the popular fix fails finds the lasting one
  spotsWrongCause: Number(arg("spots") ?? 0.8), // how often checking a note's stated cause shows it is a different fault
  comesBack: 0.7, // how often a failed repair brings the customer back after a week
  answers: 0.8, // how often a 14-day check gets an answer
  goodFixFails: 0.06, // even the right repair sometimes fails, for example with a bad part
  comebackDay: 7,
  checkDay: 14,
};
const PEOPLE = ["amara", "luis", "chipo"];

/** The same seed and label always give the same number, so arms differ only in their memory. */
function roll(seed: number, label: string): number {
  let h = 2166136261 ^ seed;
  for (const c of label) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Knowing the popular fix came back is worth the same whether you saw it or were warned. */
function guess(f: Fault, seed: number, label: string, not: Set<string>): string {
  const u = roll(seed, `${label}:guess`);
  if (!not.has(f.popular)) {
    if (u < WORLD.popularFirst) return f.popular;
  } else if (!not.has(f.lasts) && u < WORLD.betterSecondTry) return f.lasts;
  const rest = Object.keys(actions[f.category]).filter((a) => !not.has(a));
  return rest[Math.floor(roll(seed, `${label}:other`) * rest.length)] ?? f.lasts;
}

export interface Row {
  arm: Arm;
  repeat: number;
  ticket: string;
  fault: string;
  occurrence: number;
  action: string;
  /** The fault whose note was followed. Null when the technician worked it out alone. */
  followed: string | null;
  lasts: boolean;
  badPopular: boolean;
  steps: number;
  inputTokens: number;
  outputTokens: number;
  ms: number;
  /** Was a memory of the same fault in the top three? Null when none was stored yet. */
  top3: boolean | null;
}

interface Store {
  evidence(t: Ticket, f: Fault, who: string, label: string, seed: number): Promise<Evidence & { top3: boolean | null; jobId: string | null }>;
  log(t: Ticket, f: Fault, who: string, action: string, jobId: string | null): Promise<string>;
  answer(repairId: string, held: boolean): Promise<void>;
}

const nothing: Store = {
  evidence: async () => ({ next: () => null, avoid: [], text: "", top3: null, jobId: null }),
  log: async () => "",
  answer: async () => {},
};

/** Saves every repair for everyone, with no outcome attached. */
function everything(newestWins: boolean): Store {
  const notes = new Map<string, { action: string; fault: string; category: Category; order: number }>();
  const docs: Parameters<typeof rankDocs>[1] = [];
  return {
    async evidence(t, f, _who, label, seed) {
      const hits = rankDocs(t.text, docs, 10);
      const own = hits.filter((h) => h.source === "own" && notes.get(h.id)?.category === f.category);
      const best = own[0]?.relevance ?? 0;
      const strong = own.filter((h) => h.relevance >= 0.3 && h.relevance >= 0.6 * best).map((h) => notes.get(h.id)!);
      // The newest note, or the fix with the most notes. A cause that was ruled out takes its notes with it.
      const next = (ruledOut: Set<string>): Offer | null => {
        const left = strong.filter((n) => !ruledOut.has(n.fault));
        const count = (a: string) => left.filter((n) => n.action === a).length;
        const [top] = [...left].sort((a, b) =>
          newestWins
            ? b.order - a.order
            : count(b.action) - count(a.action) || roll(seed, `${label}:${a.action}`) - roll(seed, `${label}:${b.action}`),
        );
        return top ? { action: top.action, fault: top.fault, trusted: true } : null;
      };
      const stored = [...notes.values()].some((n) => n.fault === f.id);
      return {
        next,
        avoid: [],
        text: JSON.stringify(own.slice(0, 5).map((h) => h.text)),
        top3: stored ? own.slice(0, 3).some((h) => notes.get(h.id)!.fault === f.id) : null,
        jobId: null,
      };
    },
    async log(t, f, _who, action) {
      const id = String(docs.length);
      const body = `${CATEGORY_NAME[f.category]}, ${f.brand} ${f.model}. Fault: ${t.text}. Cause: ${f.cause}. Fix: ${actions[f.category][action]}.`;
      docs.push({ id, bucket: "memory", conversation_id: null, body });
      notes.set(id, { action, fault: f.id, category: f.category, order: notes.size });
      return id;
    },
    answer: async () => {},
  };
}

/** The app itself: private until proven, a check on day 14, approval by someone else. */
function secondknock(db: Db, memory: LocalMemory): Store {
  const faultByRef = new Map<string, string>();
  const actionOf = (category: Category, steps: string) =>
    Object.entries(actions[category]).find(([, text]) => text === steps)?.[0] ?? null;
  return {
    async evidence(t, f, who) {
      const reply = (await bench(db, memory, rulesReasoner, {
        technicianId: who, jobId: null, said: t.text, category: f.category, model: f.model,
      })) as Extract<BenchReply, { kind: "advice" }>;
      if (reply.kind !== "advice") throw new Error(`${t.id} got ${(reply as BenchReply).kind}`);
      const seen = [...reply.trace.considered, ...reply.trace.rejected]
        .filter((x) => x.ref && ("state" in x || (x.reason !== "other_device" && x.reason !== "retired")))
        .sort((a, b) => b.relevance - a.relevance);
      const refs = [...new Set(seen.map((x) => x.ref!))];
      const stored = [...faultByRef.values()].includes(f.id);
      const offer = (x: (typeof reply.fixes)[number]): Offer => ({
        action: actionOf(f.category, x.steps)!, fault: faultByRef.get(x.ref)!, trusted: x.state === "proven",
      });
      const offers = reply.fixes.map(offer);
      return {
        next: (ruledOut) => offers.find((o) => !ruledOut.has(o.fault)) ?? null,
        avoid: reply.avoid.map(offer),
        text: JSON.stringify({
          fixes: reply.fixes.map((x) => ({ fault: x.symptom, cause: x.cause, fix: x.steps, state: x.state, held: x.record.held, came_back: x.record.failed })),
          came_back_so_avoid: reply.avoid.map((x) => ({ fault: x.symptom, fix: x.steps, held: x.record.held, came_back: x.record.failed })),
        }),
        top3: stored ? refs.slice(0, 3).some((r) => faultByRef.get(r) === f.id) : null,
        jobId: reply.jobId,
      };
    },
    async log(t, f, who, action, jobId) {
      const r = await logRepair(db, memory, {
        technicianId: who, jobId, category: f.category, brand: f.brand, model: f.model, symptom: t.text,
        cause: f.cause, steps: actions[f.category][action]!, parts: "", cost: null,
      });
      faultByRef.set(r.ref, f.id);
      return r.repairId;
    },
    async answer(repairId, held) {
      const rows = await db.query<{ id: string }>("SELECT id FROM followup WHERE repair_id = $1", [repairId]);
      const done = await answerFollowup(db, rows[0]!.id, { held, by: "customer" });
      if (!("fix" in done)) return;
      const { fix } = done;
      if (held && !fix.shared && fix.state === "unproven") {
        await decide(db, memory, { fixId: fix.id, approver: PEOPLE.find((p) => p !== fix.loggedBy)!, approve: true });
      }
    },
  };
}

/**
 * The technician reads the first note, checks whether its cause is what they see, and follows it if
 * so. If not, they take the next note. With no note left they diagnose the fault themselves.
 */
const rulesChooser: Chooser = async ({ fault, evidence, order, fallback }) => {
  const looksRight = (o: Offer) => o.fault === fault.id || order(`check:${o.fault}`) >= WORLD.spotsWrongCause;
  const ruledOut = new Set<string>();
  let steps = 1; // the search
  for (let offer = evidence.next(ruledOut); offer; offer = evidence.next(ruledOut)) {
    steps++;
    // Something not proven yet still gets the full set of checks.
    if (looksRight(offer)) return done(offer.action, steps + (offer.trusted ? 0 : fault.checks) + 1, offer.fault);
    ruledOut.add(offer.fault);
  }
  return done(fallback(new Set(evidence.avoid.filter(looksRight).map((o) => o.action))), steps + fault.checks + 1, null);
};
const done = (action: string, steps: number, followed: string | null) =>
  ({ action, steps, followed, inputTokens: 0, outputTokens: 0, ms: 0 });

async function run(arm: Arm, repeat: number, store: Store, choose: Chooser, setDay: (d: number) => Promise<void>): Promise<Row[]> {
  const rows: Row[] = [];
  const seen = new Map<string, number>();
  type Event = { day: number; order: number; go: () => Promise<void> };
  const queue: Event[] = [];
  let order = 0;
  const at = (day: number, go: () => Promise<void>) => void queue.push({ day, order: order++, go });

  const repairAndWait = async (t: Ticket, f: Fault, who: string, day: number, action: string, jobId: string | null, attempt: number) => {
    const repairId = await store.log(t, f, who, action, jobId);
    const label = `${t.id}:${attempt}`;
    const held = action === f.lasts && roll(repeat, `${label}:part`) >= WORLD.goodFixFails;
    if (!held && roll(repeat, `${label}:back`) < WORLD.comesBack) {
      at(day + WORLD.comebackDay, async () => {
        await store.answer(repairId, false);
        if (attempt >= 2) return;
        const again = guess(f, repeat, `${label}:again`, new Set([action]));
        await repairAndWait(t, f, who, day + WORLD.comebackDay, again, null, attempt + 1);
      });
    } else if (roll(repeat, `${label}:answer`) < WORLD.answers) {
      at(day + WORLD.checkDay, () => store.answer(repairId, held));
    }
  };

  for (const [i, t] of tickets.entries()) {
    at(t.day, async () => {
      const f = faultOf.get(t.fault)!;
      const occurrence = (seen.get(f.id) ?? 0) + 1;
      seen.set(f.id, occurrence);
      const who = PEOPLE[i % PEOPLE.length]!;
      const evidence = await store.evidence(t, f, who, t.id, repeat);
      const picked = await choose({
        arm, ticket: t, fault: f, evidence, menu: actions[f.category], order: (label) => roll(repeat, `${t.id}:${label}`),
        fallback: (not) => guess(f, repeat, t.id, not),
      });
      rows.push({
        arm, repeat, ticket: t.id, fault: f.id, occurrence, action: picked.action,
        followed: picked.followed,
        lasts: picked.action === f.lasts,
        badPopular: picked.action === f.popular && f.popular !== f.lasts,
        steps: arm === "none" ? picked.steps - 1 : picked.steps,
        inputTokens: picked.inputTokens, outputTokens: picked.outputTokens, ms: picked.ms, top3: evidence.top3,
      });
      await repairAndWait(t, f, who, t.day, picked.action, evidence.jobId, 1);
    });
  }
  while (queue.length > 0) {
    queue.sort((a, b) => a.day - b.day || a.order - b.order);
    const next = queue.shift()!;
    await setDay(next.day);
    await next.go();
  }
  return rows;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const pct = (xs: boolean[]) => Math.round(mean(xs.map(Number)) * 1000) / 10;
const round = (n: number) => Math.round(n * 10) / 10;

function summarise(rows: Row[], repeats: number) {
  return Object.fromEntries(
    ARMS.filter((a) => rows.some((r) => r.arm === a)).map((arm) => {
      const mine = rows.filter((r) => r.arm === arm);
      const first = mine.filter((r) => r.occurrence === 1);
      const again = mine.filter((r) => r.occurrence > 1);
      const byRepeat = Array.from({ length: repeats }, (_, i) => pct(again.filter((r) => r.repeat === i + 1).map((r) => r.lasts)));
      const known = mine.filter((r) => r.top3 !== null).map((r) => r.top3!);
      const cost = (rs: Row[]) => ({
        steps: round(mean(rs.map((r) => r.steps))),
        tokens: Math.round(mean(rs.map((r) => r.inputTokens + r.outputTokens))),
        seconds: round(mean(rs.map((r) => r.ms)) / 1000),
      });
      return [arm, {
        lastedAll: pct(mine.map((r) => r.lasts)),
        lastedFirst: pct(first.map((r) => r.lasts)),
        lastedRepeat: pct(again.map((r) => r.lasts)),
        lastedRepeatRange: [Math.min(...byRepeat), Math.max(...byRepeat)],
        badPopularRepeats: round(again.filter((r) => r.badPopular).length / repeats),
        top3: known.length ? pct(known) : null,
        first: cost(first),
        repeat: cost(again),
      }];
    }),
  );
}

async function main() {
  const agent = arg("agent") ?? "rules";
  const repeats = Number(arg("repeats") ?? (agent === "rules" ? 3 : 1));
  if (agent !== "rules" && agent !== "claude") throw new Error("--agent must be rules or claude");
  if (agent === "claude" && !process.argv.includes("--yes")) {
    console.log(`This calls a paid model for ${tickets.length * 3 * repeats} jobs, a few calls each. Rough guess: US$5 to 10 per repeat.\nAdd --yes to run it.`);
    return;
  }
  const choose = agent === "claude" ? claudeChooser() : rulesChooser;
  const started = Date.now();

  const db = await openLocal();
  const memory = await LocalMemory.open(db);
  const tables = (await db.query<{ t: string }>("SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public'")).map((x) => x.t);
  const runAll = async (arms: readonly Arm[], times: number): Promise<Row[]> => {
    const out: Row[] = [];
    for (let repeat = 1; repeat <= times; repeat++) {
      for (const arm of arms) {
        if (arm === "secondknock") {
          await db.query(`TRUNCATE ${tables.join(", ")} CASCADE`);
          for (const p of PEOPLE) await db.query("INSERT INTO technician (id, name, code_hash, created_at) VALUES ($1, $1, 'x', now())", [p]);
          out.push(...(await run(arm, repeat, secondknock(db, memory), choose, (d) => setSimulatedDays(db, d))));
        } else {
          out.push(...(await run(arm, repeat, arm === "none" ? nothing : everything(arm === "everything_newest"), choose, async () => {})));
        }
      }
    }
    return out;
  };
  const rows = await runAll(agent === "claude" ? ["none", "everything", "secondknock"] : ARMS, repeats);
  await db.close();

  const summary = {
    agent: agent === "claude" ? process.env.SECONDKNOCK_MODEL || "claude-opus-5-6" : "rules",
    memory: "local stand-in",
    synthetic: true,
    tickets: once.length,
    rounds,
    faults: faults.length,
    popularFixFails: faults.filter((f) => f.popular !== f.lasts).length,
    repeats,
    world: WORLD,
    arms: summarise(rows, repeats),
  };
  mkdirSync("results", { recursive: true });
  const out = arg("out") ?? agent;
  if (!/^[\w-]+$/.test(out)) throw new Error("--out takes letters, numbers and dashes");
  writeFileSync(`results/${out}-summary.json`, JSON.stringify(summary, null, 2) + "\n");
  writeFileSync(`results/${out}-raw.json`, "[\n" + rows.map((r) => JSON.stringify(r)).join(",\n") + "\n]\n");
  console.table(Object.fromEntries(Object.entries(summary.arms).map(([k, v]) => [k, {
    "lasted, all %": v.lastedAll, "lasted, repeats %": v.lastedRepeat, "range": v.lastedRepeatRange.join("-"),
    "bad popular repeats": v.badPopularRepeats, "top 3 %": v.top3, "steps first": v.first.steps, "steps repeat": v.repeat.steps,
    ...(agent === "claude" ? { "tokens first": v.first.tokens, "tokens repeat": v.repeat.tokens, "s first": v.first.seconds, "s repeat": v.repeat.seconds } : {}),
  }])));
  console.log(`${rows.length} rows in ${round((Date.now() - started) / 1000)} s`);
}

await main();
