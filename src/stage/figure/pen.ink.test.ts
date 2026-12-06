/**
 * src/stage/figure/pen.ink.test.ts — REPIN Critic F9 (ERRATA 2026-12-06 17:00, scene10): line 1's
 * nib contact ends on the desk's measured last glyph, and §2.6's schedule does not move.
 *
 * The live proof (the nib's world tip against the ink's last glyph at K1 1440 and M1 390) is
 * $SCR/out/scene10/nib.mjs; this pins the contract: `padLines(inkEndU)` hands line 1 a live contact
 * length, `penTrack` ends the stroke on it, the timing stays on `PAD_LINE_CM`.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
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
    // CONTROL: the old contact ran §2.6's whole 7.5 cm from the margin, 1.06 cm past this ink.
    const old = penTrack(padLines(), 7.4, PAD).target(b - 1e-9);
    expect(old.x - PAD_MARGIN_U).toBeCloseTo(PAD_LINE_CM[1] / 100, 6);
    expect((old.x - INK_END_U) * 100).toBeCloseTo(1.06, 6);
    // Mid-stroke the nib is half-way along the contact, not along 7.5 cm.
    const mid = penTrack(lines, 7.4, PAD).target((a + b) / 2);
    expect(mid.x - PAD_MARGIN_U).toBeCloseTo((INK_END_U - PAD_MARGIN_U) / 2, 6);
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
