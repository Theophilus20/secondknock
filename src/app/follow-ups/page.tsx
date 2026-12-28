import type { Metadata } from "next";
import { Closed } from "@/components/device";
import { deviceOf } from "@/components/fix-text";
import { listFollowups, openDue, type Followup } from "@/lib/agents/second-knock";
import { simulatedDays } from "@/lib/clock";
import { knockToken } from "@/lib/crypto";
import { formatDate } from "@/lib/i18n";
import { appUrl, canMoveClock, requireViewer, words } from "@/lib/server";
import { moveClock } from "../actions";
import { AskTools } from "./ask-tools";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await words()).t("nav.followups") };
}

export default async function FollowUps() {
  const { db, me } = await requireViewer();
  const { t, lang } = await words();
  await openDue(db);
  const all = await listFollowups(db, me.id);
  const base = await appUrl();
  const days = await simulatedDays(db);
  const device = (f: Followup) => deviceOf(f.device, t);
  const day = (d: Date) => formatDate(d, lang);
  const due = await Promise.all(
    all.filter((f) => !f.answered && f.due).map(async (f) => {
      const link = `${base}/knock/${await knockToken(db, f.id)}`;
      return { f, link, message: t("follow.message", { device: device(f), date: day(f.repairedAt), link }) };
    }),
  );
  const waiting = all.filter((f) => !f.answered && !f.due);
  const answered = all.filter((f) => f.answered);

  return (
    <div className="view">
      <div className="head"><h1>{t("follow.title")}</h1><p>{t("follow.lead")}</p></div>
      {canMoveClock(db) && (
        <form className="clock" action={moveClock}>
          {days === 0 && <span>{t("sim.today")}</span>}
          <button className="btn small" name="days" value="7">{t("sim.forward")}</button>
        </form>
      )}
      {all.length === 0 && <p>{t("follow.empty")}</p>}
      {due.length > 0 && (
        <section>
          <h2>{t("follow.due")}</h2>
          <ul className="asks">
            {due.map(({ f, link, message }) => (
              <li key={f.id}>
                <Closed category={f.device.category} />
                <div className="stack">
                  <div><h3 dir="auto">{device(f)}: {f.symptom}</h3><p className="soft">{f.customer?.name ? `${f.customer.name}. ` : ""}{t("follow.repaired", { date: day(f.repairedAt) })}. <span className="ref">{f.ref}</span></p></div>
                  <AskTools id={f.id} link={link} message={message} phone={f.customer?.phone ?? ""} due />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {waiting.length > 0 && (
        <section>
          <h2>{t("follow.waiting")}</h2>
          <ul className="rows">
            {waiting.map((f) => (
              <li key={f.id}>
                <div><h3 dir="auto">{device(f)}: {f.symptom}</h3><p className="soft">{f.customer?.name ? `${f.customer.name}. ` : ""}{t("follow.dueon", { date: day(f.dueAt) })}. <span className="ref">{f.ref}</span></p></div>
                <AskTools id={f.id} due={false} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {answered.length > 0 && (
        <section>
          <h2>{t("follow.answered")}</h2>
          <ul className="lines">
            {answered.map((f) => (
              <li key={f.id}>
                <p dir="auto"><strong className={f.answered!.held ? "good" : "bad"}>{t(f.answered!.held ? "follow.held" : "follow.back")}</strong>. {device(f)}: {f.symptom}</p>
                <p className="soft small">{t(f.answered!.by === "customer" ? "follow.by_customer" : "follow.by_technician")}, {day(f.answered!.at)}. <span className="ref">{f.ref}</span></p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
