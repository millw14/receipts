/**
 * src/intro/repin.test.ts — EVERY PRINTED COPY OF THE EXAMPLE READS THE SAME NUMBERS. Owner `repinI`.
 *
 * ERRATA 2026-12-06 01:55 ("every printed copy (DOM, stage textures, stills, ?shot) reads the same
 * numbers") and 17:00 ("The example call on real history"; scr/design/REPIN.md). One frame's worth
 * of text, read from the code that prints it: the DOM cards (introCopy), the stills document
 * (IntroDoc), the tape (printBlocks.layout()), the board, the phone, the gate counter and ?shot=1's
 * payload. No number of the example is written here: each one is derived from exampleCall.ts.
 *
 * Also here, because they are the intro's half of the re-pin:
 *   - the ONE-SOURCE guard at full reach (REPIN Critic F5): trailing-zero forms, the stamp's
 *     seconds and epochs, the unrounded levels, the 3-dp return, the date spelled other ways, the
 *     first tick and the highest candle, and the snapshot files;
 *   - the slot stand-in's explicit exemption (ERRATA 2026-12-06 17:00 "The slot stand-in", Critic F8);
 *   - the HUD crosshair over the example's chart (ERRATA 2026-12-06 17:00, Critic F6).
 *
 * `environment: node`: the canvas props run under a fake document (kit5.test.ts's pattern).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { B3, B4, COMPOSER, SCORER, TICKET, fill } from '@/intro/copy';
import {
  EXAMPLE_TAG, beatProps, composerExampleLine, exampleData, exampleStory, exampleValues, scorerExampleCaption,
} from '@/intro/fx/introCopy';
import { stillsDocText } from '@/intro/fx/IntroDoc';
import { XHAIR_BAND, xhairQuiet, xhairText } from '@/intro/HudTape';
import { EXAMPLE_PIN } from '@/stage/exampleCall';
import { createBoard } from '@/stage/kit/board';
import { createDeskKit } from '@/stage/kit/desk';
import { isExampleData } from '@/stage/kit/example';
import { counterDigits } from '@/stage/kit/gate';
import { createPrintBlocksKit } from '@/stage/kit/printBlocks';
import { createTapeKit } from '@/stage/kit/tape';
import { createMats } from '@/stage/materials/InkPaperMaterial';
import { CUT_CLOSE_P, createLadder } from '@/stage/timeline/ladder';
import { INTRO_SHOT, type ChapterId } from '@/stage/types';

const g = globalThis as Record<string, unknown>;
let keep: [unknown, unknown];
beforeAll(() => {
  keep = [g.document, g.getComputedStyle];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(t, k) {
      if (k in t) return t[k as string];
      if (k === 'measureText') return (s: string) => ({ width: 10 * String(s).length, actualBoundingBoxAscent: 7, actualBoundingBoxDescent: 2 });
      if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern') return () => ({ addColorStop() {} });
      return () => undefined;
    },
    set(t, k, v) { t[k as string] = v; return true; },
  });
  g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }), documentElement: {} };
  g.getComputedStyle = () => ({ getPropertyValue: () => '' });
});
afterAll(() => { [g.document, g.getComputedStyle] = keep; });

const S = exampleStory();
const STAMP = EXAMPLE_PIN.stamp; // ISO, UTC
const N = {
  entry: EXAMPLE_PIN.stampCandle.c.toFixed(2), tp: S.tp.toFixed(2), sl: S.sl.toFixed(2),
  t31: S.t31, h31: S.h31.toFixed(2), ret: `+${(S.ret * 100).toFixed(2)}%`,
  day: STAMP.slice(0, 10), stamp: `${STAMP.slice(0, 10)} ${STAMP.slice(11, 16)} UTC`,
  slot: EXAMPLE_PIN.slot.toLocaleString('en-US'),
};

describe('REPIN — one frame, one set of numbers', () => {
  it('?shot=1 pins the example (DESIGN §9.6 via INTRO_SHOT)', () => {
    expect([INTRO_SHOT.solMark.toFixed(2), INTRO_SHOT.at, INTRO_SHOT.slot]).toEqual([N.entry, STAMP, EXAMPLE_PIN.slot]);
    // the world's data is the example's whatever the live read says (mark, clock, source)
    expect(isExampleData(exampleData({ ...INTRO_SHOT, solMark: 61.02, at: '2026-12-06T15:06:52.000Z', source: 'live' }))).toBe(true);
    // positive control: a live payload is not the example
    expect(isExampleData({ ...INTRO_SHOT, solMark: 61.02, at: '2026-12-06T15:06:52.000Z' })).toBe(false);
  });

  it('the DOM cards: B3, B4, composer, scorer slip, copy ticket, tags', () => {
    const v = exampleValues(INTRO_SHOT.slot, true);
    expect(v).toMatchObject({ mark: N.entry, tp: N.tp, sl: N.sl, t31: N.t31, h31: N.h31, ret: N.ret, slot: N.slot });
    expect(EXAMPLE_TAG).toBe(`EXAMPLE · ${N.day}`);
    expect(beatProps(B3, 'R', '3a', '3b', v, null).lines[0].value).toBe(N.entry);
    expect(beatProps(B4, 'L', '4c', '4b', v, null).lines.map((l) => l.value)).toEqual([`${N.t31} · HIGH ${N.h31}`, `TARGET HIT ${N.ret}`]);
    expect(fill(COMPOSER.field, v)).toBe(`LONG SOL · TP ${N.tp} · SL ${N.sl} · 24H`);
    expect(composerExampleLine(v)).toBe(`ENTRY ${N.entry} · TARGET ${N.tp} · ${N.ret}`);
    expect(SCORER.lines.map((l) => fill(l, v))).toEqual([`BAR ${N.t31} · HIGH ${N.h31}`, `≥ TARGET ${N.tp}`, `→ ${N.ret} · FIRST TOUCH`]);
    expect(scorerExampleCaption(v)).toBe(`EXAMPLE · ${N.day} · PHOENIX 1-MIN CANDLES · ENTRY ${N.entry}`);
    expect(fill(TICKET.rows[0], v)).toBe(`LONG SOL-PERP · TP ${N.tp} · SL ${N.sl}`);
  });

  it('the stills document prints the entry, BAR, HIGH and the tag date, and no level (REPIN Critic F3)', () => {
    const text = stillsDocText(exampleValues(INTRO_SHOT.slot, true)).join('\n');
    // the stills path (IntroRoot → IntroStills) prints IntroDoc's beat rows and the EXAMPLE tag only
    for (const n of [N.entry, N.h31, N.t31, N.day]) expect(text).toContain(n);
    // by design it prints no target, no stop and no scorer caption (those are the 3D / card copies)
    for (const n of [`TP ${N.tp}`, `SL ${N.sl}`, 'PHOENIX 1-MIN CANDLES']) expect(text).not.toContain(n);
    expect(text).toContain(`TARGET HIT ${N.ret}`);
  });

  it('the tape (printBlocks.layout): stamp, TARGET, STOP, ENTRY, RESULT, the ticks', () => {
    const mats = createMats();
    const tape = createTapeKit(mats);
    const pb = createPrintBlocksKit(mats, tape, S, exampleData(INTRO_SHOT));
    const text = Object.fromEntries(pb.layout().map((l) => [l.row, l.text]));
    expect(text['b1.1']).toBe(N.stamp);
    expect([text['b2.2'], text['b2.3'], text['b2.4']]).toEqual([`TARGET ${N.tp}`, `STOP ${N.sl}`, 'HORIZON 24H']);
    expect(text.entry).toBe(`ENTRY ${N.entry}`);
    expect(text['result.0']).toBe(`RESULT ${N.ret}`);
    expect(Array.from({ length: 8 }, (_, i) => text[`tick.${i}`])).toEqual(Array.from({ length: 8 }, (_, i) => S.candles[5 * i].t));
    // the ticks name the REAL minutes after the stamp, so none precedes it
    expect(S.candles[0].t > STAMP.slice(11, 16)).toBe(true);
    expect(Date.parse(`${N.day}T${S.candles[0].t}:00Z`)).toBe(EXAMPLE_PIN.bars[0].t);
  });

  it('the board, the phone, the gate counter', () => {
    const mats = createMats();
    const board = createBoard(mats);
    board.setData(exampleData(INTRO_SHOT));
    expect(board.metrics().row1).toBe(`SOL-PERP  ${N.entry}`);
    const desk = createDeskKit(mats);
    desk.setStory(S.tp, S.sl, exampleData(INTRO_SHOT).solMark, isExampleData(exampleData(INTRO_SHOT)));
    expect(desk.screenRows()).toEqual(['SOL-PERP', N.entry, 'EXAMPLE']);
    expect(counterDigits(INTRO_SHOT.slot)).toBe(String(EXAMPLE_PIN.slot).slice(-3));
    board.dispose(); desk.dispose();
  });
});

// ---- the HUD crosshair over the example's chart (ERRATA 2026-12-06 17:00, REPIN Critic F6) ------

describe('the HUD crosshair never labels the example chart with the live clock or mark', () => {
  const fmt = { format: (ms: number) => new Date(ms).toISOString().slice(11, 19) };
  const now = Date.parse('2026-12-06T15:06:52.000Z');
  const live = 61.02;

  it('is quiet from the cut onto the chart (4c) through its hold (4b) and the next cut\'s close (5c)', () => {
    expect(xhairQuiet('4c', 0)).toBe(true);
    expect(xhairQuiet('4c', 1)).toBe(true);
    expect(xhairQuiet('4b', 0.5)).toBe(true);
    expect(xhairQuiet('5c', CUT_CLOSE_P - 0.01)).toBe(true);
    // positive controls: the board's hold before it, the 5c open onto K5, and every other chapter
    expect(xhairQuiet('5c', CUT_CLOSE_P)).toBe(false);
    expect(xhairQuiet('3b', 0.5)).toBe(false);
    const others = createLadder('desktop').chapters.map((c) => c.id).filter((id) => !['4c', '4b', '5c'].includes(id));
    expect(others.length).toBe(12);
    for (const id of others) expect(xhairQuiet(id as ChapterId, 0.5)).toBe(false);
  });

  it('prints no digit while quiet, and the live clock and mark band otherwise', () => {
    const q = xhairText(true, 0.7, 0.3, live, now, fmt);
    expect(`${q.t} ${q.p}`).not.toMatch(/\d/);
    // positive control: the same pointer off the chart prints the wall clock and the live mark ± 3 %
    const r = xhairText(false, 1, 0.5, live, now, fmt);
    expect(r.t).toBe(fmt.format(now));
    expect(r.p.replace(/[^\d.]/g, '')).toBe(live.toFixed(2));
    expect(xhairText(false, 0, 0, live, now, fmt).p.replace(/[^\d.]/g, '')).toBe((live * (1 + XHAIR_BAND)).toFixed(2));
  });

  it('is wired: the frame passes the chapter and p, and the readout follows `read`, not `on`', () => {
    const src = readFileSync(path.join(process.cwd(), 'src', 'intro', 'HudTape.tsx'), 'utf8');
    expect(src).toContain('const quiet = xhairQuiet(s.chapter, s.p);');
    expect(src).toContain('const read = on && !quiet;');
    expect(src).toContain("root.current.dataset.xhair = read ? '1' : '0';");
    expect(src).not.toContain("root.current.dataset.xhair = on ? '1' : '0';");
  });
});

// ---- ONE SOURCE: no hand-copied example number anywhere else ----------------------------------

describe('ONE SOURCE at full reach (REPIN §3.3 rule 1-2, Critic F5)', () => {
  const root = path.resolve(__dirname, '../..');
  const e = S.entry;
  const [y, mo, d] = STAMP.slice(0, 10).split('-');
  const month = new Date(STAMP).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  const hiAt = EXAMPLE_PIN.bars.reduce((a, b, i, all) => (b.h > all[a].h ? i : a), 0);
  /** Each needle is a string the example would print or be written as, derived, never typed. */
  const needles: string[] = [
    // the printed prices, also as `fmtPrice`'s 3-dp form (the regex allows trailing zeros)
    e.toFixed(2), S.tp.toFixed(2), String(S.tp), S.sl.toFixed(2), S.h31.toFixed(2),
    // the unrounded levels and the unrounded return (round2 is the intro's display convention)
    (e * 1.08).toFixed(4), (e * 0.96).toFixed(4), (((S.tp - e) / e) * 100).toFixed(6),
    // the stamp: date, minute, second; the stamp candle's and the stamp's epochs
    STAMP.slice(0, 10), STAMP.slice(11, 16), STAMP.slice(11, 19), String(EXAMPLE_PIN.stampCandle.t), String(Date.parse(STAMP)),
    // the date spelled other ways
    `${month} ${Number(d)}`, `${mo}/${d}`,
    // the touch, the first tick and the highest candle's minute
    S.t31, S.candles[0].t, S.candles[hiAt].t,
    // every bar's epoch
    ...EXAMPLE_PIN.bars.map((b) => String(b.t)),
  ];
  /** `Date.UTC(<year>, <month − 1>, <day>` in any spacing. */
  const dateUtc = new RegExp(`Date\\.UTC\\(\\s*${y}\\s*,\\s*${Number(mo) - 1}\\s*,\\s*${Number(d)}\\b`);
  const esc = (n: string) => n.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const reOf = (n: string) => new RegExp(/^\d/.test(n) && /\d$/.test(n) && n.includes('.')
    ? `(?<![\\d.:-])${esc(n)}0*(?![\\d:])`
    : `(?<![\\d.:-])${esc(n)}(?![\\d:])`);

  /**
   * THE SLOT STAND-IN IS EXEMPT, by name (ERRATA 2026-12-06 17:00 "The slot stand-in", amends REPIN
   * §3.3 rule 1). 312,447,901 is the EXAMPLE-tagged stand-in of ERRATA 01:55 "Slots on one frame",
   * not the real slot of the stamp (Phoenix candles carry no slot); it stays where that row put it
   * (types.ts, copy.ts's loader braces, the loader, autoplay, IntroDoc, the dev specimens) and is
   * never a needle here.
   */
  const SLOT_STAND_IN = [String(EXAMPLE_PIN.slot), EXAMPLE_PIN.slot.toLocaleString('en-US'), String(EXAMPLE_PIN.slot).replace(/\B(?=(\d{3})+$)/g, '_')];

  const files: string[] = [];
  const walk = (dir: string) => {
    for (const n of readdirSync(dir)) {
      const p = path.join(dir, n);
      if (n === 'node_modules' || n.startsWith('.')) continue;
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx|mjs|css)$/.test(n) && !/\.test\.tsx?$/.test(n) && !p.endsWith(path.join('stage', 'exampleCall.ts'))) files.push(p);
      else if (/\.snap$/.test(n) && path.basename(dir) === '__snapshots__') files.push(p);
    }
  };
  walk(path.join(root, 'src'));
  walk(path.join(root, 'scripts'));
  const scan = (text: string): string[] => [
    ...needles.filter((n) => reOf(n).test(text)),
    ...(dateUtc.test(text) ? ['Date.UTC(…)'] : []),
  ];

  it('derives every needle (none is typed) and scans the snapshots too', () => {
    expect(needles.length).toBe(18 + EXAMPLE_PIN.bars.length);
    expect(new Set(needles).size).toBe(needles.length);
    expect(files.some((f) => f.endsWith('.snap'))).toBe(true);
    expect(files.some((f) => f.endsWith(path.join('stage', 'exampleCall.ts')))).toBe(false);
  });

  it('finds no needle outside exampleCall.ts and the tests', () => {
    const hits: string[] = [];
    for (const f of files) for (const n of scan(readFileSync(f, 'utf8'))) hits.push(`${path.relative(root, f)}: ${n}`);
    expect(hits).toEqual([]);
  });

  it('POSITIVE CONTROLS: it sees each form the narrower guard missed', () => {
    const src = readFileSync(path.join(root, 'src', 'stage', 'exampleCall.ts'), 'utf8');
    expect(scan(src).length).toBeGreaterThan(10); // the source itself is full of needles
    const hit = (s: string) => scan(s).length > 0;
    expect(hit(`fmtPrice(${e.toFixed(3)})`)).toBe(true); // the 3-dp form
    expect(hit(`tp ${S.tp.toFixed(3)}`)).toBe(true);
    expect(hit(`'${STAMP.slice(11, 19)}'`)).toBe(true);
    expect(hit(`at: ${Date.parse(STAMP)},`)).toBe(true);
    expect(hit(`Date.UTC(${y}, ${Number(mo) - 1}, ${Number(d)}, 13, 0)`)).toBe(true);
    expect(hit(`// ${month} ${Number(d)}`)).toBe(true);
    expect(hit(`return ${(((S.tp - e) / e) * 100).toFixed(6)}`)).toBe(true);
    // and no false positive on a neighbouring number or a longer one
    expect(hit(`${e.toFixed(2)}76`)).toBe(false);
    expect(hit(`1${e.toFixed(2)}`)).toBe(false);
    expect(hit(`${STAMP.slice(11, 16)}:59`)).toBe(false);
  });

  it('exempts the slot stand-in explicitly, and the exemption is load-bearing', () => {
    // no needle is, or contains, the stand-in
    for (const n of needles) for (const s of SLOT_STAND_IN) expect(n.includes(s)).toBe(false);
    // the stand-in is written outside exampleCall.ts (where row 381 put it): scanning for it would fail
    const outside = files.filter((f) => SLOT_STAND_IN.some((s) => new RegExp(`(?<![\\d,_])${esc(s)}(?![\\d,_])`).test(readFileSync(f, 'utf8'))));
    expect(outside.length).toBeGreaterThan(0);
    expect(outside.map((f) => path.relative(root, f))).toContain(path.join('src', 'intro', 'Loader.tsx'));
  });
});
