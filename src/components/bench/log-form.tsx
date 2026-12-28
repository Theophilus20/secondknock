"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { Closed, Opened } from "@/components/device";
import { Steps } from "@/components/fix-text";
import { useWords } from "@/components/i18n";
import { PhotoPicker, type Taken } from "@/components/photo";
import type { BenchReply, FixView } from "@/lib/agents/bench";
import { partOf } from "@/lib/devices";
import { formatDate } from "@/lib/i18n";
import { textIn } from "@/lib/language";
import { addPhoto, saveRepair, type LogResult } from "@/app/actions";
import { Stop } from "./stop";

interface Props {
  reply: Extract<BenchReply, { kind: "advice" }>;
  fix: FixView | null;
  fault: string;
  model: string;
  /** Off for sample people online, where anyone could add a picture for others to see. */
  photos: boolean;
  onNew: () => void;
}

export function LogForm({ reply, fix, fault, model, photos, onNew }: Props) {
  const { t, lang } = useWords();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState<LogResult | null>(null);
  const [photo, setPhoto] = useState<Taken | null>(null);
  const [lost, setLost] = useState(false);

  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (name: string) => String(f.get(name) ?? "");
    setBusy(true);
    setFailed(false);
    try {
      const saved = await saveRepair({
        jobId: reply.jobId, fixId: fix?.id ?? null, category: reply.category, model: get("model"),
        symptom: get("symptom"), cause: fix?.cause ?? get("cause"), steps: fix?.steps ?? get("steps"),
        parts: get("parts"), cost: get("cost"), customerName: get("customerName"), customerPhone: get("customerPhone"),
      });
      if (photo && "repairId" in saved) {
        const form = new FormData();
        form.set("photo", photo.blob);
        if (photo.x !== null && photo.y !== null) { form.set("x", String(photo.x)); form.set("y", String(photo.y)); }
        setLost(!(await addPhoto(saved.repairId, form).catch(() => false)));
      }
      setDone(saved);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const beside = (picture: ReactNode, rest: ReactNode) => <div className="pair start">{picture}{rest}</div>;
  if (done && "stop" in done) return <Stop reason={done.stop} onNew={onNew} />;
  if (done && "ref" in done) {
    return beside(<Closed category={reply.category} turns />, (
      <section className="stack" role="status">
        <h1>{t("log.done")}</h1>
        <p className="lead">{t(done.shared ? "log.doneshared" : "log.doneb", { ref: done.ref, date: formatDate(new Date(done.due), lang) })}</p>
        {!done.saved && <p className="error">{t("log.later")}</p>}
        {lost && <p className="error">{t("photo.unsaved")}</p>}
        <div className="row"><button type="button" className="btn main" onClick={onNew}>{t("bench.new")}</button><Link className="btn" href="/follow-ups">{t("nav.followups")}</Link></div>
      </section>
    ));
  }
  return beside(<Opened category={reply.category} part={fix && partOf(reply.category, fix)} />, (
    <form className="stack form" onSubmit={save}>
      <h1 tabIndex={-1}>{t("log.title")}</h1>
      {fix ? (
        <div className="stack">
          <h2 dir="auto">{textIn(fix, lang).cause} <span className="soft small">{fix.ref}</span></h2>
          <Steps text={textIn(fix, lang).steps} />
        </div>
      ) : (
        <>
          <label>{t("log.cause")}<input type="text" name="cause" required maxLength={300} dir="auto" /></label>
          <label>{t("log.steps")}<textarea name="steps" required maxLength={1500} dir="auto" /></label>
        </>
      )}
      <label>{t("log.fault")}<textarea name="symptom" className="short" defaultValue={fault} required maxLength={600} dir="auto" /></label>
      <label>{t("bench.model")}<input type="text" name="model" defaultValue={model} maxLength={80} placeholder={t("bench.modelhint")} /></label>
      <div className="two">
        <label>{t("log.parts")}<input type="text" name="parts" defaultValue={fix?.parts ?? ""} maxLength={300} dir="auto" /></label>
        <label>{t("log.cost")}<input type="text" name="cost" inputMode="decimal" maxLength={12} /></label>
      </div>
      {photos && <PhotoPicker onChange={setPhoto} />}
      <fieldset>
        <legend>{t("log.customer")}</legend>
        <p className="hint">{t("log.customerb")}</p>
        <div className="two">
          <label>{t("log.name")}<input type="text" name="customerName" maxLength={80} autoComplete="off" dir="auto" /></label>
          <label>{t("log.phone")}<input type="tel" name="customerPhone" maxLength={30} autoComplete="off" /></label>
        </div>
      </fieldset>
      {done && "problem" in done && <p className="error" role="alert">{t(done.problem)}</p>}
      {failed && <p className="error" role="alert">{t("bench.error")}</p>}
      <div><button className="btn main" disabled={busy}>{t(busy ? "log.saving" : "log.save")}</button></div>
    </form>
  ));
}
