"use client";

import { useState, type ReactNode } from "react";
import type { FixText } from "@/lib/fixes";
import { langName, type Lang } from "@/lib/i18n";
import { sameFigures, type Readable } from "@/lib/language";
import { deviceOf, Origin, Parts, Steps } from "./fix-text";
import { useWords } from "./i18n";
import type { FixView } from "@/lib/agents/bench";

/** The browser's own translator. It runs on the device, so nothing is sent anywhere. */
interface BrowserTranslator {
  availability(pair: { sourceLanguage: Lang; targetLanguage: Lang }): Promise<"available" | "downloadable" | "downloading" | "unavailable">;
  create(pair: { sourceLanguage: Lang; targetLanguage: Lang }): Promise<{ translate(text: string): Promise<string>; destroy?(): void }>;
}
const browser = () => (globalThis as { Translator?: BrowserTranslator }).Translator;

type State = "idle" | "working" | "done" | "google" | "numbers";

/**
 * Text in the reader's language. A translation we already have shows by itself, and anything else
 * waits for a tap. `bar` says where the words came from and leads back to the original.
 */
export function useTranslated<T extends Record<string, string>>(original: T, from: Lang, known?: T): { text: T; bar: ReactNode } {
  const { t, lang } = useWords();
  const [state, setState] = useState<State>("idle");
  const [made, setMade] = useState<T | null>(null);
  const [asLogged, setAsLogged] = useState(false);
  if (from === lang) return { text: original, bar: null };

  const translate = async () => {
    setAsLogged(false);
    if (made) return;
    const pair = { sourceLanguage: from, targetLanguage: lang };
    const by = browser();
    const able = await by?.availability(pair).catch(() => "unavailable");
    if (!by || !able || able === "unavailable") return setState("google");
    setState("working");
    try {
      const tool = await by.create(pair);
      const out = { ...original } as Record<string, string>;
      for (const [name, words] of Object.entries(original)) if (words) out[name] = await tool.translate(words);
      tool.destroy?.();
      if (!sameFigures(Object.values(original).join(" "), Object.values(out).join(" "))) return setState("numbers");
      setMade(out as T);
      setState("done");
    } catch {
      setState("google");
    }
  };

  const ready = known ?? made;
  const names = { lang: langName(from, lang) };
  const button = (label: string, go: () => void) => <button type="button" className="link" onClick={go}>{label}</button>;
  const show = t("tr.show", { lang: langName(lang, lang) });
  const google = `https://translate.google.com/?${new URLSearchParams({ sl: from, tl: lang, op: "translate", text: Object.values(original).filter(Boolean).join("\n\n") })}`;
  return {
    text: ready && !asLogged ? ready : original,
    bar: (
      <p className="soft small noprint" aria-live="polite">
        {ready && !asLogged ? <>{t(known ? "tr.done" : "tr.machine", names)} {button(t("tr.original"), () => setAsLogged(true))}</>
          : ready || state === "idle" ? button(show, () => void translate())
          : state === "working" ? t("tr.working")
          : state === "numbers" ? t("tr.numbers")
          : <>{t("tr.googleb")} <a href={google} target="_blank" rel="noreferrer">{t("tr.google")}</a></>}
      </p>
    ),
  };
}

const NONE: FixText = { symptom: "", cause: "", steps: "", parts: "" };
export function useFixText(fix: Readable | null) {
  const { lang } = useWords();
  const { symptom, cause, steps, parts } = fix ?? NONE;
  return useTranslated<FixText & Record<string, string>>({ symptom, cause, steps, parts }, fix?.lang ?? lang, fix?.translations[lang] as (FixText & Record<string, string>) | undefined);
}

/** The body of a fix on the list and on its card. */
export function FixBody({ fix, before, children }: { fix: FixView; before?: "card"; children?: ReactNode }) {
  const { t } = useWords();
  const { text, bar } = useFixText(fix);
  return (
    <>
      {before === "card" && <><p className="soft about" dir="auto">{deviceOf(fix.device, t)}: {text.symptom}</p><h1 dir="auto">{text.cause}</h1></>}
      {children}
      <Steps text={text.steps} />
      <Parts fix={{ parts: text.parts, cost: fix.cost }} t={t} />
      {bar}
      <Origin fix={fix} t={t} />
    </>
  );
}
