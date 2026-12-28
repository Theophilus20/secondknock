"use client";

import { useState } from "react";
import { useWords } from "@/components/i18n";
import { answerKnock } from "../../actions";

/** The thank-you takes the place of the question, so nobody wonders whether it still needs an answer. */
export function Knock({ token, due, name, children }: { token: string; due: boolean; name: string; children: React.ReactNode }) {
  const { t } = useWords();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState<boolean | "before" | null>(null);
  const answer = async (held: boolean) => {
    setBusy(true);
    setFailed(false);
    const problem = await answerKnock(token, held).catch(() => "failed" as const);
    if (problem === "already_answered") setSaid("before");
    else if (problem) setFailed(true);
    else setSaid(held);
    setBusy(false);
  };
  if (said === "before") return <div role="status"><h1>{t("knock.done")}</h1></div>;
  if (said !== null) {
    return <div role="status" className="stack"><h1>{t("knock.thanks")}</h1><p>{t(said ? "knock.thanksyes" : "knock.thanksno", { name })}</p></div>;
  }
  return (
    <div className="stack">
      {children}
      {!due && <p>{t("knock.early")}</p>}
      {due && <button type="button" className="btn held" disabled={busy} onClick={() => answer(true)}>{t("knock.yes")}</button>}
      <button type="button" className="btn back" disabled={busy} onClick={() => answer(false)}>{t("knock.no")}</button>
      {failed && <p className="error" role="alert">{t("bench.error")}</p>}
    </div>
  );
}
