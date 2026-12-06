/**
 * src/intro/fx/introCopy.ts — the component copy objects the intro passes down. Owner `road`.
 *
 * Every DESIGN §4 string is read from `COPY` (src/intro/copy.ts, the one source). The shapes
 * are the ones the dev harnesses already built and reviewed (`domA`, `domB`, `domC`), moved
 * here so the real page and the harnesses can share them. The few labels marked PROPOSED are
 * NOT in DESIGN §4 and therefore cannot live in copy.ts; they are listed in REQUESTS for the
 * copy ledger.
 */
import type { ReactNode } from 'react';
import { LEDGER_LEAN_PATH } from '@/design/tokens';
import { B1, B2, B3, B4, B5, COPY, fill, inlineRuns, type BeatCopy } from '@/intro/copy';
import type { BeatCardProps } from '@/intro/BeatCard';
import type { HeroCopy } from '@/intro/Hero';
import type { HudTapeCopy } from '@/intro/HudTape';
import { FULL_LINES, type LoaderCopy } from '@/intro/Loader';
import type { NavCardCopy, NavChapter } from '@/intro/NavCard';
import type { DotoTitleRun, PliesCopy } from '@/intro/Plies';
import type { SpikeCardCopy } from '@/intro/SpikeCard';
import type { IntroFooterCopy } from '@/intro/IntroFooter';
import type { FaqItem } from '@/intro/Faq';
import { EXAMPLE_SOURCE, LIVE_SOURCE, exampleStory } from '@/stage/kit/example';
import { INTRO_SHOT, type IntroData, type LoadLine, type StoryValues } from '@/stage/types';
import { PROOF_ORDER, PROOF_PLAIN } from './proofRows';
import { EXAMPLE_SLOT, isExampleSlot } from './exampleSlot';

const words = (s: string) => s.split(' ');
const CROSSHAIR = words(COPY.hud.crosshair);

export const SLOT_ABSENT = 'Solana slot unavailable'; // DESIGN §7.13's own example
export const MARK_ABSENT = `${COPY.hud.market} mark unavailable`; // PROPOSED
export const FALLBACK = 'FALLBACK'; // types.ts's term
export const STALE = 'STALE'; // ERRATA 2026-12-03 19:10
export const LIVE = COPY.hud.live; // ERRATA 2026-12-04 04:30: the HUD's live mark carries this tag
export const FEEDING = 'FEEDING PAPER'; // ERRATA 2026-12-04 04:33: the feed cut's slit label
export const END_OF_ROLL = 'END OF ROLL'; // ERRATA 2026-12-04 04:40 (d): the footer's last band

export const HERO: HeroCopy = COPY.hero;

export const NAV_COPY: NavCardCopy = {
  brand: COPY.nav.brand,
  brandLabel: `${COPY.nav.brand}, back to the top`, // PROPOSED
  navLabel: 'Intro', // PROPOSED
  how: COPY.nav.links[0],
  proofs: COPY.nav.links[1],
  leaderboard: COPY.nav.links[2],
  faq: COPY.nav.links[3],
  openApp: COPY.nav.cta,
  indexLabel: 'Chapters', // PROPOSED
  menu: 'Menu', // PROPOSED
  menuClose: 'Close menu', // PROPOSED
};

export const NAV_CHAPTERS: readonly NavChapter[] = COPY.nav.index.map(({ label, V }) => ({ label, v: V }));

export const HUD: HudTapeCopy = {
  slot: COPY.hud.slot,
  mark: COPY.hud.market,
  slotRegion: COPY.hud.slotRegion,
  markRegion: COPY.hud.markRegion,
  slotAbsent: SLOT_ABSENT,
  markAbsent: MARK_ABSENT,
  chip: {
    live: COPY.hud.live,
    loading: 'SYNC', // PROPOSED
    cache: STALE,
    fallback: FALLBACK,
    error: 'OFFLINE', // PROPOSED
  },
  locked: COPY.hud.locked,
  liveTag: LIVE,
  staleTag: STALE,
  time: CROSSHAIR[0],
  price: CROSSHAIR[3],
};

export const LOADER: LoaderCopy = {
  header: COPY.loader.header,
  lines: Object.fromEntries(FULL_LINES.map((k, i) => [k, words(COPY.loader.lines[i])[0]])) as Record<LoadLine, string>,
  ok: words(COPY.loader.lines[0]).at(-1) ?? '',
  fallback: FALLBACK,
  slot: words(COPY.loader.slot)[0],
  skip: COPY.loader.skip,
  status: 'Printing the receipt', // PROPOSED
  markAbsent: MARK_ABSENT,
  slotAbsent: SLOT_ABSENT,
  stale: STALE,
  example: 'EXAMPLE', // ERRATA 2026-12-06 01:55: a pinned slot is the example's
};

