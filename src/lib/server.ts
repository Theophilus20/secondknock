import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { rulesReasoner, type Reasoner } from "./agents/bench";
import { claudeFromEnv } from "./agents/claude";
import { appSecret, sign, verify } from "./crypto";
import { getDb, type Db } from "./db";
import { LANGS, pickLang, translator, type Lang } from "./i18n";
import { DICTS } from "./lang";
import { memoryOrDown, usesMeko } from "./memory";
import { seedSample } from "./seed";

const SESSION = "sk_session";
const SESSION_DAYS = 30;

export interface Viewer {
  id: string;
  name: string;
  isSample: boolean;
}

/** The database, with sample data on a first local run so there is something to look at. */
export async function app(): Promise<Db> {
  const db = await getDb();
  if (db.kind === "local") await seedOnce(db);
  return db;
}

const store = globalThis as typeof globalThis & { __secondknockSeed?: Promise<void> };
function seedOnce(db: Db): Promise<void> {
  store.__secondknockSeed ??= (async () => {
    const rows = await db.query<{ n: string | number }>("SELECT count(*) AS n FROM technician");
    if (Number(rows[0]!.n) > 0) return;
    const memory = await memoryOrDown();
    // Meko can't undo sharing, so sample data only goes in by itself when memory is local too.
    if (memory.kind === "local") await seedSample(db, memory, { share: true });
  })().catch((err) => {
    store.__secondknockSeed = undefined;
    throw err;
  });
  return store.__secondknockSeed;
}

/** Sample sign-in. Off on a real database unless it is turned on. */
export const isDemo = (db: Db) => db.kind === "local" || process.env.SECONDKNOCK_DEMO === "1";
/** Skipping ahead could share a fix nobody waited for, and Meko can't take that back. So with Meko it has to be asked for. */
export const canMoveClock = (db: Db) => process.env.SECONDKNOCK_DEMO === "1" || (db.kind === "local" && !usesMeko());

export async function currentLang(): Promise<Lang> {
  const saved = (await cookies()).get("sk_lang")?.value;
  if (LANGS.includes(saved as Lang)) return saved as Lang;
  return pickLang((await headers()).get("accept-language") ?? "");
}

export async function words() {
  const lang = await currentLang();
  return { lang, dict: DICTS[lang], t: translator(DICTS[lang]) };
}

export async function startSession(db: Db, technicianId: string): Promise<void> {
  const value = `${technicianId}.${Date.now() + SESSION_DAYS * 86_400_000}`;
  (await cookies()).set(SESSION, `${value}.${sign(await appSecret(db), "session", value)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.APP_URL?.startsWith("https://") ?? false,
    maxAge: SESSION_DAYS * 86_400,
    path: "/",
  });
}

export const endSession = async () => void (await cookies()).delete(SESSION);

export async function viewer(db: Db): Promise<Viewer | null> {
  const [id, expires, signature] = ((await cookies()).get(SESSION)?.value ?? "").split(".");
  if (!id || !expires || !signature || Number(expires) < Date.now()) return null;
  if (!verify(await appSecret(db), "session", `${id}.${expires}`, signature)) return null;
  const rows = await db.query<{ id: string; name: string; is_sample: boolean }>(
    "SELECT id, name, is_sample FROM technician WHERE id = $1",
    [id],
  );
  const v = rows[0];
  // Turning the demo off also ends any sample session still open.
  if (!v || (v.is_sample && !isDemo(db))) return null;
  return { id: v.id, name: v.name, isSample: v.is_sample };
}

export async function requireViewer(): Promise<{ db: Db; me: Viewer }> {
  const db = await app();
  const me = await viewer(db);
  if (!me) redirect("/sign-in");
  return { db, me };
}

export const usesModel = () =>
  Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) || process.env.SECONDKNOCK_AGENT === "claude";

/** Claude when it is set up. If a call fails, the same job goes on with the fixed rules. */
export function pickReasoner(): Reasoner {
  if (!usesModel()) return rulesReasoner;
  const model = claudeFromEnv();
  const reasoner: Reasoner = {
    name: model.name,
    async decide(job, said, search) {
      try {
        return await model.decide(job, said, search);
      } catch (err) {
        console.error("The model call failed, so fixed rules answered:", err instanceof Error ? err.message : err);
        reasoner.name = rulesReasoner.name;
        return rulesReasoner.decide(job, said, search);
      }
    },
  };
  return reasoner;
}

export const appUrl = async (): Promise<string> => {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const h = await headers();
  return `${h.get("x-forwarded-proto")?.split(",")[0] ?? "http"}://${h.get("host") ?? "localhost:3310"}`;
};
