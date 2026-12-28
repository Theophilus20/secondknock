"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { forgetKey, moveNotes, saveKey, tryKey } from "@/lib/accounts";
import { bench, type BenchReply } from "@/lib/agents/bench";
import { findDuplicate, mergeFix } from "@/lib/agents/foreman";
import { getFollowup } from "@/lib/agents/second-knock";
import { cardText } from "@/lib/card";
import { setSimulatedDays, simulatedDays } from "@/lib/clock";
import { checkCode, readKnockToken } from "@/lib/crypto";
import { readCost } from "@/lib/digits";
import { answerFollowup, decide, getFix, isMine, listFixes, logRepair, type AnswerProblem, type DecisionProblem } from "@/lib/fixes";
import { isKey, type Key } from "@/lib/i18n";
import { addManual, MOST_LETTERS, MOST_PAGES, removeManual } from "@/lib/manuals";
import { memoryFor, memoryOrDown, usesMeko } from "@/lib/memory";
import { decidePhoto, removePhoto, savePhoto } from "@/lib/photos";
import { scrub } from "@/lib/privacy";
import { handlesHurtBattery, isCategory, stopReason, type StopReason } from "@/lib/safety";
import { app, canMoveClock, currentLang, endSession, isDemo, isGuest, pickReasoner, requireViewer, startSession, viewer, words } from "@/lib/server";
import { settleWording, suggest } from "@/lib/wording";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** After signing in, back to the device that was tapped. */
const backTo = (form: FormData) => {
  const kind = form.get("d");
  return isCategory(kind) ? `/?d=${kind}` : "/";
};

const TRIES = 5;
const WINDOW_MS = 15 * 60_000;

export async function signIn(_: Key | null, form: FormData): Promise<Key | null> {
  const db = await app();
  const name = text(form.get("name"), 80);
  const code = text(form.get("code"), 12);
  const key = name.toLowerCase();
  const since = new Date(Date.now() - WINDOW_MS);
  await db.query("DELETE FROM signin_try WHERE tried_at < $1", [since]);
  // Counted before the code is checked, so many guesses sent at once don't slip through.
  await db.query("INSERT INTO signin_try (name, tried_at) VALUES ($1, $2)", [key, new Date()]);
  const tries = await db.query<{ n: string | number }>("SELECT count(*) AS n FROM signin_try WHERE name = $1", [key]);
  if (Number(tries[0]!.n) > TRIES) return "signin.slow";
  const people = await db.query<{ id: string; code_hash: string }>(
    "SELECT id, code_hash FROM technician WHERE lower(name) = $1 AND NOT is_sample",
    [key],
  );
  for (const p of people) {
    if (!(await checkCode(code, p.code_hash))) continue;
    await db.query("DELETE FROM signin_try WHERE name = $1", [key]);
    await startSession(db, p.id);
    redirect(backTo(form));
  }
  return "signin.bad";
}

export async function signInSample(form: FormData): Promise<void> {
  const db = await app();
  if (!isDemo(db)) redirect("/sign-in");
  const rows = await db.query<{ id: string }>("SELECT id FROM technician WHERE id = $1 AND is_sample", [text(form.get("id"), 60)]);
  if (!rows[0]) redirect("/sign-in");
  await startSession(db, rows[0].id);
  redirect(backTo(form));
}

export async function signOut(): Promise<void> {
  await endSession();
  redirect("/");
}

export async function askBench(input: { jobId: string | null; said: string; category: string; model: string }): Promise<BenchReply> {
  const { db, me } = await requireViewer();
  return bench(db, await memoryFor(db, me.id), pickReasoner(), {
    technicianId: me.id,
    jobId: input.jobId ? text(input.jobId, 60) : null,
    said: text(input.said, 1500),
    category: isCategory(input.category) ? input.category : null,
    model: text(input.model, 80),
    later: after,
  });
}

export interface LogInput {
  jobId: string | null;
  fixId: string | null;
  category: string;
  model: string;
  symptom: string;
  cause: string;
  steps: string;
  parts: string;
  cost: string;
  customerName: string;
  customerPhone: string;
}
export type LogResult = { ref: string; repairId: string; due: string; saved: boolean; shared: boolean } | { problem: Key } | { stop: StopReason };

