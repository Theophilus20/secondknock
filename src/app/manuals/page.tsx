import type { Metadata } from "next";
import { listManuals } from "@/lib/manuals";
import { isGuest, requireViewer, words } from "@/lib/server";
import { sheets } from "@/lib/sheets";
import { dropManual } from "../actions";
import { ManualForm } from "./form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await words()).t("nav.manuals") };
}

export default async function Manuals() {
  const { db, me } = await requireViewer();
  const { t } = await words();
  const added = await listManuals(db);
  return (
    <div className="view">
      <div className="head"><h1>{t("nav.manuals")}</h1><p>{t("man.lead")}</p></div>
      <div className="halves">
        <div className="stack-l">
          <section>
            <h2>{t("man.makers")}</h2>
            {added.length === 0 ? <p>{t("man.none")}</p> : (
              <ul className="lines">
                {added.map((m) => (
                  <li key={m.id} className="stack tight">
                    <h3 dir="auto">{m.url ? <a href={m.url} target="_blank" rel="noreferrer">{m.title}</a> : m.title}</h3>
                    <p className="soft">{m.maker}, {t(`cat.${m.category}`)}. {t("man.pages", { n: m.pages })}. {t("man.by", { name: m.addedBy })}.</p>
                    {m.addedById === me.id && <form action={dropManual}><button className="link" name="id" value={m.id}>{t("man.remove")}</button></form>}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2>{t("man.ours")}</h2>
            <p>{t("man.oursb")}</p>
            <ul className="lines">
              {sheets().map((g) => (
                <li key={g.title}><h3 dir="auto">{g.title}</h3>{g.links.length > 0 && <ul>{g.links.map(([name, url]) => <li key={url}><a href={url} target="_blank" rel="noreferrer" dir="auto">{name}</a></li>)}</ul>}</li>
              ))}
            </ul>
          </section>
        </div>
        <section className="stack">
          <h2>{t("man.add")}</h2>
          {isGuest(db, me) ? <p className="note">{t("guest")}</p> : <ManualForm />}
        </section>
      </div>
    </div>
  );
}
