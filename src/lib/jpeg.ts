/**
 * Reads a JPEG piece by piece and keeps only what draws the picture. Phones write the place, the
 * time and the phone's own details into the rest, and none of that belongs in a repair record.
 */
export function cleanJpeg(input: Uint8Array): { bytes: Uint8Array; width: number; height: number } | null {
  if (input[0] !== 0xff || input[1] !== 0xd8) return null;
  const kept: Uint8Array[] = [input.subarray(0, 2)];
  let size: { width: number; height: number } | null = null;
  for (let at = 2; at + 4 <= input.length; ) {
    if (input[at] !== 0xff) return null;
    const kind = input[at + 1]!;
    const end = at + 2 + ((input[at + 2]! << 8) | input[at + 3]!);
    if (end > input.length || end < at + 4) return null;
    // The frame header holds the size. C4, C8 and CC share its range but mean other things.
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) {
      if (end < at + 9) return null;
      size = { height: (input[at + 5]! << 8) | input[at + 6]!, width: (input[at + 7]! << 8) | input[at + 8]! };
    }
    const notes = kind === 0xfe || (kind >= 0xe1 && kind <= 0xef && kind !== 0xee);
    if (kind === 0xda) {
      // The picture itself runs from here to its end mark. Anything glued on after that is left out.
      const stop = lastEnd(input, end);
      if (!size || !size.width || !size.height || stop < 0) return null;
      kept.push(input.subarray(at, stop));
      return { bytes: join(kept), ...size };
    }
    if (!notes) kept.push(input.subarray(at, end));
    at = end;
  }
  return null;
}

/** Just past the first end mark after the picture data starts. */
function lastEnd(b: Uint8Array, from: number): number {
  for (let i = from; i + 1 < b.length; i++) if (b[i] === 0xff && b[i + 1] === 0xd9) return i + 2;
  return -1;
}

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
