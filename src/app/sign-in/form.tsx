"use client";

import { useActionState } from "react";
import { useWords } from "@/components/i18n";
import { signIn } from "../actions";

export function SignInForm({ kind }: { kind: string }) {
  const { t } = useWords();
  const [problem, action, busy] = useActionState(signIn, null);
  return (
    <form action={action} className="stack">
      <h2>{t("signin.own")}</h2>
      <input type="hidden" name="d" value={kind} />
      <label>{t("signin.name")}<input type="text" name="name" autoComplete="username" required maxLength={80} /></label>
      <label>{t("signin.code")}<input type="text" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required maxLength={6} /></label>
      {problem && <p className="error" role="alert">{t(problem)}</p>}
      <div><button className="btn" disabled={busy}>{t("signin.go")}</button></div>
    </form>
  );
}