export async function saveRepair(input: LogInput): Promise<LogResult> {
  const { db, me } = await requireViewer();
  const symptom = text(input.symptom, 600);
  const cause = text(input.cause, 300);
  const steps = text(input.steps, 1500);
  if (!isCategory(input.category) || !symptom || !cause || !steps) return { problem: "log.missing" };
  // Someone may only mention a swollen battery now. Nothing dangerous becomes a saved fix.
  const danger = stopReason(`${symptom}. ${cause}`) ?? (handlesHurtBattery(steps) ? "battery_danger" : null);
  if (danger) return { stop: danger };
  let fixId: string | undefined;
  if (input.fixId) {
    const used = await getFix(db, text(input.fixId, 60));
    if (used && (used.shared || isMine(used, me.id))) fixId = used.id;
  }
  const customer = { name: text(input.customerName, 80), phone: text(input.customerPhone, 30) };
  // Cleaned before it is split, or a phone number typed here would be cut in two and missed.
  const [brand = "", ...rest] = scrub(text(input.model, 80), customer).split(/\s+/);
  const saved = await logRepair(db, await memoryFor(db, me.id), {
    technicianId: me.id,
    jobId: input.jobId ? text(input.jobId, 60) : null,
    fixId,
    category: input.category,
    brand,
    model: rest.join(" "),
    symptom,
    cause,
    steps,
    parts: text(input.parts, 300),
    cost: readCost(text(input.cost, 20)),
    customer,
    lang: await currentLang(),
  });
  const fix = await getFix(db, saved.fixId);
  revalidatePath("/", "layout");
  return { ref: saved.ref, repairId: saved.repairId, due: saved.dueAt.toISOString(), saved: saved.savedToMemory, shared: fix?.shared ?? false };
}

export async function answerMine(id: string, held: boolean): Promise<AnswerProblem | null> {
  const { db, me } = await requireViewer();
  const f = await getFollowup(db, text(id, 60));
  if (!f || f.technicianId !== me.id) return "not_found";
  const done = await answerFollowup(db, f.id, { held: held === true, by: "technician" });
  revalidatePath("/", "layout");
  return "problem" in done ? done.problem : null;
}

/** The customer's answer. The signed link is the only key, and it answers one follow-up once. */
export async function answerKnock(token: string, held: boolean): Promise<AnswerProblem | null> {
  const db = await app();
  const id = await readKnockToken(db, text(token, 200));
  if (!id) return "not_found";
  const done = await answerFollowup(db, id, { held: held === true, by: "customer" });
  return "problem" in done ? done.problem : null;
}

const problemKey = (p: DecisionProblem): Key => {
  const key = `approve.${p}`;
  return isKey(key) ? key : "approve.memory_failed";
};

const ids = (v: unknown) => (Array.isArray(v) ? v.slice(0, 50).map((x) => text(x, 60)) : []);

export async function decideFix(fixId: string, approve: boolean, photos: string[]): Promise<Key | null> {
  const { db, me } = await requireViewer();
  const done = await decide(db, await memoryFor(db, me.id), { fixId: text(fixId, 60), approver: me.id, approve: approve === true, photos: ids(photos) });
  revalidatePath("/", "layout");
  return "problem" in done ? problemKey(done.problem) : null;
}

export async function mergeFixes(duplicateId: string, intoId: string): Promise<Key | null> {
  const { db, me } = await requireViewer();
  const fix = await getFix(db, text(duplicateId, 60));
  if (!fix) return "approve.not_found";
  // Merging adds to another fix's record, so it needs the same second person as sharing does.
  if (fix.loggedBy === me.id) return "approve.own_fix";
  // Only the pair the page offered. Two unrelated records must not be added together.
  const into = findDuplicate(fix, await listFixes(db));
  if (into?.id !== text(intoId, 60)) return "approve.not_found";
  const { ok } = await mergeFix(db, fix.id, into.id);
  revalidatePath("/", "layout");
  return ok ? null : "approve.not_found";
}

export async function saveCard(fixId: string): Promise<boolean> {
  const { db, me } = await requireViewer();
  const fix = await getFix(db, text(fixId, 60));
  if (!fix || (!fix.shared && !isMine(fix, me.id))) return false;
  const { t } = await words();
  try {
    const memory = await memoryFor(db, me.id);
    const conversationId = await memory.conversationCreate({ sessionId: `fix-${fix.id}`, title: `Fix ${fix.ref}` });
    await memory.artifactPut({ conversationId, filename: `${fix.ref}.md`, contentType: "text/markdown", body: cardText(fix, t) });
    return true;
  } catch (err) {
    console.error("Could not save the repair card:", err instanceof Error ? err.message : err);
    return false;
  }
}

/** The photo goes in after its repair, so a bad picture never costs anyone what they typed. */
export async function addPhoto(repairId: string, form: FormData): Promise<boolean> {
  const { db, me } = await requireViewer();
  const file = form.get("photo");
  if (isGuest(db, me) || !(file instanceof Blob)) return false;
  const at = (name: string) => (form.has(name) ? Number(form.get(name)) : null);
  return savePhoto(db, { repairId: text(repairId, 60), technicianId: me.id, bytes: new Uint8Array(await file.arrayBuffer()), x: at("x"), y: at("y") });
}

