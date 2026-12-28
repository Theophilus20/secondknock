"use client";

import { useEffect, useRef, useState } from "react";
import { useWords } from "@/components/i18n";

interface Recogniser {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type Maker = new () => Recogniser;
const maker = () => {
  const w = window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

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

/** Type it or say it. The microphone is hidden where the browser can't turn speech into text. */
export function Say({ value, onChange, onSend, label, send, busy, tall = false, focus = false }: Props) {
  const { t, lang } = useWords();
  const [able, setAble] = useState(false);
  const [on, setOn] = useState(false);
  const live = useRef<Recogniser | null>(null);
  const latest = useRef(value);
  latest.current = value;

  useEffect(() => {
    setAble(Boolean(maker()));
    return () => live.current?.stop();
  }, []);

  const listen = () => {
    if (on) return live.current?.stop();
    const r = new (maker()!)();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i]!.isFinal) onChange([latest.current.trim(), e.results[i]![0].transcript.trim()].filter(Boolean).join(" "));
      }
    };
    r.onend = () => setOn(false);
    live.current = r;
    r.start();
    setOn(true);
  };
  const field = { value, "aria-label": label, placeholder: label, maxLength: 1500, required: true, autoFocus: focus, autoComplete: "off", dir: "auto" as const };
  return (
    <form className="say" onSubmit={(e) => { e.preventDefault(); live.current?.stop(); if (value.trim()) onSend(); }}>
      <div className={tall ? "field tall" : "field"}>
        {tall ? <textarea {...field} onChange={(e) => onChange(e.target.value)} /> : <input type="text" {...field} onChange={(e) => onChange(e.target.value)} />}
        {able && (
          <button type="button" className="mic" aria-pressed={on} aria-label={t(on ? "bench.listening" : "bench.speak")} title={t(on ? "bench.listening" : "bench.speak")} onClick={listen}>
            {on
              ? <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /></svg>
              : <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>}
          </button>
        )}
        {(tall || value.trim() !== "") && <button className="btn main" disabled={busy}>{busy ? t("bench.finding") : send}</button>}
      </div>
      <p className="hint">{t("bench.faulthint")}{able ? ` ${t("bench.speechnote")}` : ""}</p>
    </form>
  );
}
