import Link from "next/link";
import type { Key, T } from "@/lib/i18n";
import { Logo } from "./logo";
import { KEEP, READ, WORK } from "./pages";

export function Footer({ signedIn, t }: { signedIn: boolean; t: T }) {
  const first: [string, Key][] = signedIn ? WORK : [["/", "nav.bench"], ["/sign-in", "nav.signin"]];
  return (
    <footer className="foot">
      <div>
        <Link href="/" className="mark"><Logo />Secondknock</Link>
        <p>{t("foot.what")}</p>
      </div>
      {[first, READ, ...(signedIn ? [KEEP] : [])].map((pages) => (
        <ul key={pages[0]![0]}>{pages.map(([href, name]) => <li key={href}><Link href={href}>{t(name)}</Link></li>)}</ul>
      ))}
      <p className="limits">{t("foot.not")}</p>
    </footer>
  );
}
