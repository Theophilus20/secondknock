"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { signOut } from "@/app/actions";
import { LANG_NAMES, type Key } from "@/lib/i18n";
import { useWords } from "./i18n";
import { Logo } from "./logo";
import { KEEP, READ, WORK, type Page } from "./pages";


interface Props {
  me: string | null;
  /** Follow-ups to ask about today, and fixes waiting for this person's approval. */
  due: number;
  waiting: number;
}

function Links({ pages, due, waiting }: { pages: Page[]; due: number; waiting: number }) {
  const { t } = useWords();
  const path = usePathname();
  const count: Record<string, number> = { "/follow-ups": due, "/approvals": waiting };
  return pages.map(([href, name]) => {
    const n = count[href] ?? 0;
    return <Link key={href} href={href} aria-current={(href === "/" ? path === "/" : path.startsWith(href)) ? "page" : undefined}>{t(name)}{n > 0 && <b>{n}</b>}</Link>;
  });
}

/** Every link in a row when there is room for it, and behind one button when there isn't. */
export function Header({ me, due, waiting }: Props) {
  const { t } = useWords();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("keydown", close);
    return () => removeEventListener("keydown", close);
  }, [open]);
  const signIn = <Link href="/sign-in" className="btn small main">{t("nav.signin")}</Link>;
  return (
    <header className="top">
      <Link href="/" className="mark"><Logo />Secondknock</Link>
      <nav className="links" aria-label={t("nav.menu")}>
        {me && <Links pages={WORK} due={due} waiting={waiting} />}
        <Links pages={READ} due={0} waiting={0} />
      </nav>
      <div className="tools">
        <div className="set"><LangPicker /><ThemeButton /></div>
        <div className="account">{me ? <Link href="/settings" className="btn round" aria-label={`${me}. ${t("nav.settings")}`} title={`${me}. ${t("nav.settings")}`}><svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="12" cy="8" r="4.4" /><path d="M3.5 21a8.5 8.5 0 0 1 17 0z" /></svg></Link> : signIn}</div>
        <button type="button" className="burger" aria-expanded={open} aria-controls="menu" aria-label={t("nav.menu")} onClick={() => setOpen(!open)}>
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d={open ? "M6 6l12 12M18 6L6 18" : "M4 8h16M4 16h16"} /></svg>
        </button>
      </div>
      {open && (
        <div className="menu" id="menu">
          {me && <p className="soft">{me}</p>}
          <nav aria-label={t("nav.menu")}>
            {me && <Links pages={WORK} due={due} waiting={waiting} />}
            <Links pages={READ} due={0} waiting={0} />
            {me && <Links pages={KEEP} due={0} waiting={0} />}
          </nav>
          <div className="row">{me ? <form action={signOut}><button className="btn small">{t("nav.signout")}</button></form> : signIn}<div className="set"><LangPicker /><ThemeButton /></div></div>
        </div>
      )}
    </header>
  );
}

/** On a phone the four working pages stay within reach of a thumb. */
export function Tabs({ due, waiting }: Omit<Props, "me">) {
  const { t } = useWords();
  return <nav className="tabs" aria-label={t("nav.menu")}><Links pages={WORK} due={due} waiting={waiting} /></nav>;
}

const remember = (name: string, value: string) => {
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`;
};

function LangPicker() {
  const { t, lang } = useWords();
  const router = useRouter();
  return (
    <select className="plain" value={lang} aria-label={t("nav.language")} onChange={(e) => { remember("sk_lang", e.target.value); router.refresh(); }}>
      {Object.entries(LANG_NAMES).map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
    </select>
  );
}

function ThemeButton() {
  const { t } = useWords();
  const flip = () => {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    remember("sk_theme", root.dataset.theme);
  };
  return (
    <button type="button" className="plain" onClick={flip} aria-label={t("nav.theme")} title={t("nav.theme")}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3a9 9 0 1 0 0 18zm0-1.6a10.6 10.6 0 1 1 0 21.2 10.6 10.6 0 0 1 0-21.2z" /></svg>
    </button>
  );
}
