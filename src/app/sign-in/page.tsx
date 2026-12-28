import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Closed } from "@/components/device";
import { isPublicDemo } from "@/lib/demo";
import { isCategory } from "@/lib/safety";
import { app, isDemo, viewer, words } from "@/lib/server";
import { signInSample } from "../actions";
import { SignInForm } from "./form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await words()).t("signin.title") };
}

export default async function SignIn({ searchParams }: { searchParams: Promise<{ d?: string | string[] }> }) {
  const db = await app();
  const { d } = await searchParams;
  const kind = isCategory(d) ? d : null;
  if (await viewer(db)) redirect(kind ? `/?d=${kind}` : "/");
  const { t } = await words();
  const samples = isDemo(db)
    ? await db.query<{ id: string; name: string }>("SELECT id, name FROM technician WHERE is_sample ORDER BY name")
    : [];
  return (
    <div className="view pair">
      <Closed category={kind ?? "solar_lamp"} turns />
      <div className="stack-l">
        <h1>{t("signin.title")}</h1>
        {samples.length > 0 && (
          <section className="stack">
            <h2>{t("signin.sample")}</h2>
            <p className="soft">{t("signin.sampleb")}</p>
            {isPublicDemo(db) && <p className="soft">{t("signin.shared")}</p>}
            <form action={signInSample}>
              <input type="hidden" name="d" value={kind ?? ""} />
              <ul className="choices">{samples.map((p) => <li key={p.id}><button name="id" value={p.id}>{p.name}</button></li>)}</ul>
            </form>
          </section>
        )}
        <SignInForm kind={kind ?? ""} />
      </div>
    </div>
  );
}
