/**
 * src/stage/kit/oldRoads.test.ts — the stamps read upright on BOTH artboards (ERRATA 2026-12-04
 * 22:20 item 4). Lane kitA6; the rest of oldRoads is graded in horizon.test.ts.
 *
 * Node environment: nothing here draws the atlas. The camera tests pose K6 and M6 exactly as the
 * rig holds them (`KEYS`, `upOf`, `FILM_GAUGE`), turn a glyph by the same GLYPH_TURN the atlas
 * draws it at, lay it through the patch's cell mapping (u down the road, v across it), and read
 * which way the glyph's right and its top point on screen, and how many CSS px its cap is.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  COLUMN_CAP_MAX_M, COLUMN_LEN_SHARE, COLUMN_LETTER_GAP, COLUMN_WORD_GAP, GLYPH_TURN, IMPRINT_ACROSS, IMPRINT_RULE_INSET_M,
  IMPRINT_RULE_M, type StampLayout,
  columnCaps, columnFit, columnGlyphs, mobileArtboard, roadRows, roadToWorld, stampHalfLength,
} from './oldRoads';
import { FILM_GAUGE, KEYS, upOf } from '../camera/keys';

/** A key's camera at its hold, as the rig poses it. */
function keyCam(id: 'K6' | 'M6', w: number, h: number): THREE.PerspectiveCamera {
  const k = KEYS[id];
  const c = new THREE.PerspectiveCamera(50, w / h, 1, 5000);
  c.filmGauge = FILM_GAUGE;
  c.setFocalLength(k.f);
  const up = upOf(k);
  c.up.set(up[0], up[1], up[2]);
  c.position.set(...k.pos);
  c.lookAt(new THREE.Vector3(...k.look));
  c.updateMatrixWorld(true);
  c.updateProjectionMatrix();
  return c;
}

/**
 * A glyph turned by `turn` in the canvas (y down): its right (1, 0) and its top (0, −1) in the
 * canvas, then in the cell's (u, v) with v up — v = −canvas y.
 */
function glyphInCell(turn: number): { right: [number, number]; up: [number, number] } {
  const rot = (x: number, y: number): [number, number] => [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)];
  const [rx, ry] = rot(1, 0);
  const [ux, uy] = rot(0, -1);
  return { right: [rx, -ry], up: [ux, -uy] };
}

/**
 * Screen angles (degrees: 0 = screen right, 90 = screen up, in CSS px) of a glyph's right and
 * top at road `r`'s stamp centre, set `layout`; `cross` > 0 when it is not mirrored. The patch's
 * mapping: cell u runs down the road (+dz), cell v across it (+dx).
 */
function glyphOnScreen(
  cam: THREE.PerspectiveCamera, w: number, h: number,
  r: { x: number; z: number; yawDeg: number }, layout: StampLayout,
): { right: number; up: number; cross: number } {
  const screen = (dz: number, dx: number): THREE.Vector2 => {
    const [x, z] = roadToWorld(r, dx, dz);
    const p = new THREE.Vector3(x, 0.015, z).project(cam);
    return new THREE.Vector2((p.x * w) / 2, (p.y * h) / 2);
  };
  const g = glyphInCell(GLYPH_TURN[layout]);
  const c0 = screen(0, 0);
  const right = screen(0.1 * g.right[0], 0.1 * g.right[1]).sub(c0);
  const up = screen(0.1 * g.up[0], 0.1 * g.up[1]).sub(c0);
  const deg = (a: THREE.Vector2) => (Math.atan2(a.y, a.x) * 180) / Math.PI;
  return { right: deg(right), up: deg(up), cross: right.x * up.y - right.y * up.x };
}

/** CSS px per metre down road `r` at its centre. */
function pxPerM(cam: THREE.PerspectiveCamera, w: number, h: number, r: { x: number; z: number; yawDeg: number }): number {
  const at = (dz: number) => {
    const [x, z] = roadToWorld(r, 0, dz);
    const p = new THREE.Vector3(x, 0.015, z).project(cam);
    return new THREE.Vector2((p.x * w) / 2, (p.y * h) / 2);
  };
  return at(0.5).distanceTo(at(-0.5));
}

const M6 = { cam: keyCam('M6', 390, 844), w: 390, h: 844 };
const K6 = { cam: keyCam('K6', 1440, 900), w: 1440, h: 900 };

