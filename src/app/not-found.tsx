import Link from "next/link";
import { words } from "@/lib/server";

export default async function NotFound() {
  const { t } = await words();
  return (
    <div className="view alone">
      <h1>{t("page.missing")}</h1>
      <div><Link className="btn main" href="/">{t("nav.bench")}</Link></div>
    </div>
  );
}
