/**
 * src/intro/copy.ts — every string the intro prints, organised by DESIGN §4's sections.
 * Owner `domB`.
 *
 * THE ONE SOURCE. Every component in the intro — domA's loader, nav, HUD and hero, domC's
 * spike card, manifesto, plies and footer, road's hand-off, and domB's own cards — reads its
 * copy from here, so a string is edited in exactly one place and `copy.test.ts` pins the
 * whole object with a snapshot.
 *
 * VERBATIM. Each leaf is copied character for character from DESIGN.md §4 — straight
 * apostrophes (DESIGN uses no curly quotes), U+00B7 middle dots, U+2026 ellipses, U+2192
 * arrows, U+2193 / U+2198 arrows, U+2014 em dashes and U+2265 `≥` exactly as printed there.
 * `copy.test.ts` asserts the code points of the load-bearing ones, and the mechanical diff
 * against DESIGN.md is a script, not an eyeball (see the domB report).
 *
 * TEMPLATES. `{name}` marks a live value that the consumer substitutes with `fill()`. Where
 * DESIGN prints a fallback inside the braces — the loader's `{142.31}` and
 * `{312,447,901}` — the braces are kept as DESIGN prints them, and the fallback is the
 * value to show before the first poll.
 *
 * INLINE MARKS. Three marks are kept exactly as DESIGN writes them, because they carry
 * meaning the renderer must honour: `*word*` is the Auditor's italic emphasis ("anyone can
 * *say* that."), `**…**` is bold, and a backtick pair is the inline-code face (`sorry`,
 * `/api/verify`). `inlineRuns()` splits a string into those runs; nothing else parses them.
 *
 * World ID appears ONLY in the FAQ answer that calls it the next step — it is roadmap,
 * never a claim. Solflare is named first in beat 1's composer footer and in the first FAQ.
 */
/**
 * BUILD-PLAN's DOM-props block (`type ReceiptLine = { label; value }`) was never transcribed
 * into the frozen `src/stage/types.ts`, so the DOM prop types live with their owners: this
 * one here, `BeatCardProps` in BeatCard.tsx, `ComposerCardProps` in ComposerCard.tsx.
 */
export type ReceiptLine = { label: string; value: string };

