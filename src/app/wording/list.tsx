"use client";

import { useDeferredValue, useState, type FormEvent } from "react";
import { useWords } from "@/components/i18n";
import { fold } from "@/lib/fold";
import type { Key } from "@/lib/i18n";
import type { Suggestion } from "@/lib/wording";
import { decideWording, suggestWording } from "../actions";

interface Row {
  key: Key;
  english: string;
  now: string;
}

function useSend() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Key | null>(null);
  const send = async (go: () => Promise<Key | null>) => {
    setBusy(true);
    const problem = await go().catch((): Key => "bench.error");
    setError(problem);
    setBusy(false);
    return !problem;
  };
  return { busy, error, send };
}

export function Open({ suggestion: s, english, now, guest }: { suggestion: Suggestion; english: string; now: string; guest: boolean }) {
  const { t } = useWords();
  const { busy, error, send } = useSend();
  return (
    <li className="stack tight">
      <p className="soft" lang="en" dir="ltr">{english}</p>
      <p dir="auto"><s>{now}</s></p>
      <p dir="auto"><strong>{s.body}</strong></p>
      <p className="soft small">{s.mine ? t("word.yours") : t("word.by", { name: s.by })}</p>
      {!guest && (
        <div className="row">
          {!s.mine && <button type="button" className="btn small main" disabled={busy} onClick={() => void send(() => decideWording(s.id, true))}>{t("word.agree")}</button>}
          <button type="button" className="btn small" disabled={busy} onClick={() => void send(() => decideWording(s.id, false))}>{t("word.drop")}</button>
        </div>
      )}
      {error && <p className="error" role="alert">{t(error)}</p>}
    </li>
  );
}

function Line({ row, guest }: { row: Row; guest: boolean }) {
  const { t } = useWords();
  const { busy, error, send } = useSend();
  const [open, setOpen] = useState(false);
  const blanks = [...new Set(row.english.match(/\{\w+\}/g) ?? [])].join(" ");
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const body = String(new FormData(e.currentTarget).get("body") ?? "");
    if (await send(() => suggestWording(row.key, body))) setOpen(false);
  };
  return (
    <li>
      <div><p className="soft" lang="en" dir="ltr">{row.english}</p><p dir="auto">{row.now}</p></div>
      <div>
        {!guest && !open && <button type="button" className="link" onClick={() => setOpen(true)} aria-label={`${t("word.edit")}: ${row.now}`}>{t("word.edit")}</button>}
        {open && (
          <form className="stack tight form" onSubmit={save}>
            <textarea name="body" className="short" defaultValue={row.now} aria-label={t("word.better")} maxLength={1500} required autoFocus dir="auto" />
            {blanks && <p className="hint">{t("word.keep", { blanks })}</p>}
            <div className="row"><button className="btn small main" disabled={busy}>{t("word.send")}</button></div>
            {error && <p className="error" role="alert">{t(error)}</p>}
          </form>
        )}
      </div>
    </li>
  );
}

const FIRST = 40;

export function WordList({ safety, rest, guest }: { safety: Row[]; rest: Row[]; guest: boolean }) {
  const { t } = useWords();
  const [find, setFind] = useState("");
  const [all, setAll] = useState(false);
  const want = fold(useDeferredValue(find).trim());
  const fits = (r: Row) => !want || fold(`${r.english} ${r.now}`).includes(want);
  const found = rest.filter(fits);
  const shown = all || want ? found : found.slice(0, FIRST);
  return (
    <>
      <label className="search">{t("word.find")}<input type="text" value={find} onChange={(e) => setFind(e.target.value)} dir="auto" /></label>
      {safety.some(fits) && <section><h2>{t("word.safety")}</h2><ul className="rows">{safety.filter(fits).map((r) => <Line key={r.key} row={r} guest={guest} />)}</ul></section>}
      {shown.length > 0 && <section><h2>{t("word.rest")}</h2><ul className="rows">{shown.map((r) => <Line key={r.key} row={r} guest={guest} />)}</ul></section>}
      {shown.length < found.length && <div><button type="button" className="btn" onClick={() => setAll(true)}>{t("word.all", { n: found.length })}</button></div>}
    </>
  );
}