describe('oldRoads: the stamps read upright on both artboards (ERRATA 2026-12-04 22:20 item 4)', () => {
  it('M6, column: every letter has its right to screen right and its top up, within 15°, never mirrored', () => {
    for (const r of roadRows()) {
      const a = glyphOnScreen(M6.cam, M6.w, M6.h, r, 'column');
      expect(Math.abs(a.right), `road ${r.i} right ${a.right}`).toBeLessThan(15);
      expect(Math.abs(a.up - 90), `road ${r.i} up ${a.up}`).toBeLessThan(15);
      expect(a.cross, `road ${r.i} mirrored`).toBeGreaterThan(0);
    }
  });

  it('K6, along (the desktop set, unchanged): every word upright, within the 7° hand skew plus the road\'s yaw', () => {
    for (const r of roadRows()) {
      const a = glyphOnScreen(K6.cam, K6.w, K6.h, r, 'along');
      expect(Math.abs(a.right), `road ${r.i} right ${a.right}`).toBeLessThan(20);
      expect(Math.abs(a.up - 90), `road ${r.i} up ${a.up}`).toBeLessThan(20);
      expect(a.cross).toBeGreaterThan(0);
    }
  });

  it('POSITIVE CONTROL: the desktop set at M6 is on its side — reading down the screen, tops to the right (the shipped defect)', () => {
    for (const r of roadRows()) {
      const a = glyphOnScreen(M6.cam, M6.w, M6.h, r, 'along');
      expect(Math.abs(a.right + 90), `road ${r.i} right ${a.right}`).toBeLessThan(20);
      expect(Math.abs(a.up), `road ${r.i} up ${a.up}`).toBeLessThan(20);
    }
  });

  it('POSITIVE CONTROL: the column set at K6 would be on its side', () => {
    for (const r of roadRows()) expect(Math.abs(glyphOnScreen(K6.cam, K6.w, K6.h, r, 'column').right)).toBeGreaterThan(60);
  });

  it('reads top to bottom: the first letter sits at the road\'s near end (−z), which is M6\'s screen top', () => {
    const g = glyphInCell(GLYPH_TURN.column);
    expect(g.up[0]).toBeCloseTo(-1, 12);                           // the glyph's top is −u: toward the near end
    const at = (r: { x: number; z: number; yawDeg: number }, dz: number) => {
      const [x, z] = roadToWorld(r, 0, dz);
      return new THREE.Vector3(x, 0.015, z).project(M6.cam);
    };
    for (const r of roadRows()) expect(at(r, -5).y, `road ${r.i}`).toBeGreaterThan(at(r, 5).y);
  });
});

describe('oldRoads: the column\'s size (ERRATA 2026-12-04 22:20 item 4)', () => {
  /** The widest glyph's width in cap heights, a bound for the stencil 800 face (the in-page fit measures its own). */
  const GLYPH_W = 0.95;

  it('stacks one letter per row, with a word gap between words', () => {
    expect(columnGlyphs('STOPPED OUT')).toEqual(['S', 'T', 'O', 'P', 'P', 'E', 'D', null, 'O', 'U', 'T']);
    expect(columnGlyphs('EXPIRED')).toEqual(['E', 'X', 'P', 'I', 'R', 'E', 'D']);
    expect(columnCaps('EXPIRED')).toBeCloseTo(7 + 6 * COLUMN_LETTER_GAP, 12);
    expect(columnCaps('ON RECORD')).toBeCloseTo(8 + 6 * COLUMN_LETTER_GAP + COLUMN_WORD_GAP, 12);
  });

  it('is never squashed: every road\'s column, rule included, is inside stampHalfLength\'s 34 % and the tape\'s 6 m', () => {
    for (const r of roadRows()) {
      const f = columnFit(r.len, r.label, GLYPH_W);
      expect(f.lenM, `road ${r.i}`).toBeLessThanOrEqual(2 * 0.34 * r.len * COLUMN_LEN_SHARE + 1e-9);
      expect(f.widthM).toBeLessThanOrEqual(IMPRINT_ACROSS + 1e-9);
      // The cell is lenM × IMPRINT_ACROSS, so the half length the patch is given is lenM / 2, under the cap.
      const halfL = stampHalfLength(r.len, { w: f.lenM, h: IMPRINT_ACROSS });
      expect(halfL).toBeCloseTo(f.lenM / 2, 12);
      expect(halfL).toBeLessThan(0.34 * r.len);
    }
  });

  it('keeps the rule 0.12 m, 0.4 m off the letters, in metres', () => {
    const f = columnFit(60, 'TARGET HIT', GLYPH_W);
    const b = IMPRINT_RULE_INSET_M + IMPRINT_RULE_M;
    expect(f.lenM - columnCaps('TARGET HIT') * f.capM).toBeCloseTo(2 * b, 12);
    expect(f.widthM - GLYPH_W * f.capM).toBeCloseTo(2 * b, 12);
  });

  it('reads at M6: every road\'s cap is 2–3 m and >= 5.5 CSS px', () => {
    for (const r of roadRows()) {
      const f = columnFit(r.len, r.label, GLYPH_W);
      expect(f.capM, `road ${r.i}`).toBeGreaterThanOrEqual(2.0);
      expect(f.capM).toBeLessThanOrEqual(COLUMN_CAP_MAX_M);
      expect(f.capM * pxPerM(M6.cam, M6.w, M6.h, r), `road ${r.i} css px`).toBeGreaterThanOrEqual(5.5);
    }
  });

  it('POSITIVE CONTROL: the floor can fail — the same column on a 30 m road', () => {
    const r = roadRows()[1];
    expect(columnFit(30, r.label, GLYPH_W).capM * pxPerM(M6.cam, M6.w, M6.h, r)).toBeLessThan(5.5);
  });

  it('defaults to the desktop artboard with no window (SSR, vitest)', () => {
    expect(mobileArtboard()).toBe(false);
  });
});
