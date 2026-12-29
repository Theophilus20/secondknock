import { createHash, timingSafeEqual } from "node:crypto";
import { sweep } from "@/lib/agents/foreman";
import { openDue } from "@/lib/agents/second-knock";
import { resetDemo } from "@/lib/demo";
import { getMemory, memoryFor, memoryOrDown, usesMeko } from "@/lib/memory";
import { app } from "@/lib/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const digest = (s: string) => createHash("sha256").update(s).digest();

/** The daily job: open the follow-ups that fell due, then let the Foreman tidy up. */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "Set CRON_SECRET to use this." }, { status: 503 });
  const given = request.headers.get("authorization") ?? "";
  if (!timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) return Response.json({ error: "Not allowed." }, { status: 401 });
  const db = await app();
  if (await resetDemo(db, usesMeko() ? memoryOrDown : undefined)) return Response.json({ reset: true });
  const opened = await openDue(db);
  await getMemory(); // says so when Meko is down, rather than reporting a quiet day
  const { saved, changed } = await sweep(db, (id) => memoryFor(db, id));
  return Response.json({ opened, saved, changed: changed.length });
}
