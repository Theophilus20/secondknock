"use client";

import { useRouter } from "next/navigation";
import { startTransition } from "react";
import { useWords } from "@/components/i18n";

export default function Broken({ reset }: { reset: () => void }) {
  const { t } = useWords();
  const router = useRouter();
  // The page is asked for again first. Drawing the same failed one again would not help.
  const again = () => startTransition(() => { router.refresh(); reset(); });
  return (
    <div className="view alone">
      <h1>{t("page.broken")}</h1>
      <div className="row"><button type="button" className="btn main" onClick={again}>{t("page.again")}</button><a className="btn" href="/">{t("nav.bench")}</a></div>
    </div>
  );
}
