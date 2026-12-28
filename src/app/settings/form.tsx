"use client";

import { useActionState } from "react";
import { useWords } from "@/components/i18n";
import { connectKey } from "../actions";

export function KeyForm() {
  const { t } = useWords();
  const [problem, go, busy] = useActionState(connectKey, null);
  return (
    <form className="stack form" action={go}>
      {/* Hidden like a password, and kept out of the browser's saved ones. */}
      <label>{t("set.key")}<input type="password" name="key" required maxLength={500} autoComplete="off" spellCheck={false} dir="ltr" /></label>
      {problem && !busy && <p className="error" role="alert">{t(problem)}</p>}
      <div><button className="btn main" disabled={busy}>{t(busy ? "set.connecting" : "set.connect")}</button></div>
    </form>
  );
}