// ---- beats ------------------------------------------------------------------------------------

/**
 * `src` is the source word a card prints beside its price: `PHOENIX` (`LIVE_SOURCE`) for a live
 * read, `EXAMPLE` (`EXAMPLE_SOURCE`) while the world runs on the example call (`lineValue`).
 */
export type BeatValues = Record<'slot' | 'mark' | 't31' | 'h31' | 'tp' | 'sl' | 'ret' | 'src', string>;

export function beatValues(story: StoryValues, slot: number, mark: number, src: string = LIVE_SOURCE): BeatValues {
  return {
    slot: slot > 0 ? slot.toLocaleString('en-US') : '———,———,———',
    mark: mark.toFixed(2),
    t31: story.t31,
    h31: story.h31.toFixed(2),
    tp: story.tp.toFixed(2),
    sl: story.sl.toFixed(2),
    ret: `+${(story.ret * 100).toFixed(2)}%`,
    src,
  };
}

// ---- the example call (ERRATA 2026-12-04 04:30) -------------------------------------------------
//
// The intro's one example call is an EXAMPLE and says so. It has its OWN entry and its own day, so
// its target and its result (+8.00 %) are the example's, never a figure computed against whatever
// the live mark is on the day a reader arrives (the composer once quoted a target 2.24× the live
// price). The live mark is the HUD's, under its LIVE tag.
//
// THE EXAMPLE IS REAL HISTORY (ERRATA 2026-12-06 01:55 "The example call next to a live mark";
// scr/design/REPIN.md). It is a real Phoenix SOL-PERP call: its entry is the close of a real
// one-minute mark candle on its stamp day, its forty candles are the real one-minute candles after
// that minute, and its result is what the app's own `settle` scores. Every number lives in ONE
// file, src/stage/exampleCall.ts (`EXAMPLE_PIN`), read here through `INTRO_SHOT` (the entry and
// the clock) and `exampleStory` (stage/kit/example.ts: target, stop, BAR, HIGH, the result). No
// line here writes one of those numbers; the one-source guards (src/stage/exampleCall.test.ts and
// src/intro/repin.test.ts) fail on a hand-copy.
//
// SLOTS ON ONE FRAME (ERRATA 2026-12-06 01:55, amends 2026-12-05 15:40 "Autoplay data"). The
// example's slot is the example's too: the gate counter (RoadWorld `counterSlot`, …901), the 2b
// card's SLOT row and the loader's SLOT line when it prints a pinned value all print
// `EXAMPLE_CALL.slot` and carry the EXAMPLE tag; only the HUD reads the live slot. Before this the
// 2b card printed the live slot beside the counter's …901 and the HUD's own, later, live slot:
// three slots in one frame, the pinned one in full ink under "CLOCK · SOLANA SYSVAR".

export const EXAMPLE = 'EXAMPLE';
/**
 * The example's entry, clock and slot: §9.6's pinned dataset (`INTRO_SHOT`, which reads
 * exampleCall.ts), and the slot the scene's gate counter prints on the example's data
 * (`counterSlot`): the EXAMPLE-tagged stand-in, not the real slot of the stamp (ERRATA 2026-12-06
 * 17:00 "The slot stand-in").
 */
export const EXAMPLE_CALL = { mark: INTRO_SHOT.solMark, at: INTRO_SHOT.at, slot: EXAMPLE_SLOT } as const;

/**
 * True when `slot` is the example's own (a pinned stand-in or `?shot`), never a live chain read.
 * The loader's SLOT line tags it EXAMPLE; the HUD's slot tape prints the dash for it on a page whose
 * poll was never answered (HudTape). Defined in ./exampleSlot, which those two import directly.
 */
export { isExampleSlot };
/** The example's day (UTC, `YYYY-MM-DD`, the stamp's date in exampleCall.ts), as the cards print it. */
export const EXAMPLE_DATE = EXAMPLE_CALL.at.slice(0, 10);
/** What the composer and every card that quotes the example carry. */
export const EXAMPLE_TAG = `${EXAMPLE} · ${EXAMPLE_DATE}`;

/**
 * The example's story: its forty REAL one-minute candles after the stamp minute, so BAR {t31},
 * HIGH {h31}, the ticks and the chart are candles anyone can re-read (stage/kit/example.ts, built
 * by `storyFromBars`, which refuses bars that would not earn the contract's first touch at
 * candle 31 and +8.00 %). Pure. Re-exported so IntroExperience and the tests keep one import.
 */
