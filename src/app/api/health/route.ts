import { databaseUrl } from "@/lib/db";
import { getMemory, usesMeko, MemoryError } from "@/lib/memory";
import { demoTalk } from "@/lib/memory/demo";
import { app } from "@/lib/server";

export const dynamic = "force-dynamic";

/** Codes only, here and below: a full message could carry an address or a name. */
const codeOf = (err: unknown) => {
  const code = (err as { code?: unknown }).code;
  return typeof code === "string" || typeof code === "number" ? String(code) : "unknown";
};

let checked: { at: number; says: string } | undefined;
/** Opens the demo's conversation, which works only when the key and the datapack are both right. It uses none of the allowance. */
async function mekoSays(): Promise<string> {
  if (!process.env.MEKO_API_KEY && !process.env.MEKO_DATAPACK_ID) return "off";
  if (!usesMeko()) return process.env.MEKO_API_KEY ? "MEKO_DATAPACK_ID is missing" : "MEKO_API_KEY is missing";
  if (checked && Date.now() - checked.at < 60_000) return checked.says;
  const says = await getMemory().then(demoTalk).then(() => "ok", (err: unknown) => {
    console.error("Meko check failed:", err instanceof Error ? err.message : err);
    return `failed: ${err instanceof MemoryError ? err.code : codeOf(err)}`;
  });
  checked = { at: Date.now(), says };
  return says;
}

/** Says whether the site can work, for whoever sets it up. */
export async function GET(): Promise<Response> {
  const settings = { database: Boolean(databaseUrl()), sessionSecret: (process.env.SESSION_SECRET ?? "").length >= 32, cronSecret: Boolean(process.env.CRON_SECRET), demo: process.env.SECONDKNOCK_DEMO === "1" };
  try {
    await (await app()).query("SELECT 1");
    const meko = await mekoSays();
    return Response.json({ ok: meko === "ok" || meko === "off", settings, meko });
  } catch (err) {
    console.error("Health check failed:", err instanceof Error ? err.message : err);
    return Response.json({ ok: false, settings, code: codeOf(err) }, { status: 503 });
  }
}
