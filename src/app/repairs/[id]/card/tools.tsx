"use client";

import { useState } from "react";
import { useWords } from "@/components/i18n";
import { saveCard } from "../../../actions";

export function CardTools({ fixId }: { fixId: string }) {
  const { t } = useWords();
  const [saved, setSaved] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setSaved(await saveCard(fixId).catch(() => false));
    setBusy(false);
  };
  return (
    <div className="row noprint">
      <button type="button" className="btn main" onClick={() => window.print()}>{t("card.print")}</button>
      <button type="button" className="btn" disabled={busy || saved === true} onClick={save}>{t(saved ? "card.saved" : "card.save")}</button>
      {saved === false && <p className="error" role="alert">{t("card.failed")}</p>}
    </div>
  );
}