export { exampleStory };

/**
 * The data the 3D world is built on: today's slot, featured call, top five and ridge, with the
 * mark and the clock replaced by the example's, so the tape and the board print the same call
 * the cards quote (ERRATA 01:11's TARGET / ENTRY / RESULT lines, with the example's numbers).
 */
export function exampleData(d: IntroData): IntroData {
  return { ...d, solMark: EXAMPLE_CALL.mark, at: EXAMPLE_CALL.at };
}

/**
 * The values the DOM cards print: the example's numbers. `onExample`: the world runs on
 * `exampleData` (`isExampleData` of the data the stage was booted with); then a card names the
 * EXAMPLE as its price's source, never PHOENIX (`lineValue`), and its SLOT row prints the example's
 * own slot (ERRATA 2026-12-06 01:55), the gate counter's, under the EXAMPLE tag (`quotesExample`).
 * `liveSlot` is printed only by a card on live values (no intro path builds one today).
 * Both branches print the example's MARK, so both keep the EXAMPLE source label: the live branch
 * differs only in its slot, and the example's price is never paired with PHOENIX MARK (ERRATA
 * 2026-12-06 18:06; the dev view domB's `?src=live` is the one caller of that branch, `/` boots
 * the example and never takes it).
 */
export function exampleValues(liveSlot: number, onExample = true): BeatValues {
  return beatValues(exampleStory(), onExample ? EXAMPLE_CALL.slot : liveSlot, EXAMPLE_CALL.mark, EXAMPLE_SOURCE);
}

/**
 * ERRATA 2026-12-04 18:15 on the cards (art pass 2026-12-04 22:20): "an example price is never
 * paired with the word PHOENIX". B3's `SOURCE · PHOENIX MARK` sits under the example's ENTRY,
 * so while the world runs on the example it reads `EXAMPLE MARK`, as the board's and the
 * tape's `EXAMPLE · ENTRY MARK` do; with live values it keeps DESIGN's words.
 */
export const EXAMPLE_MARK = `${EXAMPLE} MARK`;

/** A receipt line's value as a card prints it: the template filled, its source word per `v.src`. */
export function lineValue(value: string, v: Readonly<Partial<BeatValues>>): string {
  const s = fill(value, v);
  return v.src === EXAMPLE_SOURCE ? s.replace(/\bPHOENIX MARK\b/g, EXAMPLE_MARK) : s;
}

/**
 * True when a beat's receipt rows quote a number of the example (its entry, bar, high or result),
 * or its slot when the slot printed is the example's (`slotToo`, the default: every intro path
 * prints the example's slot, ERRATA 2026-12-06 01:55).
 */
export function quotesExample(b: BeatCopy, slotToo = true): boolean {
  const re = slotToo ? /\{(mark|tp|sl|t31|h31|slot)\}|\d%/ : /\{(mark|tp|sl|t31|h31)\}|\d%/;
  return b.lines.some((l) => re.test(l.value));
}

/**
 * ERRATA 2026-12-05 09:15: the Auditor's note as a card or band prints it. In the example state —
 * the desktop card's SOURCE reads EXAMPLE MARK, or the mobile band's caption reads EXAMPLE — a
 * beat with an example note reads that (B3: "says who? — Phoenix, on a live call."), so the
 * example's price is never answered with Phoenix as its source; live values keep DESIGN's words
 * ("says who? — oh. Phoenix."). Same anchor, so the note keeps its hand and its leader.
 */
export function noteOf(b: BeatCopy, onExample: boolean): { text: string; anchor: BeatCopy['marginalia']['anchor'] } {
  const { text, anchor, example } = b.marginalia;
  return { text: onExample && example ? example : text, anchor };
}

/**
 * The composer's last footer line: the example's own entry, target and result, in ERRATA 04:30's
 * words (`entry`, `target`) and the tape imprint's (01:11's TARGET / ENTRY lines), not the field's
 * order-ticket shorthand `TP`. The slip's header carries the EXAMPLE tag and its date. 35 glyphs
 * with the example's numbers: the row SIGNED is seated above (ComposerCard).
 */
export const composerExampleLine = (v: BeatValues): string => `ENTRY ${v.mark} · TARGET ${v.tp} · ${v.ret}`;
/**
 * The scorer slip's caption under the hole: the candles are the example's REAL Phoenix one-minute
 * mark candles after its stamp, from its entry (REPIN §2.2; "1-MIN", not "1M", which reads as a
 * million or a month). The same 58 glyphs the illustrative wording had.
 */