export async function dropPhoto(id: string): Promise<boolean> {
  const { db, me } = await requireViewer();
  const gone = await removePhoto(db, text(id, 60), me.id);
  revalidatePath("/", "layout");
  return gone;
}

export async function settlePhoto(id: string, approve: boolean): Promise<Key | null> {
  const { db, me } = await requireViewer();
  if (isGuest(db, me)) return "guest";
  const done = await decidePhoto(db, { id: text(id, 60), by: me.id, approve: approve === true });
  revalidatePath("/", "layout");
  return done ? null : "word.gone";
}

/** Tries the key first, so a wrong one never replaces one that works. */
export async function connectKey(_: Key | null, form: FormData): Promise<Key | null> {
  const { db, me } = await requireViewer();
  const key = text(form.get("key"), 500);
  if (me.isSample) return "guest";
  if (!usesMeko()) return "set.nomeko";
  if (!key) return "set.bad";
  const problem = await tryKey(key, process.env.MEKO_DATAPACK_ID!, process.env.MEKO_MCP_URL);
  if (problem) return problem;
  const before = await memoryFor(db, me.id);
  await saveKey(db, me.id, key);
  const moving = moveNotes(db, me.id, before, await memoryFor(db, me.id));
  after(moving.then(() => undefined));
  revalidatePath("/settings");
  return null;
}

export async function disconnectKey(): Promise<void> {
  const { db, me } = await requireViewer();
  const own = await memoryFor(db, me.id);
  await forgetKey(db, me.id);
  const moving = moveNotes(db, me.id, own, await memoryOrDown());
  after(moving.then(() => undefined));
  revalidatePath("/settings");
}

export interface ManualInput {
  title: string;
  maker: string;
  category: string;
  url: string;
  pages: string[];
  allowed: boolean;
}

export async function saveManual(input: ManualInput): Promise<Key | null> {
  const { db, me } = await requireViewer();
  if (isGuest(db, me)) return "guest";
  // The title becomes a heading in the stored text, so it stays on one line and loses the signs headings use.
  const line = (v: unknown, max: number) => text(v, max).replace(/[\s#[\]>]+/g, " ").trim();
  const title = line(input.title, 120);
  const maker = line(input.maker, 40);
  const pages = Array.isArray(input.pages) ? input.pages.map((p) => (typeof p === "string" ? p : "")) : [];
  const letters = pages.reduce((n, p) => n + p.length, 0);
  if (!title || !maker || !isCategory(input.category) || input.allowed !== true || !letters) return "man.missing";
  if (pages.length > MOST_PAGES || letters > MOST_LETTERS) return "man.badfile";
  const url = text(input.url, 400);
  try {
    await addManual(db, await memoryOrDown(), { title, maker, category: input.category, url: /^https:\/\/\S+$/.test(url) ? url : "", pages, addedBy: me.id });
  } catch (err) {
    console.error("Could not add the manual:", err instanceof Error ? err.message : err);
    return "man.failed";
  }
  revalidatePath("/manuals");
  return null;
}

export async function dropManual(form: FormData): Promise<void> {
  const { db, me } = await requireViewer();
  await removeManual(db, await memoryOrDown(), text(form.get("id"), 60), me.id);
  revalidatePath("/manuals");
}

export async function suggestWording(key: string, body: string): Promise<Key | null> {
  const { db, me } = await requireViewer();
  if (isGuest(db, me)) return "guest";
  const problem = await suggest(db, { lang: await currentLang(), key: text(key, 60), body: text(body, 1600), by: me.id });
  revalidatePath("/wording");
  return problem;
}

export async function decideWording(id: string, agree: boolean): Promise<Key | null> {
  const { db, me } = await requireViewer();
  if (isGuest(db, me)) return "guest";
  const problem = await settleWording(db, { id: text(id, 60), by: me.id, agree: agree === true });
  revalidatePath("/", "layout");
  return problem;
}

/** Moves the demo clock. Real workspaces never see this. */
export async function moveClock(form: FormData): Promise<void> {
  const db = await app();
  if (!isDemo(db) || !(await viewer(db))) return;
  const by = Number(form.get("days"));
  if (by === 7 && !canMoveClock(db)) return;
  const next = by === 7 ? (await simulatedDays(db)) + 7 : 0;
  await setSimulatedDays(db, Math.min(next, 365));
  revalidatePath("/", "layout");
}
