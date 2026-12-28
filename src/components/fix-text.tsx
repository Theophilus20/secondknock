import type { FixView } from "@/lib/agents/bench";
import { sentences } from "@/lib/devices";
import type { T } from "@/lib/i18n";

/** Fix text is shown in the language it was logged in, so each piece sets its own direction. */
export function Steps({ text }: { text: string }) {
  const all = sentences(text);
  return all.length > 1 ? <ol className="steps" dir="auto">{all.map((s) => <li key={s} dir="auto">{s}</li>)}</ol> : <p dir="auto">{text}</p>;
}

export function Parts({ fix, t }: { fix: Pick<FixView, "parts" | "cost">; t: T }) {
  if (!fix.parts) return null;
  return <p dir="auto"><span className="soft">{t("fix.parts")}: </span>{fix.parts}{fix.cost ? `, US$${fix.cost.toFixed(2)}` : ""}</p>;
}

export function Origin({ fix, t, source }: { fix: FixView; t: T; source?: string }) {
  return (
    <p className="soft small">
      <span className={`state ${fix.state}`}>{t(`state.${fix.state}`)}</span>. {source ? `${source}. ` : ""}{t("fix.by", { name: fix.loggedByName })}. <span className="ref">{fix.ref}</span>{fix.isSample ? `. ${t("fix.sample")}` : ""}
    </p>
  );
}

export const deviceOf = (d: FixView["device"], t: T) => [d.brand, d.model].filter(Boolean).join(" ") || t(`cat.${d.category}`);
