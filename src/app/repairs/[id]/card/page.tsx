import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Opened } from "@/components/device";
import { Logo } from "@/components/logo";
import { Photo } from "@/components/photo";
import { Record } from "@/components/record";
import { FixBody } from "@/components/translated";
import { toView } from "@/lib/agents/bench";
import { partOf, warnFrom } from "@/lib/devices";
import { getFix, isMine } from "@/lib/fixes";
import { bestPhoto, photosOf } from "@/lib/photos";
import { warningsFor } from "@/lib/safety";
import { requireViewer, words } from "@/lib/server";
import { CardTools } from "./tools";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await words()).t("card.title") };
}

export default async function Card({ params }: { params: Promise<{ id: string }> }) {
  const { db, me } = await requireViewer();
  const { t } = await words();
  const fix = await getFix(db, (await params).id);
  if (!fix || (!fix.shared && !isMine(fix, me.id))) notFound();
  const v = toView(fix, me.id);
  const photo = bestPhoto((await photosOf(db, [fix.id], me.id)).get(fix.id), `${fix.brand} ${fix.model}`);
  return (
    <div className="view card">
      <p className="mark printed"><Logo />Secondknock</p>
      <CardTools fixId={fix.id} />
      <div className="answer">
        <div>
          <Opened category={fix.category} part={partOf(fix.category, fix)} warn />
          <section className="warnings" style={warnFrom(fix.category)} aria-label={t("advice.first")}>
            {warningsFor(fix.category).map((w) => <p key={w}>{t(w)}</p>)}
          </section>
          {photo && <Photo photo={photo} device={t(`cat.${fix.category}`)} />}
        </div>
        <section className="fix">
          <FixBody fix={v} before="card"><Record record={fix.record} t={t} /></FixBody>
        </section>
      </div>
    </div>
  );
}
