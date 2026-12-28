/** Reads the words of a manual in the browser, so the file itself never leaves the device. */

export class NoWords extends Error {}
export class TooLong extends Error {}

export async function readManual(file: File, most: { pages: number; letters: number }, onPage: (n: number, total: number) => void): Promise<string[]> {
  const pages = file.type === "application/pdf" || /\.pdf$/i.test(file.name) ? await readPdf(file, most.pages, onPage) : (await file.text()).replace(/\r/g, "").split("\f");
  const letters = pages.reduce((n, p) => n + p.trim().length, 0);
  // Scans have no words, or only a stamp on each page.
  if (letters < 20 * Math.min(pages.length, 10)) throw new NoWords();
  if (pages.length > most.pages || letters > most.letters) throw new TooLong();
  return pages;
}

async function readPdf(file: File, most: number, onPage: (n: number, total: number) => void): Promise<string[]> {
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const worker = new Worker(new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
  pdf.GlobalWorkerOptions.workerPort = worker;
  const task = pdf.getDocument({ data: await file.arrayBuffer() });
  try {
    const doc = await task.promise;
    if (doc.numPages > most) throw new TooLong();
    const out: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      onPage(n, doc.numPages);
      const page = await doc.getPage(n);
      const { items } = await page.getTextContent();
      let text = "";
      for (const i of items) if ("str" in i) text += i.str + (i.hasEOL ? "\n" : "");
      out.push(text.replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim());
      page.cleanup();
    }
    return out;
  } finally {
    await task.destroy();
    worker.terminate();
  }
}
