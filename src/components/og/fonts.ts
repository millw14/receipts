// TTF fonts for ImageResponse (Satori can't read woff2). Fetched from
// Google Fonts once per server process and reused.

type Font = { name: string; data: ArrayBuffer; weight: 300 | 400 | 500 | 700 | 800; style: "normal" };

const SPECS: [family: string, weight: Font["weight"]][] = [
  ["Host Grotesk", 300],
  ["Host Grotesk", 500],
  ["Martian Mono", 400],
  ["Martian Mono", 700],
  ["Doto", 800],
  ["Big Shoulders Stencil", 800],
];

async function one(family: string, weight: number): Promise<ArrayBuffer> {
  const css = await fetch(
    `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}:wght@${weight}`,
  ).then((r) => r.text());
  const url = css.match(/src:\s*url\(([^)]+)\)\s*format\('(?:truetype|opentype)'\)/)?.[1];
  if (!url) throw new Error(`No TTF for ${family} ${weight}`);
  return fetch(url).then((r) => r.arrayBuffer());
}

let cached: Promise<Font[]> | null = null;

export function ogFonts(): Promise<Font[]> {
  if (!cached) {
    cached = Promise.all(
      SPECS.map(async ([name, weight]) => ({ name, weight, style: "normal" as const, data: await one(name, weight) })),
    ).catch((e) => {
      cached = null;
      throw e;
    });
  }
  return cached;
}
