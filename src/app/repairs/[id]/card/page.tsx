import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Opened } from "@/components/device";
import { deviceOf, Origin, Parts, Steps } from "@/components/fix-text";
import { Logo } from "@/components/logo";
import { Record } from "@/components/record";
import { toView } from "@/lib/agents/bench";
import { partOf, warnFrom } from "@/lib/devices";
import { getFix, isMine } from "@/lib/fixes";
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
        </div>
        <section className="fix">
          <p className="soft about" dir="auto">{deviceOf(v.device, t)}: {fix.symptom}</p>
          <h1 dir="auto">{fix.cause}</h1>
          <Record record={fix.record} t={t} />
          <Steps text={fix.steps} />
          <Parts fix={v} t={t} />
          <Origin fix={v} t={t} />
        </section>
      </div>
    </div>
  );
}
