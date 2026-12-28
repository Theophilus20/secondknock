import type { Metadata } from "next";
import { Opened } from "@/components/device";
import { Origin } from "@/components/fix-text";
import { Record } from "@/components/record";
import { toView } from "@/lib/agents/bench";
import { proposals } from "@/lib/agents/foreman";
import { partOf } from "@/lib/devices";
import { memoryText } from "@/lib/fixes";
import { requireViewer, words } from "@/lib/server";
import { DecideTools } from "./decide-tools";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await words()).t("nav.approvals") };
}

export default async function Approvals() {
  const { db, me } = await requireViewer();
  const { t } = await words();
  const list = await proposals(db, me.id);
  return (
    <div className="view">
      <div className="head"><h1>{t("approve.title")}</h1><p>{t("approve.lead")}</p></div>
      {list.length === 0 && <p>{t("approve.empty")}</p>}
      {list.map(({ fix, problem, duplicateOf }) => (
        <article key={fix.id} className="pair start">
          <Opened category={fix.category} part={partOf(fix.category, fix)} />
          <div className="stack">
            <h2 dir="auto">{fix.cause}</h2>
            <Record record={fix.record} t={t} />
            <Origin fix={toView(fix, me.id)} t={t} />
            <div><h3>{t("approve.text")}</h3><p className="note" dir="auto">{memoryText(fix)}</p></div>
            <DecideTools
              fixId={fix.id}
              problem={problem ? t(`approve.${problem}`) : null}
              duplicate={duplicateOf ? { id: duplicateOf.id, ref: duplicateOf.ref, name: duplicateOf.loggedByName } : null}
            />
          </div>
        </article>
      ))}
    </div>
  );
}
