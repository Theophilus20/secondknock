import { en, type Dict, type Lang } from "../i18n";
import { ar } from "./ar";
import { es } from "./es";
import { fr } from "./fr";
import { hi } from "./hi";
import { pt } from "./pt";
import { sw } from "./sw";

/** Read on the server only. The browser gets the one language it shows. */
export const DICTS: Record<Lang, Dict> = { en, es, fr, pt, sw, ar, hi };
