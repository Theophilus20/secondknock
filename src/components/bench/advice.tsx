"use client";

import { Opened } from "@/components/device";
import { Origin, Parts, Steps } from "@/components/fix-text";
import { useWords } from "@/components/i18n";
import { Photo } from "@/components/photo";
import { Record } from "@/components/record";
import { useFixText, useTranslated } from "@/components/translated";
import type { BenchReply, FixView, Trace } from "@/lib/agents/bench";
import { partOf, warnFrom } from "@/lib/devices";
import { languageOf, textIn } from "@/lib/language";
import type { Passage } from "@/lib/lookup";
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
  const { t, lang } = useWords();
  const { lead, trace, category } = reply;
  const failed = trace.error !== null;
  const [first, ...more] = !failed && (lead === "shared" || lead === "own") ? reply.fixes : [];
  const pages = !failed && lead === "manual" ? reply.manuals : [];
  const part = first ? partOf(category, first) : null;
  const { text, bar } = useFixText(first ?? null);
  const title = lead === "manual" && pages[0]?.addedBy ? "advice.maker" : `advice.${lead}` as const;
  return (
    <>
      <div className="answer">
        <div>
          <Opened category={category} part={part} warn />
          <section className="warnings" style={warnFrom(category)} aria-label={t("advice.first")}>
            {reply.warnings.map((w) => <p key={w}>{t(w)}</p>)}
          </section>
          {first?.photo && <Photo photo={first.photo} device={t(`cat.${category}`)} />}
        </div>
        <section className="fix">
          <p className="soft about"><span dir="auto">{t(`cat.${category}`)}: {fault.replace(/[.\s]+$/, "")}.</span> <button type="button" className="link" onClick={onChange}>{t("sym.change")}</button></p>
          <h1 tabIndex={-1} dir={first ? "auto" : undefined}>{first ? text.cause : t(failed ? "advice.failed" : title)}</h1>
          {first && <Record record={first.record} t={t} />}
          {failed && <p>{t("advice.failedb")}</p>}
          {!failed && !first && (lead === "manual" || lead === "conversation" || lead === "none") && <p>{t(`advice.${lead}b`)}</p>}
          {reply.note && <p dir="auto">{reply.note}</p>}
          {first && <><Steps text={text.steps} /><Parts fix={{ parts: text.parts, cost: first.cost }} t={t} />{bar}</>}
          {pages.map((p) => <Page key={`${p.source} ${p.title} ${p.body.slice(0, 40)}`} page={p} />)}
          {!failed && lead === "conversation" && reply.conversations.map((n) => <div key={n} className="note" dir="auto"><p>{n}</p></div>)}
          <div className="row">
            {first && <button type="button" className="btn main" onClick={() => onUse(first)}>{t("advice.use")}</button>}
            <button type="button" className={first ? "btn" : "btn main"} onClick={() => onUse("other")}>{t(first ? "advice.other" : "advice.log")}</button>
          </div>
          {first && <Origin fix={first} t={t} source={t(`advice.${lead}`)} />}
          {reply.avoid.length > 0 && (
            <section className="avoid">
              <h2>{t("advice.avoid")}</h2>
              <ul>{reply.avoid.map((f) => <li key={f.id}><strong dir="auto">{textIn(f, lang).steps}</strong><span className="soft">{recordText(f.record, t)}. <span className="ref">{f.ref}</span></span></li>)}</ul>
            </section>
          )}
        </section>
      </div>
      {more.length > 0 && (
        <section className="more">
          <h2>{t("advice.alsofits")}</h2>
          <ul className="rows">
            {more.map((f) => <Also key={f.id} fix={f} onUse={() => onUse(f)} />)}
          </ul>
        </section>
      )}
      <Why trace={trace} />
      <div><button type="button" className="btn" onClick={onNew}>{t("bench.new")}</button></div>
    </>
  );
}

function Also({ fix, onUse }: { fix: FixView; onUse: () => void }) {
  const { t } = useWords();
  const { text, bar } = useFixText(fix);
  return (
    <li>
      <div><h3 dir="auto">{text.cause}</h3><Steps text={text.steps} />{bar}<Origin fix={fix} t={t} /></div>
      <div><Record record={fix.record} t={t} /><button type="button" className="btn" onClick={onUse}>{t("advice.use")}</button></div>
    </li>
  );
}

/** A passage from a guide, with where it was read, so it can be looked up. */
function Page({ page }: { page: Passage }) {
  const { t } = useWords();
  const { text, bar } = useTranslated({ title: page.page ? "" : page.title, body: page.body }, languageOf(page.body));
  const source = t("man.source", { source: page.source });
  return (
    <div className="stack tight">
      <div className="note" dir="auto"><strong>{page.page ? t("man.page", { title: page.title, n: page.page }) : text.title}</strong><p>{text.body}</p></div>
      <p className="soft small">{page.url ? <a href={page.url} target="_blank" rel="noreferrer">{source}</a> : source}{page.addedBy && `. ${t("man.by", { name: page.addedBy })}`}</p>
      {bar}
    </div>
  );
}

/** The reasons a technician most needs to see come first. */
const REASONS = ["failed", "retired", "someone_elses_unproven", "weak_match", "no_record", "other_device", "removed"] as const;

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
          {trace.place && <p>{t(trace.place === "meko" ? "trace.meko" : "trace.copy")}</p>}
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
