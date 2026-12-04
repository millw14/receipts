// og/fonts.ts — the OG cards' faces (DESIGN §8.2 `og/fonts.ts`, §8.3). Owner `app2`.
//
// Satori reads TTF/OTF/WOFF, never woff2, so the cards carry their own static
// TTFs, all OFL, committed under `src/components/og/fonts/` and read with
// `readFile` — no request-time font fetch:
//
//   Doto-700.ttf                  Doto, wght 700 (static Doto has ROND 0 only, so
//                                 the OG wordmark is square-dotted; ERRATA)
//   MartianMono-500.ttf           Martian Mono, wght 500
//   Newsreader-Italic-400.ttf     Newsreader, ital,wght@1,400
//   BigShouldersStencil-800.ttf   Big Shoulders Stencil, wght 800
//
// Until a file is committed, that one face falls back to the Google Fonts CSS2
// TTF it was cut from, fetched once per server process — the exact request the
// previous version of this file made for every face — so a missing file never
// blanks a share card. The fallback is logged once per face so it is visible.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * The weights the OG cards may ask for. The union is wider than the four
 * registered faces on purpose (§8.2 "the weight union widens to include 600
 * and 850"): 850 is Doto's small-size weight (§5.3) and 600 Martian's strong
 * rows, and Satori resolves a requested weight to the nearest registered face.
 */
export type OgWeight = 400 | 500 | 600 | 700 | 800 | 850;

/** What Satori registers: a face, its real weight and style. */
type SatoriWeight = 400 | 500 | 700 | 800;
export type OgFont = { name: string; data: ArrayBuffer; weight: SatoriWeight; style: "normal" | "italic" };

/** The four faces, by the family names the cards set in `fontFamily`. */
export const OG_FACE = {
  doto: "Doto",
  mono: "Martian Mono",
  news: "Newsreader",
  stencil: "Big Shoulders Stencil",
} as const;

const SPECS: { file: string; name: string; weight: SatoriWeight; style: OgFont["style"]; css2: string }[] = [
  { file: "Doto-700.ttf", name: OG_FACE.doto, weight: 700, style: "normal", css2: "Doto:wght@700" },
  { file: "MartianMono-500.ttf", name: OG_FACE.mono, weight: 500, style: "normal", css2: "Martian+Mono:wght@500" },
  { file: "Newsreader-Italic-400.ttf", name: OG_FACE.news, weight: 400, style: "italic", css2: "Newsreader:ital,wght@1,400" },
  {
    file: "BigShouldersStencil-800.ttf",
    name: OG_FACE.stencil,
    weight: 800,
    style: "normal",
    css2: "Big+Shoulders+Stencil:wght@800",
  },
];

const DIR = join(process.cwd(), "src", "components", "og", "fonts");

async function fromGoogle(css2: string): Promise<ArrayBuffer> {
  const css = await fetch(`https://fonts.googleapis.com/css2?family=${css2}`).then((r) => r.text());
  const url = css.match(/src:\s*url\(([^)]+)\)\s*format\('(?:truetype|opentype)'\)/)?.[1];
  if (!url) throw new Error(`No TTF for ${css2}`);
  return fetch(url).then((r) => r.arrayBuffer());
}

async function one(s: (typeof SPECS)[number]): Promise<ArrayBuffer> {
  try {
    const buf = await readFile(join(DIR, s.file));
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    console.warn(`[og/fonts] ${s.file} is not committed; using the Google Fonts TTF for ${s.css2}`);
    return fromGoogle(s.css2);
  }
}

let cached: Promise<OgFont[]> | null = null;

export function ogFonts(): Promise<OgFont[]> {
  if (!cached) {
    cached = Promise.all(
      SPECS.map(async (s) => ({ name: s.name, weight: s.weight, style: s.style, data: await one(s) })),
    ).catch((e) => {
      cached = null;
      throw e;
    });
  }
  return cached;
}
