import "@fontsource-variable/anek-latin/standard.css";
import "@fontsource-variable/anek-devanagari/standard.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { Header, Tabs } from "@/components/chrome";
import { Footer } from "@/components/footer";
import { WordsProvider } from "@/components/i18n";
import { proposals } from "@/lib/agents/foreman";
import { listFollowups, openDue } from "@/lib/agents/second-knock";
import { simulatedDays } from "@/lib/clock";
import { waitingPhotos } from "@/lib/photos";
import { app, isDemo, viewer, words } from "@/lib/server";
import { SITE } from "@/lib/site";
import { moveClock } from "./actions";

export const metadata: Metadata = {
  metadataBase: new URL(SITE || "http://localhost:3310"),
  title: { default: "Secondknock", template: "%s | Secondknock" },
  description: "Repair advice, checked 14 days later.",
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#1b1b1b" },
  ],
};

export default async function Layout({ children }: { children: ReactNode }) {
  const { lang, dict, t } = await words();
  const theme = (await cookies()).get("sk_theme")?.value;
  const db = await app();
  const me = await viewer(db);
  const days = await simulatedDays(db);
  const demo = isDemo(db) && me !== null;
  let due = 0;
  let waiting = 0;
  if (me) {
    await openDue(db);
    due = (await listFollowups(db, me.id)).filter((f) => f.due && !f.answered).length;
    waiting = (await proposals(db, me.id)).filter((p) => !p.problem).length + (await waitingPhotos(db, me.id)).length;
  }
  return (
    <html lang={lang} data-theme={theme === "dark" || theme === "light" ? theme : undefined} suppressHydrationWarning>
      <body className={me ? "in" : undefined}>
        <WordsProvider dict={dict} lang={lang}>
          <Header me={me?.name ?? null} due={due} waiting={waiting} />
          {days > 0 && (
            <form className="ahead" action={moveClock}>
              {t("sim.banner", { n: days })} {demo && <button className="link" name="days" value="0">{t("sim.reset")}</button>}
            </form>
          )}
          <main>{children}</main>
          <Footer signedIn={me !== null} t={t} />
          {me && <Tabs due={due} waiting={waiting} />}
        </WordsProvider>
      </body>
    </html>
  );
}
