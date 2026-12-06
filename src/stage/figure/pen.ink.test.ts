/**
 * src/stage/figure/pen.ink.test.ts — REPIN Critic F9 (ERRATA 2026-12-06 17:00, scene10): line 1's
 * nib contact ends on the desk's measured last glyph, and §2.6's schedule does not move.
 *
 * The live proof (the nib's world tip against the ink's last glyph at K1 1440 and M1 390) is
 * $SCR/out/scene10/nib.mjs; this pins the contract: `padLines(inkEndU)` hands line 1 a live contact
 * length, `penTrack` ends the stroke on it, the timing stays on `PAD_LINE_CM`.
 */
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PAD_LINE_CM, PAD_MARGIN_U, contactCm, padLines, penSchedule, penTrack } from './pen';

describe('pen: line 1 stops on its last glyph (REPIN Critic F9, scene10)', () => {
  const PAD = new THREE.Matrix4();   // u along +x, so a target's x IS its u
  const INK_END_U = 0.0824;          // where a desk measured the ink to end (any value on the line)

  it('ends the line-1 stroke at the desk\'s ink end, to the micrometre (POSITIVE CONTROL: without it, 7.5 cm)', () => {
    const lines = padLines(() => INK_END_U);
    const s = penSchedule(lines, 7.4);
    const [a, b] = s.strokes[1];
    const end = penTrack(lines, 7.4, PAD).target(b - 1e-9);
    expect(Math.abs(end.x - INK_END_U)).toBeLessThan(1e-6);
    // CONTROL: the old contact ran §2.6's whole 7.5 cm from the margin, past this ink.
    const old = penTrack(padLines(), 7.4, PAD).target(b - 1e-9);
    expect(old.x - PAD_MARGIN_U).toBeCloseTo(PAD_LINE_CM[1] / 100, 6);
    expect((old.x - INK_END_U) * 100).toBeCloseTo((PAD_MARGIN_U + PAD_LINE_CM[1] / 100 - INK_END_U) * 100, 6);
    expect(old.x - INK_END_U).toBeGreaterThan(0.01);
    // Mid-stroke the nib is half-way along the contact, not along 7.5 cm.
    const mid = penTrack(lines, 7.4, PAD).target((a + b) / 2);
    expect(mid.x - PAD_MARGIN_U).toBeCloseTo((INK_END_U - PAD_MARGIN_U) / 2, 6);
    // ...and it touches down where the ink starts (the desk's PAD_X0 is PAD_MARGIN_U).
    expect(penTrack(lines, 7.4, PAD).target(a + 1e-9).x).toBeCloseTo(PAD_MARGIN_U, 4);
  });

  it('reads the ink LIVE: a later measurement (fonts in, new levels) moves the end with it', () => {
    let u = INK_END_U;
    const lines = padLines(() => u);
    const tr = penTrack(lines, 7.4, PAD);
    const b = penSchedule(lines, 7.4).strokes[1][1];
    expect(tr.target(b - 1e-9).x).toBeCloseTo(u, 6);
    u = 0.071;
    expect(tr.target(b - 1e-9).x).toBeCloseTo(u, 6);
  });

  it('keeps §2.6\'s schedule: every stroke and return window is the old one', () => {
    const before = penSchedule(padLines(), 7.4);
    const after = penSchedule(padLines(() => INK_END_U), 7.4);
    expect(after).toEqual(before);
    expect(padLines(() => INK_END_U).map((l) => l.cm)).toEqual([...PAD_LINE_CM]);
  });

  it('falls back to the stroke length when the desk has no measurement (stub, NaN, 0)', () => {
    for (const bad of [NaN, Infinity, 0, PAD_MARGIN_U - 0.001]) {
      const [, l1] = padLines(() => bad);
      expect(contactCm(l1)).toBe(PAD_LINE_CM[1]);
    }
    const [l0, , l2] = padLines(() => INK_END_U);
    expect(contactCm(l0)).toBe(PAD_LINE_CM[0]);
    expect(contactCm(l2)).toBe(PAD_LINE_CM[2]);
  });
});

describe('pen and pad share ONE margin: the nib\'s start and end sit on the ink (scene10 polish)', () => {
  const g = globalThis as Record<string, unknown>;
  let keepDoc: unknown;
  let keepGCS: unknown;
  beforeAll(() => {
    keepDoc = g.document;
    keepGCS = g.getComputedStyle;
    const ctx = new Proxy({} as Record<string, unknown>, {
      get(t, k) {
        if (k in t) return t[k as string];
        if (k === 'measureText') return (s: string) => ({ width: 10 * String(s).length, actualBoundingBoxAscent: 7, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 10 * String(s).length });
        if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
        return () => undefined;
      },
      set(t, k, v) { t[k as string] = v; return true; },
    });
    g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }), documentElement: {} };
    g.getComputedStyle = () => ({ getPropertyValue: () => '' });
  });
  afterAll(() => { g.document = keepDoc; g.getComputedStyle = keepGCS; });

  it('every line\'s contact ends on the desk\'s ink end and starts on its margin (POSITIVE CONTROL: the old 0.018 margin misses by 7 mm)', async () => {
    const { createDeskKit } = await import('../kit/desk');
    const { createMats } = await import('../materials/InkPaperMaterial');
    const desk = createDeskKit(createMats());
    desk.setStory(78.2, 69.51, 72.41);
    const PAD = new THREE.Matrix4();
    const lines = padLines(() => desk.pad.inkEnd(1));
    const sched = penSchedule(lines, 7.4);
    const tr = penTrack(lines, 7.4, PAD);
    for (let i = 0; i < 3; i += 1) {
      const [a, b] = sched.strokes[i];
      const start = tr.target(a + 1e-9).x;
      const end = tr.target(b - 1e-9).x;
      expect(Math.abs(end - desk.pad.inkEnd(i as 0 | 1 | 2))).toBeLessThan(1e-4);
      expect(Math.abs(start - PAD_MARGIN_U)).toBeLessThan(1e-4);
      // CONTROL: a nib on the old 0.018 margin would end 7 mm short of lines 0 and 2's ink.
      if (i !== 1) expect(Math.abs(0.018 + PAD_LINE_CM[i] / 100 - desk.pad.inkEnd(i as 0 | 1 | 2))).toBeGreaterThan(0.006);
    }
    desk.dispose();
  });
});
