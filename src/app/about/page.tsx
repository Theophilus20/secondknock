import type { Metadata } from "next";
import { Closed } from "@/components/device";
import { words } from "@/lib/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await words()).t("nav.about") };
}

const SOURCE = "https://solar-aid.org/wp-content/uploads/2023/10/SolarAid-Whitepaper-off-grid-solar-repair-in-Zambia-12.10.2023_compressed.pdf";

export default async function About() {
  const { t } = await words();
  return (
    <div className="view">
      <div className="pair start">
        <Closed category="solar_kit" turns />
        <div className="stack">
          <h1>{t("about.title")}</h1>
          <p>{t("about.p1")}</p>
          <h2>{t("about.h2")}</h2>
          <p>{t("about.p2")}</p>
          <p><a href={SOURCE}>{t("about.source")}</a></p>
        </div>
      </div>
      <div className="columns">
        <section><h2>{t("about.h3")}</h2><p>{t("about.p3")}</p></section>
        <section><h2>{t("about.h4")}</h2><p>{t("about.p4")}</p></section>
        <section><h2>{t("about.h5")}</h2><p>{t("about.p5")}</p></section>
      </div>
    </div>
  );
}
