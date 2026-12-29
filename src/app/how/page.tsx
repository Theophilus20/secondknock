import type { Metadata } from "next";
import { Opened } from "@/components/device";
import { Record } from "@/components/record";
import { getDb } from "@/lib/db";
import { isPublicDemo } from "@/lib/demo";
import { usesMeko } from "@/lib/memory";
import { words } from "@/lib/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await words()).t("nav.how") };
}

export default async function How() {
  const { t } = await words();
  const demo = usesMeko() && isPublicDemo(await getDb());
  const stages = [
    ["home.s1", "home.s1b", { held: 0, failed: 0 }],
    ["home.s2", "home.s2b", { held: 1, failed: 0 }],
    ["home.s3", "home.s3b", { held: 4, failed: 0 }],
    ["home.s4", "home.s4b", { held: 4, failed: 4 }],
  ] as const;
  const agents = [["how.bench", "how.benchb"], ["how.knock", "how.knockb"], ["how.foreman", "how.foremanb"]] as const;
  return (
    <div className="view">
      <div className="head"><h1>{t("home.how")}</h1></div>
      <div className="pair start">
        <Opened category="solar_lamp" part="port" />
        <ol className="stages">
          {stages.map(([name, body, record]) => (
            <li key={name}><h2>{t(name)}</h2><p>{t(body)}</p><Record record={record} t={t} /></li>
          ))}
        </ol>
      </div>
      <section className="measure"><h2>{t("how.memory")}</h2><p>{t(usesMeko() ? "how.mekoon" : "how.mekooff")}{demo && ` ${t("how.mekodemo")}`}</p></section>
      <section className="measure"><h2>{t("how.rank")}</h2><p>{t("how.rankb")}</p></section>
      <section>
        <h2>{t("how.agents")}</h2>
        <div className="columns">
          {agents.map(([name, body]) => <div key={name}><h3>{t(name)}</h3><p>{t(body)}</p></div>)}
        </div>
      </section>
    </div>
  );
}
