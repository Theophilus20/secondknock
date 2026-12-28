"use client";

import { useState } from "react";
import { useWords } from "@/components/i18n";
import { latinDigits } from "@/lib/digits";
import { answerMine } from "../actions";

type Props = { id: string } & ({ due: true; link: string; message: string; phone: string } | { due: false });

/** The technician sends the message themselves. Nothing goes out on its own. */
export function AskTools(props: Props) {
  const { t } = useWords();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [byHand, setByHand] = useState(false);
  const [failed, setFailed] = useState(false);
  const answer = async (held: boolean) => {
    setBusy(true);
    setFailed(false);
    const problem = await answerMine(props.id, held).catch(() => "failed" as const);
    if (problem && problem !== "already_answered") setFailed(true);
    setBusy(false);
  };
  const digits = props.due ? latinDigits(props.phone).replace(/\D/g, "").replace(/^00/, "") : "";
  // WhatsApp needs the country code. Without one, it opens with the message ready and asks who it is for.
  const to = digits.length >= 8 && !digits.startsWith("0") ? digits : "";
  const copy = async (link: string) => {
    setFailed(false);
    // The clipboard is missing on a plain http address, such as a phone testing over the shop's own network.
    await navigator.clipboard.writeText(link).then(() => setCopied(true));
  };
  return (
    <div className="stack tight">
      <div className="row">
        {props.due && <button type="button" className="btn held" disabled={busy} onClick={() => answer(true)}>{t("follow.held")}</button>}
        <button type="button" className="btn back" disabled={busy} onClick={() => answer(false)}>{t("follow.back")}</button>
      </div>
      {props.due && (
        <div className="row">
          <a className="btn" target="_blank" rel="noreferrer" href={`https://wa.me/${to}?text=${encodeURIComponent(props.message)}`}>{t("follow.whatsapp")}</a>
          {byHand
            ? <input type="text" readOnly value={props.link} aria-label={t("follow.copy")} dir="ltr" autoFocus onFocus={(e) => e.currentTarget.select()} />
            : <button type="button" className="link" onClick={() => copy(props.link).catch(() => setByHand(true))}>{t(copied ? "follow.copied" : "follow.copy")}</button>}
        </div>
      )}
      {failed && <p className="error" role="alert">{t("bench.error")}</p>}
    </div>
  );
}
