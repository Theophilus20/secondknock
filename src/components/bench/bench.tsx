"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Closed, wasDragged } from "@/components/device";
import { useWords } from "@/components/i18n";
import type { BenchReply, FixView } from "@/lib/agents/bench";
import { KINDS, SYMPTOMS } from "@/lib/devices";
import { isKey } from "@/lib/i18n";
import { isCategory, type Category } from "@/lib/safety";
import type { Tally } from "@/lib/tallies";
import { askBench } from "@/app/actions";
import { Advice } from "./advice";
import { LogForm } from "./log-form";
import { Say } from "./speech";
import { Stop } from "./stop";

/** Holds what a visitor typed while they sign in. It stays in their browser and is read once. */
const KEPT = "secondknock-said";

/**
 * What came in, what it does, the answer, the log. Each step is a history entry, so the phone's
 * back button goes back one step. What was typed never goes in the address.
 */
export function Bench({ signedIn, photos, tally }: { signedIn: boolean; photos: boolean; tally: Record<Category, Tally> }) {
  const { t } = useWords();
  const router = useRouter();
  const params = useSearchParams();
  const asked = params.get("d");
  const kind = isCategory(asked) ? asked : null;
  const step = params.get("s");
  const [model, setModel] = useState("");
  const [fault, setFault] = useState("");
  const [answer, setAnswer] = useState("");
  const [own, setOwn] = useState(false);
  const [reply, setReply] = useState<BenchReply | null>(null);
  const [using, setUsing] = useState<FixView | "other" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const page = useRef<HTMLDivElement>(null);

  const view = reply && step === "log" && using ? "log" : reply && step ? "reply" : kind ? "symptoms" : "devices";
  const shown = useRef("");
  const now = `${view} ${kind} ${reply?.kind} ${reply?.kind === "question" ? reply.asked : ""}`;
  useEffect(() => {
    if (shown.current && shown.current !== now) {
      window.scrollTo(0, 0);
      page.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
    }
    shown.current = now;
  }, [now]);

  const go = (d: string | null, s: string | null, replace = false) => {
    const q = new URLSearchParams();
    if (d) q.set("d", d);
    if (s) q.set("s", s);
    const to = q.size ? `/?${q}` : "/";
    if (to !== window.location.pathname + window.location.search) window.history[replace ? "replaceState" : "pushState"](null, "", to);
  };

  const ask = async (said: string, d: Category | null, jobId: string | null, tapped = "own") => {
    setBusy(tapped);
    setFailed(false);
    try {
      const got = await askBench({ jobId, said, category: d ?? "", model });
      setReply(got);
      setAnswer("");
      setUsing(null);
      // Answering a question stays on the same step, so Back never lands on a question already answered.
      go(got.kind === "advice" ? got.category : d, "fix", step === "fix");
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  };

  const again = () => { setReply(null); setUsing(null); setFault(""); setAnswer(""); setModel(""); setOwn(false); go(null, null); router.refresh(); };
  const say = () => {
    if (signedIn) return void ask(fault, kind, null);
    sessionStorage.setItem(KEPT, fault);
    router.push("/sign-in");
  };
  useEffect(() => {
    if (!signedIn) return;
    const kept = sessionStorage.getItem(KEPT);
    sessionStorage.removeItem(KEPT);
    if (kept) { setFault(kept); void ask(kept, null, null); }
    // Only on arrival from signing in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pick = (k: Category) => {
    if (!signedIn) return router.push(`/sign-in?d=${k}`);
    setOwn(false); setFault(""); setModel(""); go(k, null);
  };
  const error = failed && <p className="error" role="alert">{t("bench.error")}</p>;
  const shelf = (onPick: (k: Category) => void) => (
    <ul className="shelf">
      {KINDS.map((k) => (
        <li key={k}>
          <button type="button" disabled={busy !== null} onClick={(e) => { if (!wasDragged(e.currentTarget)) onPick(k); }}>
            <Closed category={k} turns />
            <strong>{t(`cat.${k}`)}</strong>
            <span>{tally[k].fixes > 0 ? t("home.count", { n: tally[k].fixes }) : t("home.empty")}</span>
          </button>
        </li>
      ))}
    </ul>
  );

  if (view === "devices") {
    return (
      <div className="view came-in" ref={page}>
        <div className="head"><h1 tabIndex={-1}>{t("home.ask")}</h1><p>{t("home.askb")}</p></div>
        {shelf(pick)}
        <div className="stack">{error}<Say value={fault} onChange={setFault} onSend={say} label={t("home.say")} send={t("bench.find")} busy={busy !== null} /></div>
      </div>
    );
  }

  if (view === "symptoms" && kind) {
    const models = `models-${kind}`;
    return (
      <div className="view pair does" ref={page}>
        <Closed category={kind} turns />
        <div className="title">
          <p>{t(`cat.${kind}`)}. <button type="button" className="link" onClick={() => go(null, null)}>{t("sym.change")}</button></p>
          <h1 tabIndex={-1}>{t("sym.title")}</h1>
        </div>
        <div className="rest">
          <label className="inline">{t("bench.model")}
            <input type="text" list={models} value={model} onChange={(e) => setModel(e.target.value)} maxLength={80} autoComplete="off" placeholder={t("bench.modelhint")} />
          </label>
          <datalist id={models}>{tally[kind].models.map((m) => <option key={m} value={m} />)}</datalist>
          <ul className="choices">
            {SYMPTOMS[kind].map((s) => (
              <li key={s.key}>
                <button type="button" disabled={busy !== null} onClick={() => { setFault(t(s.key)); void ask(s.query, kind, null, s.key); }}>
                  {t(s.key)}
                  <span>{busy === s.key ? t("bench.finding") : tally[kind].checks[s.key] ? t("sym.checks", { n: tally[kind].checks[s.key]! }) : ""}</span>
                </button>
              </li>
            ))}
            <li><button type="button" aria-expanded={own} disabled={busy !== null} onClick={() => { setOwn(!own); setFault(""); }}>{t("sym.other")}</button></li>
            {/* Answered here and now. A warning must not wait for a connection. */}
            <li><button type="button" className="danger" onClick={() => { setReply({ kind: "stop", jobId: null, reason: "battery_danger" }); go(kind, "fix"); }}>{t("sym.danger")}</button></li>
          </ul>
          {own && <Say tall focus value={fault} onChange={setFault} onSend={() => void ask(fault, kind, null)} label={t("bench.fault")} send={t("bench.find")} busy={busy !== null} />}
          {error}
        </div>
      </div>
    );
  }

  if (view === "log" && reply?.kind === "advice") {
    return <div className="view" ref={page}><LogForm reply={reply} fix={using === "other" ? null : using} fault={fault} model={model} photos={photos} onNew={again} /></div>;
  }

  return (
    <div className="view" ref={page}>
      {reply?.kind === "stop" && <Stop reason={reply.reason} onNew={again} />}
      {reply?.kind === "question" && (reply.question === "q.category" ? (
        <div className="came-in">
          <div className="head"><h1 tabIndex={-1}>{t("q.category")}</h1></div>
          {shelf((k) => void ask(t(`cat.${k}`), k, reply.jobId))}
          {error}
        </div>
      ) : (
        <div className="pair">
          {kind ? <Closed category={kind} turns /> : <span />}
          <div className="stack">
            <p className="soft">{t("bench.question", { n: reply.asked })}</p>
            <h1 tabIndex={-1}>{isKey(reply.question) ? t(reply.question) : reply.question}</h1>
            <Say tall value={answer} onChange={setAnswer} onSend={() => void ask(answer, kind, reply.jobId)} label={t("bench.answer")} send={t("bench.send")} busy={busy !== null} />
            {error}
          </div>
        </div>
      ))}
      {reply?.kind === "advice" && <Advice reply={reply} fault={fault} onChange={() => window.history.back()} onUse={(f) => { setUsing(f); go(reply.category, "log"); }} onNew={again} />}
    </div>
  );
}
