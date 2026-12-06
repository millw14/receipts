/**
 * src/intro/polishR1.test.ts — the pure halves of the introR polish round (checker r1's POLISH
 * items on the 2026-12-06 01:55 / 2026-12-05 22:45 intro work). Owner `intro` (r12).
 *
 *   the hand-off      the band an arriving band replaces un-writes its eyebrow at once
 *   the mark tape     rests like the slot tape (errata0155's (b) block pins the shared half)
 *   the slot tape     a stand-in for an unanswered poll prints the dash; `?shot` keeps its digits
 *   a late CLOCK      the loader's CLOCK line follows the poll until the tape leaves
 *   the short hero    without touch, the stills hero centres its headline row above the cue
 *   isExampleSlot     one definition, used by the loader and the HUD
 *
 * The measured halves (frames, per-frame reads) are the harnesses' in scr/out/introR/pol.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { INTRO_FALLBACK, INTRO_SHOT } from '@/stage/types';
import { HudTape, type HudTapeCopy } from './HudTape';
import {
  ARRIVE_EB_AT_S, ARRIVE_EB_MAX_S, ARRIVE_NUM_AT_S, ARRIVE_NUM_S, ARRIVE_OUT_S, RCPT_ARRIVE_AT_S,
} from './MobileBand';
import { EXAMPLE_SLOT, isExampleSlot } from './fx/exampleSlot';
import { EXAMPLE_CALL, isExampleSlot as isExampleSlotCopy } from './fx/introCopy';
import { DOC_CSS } from './fx/IntroDoc';
import { SHORT_LANDSCAPE_MQ, TOUCH_MQ } from './gate';
import { INITIAL_FEED, standInFeed, type IntroFeed } from './useIntroData';

const read = (...p: string[]): string => readFileSync(join(process.cwd(), 'src', ...p), 'utf8');

const COPY: HudTapeCopy = {
  slot: 'SLOT',
  mark: 'SOL-PERP',
  slotAbsent: 'Solana slot unavailable',
  markAbsent: 'SOL-PERP mark unavailable',
  chip: { loading: 'SYNC', live: 'LIVE', cache: 'STALE', fallback: 'FALLBACK', error: 'OFFLINE' },
  locked: 'LOCKED',
  time: 'T',
  price: 'P',
};
const dashes = (html: string) => (html.match(/class="[^"]*\br-num-dash\b/g) ?? []).length;
const text = (html: string) => html.replace(/<[^>]*>/g, '');
const tape = (side: 'L' | 'R', feed: IntroFeed) => renderToString(createElement(HudTape, { side, copy: COPY, feed }));

describe('isExampleSlot — one definition', () => {
  it('is the example call\'s slot, re-exported by introCopy beside EXAMPLE_CALL', () => {
    expect(EXAMPLE_SLOT).toBe(INTRO_SHOT.slot);
    expect(EXAMPLE_CALL.slot).toBe(EXAMPLE_SLOT);
    expect(isExampleSlotCopy).toBe(isExampleSlot);
    expect(isExampleSlot(INTRO_SHOT.slot)).toBe(true);
    // controls: no slot, the absent slot, a real chain slot
    expect(isExampleSlot(null)).toBe(false);
    expect(isExampleSlot(0)).toBe(false);
    expect(isExampleSlot(477_000_123)).toBe(false);
  });

  it('the loader and the HUD both ask it (no inline comparison left)', () => {
    const loader = read('intro', 'Loader.tsx');
    expect(loader).toContain("import { isExampleSlot } from './fx/exampleSlot';");
    expect(loader).not.toContain('slot === INTRO_SHOT.slot');
    const hud = read('intro', 'HudTape.tsx');
    expect(hud).toContain("import { isExampleSlot } from './fx/exampleSlot';");
  });
});

describe('the HUD slot tape — a pinned stand-in is not a chain read', () => {
  // `?autoplay=1` with /api/intro unreachable: the poll asked (polls 1), never answered (okAt null).
  const never: IntroFeed = { ...INITIAL_FEED, data: INTRO_FALLBACK, phase: 'error', okAt: null, failures: 1, polls: 1 };

  it('prints the absent dashes for the stand-in slot, relabelled FALLBACK or not, as the mark does', () => {
    for (const relabel of [true, false]) {
      const feed = standInFeed(never, INTRO_SHOT, relabel);
      expect(feed.data.slot).toBe(INTRO_SHOT.slot); // the stand-in is there…
      const l = tape('L', feed);
      expect(dashes(l)).toBe(9); // …and the tape does not print it
      expect(text(l)).not.toContain('312');
      expect(l).toContain('Solana slot unavailable');
      expect(dashes(tape('R', feed))).toBe(5); // the mark beside it: the same dash
    }
  });

  it('matches / in the same outage (never answered, no stand-in): the dash', () => {
    expect(dashes(tape('L', never))).toBe(9);
  });

  it('?shot asks nothing and keeps its pinned nine digits (ERRATA 2026-12-03 03:40)', () => {
    const shot: IntroFeed = { data: INTRO_SHOT, phase: 'fallback', okAt: null, failures: 0, polls: 0, liveMark: null };
    const l = tape('L', shot);
    expect(dashes(l)).toBe(0);
    expect(text(l)).toContain('312');
  });

  it('only the never-answered stand-in: an answered feed prints what it carries (the dev matrix\'s cache rows)', () => {
    const cache: IntroFeed = { data: { ...INTRO_SHOT, source: 'cache' }, phase: 'cache', okAt: 1, failures: 1, polls: 2, liveMark: 61.2 };
    const l = tape('L', cache);
    expect(dashes(l)).toBe(0);
    expect(text(l)).toContain('312');
  });

  it('positive control: a live answer prints its slot', () => {
    const live: IntroFeed = { data: { ...INTRO_FALLBACK, slot: 477_000_123, solMark: 61.2, source: 'live' }, phase: 'live', okAt: 1, failures: 0, polls: 1, liveMark: 61.2 };
    const l = tape('L', live);
    expect(dashes(l)).toBe(0);
    expect(text(l)).toContain('477');
  });
});

describe('the loader — a late CLOCK answer upgrades its line until the tape leaves', () => {
  it('reads the poll\'s answer while printing, and keeps it once seen', () => {
    const loader = read('intro', 'Loader.tsx');
    expect(loader).toContain('const [clockLate, setClockLate] = useState(false);');
    expect(loader).toContain("if (!clockLate && phase === 'print' && feed.okAt !== null) setClockLate(true);");
    expect(loader).toContain('if (!hold) return r.ok || clockLate;');
  });

  it('the stand-in has no answer, so it never upgrades a FALLBACK CLOCK (control)', () => {
    const never: IntroFeed = { ...INITIAL_FEED, data: INTRO_FALLBACK, phase: 'error', okAt: null, failures: 1, polls: 1 };
    expect(standInFeed(never, INTRO_SHOT).okAt).toBeNull();
  });
});

describe('the mobile hand-off to an arriving band', () => {
  it('the outgoing eyebrow is gone before the arriving one starts, and both before the line', () => {
    expect(ARRIVE_NUM_AT_S).toBeGreaterThanOrEqual(ARRIVE_OUT_S);
    expect(ARRIVE_EB_AT_S).toBeGreaterThanOrEqual(ARRIVE_OUT_S);
    expect(ARRIVE_NUM_AT_S + ARRIVE_NUM_S).toBeLessThanOrEqual(RCPT_ARRIVE_AT_S);
    expect(ARRIVE_EB_AT_S + ARRIVE_EB_MAX_S).toBeLessThanOrEqual(RCPT_ARRIVE_AT_S);
  });

  it('applies to the band before and the band after an open arriving band, never under reduced motion', () => {
    const band = read('intro', 'MobileBand.tsx');
    expect(band).toContain('.mb[data-motion="full"][data-open="0"]:has(~ .mb[data-arrive][data-open="1"]) .mb-eyebrow-t,');
    expect(band).toContain('.mb[data-arrive][data-open="1"] ~ .mb[data-motion="full"][data-open="0"] .mb-eyebrow-t { transition: clip-path ${ARRIVE_OUT_S}s var(--r-ease-pen) 0s; }');
    expect(band).toContain('.mb[data-arrive][data-open="1"] ~ .mb[data-motion="full"][data-open="0"] .mb-num path { transition: stroke-dashoffset ${ARRIVE_OUT_S}s var(--r-ease-pen) 0s; }');
  });
});

describe('the stills hero on a short window', () => {
  it('centres the headline row without touch, and keeps the phone\'s top-set row and hint line on touch', () => {
    const centred = `@media ${SHORT_LANDSCAPE_MQ}{\n  .r-rd-hero .r-hero-ride{grid-template-rows:minmax(0,1fr) auto minmax(0,1fr) auto;grid-template-areas:". ." "b s" ". ." "t c"}\n}`;
    const touch = `@media ${SHORT_LANDSCAPE_MQ} and ${TOUCH_MQ}{\n  .r-rd-hero .r-hero-ride{grid-template-rows:minmax(0,1fr) auto;grid-template-areas:"b s" "t c"}\n}`;
    expect(DOC_CSS).toContain(centred);
    expect(DOC_CSS).toContain(touch);
    // the touch rule comes later, so it wins on a phone (same specificity)
    expect(DOC_CSS.indexOf(touch)).toBeGreaterThan(DOC_CSS.indexOf(centred));
  });
});
