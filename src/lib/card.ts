import { deviceName, type Fix } from "./fixes";
import type { T } from "./i18n";
import { recordText } from "./record";
import { warningsFor } from "./safety";

/** The repair card as a file for Meko's artifact store. */
export function cardText(fix: Fix, t: T): string {
  return [
    `# ${fix.ref}: ${deviceName(fix)}`,
    `${t(`state.${fix.state}`)}. ${recordText(fix.record, t)}.`,
    `## ${t("log.fault")}\n${fix.symptom}`,
    `## ${t("advice.first")}\n${warningsFor(fix.category).map((w) => `- ${t(w)}`).join("\n")}`,
    `## ${t("fix.cause")}\n${fix.cause}`,
    `## ${t("fix.steps")}\n${fix.steps}`,
    fix.parts ? `## ${t("fix.parts")}\n${fix.parts}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
