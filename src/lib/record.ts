import type { T } from "./i18n";
import type { HeldRecord } from "./trust";

/** The record in words. Says "not checked yet" rather than letting silence look like success. */
export function recordText(r: HeldRecord, t: T): string {
  const n = r.held + r.failed;
  if (n === 0) return t("fix.nochecks");
  if (n === 1) return t(r.held ? "fix.held1" : "fix.back1");
  return t("fix.held", { held: r.held, n });
}
