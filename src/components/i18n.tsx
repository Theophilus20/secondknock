"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { translator, type Dict, type Lang, type T } from "@/lib/i18n";

const Words = createContext<{ t: T; lang: Lang } | null>(null);

export function WordsProvider({ dict, lang, children }: { dict: Dict; lang: Lang; children: ReactNode }) {
  const value = useMemo(() => ({ t: translator(dict), lang }), [dict, lang]);
  return <Words value={value}>{children}</Words>;
}

export function useWords() {
  const value = useContext(Words);
  if (!value) throw new Error("WordsProvider is missing");
  return value;
}
