"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useWords } from "@/components/i18n";
import { KINDS } from "@/lib/devices";
import { saveManual } from "../actions";
import { NoWords, readManual, TooLong } from "./read";

const MOST = { pages: 400, letters: 900_000 };

export function ManualForm() {
  const { t } = useWords();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pages, setPages] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [state, setState] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPages([]);
    setError("");
    setBusy(true);
    try {
      const read = await readManual(file, MOST, (n, total) => setState(t("man.reading", { n, total })));
      setPages(read);
      setState(`${file.name}. ${t("man.pages", { n: read.length })}`);
      if (!title) setTitle(file.name.replace(/\.\w+$/, "").replace(/[_-]+/g, " "));
    } catch (err) {
      setState("");
      setError(err instanceof NoWords ? t("man.notext") : err instanceof TooLong ? t("man.toobig", { n: MOST.pages }) : t("man.badfile"));
    } finally {
      setBusy(false);
    }
  };
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const get = (name: string) => String(f.get(name) ?? "");
    setBusy(true);
    setError("");
    const problem = await saveManual({ title, maker: get("maker"), category: get("category"), url: get("url"), pages, allowed: f.has("allowed") }).catch(() => "bench.error" as const);
    setBusy(false);
    if (problem) return setError(t(problem));
    form.reset();
    setPages([]);
    setTitle("");
    setState("");
    router.refresh();
  };
  return (
    <form className="stack form" onSubmit={save}>
      <div className="stack tight">
        <input ref={input} type="file" accept=".pdf,.txt,.md,application/pdf,text/plain" hidden onChange={(e) => void choose(e)} />
        <h3>{t("man.file")}</h3>
        <div><button type="button" className="btn small" disabled={busy} onClick={() => input.current?.click()}>{t("man.choose")}</button></div>
        <p className="hint">{t("man.fileb")}</p>
        {state && <p role="status" dir="auto">{state}</p>}
      </div>
      <label>{t("man.name")}<input type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} dir="auto" /></label>
      <label>{t("man.maker")}<input type="text" name="maker" maxLength={40} dir="auto" /><span className="hint">{t("man.makerb")}</span></label>
      <label>{t("man.kind")}<select name="category">{KINDS.map((k) => <option key={k} value={k}>{t(`cat.${k}`)}</option>)}</select></label>
      <label>{t("man.url")}<input type="url" name="url" maxLength={400} placeholder="https://" dir="ltr" /></label>
      <label className="check"><input type="checkbox" name="allowed" />{t("man.rights")}</label>
      {error && <p className="error" role="alert">{error}</p>}
      <div><button className="btn main" disabled={busy}>{t(busy && pages.length > 0 ? "man.saving" : "man.save")}</button></div>
    </form>
  );
}
