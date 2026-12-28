import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { app, words } from "@/lib/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await words()).t("nav.results") };
}

const ARMS = ["none", "everything", "everything_newest", "secondknock"] as const;
interface ArmResult {
  lastedRepeat: number;
  lastedRepeatRange: [number, number];
  badPopularRepeats: number;
  top3: number | null;
  first: { steps: number };
  repeat: { steps: number };
}
interface Summary {
  tickets: number;
  rounds: number;
  repeats: number;
  faults: number;
  world: { spotsWrongCause: number };
  arms: Partial<Record<(typeof ARMS)[number], ArmResult>>;
}

function read(name: string): Summary | null {
  const file = path.join(process.cwd(), "results", name);
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Summary) : null;
}

export default async function Results() {
  const { t } = await words();
  const main = read("rules-summary.json");
  const longer = read("longer-summary.json");
  const first = read("first-run/rules-summary.json");
  const second = read("second-run/longer-summary.json");
  const db = await app();
  const [real] = await db.query<{ repairs: string; answered: string; held: string }>(
    `SELECT count(r.id) AS repairs, count(u.answered_at) AS answered, count(u.id) FILTER (WHERE u.held) AS held
     FROM repair r JOIN technician p ON p.id = r.technician_id LEFT JOIN followup u ON u.repair_id = r.id
     WHERE NOT p.is_sample AND NOT r.is_sample`,
  );
  const table = (s: Summary) => (
    <div className="scroll" tabIndex={0}>
      <table>
        <thead>
          <tr>{(["results.kind", "results.lasted", "results.bad", "results.top3", "results.steps"] as const).map((k) => <th key={k} scope="col">{t(k)}</th>)}</tr>
        </thead>
        <tbody>
          {ARMS.map((a) => {
            const r = s.arms[a];
            return r && (
              <tr key={a} className={a === "secondknock" ? "us" : undefined}>
                <th scope="row">{t(`results.${a}`)}</th>
                <td data-label={t("results.lasted")}><span>{r.lastedRepeat}%<br /><span className="soft small">{t("results.range", { a: r.lastedRepeatRange[0], b: r.lastedRepeatRange[1] })}</span></span></td>
                <td data-label={t("results.bad")}>{r.badPopularRepeats} {t("results.of", { n: s.tickets * s.rounds - s.faults })}</td>
                <td data-label={t("results.top3")}>{r.top3 === null ? null : `${r.top3}%`}</td>
                <td data-label={t("results.steps")}>{r.first.steps} / {r.repeat.steps}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
  return (
    <div className="view">
      <div className="measure">
        <h1>{t("results.title")}</h1>
        {main && <p className="lead">{t("results.lead", { tickets: main.tickets, repeats: main.repeats })}</p>}
        <p>{t("results.synthetic")}</p>
      </div>
      {main ? table(main) : <p>{t("results.missing")}</p>}
      {longer && <section><h2>{t("results.longer")}</h2><p>{t("results.longerb", { rounds: longer.rounds, months: Math.round((longer.rounds * 48) / 30) })}</p>{table(longer)}</section>}
      {main && first && second && (
        <section className="measure">
          <h2>{t("results.first")}</h2>
          <p>{t("results.firstb", { sk: first.arms.secondknock!.lastedRepeat, none: first.arms.none!.lastedRepeat, spots: main.world.spotsWrongCause * 100, old: second.arms.secondknock!.lastedRepeat, newest: second.arms.everything_newest!.lastedRepeat })}</p>
        </section>
      )}
      <section className="measure"><h2>{t("results.limits")}</h2><p>{t("results.limitsb")}</p></section>
      <section>
        <h2>{t("results.real")}</h2>
        <p>{t("results.realb")}</p>
        <dl className="figures">
          <div><dt>{t("results.realrepairs")}</dt><dd>{Number(real!.repairs)}</dd></div>
          <div><dt>{t("results.realanswers")}</dt><dd>{Number(real!.answered)}</dd></div>
          <div><dt>{t("results.realheld")}</dt><dd>{Number(real!.held)}</dd></div>
        </dl>
      </section>
    </div>
  );
}
