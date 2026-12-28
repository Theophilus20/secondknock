"use client";

import { useEffect, useRef, useState } from "react";
import { useWords } from "@/components/i18n";
import type { Key, Lang } from "@/lib/i18n";

interface Recogniser {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally?: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type Pack = { langs: string[]; processLocally: true };
interface Maker {
  new (): Recogniser;
  /** Newer browsers can say whether they do it on the device, and fetch what they need for it. */
  available?(p: Pack): Promise<"available" | "downloadable" | "downloading" | "unavailable">;
  install?(p: Pack): Promise<boolean>;
}
const maker = () => {
  const w = window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
const REGION: Record<Lang, string> = { en: "en-US", es: "es-ES", fr: "fr-FR", pt: "pt-BR", sw: "sw-KE", ar: "ar-SA", hi: "hi-IN" };

/** Where the voice goes. Sending it away is only ever the visitor's choice, kept in their browser. */
type Way = "device" | "maker";
const AGREED = "secondknock-voice";

interface Props {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  label: string;
  send: string;
  busy: boolean;
  /** One line at the foot of the first screen, or a taller box where more is expected. */
  tall?: boolean;
  focus?: boolean;
}

/** Type it or say it. The first time, it says where the voice would go and asks. */
export function Say({ value, onChange, onSend, label, send, busy, tall = false, focus = false }: Props) {
  const { t, lang } = useWords();
  const [able, setAble] = useState(false);
  const [on, setOn] = useState<Way | null>(null);
  /** The question on screen: can this device do it after a download, or only the maker? */
  const [asking, setAsking] = useState<"pack" | "maker" | "getting" | null>(null);
  const [trouble, setTrouble] = useState<Key | null>(null);
  const live = useRef<Recogniser | null>(null);
  const latest = useRef(value);
  latest.current = value;
  const pack: Pack = { langs: [REGION[lang]], processLocally: true };

  useEffect(() => {
    setAble(Boolean(maker()));
    return () => live.current?.stop();
  }, []);

  const listen = (way: Way) => {
    const r = new (maker()!)();
    r.lang = REGION[lang];
    r.continuous = true;
    r.interimResults = false;
    if (way === "device") r.processLocally = true;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i]!.isFinal) onChange([latest.current.trim(), e.results[i]![0].transcript.trim()].filter(Boolean).join(" "));
      }
    };
    r.onerror = ({ error }) => {
      if (error === "aborted" || error === "no-speech") return;
      setTrouble(error === "not-allowed" || error === "service-not-allowed" ? "voice.blocked" : "voice.failed");
    };
    r.onend = () => setOn(null);
    live.current = r;
    setAsking(null);
    setTrouble(null);
    try {
      r.start();
      setOn(way);
    } catch {
      setTrouble("voice.failed");
    }
  };

  const press = async () => {
    if (on) return live.current?.stop();
    if (asking) return setAsking(null);
    const here = await maker()!.available?.(pack).catch(() => "unavailable" as const);
    if (here === "available") return listen("device");
    if (localStorage.getItem(AGREED) === "maker") return listen("maker");
    setAsking(here === "downloadable" || here === "downloading" ? "pack" : "maker");
  };
  const fetchPack = async () => {
    setAsking("getting");
    if (await maker()!.install?.(pack).catch(() => false)) return listen("device");
    setTrouble("voice.failed");
    setAsking("maker");
  };
  const agree = () => { localStorage.setItem(AGREED, "maker"); listen("maker"); };
  const change = () => { live.current?.stop(); localStorage.removeItem(AGREED); setAsking("maker"); };

  const field = { value, "aria-label": label, placeholder: label, maxLength: 1500, required: true, autoFocus: focus, autoComplete: "off", dir: "auto" as const };
  return (
    <form className="say" onSubmit={(e) => { e.preventDefault(); live.current?.stop(); if (value.trim()) onSend(); }}>
      <div className={tall ? "field tall" : "field"}>
        {tall ? <textarea {...field} onChange={(e) => onChange(e.target.value)} /> : <input type="text" {...field} onChange={(e) => onChange(e.target.value)} />}
        {able && (
          <button type="button" className="mic" aria-pressed={on !== null} aria-expanded={asking !== null} aria-label={t(on ? "bench.listening" : "bench.speak")} title={t(on ? "bench.listening" : "bench.speak")} onClick={() => void press()}>
            {on
              ? <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /></svg>
              : <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>}
          </button>
        )}
        {(tall || value.trim() !== "") && <button className="btn main" disabled={busy}>{busy ? t("bench.finding") : send}</button>}
      </div>
      {asking && (
        <div className="note ask" role="group" aria-label={t("voice.title")}>
          <h2>{t("voice.title")}</h2>
          <p>{t("voice.maker")}{asking !== "maker" && ` ${t("voice.pack")}`}</p>
          <div className="row">
            {asking !== "maker" && <button type="button" className="btn small main" disabled={asking === "getting"} onClick={() => void fetchPack()}>{t(asking === "getting" ? "voice.getting" : "voice.getpack")}</button>}
            <button type="button" className="btn small" disabled={asking === "getting"} onClick={agree}>{t("voice.send")}</button>
            <button type="button" className="btn small" onClick={() => setAsking(null)}>{t("voice.cancel")}</button>
          </div>
        </div>
      )}
      {trouble && <p className="error" role="alert">{t(trouble)}</p>}
      <p className="hint" aria-live="polite">
        {on ? <>{t("bench.listening")}. {t(on === "device" ? "voice.local" : "voice.maker")}{on === "maker" && <> <button type="button" className="link" onClick={change}>{t("voice.change")}</button></>}</> : t("bench.faulthint")}
      </p>
    </form>
  );
}