/** Replace every `{key}` in `t` with `v[key]`; an unknown key is left as written. */
export function fill(t: string, v: Record<string, string | number>): string {
  return t.replace(/\{([a-zA-Z0-9]+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));
}

export type InlineRun = { t: 'text' | 'em' | 'strong' | 'code'; s: string };

/** Split DESIGN's three inline marks (`**bold**`, `*em*`, `` `code` ``) into runs. */
export function inlineRuns(s: string): InlineRun[] {
  const out: InlineRun[] = [];
  const re = /\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`/g;
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m.index > last) out.push({ t: 'text', s: s.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ t: 'strong', s: m[1] });
    else if (m[2] !== undefined) out.push({ t: 'em', s: m[2] });
    else out.push({ t: 'code', s: m[3] });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ t: 'text', s: s.slice(last) });
  return out;
}

/** The same string with the marks removed: what a screen reader and a fit count see. */
export const plainText = (s: string): string => inlineRuns(s).map((r) => r.s).join('');

// ---------------------------------------------------------------------------
// §4.1 Loader
// ---------------------------------------------------------------------------
export const LOADER = {
  skip: 'Skip intro → Open the app',
  header: 'RECEIPTS',
  rule: '------------------------',
  /** The six printed lines, in print order. The MARK value is live, 142.31 the fallback. */
  lines: [
    'PAPER .............. OK',
    'INK ................ OK',
    'PRINTER ............ OK',
    'PEOPLE ............. OK',
    'CLOCK .............. OK',
    'MARK ........... {142.31}',
  ],
  /** The footer under the closing rule. The slot is live; 312,447,901 is the fallback. */
  slot: 'SLOT {312,447,901}',
  /** §4.1's short re-entry form prints these three of the six, in this order. */
  shortLines: ['PAPER', 'INK', 'CLOCK'],
} as const;

// ---------------------------------------------------------------------------
// §4.2 Nav card and HUD
// ---------------------------------------------------------------------------
export const NAV_COPY = {
  brand: 'Receipts',
  links: ['HOW IT WORKS', 'PROOFS', 'LEADERBOARD', 'FAQ'],
  cta: 'Open the app',
  /** The `HOW IT WORKS` chapter index: label and the V each row jumps to. */
  index: [
    { label: '① say it once', V: 3.0 },
    { label: '② no take-backs', V: 5.9 },
    { label: '③ no cherry-picked fills', V: 8.0 },
    { label: '④ the market grades it', V: 9.4 },
    { label: '⑤ copy that', V: 11.2 },
  ],
} as const;

export const HUD = {
  slot: 'SLOT',
  market: 'SOL-PERP',
  live: 'LIVE',
  crosshair: 'T {hh:mm:ss} · P {price}',
  /** The tapes' landmark names, read aloud before their content (r17 a11y): a bare "SLOT, complementary" said nothing. */
  slotRegion: 'Live Solana slot',
  markRegion: 'Live SOL-PERP mark from Phoenix',
  /** The SSR absent state, as DotoNum draws it (§7.13); listed so a diff sees both rows. */
  ssrMark: '———.——',
  ssrSlot: '———,———,———',
} as const;

// ---------------------------------------------------------------------------
// §4.3 Hero
// ---------------------------------------------------------------------------
export const HERO = {
  title: 'Receipts,',
  line2: "or it didn't happen.",
  subline: "Trade calls stamped on Solana at Phoenix's mark price. Scored by candles. Copied in one tap.",
  cue: 'FOLLOW ONE CALL ↓',
  annotation: "screenshots don't count.",
  /** ERRATA 2026-12-06 16:50: scoring reads Phoenix's candles, not the chain; the call is stamped on it. */
  strap: 'PRICES FROM PHOENIX · SIGNED IN YOUR WALLET · STAMPED ON SOLANA',
  /** ERRATA 2026-12-05 10:40: the stills path's one line on a phone held sideways. */
  turn: 'Turn your phone for the full story.',
} as const;

// ---------------------------------------------------------------------------
// §4.4–§4.9 Beat cards
// ---------------------------------------------------------------------------
export interface BeatCopy {
  n: 1 | 2 | 3 | 4 | 5;
  eyebrow: string;
  /** Authored line breaks (§4.4's fit table). The final period is a `.r-dp`, never a glyph. */
  title: readonly [string] | readonly [string, string];
  body: string;
  /** Label and value; the dotted leader between them is drawn, not typed. */
  lines: readonly [ReceiptLine, ReceiptLine];
  /** The two lines exactly as DESIGN prints them, leaders included, for the diff. */
  raw: readonly [string, string];
  cta: { label: string; href?: string; handoff?: boolean; fallback?: { label: string; href: string } };
  /**
   * The Auditor's note. `example`, when set, is what the note reads while the card or band
   * shows the example call (SOURCE reads EXAMPLE MARK, or the band's caption reads EXAMPLE):
   * ERRATA 2026-12-05 09:15 — an example price is never paired with Phoenix as its source.
   */
  marginalia: { text: string; anchor: 'pad' | 'audHead' | 'c31top' | 'phone'; example?: string };
  /**
   * The short body: the FIRST SENTENCE of `body`, verbatim — what the mobile band prints
   * (ERRATA 2026-12-03 19:03). DERIVED by `firstSentence()`, never authored, so it cannot
   * drift from the body it shortens and no copy exists outside §4.
   */
  short: string;
}

/**
 * The first sentence of `s`, verbatim: everything up to and including the first `.`, `!` or
 * `?` that is followed by whitespace and a capital letter (or ends the string). §4's bodies
 * contain no abbreviation that would end a sentence early; `copy.test.ts` pins all five.
 */
export function firstSentence(s: string): string {
  const m = /^[\s\S]*?[.!?](?=\s+[A-Z]|$)/.exec(s);
  return m ? m[0] : s;
}

/** A beat as authored, plus its derived `short`. */
const beat = (b: Omit<BeatCopy, 'short'>): BeatCopy => ({ ...b, short: firstSentence(b.body) });

export const B1: BeatCopy = beat({
  n: 1,
  eyebrow: '① say it once',
  title: ['Call it.'],
  body: "Pick any Phoenix perp: long or short, a target, a stop, a horizon and one line of thesis. Then sign one Solana transaction. That's the whole ritual.",
  lines: [
    { label: 'MEMO', value: 'RCPT1 · SOL · LONG' },
    { label: 'COST', value: 'ONE SIGNATURE' },
  ],
  raw: ['MEMO ........ RCPT1 · SOL · LONG', 'COST ........ ONE SIGNATURE'],
  cta: { label: 'Write a call', href: '/new' },
  marginalia: { text: 'anyone can *say* that.', anchor: 'pad' },
});

export const B2: BeatCopy = beat({
  n: 2,
  eyebrow: '② no take-backs',
  title: ['Stamped on', 'Solana.'],
  body: "Your call lands in a block, with a slot and a timestamp from Solana's own clock. Nobody can backdate it, edit it or quietly delete it. Not us, not you.",
  lines: [
    { label: 'SLOT', value: '{slot}' },
    { label: 'CLOCK', value: 'SOLANA SYSVAR' },
  ],
  raw: ['SLOT ........ {slot}', 'CLOCK ....... SOLANA SYSVAR'],
  cta: { label: 'See a live receipt', href: '/c/{featuredId}', fallback: { label: 'Open the app', href: '/app' } },
  marginalia: { text: "…that's Solana's clock. not theirs.", anchor: 'audHead' },
});

export const B3: BeatCopy = beat({
  n: 3,
  eyebrow: '③ no cherry-picked fills',
  title: ['Priced at', 'the mark.'],
  body: "Your entry is Phoenix's mark price at the first moment after your slot. Not your fill, and not the wick you wish you'd caught. Confirm late and you get that minute's close.",
  lines: [
    { label: 'ENTRY', value: '{mark}' },
    { label: 'SOURCE', value: 'PHOENIX MARK' },
  ],
  raw: ['ENTRY ....... {mark}', 'SOURCE ...... PHOENIX MARK'],
  cta: { label: 'Open the app', handoff: true },
  marginalia: { text: 'says who? — oh. Phoenix.', anchor: 'audHead', example: 'says who? — Phoenix, on a live call.' },
});

export const B4: BeatCopy = beat({
  n: 4,
  eyebrow: '④ the market grades it',
  title: ['Scored by', 'candles.'],
  body: "Phoenix's one-minute candles settle every call. The first touch of target or stop decides it, and a candle that hits both counts as the stop. Returns are unlevered, so anyone can rerun the score.",
  lines: [
    { label: 'BAR', value: '{t31} · HIGH {h31}' },
    { label: 'RESULT', value: 'TARGET HIT +8.00%' },
  ],
  raw: ['BAR ......... {t31} · HIGH {h31}', 'RESULT ...... TARGET HIT +8.00%'],
  cta: { label: 'See the leaderboard', href: '/leaderboard' },
  marginalia: { text: 'fine. it hit.', anchor: 'c31top' },
});

export const B5: BeatCopy = beat({
  n: 5,
  eyebrow: '⑤ copy that',
  title: ['Copy in', 'one tap.'],
  body: "Copy any call on Phoenix perps: an isolated-margin market order with the caller's target and stop attached. Callers registered as Phoenix Flight builders earn a builder fee, 5 bps by default, on every copy.",
  lines: [
    { label: 'ORDER', value: 'ISOLATED · TP/SL ATTACHED' },
    // H18-01: the fee reaches the caller only when they are a registered Flight builder (else the
    // platform's builder, else nobody); the body says so, and the line says it too.
    { label: 'BUILDER FEE', value: '5 BPS → REGISTERED CALLER' },
  ],
  raw: ['ORDER ....... ISOLATED · TP/SL ATTACHED', 'BUILDER FEE . 5 BPS → REGISTERED CALLER'],
  cta: { label: 'Open the app', handoff: true },
  marginalia: { text: '…copying it.', anchor: 'phone' },
});

export const BEATS = [B1, B2, B3, B4, B5] as const;

/** Beat 1's composer card (§4.5). `field` is typed glyph by glyph during the hold. */
export const COMPOSER = {
  header: 'DRAFT · RCPT1',
  field: 'LONG SOL · TP {tp} · SL {sl} · 24H',
  button: 'Sign',
  signer: 'SIGNER 8xQm…3fRa · 1 SIGNATURE',
  /** ERRATA 2026-12-06 16:50: the second line ('ILLUSTRATIVE CALL · LIVE SLOT & MARK') printed nowhere
   *  (the slip's last line is always the example's own, fx/introCopy composerExampleLine) and is gone. */
  footer: ['SIGN IN SOLFLARE · PHANTOM · BACKPACK'],
  stamp: 'SIGNED',
  /** P1: rendered only when the heat lens ships (§2.6); never otherwise. */
  lensHint: 'hover: what you actually sign ↘',
} as const;

/** Beat 2's imprint, speckled onto the tape by the stamp's die (§4.6). */
export const IMPRINT = { text: 'ON RECORD · SLOT {slot}' } as const;

/**
 * Beat 3's board (§4.7): its 5 × 7 dot table prints exactly these two rows and never a `%`.
 * One space after `SOL-PERP`, as DESIGN prints it; the board (kitB) should read row 1 from
 * here rather than hard-code it (it currently writes `SOL-PERP  ${mark}`, two spaces).
 */
export const BOARD = { rows: ['SOL-PERP {mark}', 'PHOENIX MARK · SLOT {slot}'] } as const;

/** Beat 4's caption and scorer's slip (§4.8). */
export const SCORER = {
  // ERRATA 2026-12-06 16:50: the caption ('ILLUSTRATIVE CANDLES · LIVE ENTRY {mark}') printed nowhere;
  // beat 4 captions the example from fx/introCopy scorerExampleCaption.
  lines: ['BAR {t31} · HIGH {h31}', '≥ TARGET {tp}', '→ +8.00% · FIRST TOUCH'],
  stamp: 'TARGET HIT',
} as const;

/** Beat 5's copy ticket (§4.9). The presets and the 3× default match the app's TakePanel. */
export const TICKET = {
  header: 'COPY ORDER · TICKET 7Q2X',
  amounts: '10 · 25 · 50 · 100 USDC',
  presets: [10, 25, 50, 100],
  unit: 'USDC',
  ruler: '1× · 2× · 3× · 5× · 10×',
  ticks: ['1×', '2×', '3×', '5×', '10×'],
  lev: 3,
  rows: ['LONG SOL-PERP · TP {tp} · SL {sl}', 'BUILDER FEE · 5 BPS → REGISTERED CALLER'],
  button: 'Copy on Phoenix',
  stamp: 'COPIED',
} as const;

// ---------------------------------------------------------------------------
// §4.10 Aerial
// ---------------------------------------------------------------------------
export const AERIAL = {
  line1: 'EVERY CALL STAYS ON THE LAND.',
  /** Line 1 when the older roads are cut (cut order #5). */
  line1Cut: 'EVERY CALL STAYS ON YOUR SCORECARD.',
  line2: 'TARGET HIT · STOPPED OUT · EXPIRED · ON RECORD',
  /** Line 2's four phrases, each preceded by a swatch in its own stamp ink, in this order. */
  outcomes: [
    { label: 'TARGET HIT', tone: 'long' },
    { label: 'STOPPED OUT', tone: 'short' },
    { label: 'EXPIRED', tone: 'void' },
    { label: 'ON RECORD', tone: 'violet' },
  ],
  line3: 'illustrative plain · your scorecard keeps every call, losers included',
} as const;

// ---------------------------------------------------------------------------
// §4.11 The spike's proof card
// ---------------------------------------------------------------------------
export const SPIKE = {
  eyebrow: "don't trust. verify.",
  title: ['Proven, not', 'promised.'],
  body: 'Memos already prove what you said and when. The optional ledger can keep your calls in an append-only Solana program written in Lean 4 and compiled to sBPF with lean-svm: 25 machine-checked theorems, zero `sorry`. **Not deployed yet; tested end to end on a local validator.**',
  lines: [
    { label: 'THEOREMS', value: '25' },
    { label: 'SORRY', value: '0' },
  ],
  raw: ['THEOREMS .... 25', 'SORRY ....... 0'],
  cta: 'Read Ledger.lean',
  marginalia: "ok. that's actually checkable.",
} as const;

// ---------------------------------------------------------------------------
// §4.12 Manifesto (21 rows; the `=` and `-` rows are drawn dot rules, not typed)
// ---------------------------------------------------------------------------
export const MANIFESTO = [
  'RECEIPTS',
  '================================',
  'EVERYONE CALLED THE BOTTOM.',
  'NOBODY CAN PROVE IT.',
  '--------------------------------',
  'Screenshots get cropped.',
  'Posts get deleted.',
  "Wins get remembered. Losses don't.",
  '--------------------------------',
  'SIGNED .............. by the caller',
  'TIMED ............... by Solana',
  'PRICED .............. by Phoenix',
  'SCORED .............. by the candles',
  'KEPT ................ for good',
  '--------------------------------',
  'ITEMS 1 · EDITS 0 · DELETES 0',
  "If you were right, you'll have the receipt.",
  "If you weren't, so will everyone else.",
  '================================',
  "RECEIPTS, OR IT DIDN'T HAPPEN.",
  'x ________________',
] as const;

// ---------------------------------------------------------------------------
// §4.13 Carbon plies and the FAQ
// ---------------------------------------------------------------------------
export const PLIES = {
  tabs: ['LEADERBOARD', 'PROOFS', 'QUESTIONS'],
  leaderboard: {
    aside: 'every call counts. losers too.',
    empty: 'No settled calls yet. Be the first.',
    cta: 'Full leaderboard',
    // ERRATA 2026-12-04 22:20: the rule over the seeded rows, and their tag. Not DESIGN §4 copy:
    // the app's (components/ui/ExampleRule's EXAMPLE_RULE, DESIGN §8.0's demo line), so the ply
    // and /app say it in the same words. copy.test.ts pins the two together.
    example: { word: 'EXAMPLE', line: 'Seeded rows, overprinted DEMO. Not real calls.' },
    demo: 'DEMO',
  },
  proofs: {
    title: '25 theorems. Zero `sorry`.',
    example: 'post_append_only .... a call can be added, never edited or removed',
    foot: "25 THEOREMS · 0 SORRY · LEAN'S 3 STANDARD AXIOMS",
    link: 'Read the source',
  },
  questions: { aside: 'still unsure?' },
} as const;

export const FAQ = [
  {
    q: 'Do you hold my funds?',
    a: "No. We build every transaction for you and simulate all but the first Phoenix deposit, and you sign each one in your own wallet. A copy is an order on your own Phoenix account. **Works in Solflare's in-app browser on mobile.**",
  },
  { q: 'Do I have to trade to post a call?', a: 'No. A call is one signed memo. Trading is optional.' },
  { q: 'What happens when my call loses?', a: "It stays on your scorecard. That's the point." },
  {
    q: 'Can a caller delete a bad call?',
    a: 'No. The memo stays on Solana and scorecards include every call; `/api/verify` rebuilds any scorecard from the chain.',
  },
  {
    q: "Can't someone just use ten wallets?",
    a: "**Each wallet's record is complete, losers included. Tying wallets to one human is the next step, and World ID is the way we'd do it. It isn't built yet.**",
  },
  {
    q: "Why Phoenix's mark and not my fill?",
    a: "It's one reference for everyone: the entry is our server's reading of Phoenix's mark at your slot, the same for you and every reader, and anyone can check it against that minute's public candle.",
  },
  {
    q: 'How is a call scored?',
    a: 'Against Phoenix one-minute candles after the call. First touch of target or stop settles it; if one candle hits both, the stop wins. Returns are unlevered.',
  },
  {
    q: 'What do callers earn?',
    a: 'Register as a Phoenix Flight builder on your scorecard, and copies of your calls pay you the builder fee, 5 bps by default.',
  },
] as const;

// ---------------------------------------------------------------------------
// §4.14 End-of-roll footer
// ---------------------------------------------------------------------------
/** The caller ledger is written only when its program id is set (the app's Footer, lib/ledger). */
const LEDGER_ON = !!process.env.NEXT_PUBLIC_RECEIPTS_PROGRAM_ID;

export const FOOTER = {
  title: 'Make the call.',
  cta: 'Open the app',
  smallPrint: [
    'RETURN POLICY: NONE. ALL CALLS ARE FINAL.',
    'People make the calls. The chain keeps them.',
    // H18-04: as the app's Footer says it — the ledger is named only where its program is set.
    `Built on Phoenix perps · stamped on Solana · ${LEDGER_ON ? 'ledger in Lean 4 via lean-svm' : 'Lean 4 ledger not deployed here'} · Solana Foundation Perps & Prediction Markets Hackathon, Dec 2026.`,
    'Calls are opinions, not financial advice. Copies are your own trades on Phoenix, which is not offered to US persons.',
  ],
} as const;

// ---------------------------------------------------------------------------
// §4.15 Hand-off
// ---------------------------------------------------------------------------
export const HANDOFF = {
  stamp: 'OPENING',
  slit: 'PRINTING YOUR TAPE…',
} as const;

/** Everything, by section — what `copy.test.ts` snapshots. */
export const COPY = {
  loader: LOADER,
  nav: NAV_COPY,
  hud: HUD,
  hero: HERO,
  beats: BEATS,
  composer: COMPOSER,
  imprint: IMPRINT,
  board: BOARD,
  scorer: SCORER,
  ticket: TICKET,
  aerial: AERIAL,
  spike: SPIKE,
  manifesto: MANIFESTO,
  plies: PLIES,
  faq: FAQ,
  footer: FOOTER,
  handoff: HANDOFF,
} as const;
