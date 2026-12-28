import type { Key } from "@/lib/i18n";

export type Page = [href: string, name: Key];
/** The four a technician works in, and the three to read. */
export const WORK: Page[] = [["/", "nav.bench"], ["/repairs", "nav.repairs"], ["/follow-ups", "nav.followups"], ["/approvals", "nav.approvals"]];
export const READ: Page[] = [["/how", "nav.how"], ["/results", "nav.results"], ["/about", "nav.about"]];
