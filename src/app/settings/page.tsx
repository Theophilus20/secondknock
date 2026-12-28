import type { Metadata } from "next";
import Link from "next/link";
import { keySince } from "@/lib/accounts";
import { formatDate, langName } from "@/lib/i18n";
import { usesMeko } from "@/lib/memory";
import { requireViewer, words } from "@/lib/server";
import { disconnectKey, signOut } from "../actions";
import { KeyForm } from "./form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await words()).t("nav.settings") };
}

export default async function Settings() {
  const { db, me } = await requireViewer();
  const { t, lang } = await words();
  const since = await keySince(db, me.id);
  const why = !usesMeko() ? "set.nomeko" : me.isSample ? "guest" : null;
  return (
    <div className="view">
      <div className="head"><h1>{t("nav.settings")}</h1><p>{me.name}</p></div>
      <div className="halves">
        <section className="stack">
          <h2>{t("set.meko")}</h2>
          <p>{t("set.mekob")}</p>
          {why ? <p className="note">{t(why)}</p> : since ? (
            <form className="stack" action={disconnectKey}>
              <p className="note">{t("set.on", { date: formatDate(since, lang) })}</p>
              <p className="soft">{t("set.offb")}</p>
              <div><button className="btn">{t("set.off")}</button></div>
            </form>
          ) : (
            <>
              <ol className="steps">{(["set.how1", "set.how2", "set.how3"] as const).map((k) => <li key={k}><span>{t(k)}</span></li>)}</ol>
              <KeyForm />
            </>
          )}
        </section>
        <div className="stack-l">
          <section className="stack">
            <h2>{t("nav.manuals")}</h2>
            <p>{t("man.lead")}</p>
            <div><Link className="btn" href="/manuals">{t("nav.manuals")}</Link></div>
          </section>
          <section className="stack">
            <h2>{t("word.title")}</h2>
            <p>{lang === "en" ? t("word.english") : t("word.lead", { lang: langName(lang, lang) })}</p>
            <div><Link className="btn" href="/wording">{t("nav.wording")}</Link></div>
          </section>
          <form action={signOut}><button className="btn">{t("nav.signout")}</button></form>
        </div>
      </div>
    </div>
  );
}
