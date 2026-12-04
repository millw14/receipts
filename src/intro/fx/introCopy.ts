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
import type { LoadLine, StoryValues } from '@/stage/types';
import { PROOF_ORDER, PROOF_PLAIN } from './proofRows';

const words = (s: string) => s.split(' ');
const CROSSHAIR = words(COPY.hud.crosshair);

export const SLOT_ABSENT = 'Solana slot unavailable'; // DESIGN §7.13's own example
export const MARK_ABSENT = `${COPY.hud.market} mark unavailable`; // PROPOSED
export const FALLBACK = 'FALLBACK'; // types.ts's term
export const STALE = 'STALE'; // ERRATA 2026-12-03 19:10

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
};

// ---- beats ------------------------------------------------------------------------------------

export type BeatValues = Record<'slot' | 'mark' | 't31' | 'h31' | 'tp' | 'sl', string>;

export function beatValues(story: StoryValues, slot: number, mark: number): BeatValues {
  return {
    slot: slot > 0 ? slot.toLocaleString('en-US') : '———,———,———',
    mark: mark.toFixed(2),
    t31: story.t31,
    h31: story.h31.toFixed(2),
    tp: story.tp.toFixed(2),
    sl: story.sl.toFixed(2),
  };
}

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
      { label: b.lines[0].label, value: fill(b.lines[0].value, v) },
      { label: b.lines[1].label, value: fill(b.lines[1].value, v) },
    ],
    cta: { ...b.cta, featuredId: b.cta.fallback ? (featuredId ?? undefined) : undefined },
    marginalia: b.marginalia,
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

export const FOOTER_COPY: IntroFooterCopy = COPY.footer;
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
