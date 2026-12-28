"use client";

import { useWords } from "@/components/i18n";
import type { StopReason } from "@/lib/safety";

export function Stop({ reason, onNew }: { reason: StopReason; onNew: () => void }) {
  const { t } = useWords();
  return (
    <section className="alone stop" role="alert">
      <h1 tabIndex={-1}>{t(`stop.${reason}`)}</h1>
      <p>{t(`stop.${reason}b`)}</p>
      <div><button type="button" className="btn main" onClick={onNew}>{t("bench.new")}</button></div>
    </section>
  );
}
