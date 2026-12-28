"use client";

import { useState } from "react";
import { useWords } from "@/components/i18n";
import type { Key } from "@/lib/i18n";
import { decideFix, mergeFixes, settlePhoto } from "../actions";

interface Props {
  fixId: string;
  /** The ones on screen. Only what was looked at gets shared. */
  photos: string[];
  problem: string | null;
  duplicate: { id: string; ref: string; name: string } | null;
}

function useRun() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Key | null>(null);
  const run = async (go: () => Promise<Key | null>) => {
    setBusy(true);
    setError(await go().catch((): Key => "bench.error"));
    setBusy(false);
  };
  return { busy, error, run };
}

export function DecidePhoto({ id }: { id: string }) {
  const { t } = useWords();
  const { busy, error, run } = useRun();
  return (
    <div className="stack tight">
      <div className="row">
        <button type="button" className="btn small main" disabled={busy} onClick={() => run(() => settlePhoto(id, true))}>{t("approve.yes")}</button>
        <button type="button" className="btn small" disabled={busy} onClick={() => run(() => settlePhoto(id, false))}>{t("approve.no")}</button>
      </div>
      {error && <p className="error" role="alert">{t(error)}</p>}
    </div>
  );
}

export function DecideTools({ fixId, photos, problem, duplicate }: Props) {
  const { t } = useWords();
  const [read, setRead] = useState(false);
  const { busy, error, run } = useRun();
  if (problem) return <p className="soft">{problem}</p>;
  return (
    <div className="stack">
      {duplicate && (
        <div className="stack">
          <p>{t("approve.dup", { ref: duplicate.ref, name: duplicate.name })}</p>
          <div><button type="button" className="btn" disabled={busy} onClick={() => run(() => mergeFixes(fixId, duplicate.id))}>{t("approve.merge", { ref: duplicate.ref })}</button></div>
        </div>
      )}
      <p className="soft">{t("approve.final")}</p>
      <label className="check"><input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} />{t("approve.confirm")}</label>
      <div className="row">
        <button type="button" className="btn main" disabled={busy || !read} onClick={() => run(() => decideFix(fixId, true, photos))}>{t("approve.yes")}</button>
        <button type="button" className="btn" disabled={busy} onClick={() => run(() => decideFix(fixId, false, []))}>{t("approve.no")}</button>
      </div>
      {error && <p className="error" role="alert">{t(error)}</p>}
    </div>
  );
}
