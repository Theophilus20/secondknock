import { databaseUrl } from "@/lib/db";
import { app } from "@/lib/server";

export const dynamic = "force-dynamic";

/** Says whether the site can work, for whoever sets it up. Codes only: a full message could carry an address or a name. */
export async function GET(): Promise<Response> {
  const settings = { database: Boolean(databaseUrl()), sessionSecret: (process.env.SESSION_SECRET ?? "").length >= 32, cronSecret: Boolean(process.env.CRON_SECRET), demo: process.env.SECONDKNOCK_DEMO === "1" };
  try {
    await (await app()).query("SELECT 1");
    return Response.json({ ok: true, settings });
  } catch (err) {
    console.error("Health check failed:", err instanceof Error ? err.message : err);
    const code = (err as { code?: unknown }).code;
    return Response.json({ ok: false, settings, code: typeof code === "string" ? code : "unknown" }, { status: 503 });
  }
}
