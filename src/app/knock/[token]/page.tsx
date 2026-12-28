import type { Metadata } from "next";
import { Closed } from "@/components/device";
import { deviceOf } from "@/components/fix-text";
import { getFollowup } from "@/lib/agents/second-knock";
import { readKnockToken } from "@/lib/crypto";
import { formatDate } from "@/lib/i18n";
import { app, words } from "@/lib/server";
import { Knock } from "./knock";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await words()).t("knock.title"), robots: { index: false } };
}

/** What the customer sees. Opening it changes nothing, so link previews can't answer for them. */
export default async function KnockPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { t, lang } = await words();
  const db = await app();
  const id = await readKnockToken(db, token);
  const f = id ? await getFollowup(db, id) : null;
  if (!f) return <div className="view alone"><h1>{t("knock.bad")}</h1></div>;
  if (f.answered) return <div className="view alone"><h1>{t("knock.done")}</h1></div>;
  return (
    <div className="view alone knock">
      <Closed category={f.device.category} turns />
      <div>
        <Knock token={token} due={f.due} name={f.technicianName}>
          <h1>{t("knock.title")}</h1>
          <p>{t("knock.lead", { device: deviceOf(f.device, t), date: formatDate(f.repairedAt, lang), name: f.technicianName })}</p>
        </Knock>
      </div>
    </div>
  );
}
