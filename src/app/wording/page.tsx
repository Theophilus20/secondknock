import type { Metadata } from "next";
import { en, langName, type Key } from "@/lib/i18n";
import { isGuest, requireViewer, words } from "@/lib/server";
import { openSuggestions } from "@/lib/wording";
import { Open, WordList } from "./list";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await words()).t("nav.wording") };
}

/** A wrong word here can get somebody hurt, so these come first. */
const SAFETY = /^(stop\.|warn\.|sym\.danger)/;

export default async function Wording() {
  const { db, me } = await requireViewer();
  const { t, lang, dict } = await words();
  const keys = Object.keys(en) as Key[];
  const rows = (some: Key[]) => some.map((key) => ({ key, english: en[key], now: dict[key] }));
  const waiting = lang === "en" ? [] : await openSuggestions(db, lang, me.id);
  const guest = isGuest(db, me);
  return (
    <div className="view">
      <div className="head"><h1>{t("word.title")}</h1><p>{lang === "en" ? t("word.english") : t("word.lead", { lang: langName(lang, lang) })}</p></div>
      {lang !== "en" && (
        <>
          {guest && <p className="note">{t("guest")}</p>}
          {waiting.length > 0 && (
            <section>
              <h2>{t("word.waiting")}</h2>
              <ul className="lines">{waiting.map((s) => <Open key={s.id} suggestion={s} english={en[s.key]} now={dict[s.key]} guest={guest} />)}</ul>
            </section>
          )}
          <WordList safety={rows(keys.filter((k) => SAFETY.test(k)))} rest={rows(keys.filter((k) => !SAFETY.test(k)))} guest={guest} />
        </>
      )}
    </div>
  );
}
