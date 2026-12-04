/**
 * src/intro/fx/scroll.test.ts — the intro's scroll geometry. Owner `road`.
 */
import { describe, expect, it } from 'vitest';
import { RETURN_KEY } from '@/design/tokens';
import { createLadder } from '@/stage/timeline/ladder';
import { REDUCED_IN_V, RVH_MIN_DH, entryPx, ladderAnchorV, readEntry, reducedAnchorV, reducedPx, reducedVOf, rvhShouldUpdate, takeReturnV } from './scroll';

describe('--r-vh update rule', () => {
  it('writes on first install', () => {
    expect(rvhShouldUpdate(null, { w: 1440, h: 900 })).toBe(true);
  });
  it('rewrites on any width change', () => {
    expect(rvhShouldUpdate({ w: 1440, h: 900 }, { w: 1439, h: 900 })).toBe(true);
  });
  it('ignores a height change under 120 px (the URL bar), rewrites at 120 px', () => {
    expect(rvhShouldUpdate({ w: 390, h: 664 }, { w: 390, h: 664 + RVH_MIN_DH - 1 })).toBe(false);
    expect(rvhShouldUpdate({ w: 390, h: 664 }, { w: 390, h: 664 - (RVH_MIN_DH - 1) })).toBe(false);
    expect(rvhShouldUpdate({ w: 390, h: 664 }, { w: 390, h: 664 + RVH_MIN_DH })).toBe(true);
  });
});

describe('ladder anchors (§4.16)', () => {
  const ladder = createLadder('desktop');
  it('#top is V 0, #how is 1a at V 0.8, #proof is 7b at V 15.4', () => {
    expect(ladderAnchorV('#top', ladder)).toBe(0);
    expect(ladderAnchorV('#how', ladder)).toBeCloseTo(0.8, 6);
    expect(ladderAnchorV('#proof', ladder)).toBeCloseTo(15.4, 6);
  });
  it('flow anchors do not resolve through the ladder', () => {
    expect(ladderAnchorV('#leaderboard', ladder)).toBeNull();
    expect(ladderAnchorV('#faq', ladder)).toBeNull();
  });
  it('a deep link to #proof lands at 15.4 viewports', () => {
    expect(entryPx(readEntry('#proof', null), ladder, 900)).toBe(Math.round(15.4 * 900));
  });
});

describe('re-entry', () => {
  const store = (v: string | null) => {
    const m = new Map<string, string>();
    if (v !== null) m.set(RETURN_KEY, v);
    return { getItem: (k: string) => m.get(k) ?? null, removeItem: (k: string) => { m.delete(k); }, m };
  };
  it('reads the return V once and deletes it on read', () => {
    const s = store('9.2');
    expect(takeReturnV(s)).toBe(9.2);
    expect(s.m.has(RETURN_KEY)).toBe(false);
    expect(takeReturnV(s)).toBeNull();
  });
  it('rejects garbage', () => {
    expect(takeReturnV(store('NaN'))).toBeNull();
    expect(takeReturnV(store('-1'))).toBeNull();
    expect(takeReturnV(store(''))).toBeNull();
  });
  it('a known hash wins over a stored return; an unknown hash is a cold entry', () => {
    expect(readEntry('#proof', 3)).toEqual({ kind: 'hash', hash: '#proof' });
    expect(readEntry('#nothing', null)).toEqual({ kind: 'cold' });
    expect(readEntry('', 3)).toEqual({ kind: 'return', v: 3 });
  });
});

describe('the reduced ladder (§9.2)', () => {
  const desktop = createLadder('desktop');
  const reduced = createLadder('reduced');
  const v0 = (id: string) => reduced.chapters.find((c) => c.id === id)?.v0 ?? NaN;

  it('maps the nav index rows (desktop V) onto the beat stills', () => {
    expect(reducedVOf(3.0, desktop, reduced)).toBeCloseTo(v0('1b') + REDUCED_IN_V, 6);
    expect(reducedVOf(5.9, desktop, reduced)).toBeCloseTo(v0('2b') + REDUCED_IN_V, 6);
    expect(reducedVOf(8.0, desktop, reduced)).toBeCloseTo(v0('3b') + REDUCED_IN_V, 6);
    expect(reducedVOf(9.4, desktop, reduced)).toBeCloseTo(v0('4b') + REDUCED_IN_V, 6);
    expect(reducedVOf(11.2, desktop, reduced)).toBeCloseTo(v0('5b') + REDUCED_IN_V, 6);
  });
  it('reads an approach or a feed cut as the hold it leads into, and the ends as the ends', () => {
    expect(reducedVOf(0, desktop, reduced)).toBe(0);
    expect(reducedVOf(0.5, desktop, reduced)).toBe(0);
    expect(reducedVOf(1.9, desktop, reduced)).toBeCloseTo(v0('1b') + REDUCED_IN_V, 6); // 1a dive
    expect(reducedVOf(9.2, desktop, reduced)).toBeCloseTo(v0('4b') + REDUCED_IN_V, 6); // 4c cut
    expect(reducedVOf(13.4, desktop, reduced)).toBeCloseTo(v0('6h') + REDUCED_IN_V, 6); // crane
    expect(reducedVOf(15.2, desktop, reduced)).toBeCloseTo(v0('7b') + REDUCED_IN_V, 6); // 7c cut
    expect(reducedVOf(17.0, desktop, reduced)).toBe(4.6);
  });
  it('resolves the ladder anchors to the reduced values: #top 0, #how 0.5, #proof 3.9', () => {
    expect(reducedAnchorV('#top', reduced)).toBe(0);
    expect(reducedAnchorV('#how', reduced)).toBeCloseTo(0.5 + REDUCED_IN_V, 6);
    expect(reducedAnchorV('#proof', reduced)).toBeCloseTo(3.9 + REDUCED_IN_V, 6);
    expect(reducedAnchorV('#faq', reduced)).toBeNull();
  });
  it('turns an entry into px, and a cold entry into nothing', () => {
    expect(reducedPx({ kind: 'cold' }, desktop, reduced, 900)).toBeNull();
    expect(reducedPx({ kind: 'return', v: 3.6 }, desktop, reduced, 900)).toBe(Math.round((0.5 + REDUCED_IN_V) * 900));
    expect(reducedPx({ kind: 'hash', hash: '#proof' }, desktop, reduced, 900)).toBe(Math.round((3.9 + REDUCED_IN_V) * 900));
    expect(reducedPx({ kind: 'v', v: 11.2 }, desktop, reduced, 900)).toBe(Math.round((2.9 + REDUCED_IN_V) * 900));
  });
});
