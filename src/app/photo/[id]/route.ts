import { readPhoto } from "@/lib/photos";
import { app, viewer } from "@/lib/server";

/** A photo is shown to the people who may see its fix, and never kept by anything in between. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const db = await app();
  const me = await viewer(db);
  const bytes = me && (await readPhoto(db, (await params).id, me.id));
  if (!bytes) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=300" } });
}
