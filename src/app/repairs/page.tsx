import type { Metadata } from "next";
import Link from "next/link";
import { Closed } from "@/components/device";
import { deviceOf } from "@/components/fix-text";
import { Photo } from "@/components/photo";
import { Record } from "@/components/record";
import { FixBody } from "@/components/translated";
import { toView } from "@/lib/agents/bench";
import { clusters } from "@/lib/agents/foreman";
import { KINDS } from "@/lib/devices";
import { isMine, listFixes } from "@/lib/fixes";
import { textIn } from "@/lib/language";
import { photosOf } from "@/lib/photos";
import { requireViewer, words } from "@/lib/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await words()).t("nav.repairs") };
}

export default async function Repairs() {
  const { db, me } = await requireViewer();
  const { t, lang } = await words();
  // Unproven fixes stay private to whoever logged them.
  const fixes = (await listFixes(db)).filter((f) => f.shared || isMine(f, me.id));
  const often = await clusters(db, me.id);
  const photos = await photosOf(db, fixes.map((f) => f.id), me.id);
  return (
    <div className="view">
      <div className="head"><h1>{t("repairs.title")}</h1><p>{t("repairs.lead")}</p></div>
      {often.length > 0 && (
        <section>
          <h2>{t("repairs.clusters")}</h2>
          <ul className="lines">
            {often.map((c) => <li key={c.device + c.cause} dir="auto">{t("repairs.cluster", { device: c.device, cause: c.cause, n: c.repairs, back: c.comebacks })}</li>)}
          </ul>
        </section>
      )}
      {fixes.length === 0 && <p>{t("repairs.empty")}</p>}
      {KINDS.map((k) => {
        const of = fixes.filter((f) => f.category === k);
        return of.length > 0 && (
          <section key={k} className="group">
            <div className="kind"><Closed category={k} /><h2>{t(`cat.${k}`)}</h2></div>
            <ul className="folds">
              {of.map((f) => {
                const v = toView(f, me.id);
                return (
                  <li key={f.id}>
                    <details>
                      <summary>
                        <div><h3 dir="auto">{textIn(f, lang).cause}</h3><p className="soft small" dir="auto">{deviceOf(v.device, t)}: {textIn(f, lang).symptom}</p></div>
                        <Record record={f.record} t={t} />
                      </summary>
                      <div className="stack">
                        <FixBody fix={v} />
                        {photos.has(f.id) && <div className="photos">{photos.get(f.id)!.map((p) => <Photo key={p.id} photo={p} device={t(`cat.${k}`)} own />)}</div>}
                        <div><Link className="btn" href={`/repairs/${f.id}/card`}>{t("repairs.card")}</Link></div>
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
