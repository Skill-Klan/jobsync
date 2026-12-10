import type { FontQuartet } from "./tokens";

// The standard-14 PDF fonts carry no Cyrillic: a Ukrainian name came out as
// "•0==060:528G". Every family is shipped instead, one static file per style,
// served from public/fonts with its license (all OFL-1.1):
//   sans  — Inter (rsms/inter v4.1);
//   serif — Tinos, Times New Roman's metric twin (google/fonts ofl/tinos);
//   mono  — Cousine, Courier New's metric twin (google/fonts ofl/cousine).
const quartet = (family: string): FontQuartet => ({
  regular: family,
  bold: `${family}-Bold`,
  italic: `${family}-Italic`,
  boldItalic: `${family}-BoldItalic`,
});

export const INTER = quartet("Inter");
export const TINOS = quartet("Tinos");
export const COUSINE = quartet("Cousine");

const FILES: Record<string, string> = Object.fromEntries(
  [INTER, TINOS, COUSINE].flatMap((q) => [
    [q.regular, `${q.regular}-Regular.ttf`],
    [q.bold, `${q.bold}.ttf`],
    [q.italic, `${q.italic}.ttf`],
    [q.boldItalic, `${q.boldItalic}.ttf`],
  ]),
);

type FontRegistry = {
  register: (font: { family: string; src: string }) => void;
};

// react-pdf adds a source on every register() instead of replacing it, so
// each base (a URL in the browser, a folder in tests) is registered once.
const registered = new Set<string>();

export function defaultFontBase(): string {
  return `${window.location.origin}/fonts`;
}

export function registerPdfFonts(Font: FontRegistry, base: string): void {
  if (registered.has(base)) return;
  for (const [family, file] of Object.entries(FILES)) {
    Font.register({ family, src: `${base}/${file}` });
  }
  registered.add(base);
}

// Fresh font objects for one document. react-pdf keeps each loaded font
// across documents, and a glyph Latin and Cyrillic letters share (M and М,
// O and О in Tinos) first met as Cyrillic is then lost from the next
// document's Latin text: an English resume drawn after a Ukrainian one read
// "SU ARY", "EDUCATI" (resume builder R7). Our families are dropped and
// registered again, so their files load afresh — from the browser's cache;
// react-pdf's own standard fonts stay.
export function registerFreshPdfFonts(
  Font: FontRegistry & { getRegisteredFonts: () => Record<string, unknown> },
  base: string,
): void {
  const families = Font.getRegisteredFonts();
  for (const family of Object.keys(FILES)) delete families[family];
  registered.delete(base);
  registerPdfFonts(Font, base);
}

// One PDF at a time. registerFreshPdfFonts swaps the font sources, so a
// document still being laid out while another starts — the live preview
// drawing as the person clicks «Download» — would meet a source not loaded
// yet and fall back to Helvetica, which has no Cyrillic. Every generator
// runs through this queue; a failed one does not stop the next.
let queue: Promise<unknown> = Promise.resolve();
export function onePdfAtATime<T>(draw: () => Promise<T>): Promise<T> {
  const run = queue.then(draw, draw);
  queue = run.catch(() => undefined);
  return run;
}
