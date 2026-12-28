/** Numbers as people type them. Arabic and Hindi keyboards have their own digits. */

const ZEROS = [0x30, 0x660, 0x6f0, 0x966]; // Latin, Arabic, Persian and Devanagari
/** Matches one digit, given as 0 to 9, in any of those scripts. */
export const anyDigit = (d: string): string => `[${ZEROS.map((z) => String.fromCodePoint(z + Number(d))).join("")}]`;

export function latinDigits(text: string): string {
  return text.replace(/\p{Nd}/gu, (c) => {
    const zero = ZEROS.find((z) => c.codePointAt(0)! >= z && c.codePointAt(0)! <= z + 9);
    return zero === undefined ? c : String(c.codePointAt(0)! - zero);
  });
}

const HIGHEST_COST = 10_000_000;

/** "1,50" is one and a half and "1,500" is fifteen hundred: nobody prices a part to a thousandth. */
export function readCost(typed: string): number | null {
  const plain = latinDigits(typed).replace(/٫/g, ".").replace(/[\s٬]/g, "");
  const found = /^[^\d.,-]*(\d[\d.,]*)[^\d.,]*$/.exec(plain)?.[1]?.replace(/[.,]+$/, "");
  if (!found) return null;
  const thousands = /^[1-9]\d{0,2}([.,])\d{3}(?:\1\d{3})*$/.test(found);
  const last = Math.max(found.lastIndexOf("."), found.lastIndexOf(","));
  const cost = thousands || last < 0
    ? Number(found.replace(/[.,]/g, ""))
    : Number(`${found.slice(0, last).replace(/[.,]/g, "")}.${found.slice(last + 1)}`);
  return Number.isFinite(cost) && cost < HIGHEST_COST ? cost : null;
}
