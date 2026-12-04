/**
 * src/intro/fx/scroll.test.ts — the intro's scroll geometry. Owner `road`.
 */
import { describe, expect, it } from 'vitest';
import { RETURN_KEY } from '@/design/tokens';
import { createLadder } from '@/stage/timeline/ladder';
import { RVH_MIN_DH, entryPx, ladderAnchorV, readEntry, rvhShouldUpdate, takeReturnV } from './scroll';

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
