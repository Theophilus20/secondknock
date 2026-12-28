"use client";

import { Opened } from "@/components/device";
import { Origin, Parts, Steps } from "@/components/fix-text";
import { useWords } from "@/components/i18n";
import { Record } from "@/components/record";
import type { BenchReply, FixView, Trace } from "@/lib/agents/bench";
import { partOf, warnFrom } from "@/lib/devices";
import { recordText } from "@/lib/record";

type AdviceReply = Extract<BenchReply, { kind: "advice" }>;
interface Props {
  reply: AdviceReply;
  fault: string;
  onUse: (fix: FixView | "other") => void;
  onChange: () => void;
  onNew: () => void;
}

/** The warnings sit under the picture and before the fix, so they are read first on a phone too. */
export function Advice({ reply, fault, onUse, onChange, onNew }: Props) {
  const { t } = useWords();
  const { lead, trace, category } = reply;
  const failed = trace.error !== null;
  const [first, ...more] = !failed && (lead === "shared" || lead === "own") ? reply.fixes : [];
  const notes = failed ? [] : lead === "manual" ? reply.manuals : lead === "conversation" ? reply.conversations : [];
  const part = first ? partOf(category, first) : null;
  return (
    <>
      <div className="answer">
        <div>
          <Opened category={category} part={part} warn />
          <section className="warnings" style={warnFrom(category)} aria-label={t("advice.first")}>
            {reply.warnings.map((w) => <p key={w}>{t(w)}</p>)}
          </section>
        </div>
        <section className="fix">
          <p className="soft about"><span dir="auto">{t(`cat.${category}`)}: {fault.replace(/[.\s]+$/, "")}.</span> <button type="button" className="link" onClick={onChange}>{t("sym.change")}</button></p>
          <h1 tabIndex={-1} dir={first ? "auto" : undefined}>{first ? first.cause : t(failed ? "advice.failed" : `advice.${lead}`)}</h1>
          {first && <Record record={first.record} t={t} />}
          {failed && <p>{t("advice.failedb")}</p>}
          {!failed && !first && (lead === "manual" || lead === "conversation" || lead === "none") && <p>{t(`advice.${lead}b`)}</p>}
          {reply.note && <p dir="auto">{reply.note}</p>}
          {first && <><Steps text={first.steps} /><Parts fix={first} t={t} /></>}
          {notes.map((n, i) => {
            const [title, ...body] = n.split("\n");
            return <div key={i} className="note" dir="auto">{body.length > 0 ? <><strong>{title}</strong><p>{body.join("\n")}</p></> : <p>{title}</p>}</div>;
          })}
          <div className="row">
            {first && <button type="button" className="btn main" onClick={() => onUse(first)}>{t("advice.use")}</button>}
            <button type="button" className={first ? "btn" : "btn main"} onClick={() => onUse("other")}>{t(first ? "advice.other" : "advice.log")}</button>
          </div>
          {first && <Origin fix={first} t={t} source={t(`advice.${lead}`)} />}
          {reply.avoid.length > 0 && (
            <section className="avoid">
              <h2>{t("advice.avoid")}</h2>
              <ul>{reply.avoid.map((f) => <li key={f.id}><strong dir="auto">{f.steps}</strong><span className="soft">{recordText(f.record, t)}. <span className="ref">{f.ref}</span></span></li>)}</ul>
            </section>
          )}
        </section>
      </div>
      {more.length > 0 && (
        <section className="more">
          <h2>{t("advice.alsofits")}</h2>
          <ul className="rows">
            {more.map((f) => (
              <li key={f.id}>
                <div><h3 dir="auto">{f.cause}</h3><Steps text={f.steps} /><Origin fix={f} t={t} /></div>
                <div><Record record={f.record} t={t} /><button type="button" className="btn" onClick={() => onUse(f)}>{t("advice.use")}</button></div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Why trace={trace} />
      <div><button type="button" className="btn" onClick={onNew}>{t("bench.new")}</button></div>
    </>
  );
}

/** The reasons a technician most needs to see come first. */
const REASONS = ["failed", "retired", "someone_elses_unproven", "weak_match", "no_record", "other_device"] as const;

function Why({ trace }: { trace: Trace }) {
  const { t } = useWords();
  const pc = (n: number) => Math.round(n * 100);
  return (
    <details className="why">
      <summary>{t("advice.why")}</summary>
      <div className="columns">
        <div>
          <h3>{t("trace.query")}</h3><p dir="auto">{trace.query}</p>
          <h3>{t("trace.sources")}</h3>
          <ul>
            {(["memory", "knowledge", "conversation"] as const).map((s) => (
              <li key={s} className={trace.status[s] === "failed" ? "bad" : undefined}>{t(`trace.${s}`)}: {t(trace.status[s] === "failed" ? "trace.down" : "trace.ok")}</li>
            ))}
          </ul>
        </div>
        <div>
          <h3>{t("trace.compared")}</h3>
          {trace.considered.length === 0 ? <p>{t("trace.nothing")}</p> : (
            <ul className="lines">
              {trace.considered.map((c) => (
                <li key={c.ref}><strong>{c.ref}</strong> {t(`state.${c.state}`)}. {recordText(c.record, t)}. {t("trace.floor", { n: pc(c.floor) })}. {t("trace.match", { n: pc(c.relevance) })}.</li>
              ))}
            </ul>
          )}
          <p className="hint">{t("trace.rule")}</p>
        </div>
        <div>
          <h3>{t("trace.rejected")}</h3>
          {trace.rejected.length === 0 ? <p>{t("trace.nothing")}</p> : (
            <ul className="lines">
              {REASONS.map((reason) => {
                const all = trace.rejected.filter((r) => r.reason === reason);
                const shown = all.filter((r) => r.text || r.ref);
                const title = `${t(`reject.${reason}`)}: ${all.length}`;
                if (all.length === 0) return null;
                if (shown.length === 0) return <li key={reason}>{title}</li>;
                return (
                  <li key={reason}>
                    <details>
                      <summary>{title}</summary>
                      <ul>{shown.map((r, i) => <li key={i} className="soft small" dir="auto">{r.ref && <strong>{r.ref} </strong>}{r.text.replace(/^\[SK-\w+\]\s*/, "")}</li>)}</ul>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </details>
  );
}
