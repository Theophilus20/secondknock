import type { Metadata } from "next";
import { Opened } from "@/components/device";
import { Origin } from "@/components/fix-text";
import { Photo } from "@/components/photo";
import { Record } from "@/components/record";
import { toView } from "@/lib/agents/bench";
import { proposals } from "@/lib/agents/foreman";
import { partOf } from "@/lib/devices";
import { memoryText } from "@/lib/fixes";
import { photosOf, waitingPhotos } from "@/lib/photos";
import { requireViewer, words } from "@/lib/server";
import { DecidePhoto, DecideTools } from "./decide-tools";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await words()).t("nav.approvals") };
}

export default async function Approvals() {
  const { db, me } = await requireViewer();
  const { t } = await words();
  const list = await proposals(db, me.id);
  const photos = await photosOf(db, list.map((p) => p.fix.id), me.id, true);
  const more = await waitingPhotos(db, me.id);
  return (
    <div className="view">
      <div className="head"><h1>{t("approve.title")}</h1><p>{t("approve.lead")}</p></div>
      {list.length + more.length === 0 && <p>{t("approve.empty")}</p>}
      {list.map(({ fix, problem, duplicateOf }) => (
        <article key={fix.id} className="pair start">
          <Opened category={fix.category} part={partOf(fix.category, fix)} />
          <div className="stack">
            <h2 dir="auto">{fix.cause}</h2>
            <Record record={fix.record} t={t} />
            <Origin fix={toView(fix, me.id)} t={t} />
            <div><h3>{t("approve.text")}</h3><p className="note" dir="auto">{memoryText(fix)}</p></div>
            {photos.has(fix.id) && <div className="stack"><h3>{t("approve.photos")}</h3><div className="photos">{photos.get(fix.id)!.map((p) => <Photo key={p.id} photo={p} device={t(`cat.${fix.category}`)} />)}</div></div>}
            <DecideTools
              fixId={fix.id}
              photos={photos.get(fix.id)?.map((p) => p.id) ?? []}
              problem={problem ? t(`approve.${problem}`) : null}
              duplicate={duplicateOf ? { id: duplicateOf.id, ref: duplicateOf.ref, name: duplicateOf.loggedByName } : null}
            />
          </div>
        </article>
      ))}
      {more.length > 0 && (
        <section>
          <h2>{t("approve.photowait")}</h2>
          <ul className="photos">
            {more.map(({ photo, ref, cause }) => (
              <li key={photo.id} className="stack"><h3 dir="auto">{cause} <span className="soft small ref">{ref}</span></h3><Photo photo={photo} device={ref} /><DecidePhoto id={photo.id} /></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
