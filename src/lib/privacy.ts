import { anyDigit, latinDigits } from "./digits";

/** Customer details stay in the private table. This guards every write to memory. */

// A row of meter readings, "12.6 13.8 14.4", has as many digits as a phone number. It is matched first and kept.
const READINGS = String.raw`\p{Nd}{1,3}\.\p{Nd}{1,2}(?:\s+\p{Nd}{1,3}\.\p{Nd}{1,2})+`;
const PHONE = new RegExp(String.raw`(?<![\w\p{Nd}-])(?:(${READINGS})|\+?\p{Nd}(?:[\s().-]?\p{Nd}){7,14})(?![\w\p{Nd}-])`, "gu");
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

export function scrub(text: string, customer?: { name?: string; phone?: string }): string {
  let out = text.replace(EMAIL, "[removed]").replace(PHONE, (_, readings?: string) => readings ?? "[removed]");
  // Short local numbers look like any other number, so the customer's own is looked for exactly.
  const digits = latinDigits(customer?.phone ?? "").replace(/\D/g, "");
  if (digits.length >= 5) {
    const theirs = [...digits].map(anyDigit).join("[\\s().-]*");
    out = out.replace(new RegExp(`(?<!\\p{Nd})\\+?${theirs}(?!\\p{Nd})`, "gu"), "[removed]");
  }
  // Full name first, then each part, so "Grace Phiri" and "Grace" both go.
  const name = customer?.name?.trim();
  if (name) {
    const parts = [name, ...name.split(/\s+/).filter((p) => p.length > 2)];
    for (const part of parts) {
      const safe = part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      out = out.replace(new RegExp(`(?<![\\p{L}])${safe}(?![\\p{L}])`, "giu"), "[removed]");
    }
  }
  return out.replace(/\[removed\](?:\s*\[removed\])+/g, "[removed]").trim();
}
