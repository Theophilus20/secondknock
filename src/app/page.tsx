import { redirect } from "next/navigation";
import { Bench } from "@/components/bench/bench";
import { isMine, listFixes } from "@/lib/fixes";
import { isCategory } from "@/lib/safety";
import { app, isGuest, viewer } from "@/lib/server";
import { tallies } from "@/lib/tallies";

export default async function Home({ searchParams }: { searchParams: Promise<{ d?: string | string[] }> }) {
  const db = await app();
  const me = await viewer(db);
  const { d } = await searchParams;
  if (!me && isCategory(d)) redirect(`/sign-in?d=${d}`);
  // Only what this person may see is counted. An unproven fix is private to whoever logged it.
  const seen = (await listFixes(db)).filter((f) => f.state !== "retired" && (f.shared || isMine(f, me?.id)));
  return <Bench signedIn={me !== null} photos={me !== null && !isGuest(db, me)} tally={tallies(seen)} />;
}
