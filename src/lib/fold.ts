/** One plain spelling for matching: lower case, no accents, vowel marks or letter variants. */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f\u064b-\u065f\u0640\u093c]/g, "")
    .replace(/[’‘`]/g, "'")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ँ/g, "ं");
}