export const scorerExampleCaption = (v: BeatValues): string => `${EXAMPLE_TAG} · PHOENIX 1-MIN CANDLES · ENTRY ${v.mark}`;

/** One BeatCard's props from its §4 beat (domB's helper). */
export function beatProps(
  b: BeatCopy, side: 'L' | 'R', chapterIn: BeatCardProps['chapterIn'], chapterHold: BeatCardProps['chapterHold'],
  v: BeatValues, featuredId: string | null,
): Omit<BeatCardProps, 'children'> {
  return {
    n: b.n,
    side,
    chapterIn,
    chapterHold,
    eyebrow: b.eyebrow,
    title: b.title.length === 2 ? [b.title[0], b.title[1]] : [b.title[0]],
    body: b.body,
    lines: [
      { label: b.lines[0].label, value: lineValue(b.lines[0].value, v) },
      { label: b.lines[1].label, value: lineValue(b.lines[1].value, v) },
    ],
    // `null` is "the feed has no featured call": BeatCard takes the beat's fallback on null, so it
    // is passed through, not folded into `undefined` — folded, B2 linked to a literal
    // `/c/{featuredId}` (ERRATA 2026-12-04 14:55, measured on the desktop card).
    cta: { ...b.cta, featuredId: b.cta.fallback ? featuredId : undefined },
    // SOURCE reads EXAMPLE MARK exactly when `v.src` is the example's (`lineValue`).
    marginalia: noteOf(b, v.src === EXAMPLE_SOURCE),
    example: quotesExample(b, v.src === EXAMPLE_SOURCE) ? EXAMPLE_TAG : undefined,
  };
}

export const BEATS = { B1, B2, B3, B4, B5 } as const;

// ---- spike, plies, footer (domC) ----------------------------------------------------------------

type Run = string | { strong: string } | { code: string };
function runs(s: string): Run[] {
  return inlineRuns(s).map((r) => (r.t === 'strong' ? { strong: r.s } : r.t === 'code' ? { code: r.s } : r.s));
}
function dotoTitle(s: string): DotoTitleRun[] {
  return inlineRuns(s).flatMap((r): DotoTitleRun[] => {
    if (r.t === 'code') return [{ code: r.s }];
    const m = /^(\d+)(\D[\s\S]*)$/.exec(r.s);
    return m ? [{ num: Number(m[1]) }, m[2]] : [r.s];
  });
}

export const SPIKE_COPY: SpikeCardCopy = {
  eyebrow: COPY.spike.eyebrow,
  title: COPY.spike.title,
  body: runs(COPY.spike.body),
  lines: COPY.spike.lines.map((l) => ({ label: l.label, value: Number(l.value) })),
  cta: COPY.spike.cta,
  marginalia: COPY.spike.marginalia,
};

export const FOOTER_COPY: IntroFooterCopy = { ...COPY.footer, endOfRoll: END_OF_ROLL };
export const MANIFESTO_LINES: readonly string[] = COPY.manifesto;
const FAQ: readonly FaqItem[] = COPY.faq.map(({ q, a }) => ({ q, a: runs(a) }));

export const PROOF_ROWS: ReadonlyArray<{ name: string; plain: string }> =
  PROOF_ORDER.map((name) => ({ name, plain: PROOF_PLAIN[name] ?? name }));

export const PLIES_COPY: PliesCopy = {
  leaderboard: {
    stub: COPY.plies.tabs[0],
    aside: COPY.plies.leaderboard.aside,
    columns: ['#', 'Caller', 'Calls', 'Win rate', 'Avg / call'], // the app's own table head
    empty: COPY.plies.leaderboard.empty,
    emptyHref: '/new',
    cta: COPY.plies.leaderboard.cta,
    ctaHref: '/leaderboard',
    // the example rule over seeded rows and the DEMO tag (ERRATA 2026-12-04 22:20; app8)
    example: COPY.plies.leaderboard.example,
    demo: COPY.plies.leaderboard.demo,
  },
  proofs: {
    stub: COPY.plies.tabs[1],
    title: dotoTitle(COPY.plies.proofs.title),
    rows: [...PROOF_ROWS],
    foot: COPY.plies.proofs.foot,
    source: COPY.plies.proofs.link,
    sourceHref: LEDGER_LEAN_PATH,
    sheetTitle: LEDGER_LEAN_PATH.slice(LEDGER_LEAN_PATH.lastIndexOf('/') + 1),
  },
  questions: { stub: COPY.plies.tabs[2], aside: COPY.plies.questions.aside, faq: FAQ },
};

export type ProofExplorerNode = ReactNode;
