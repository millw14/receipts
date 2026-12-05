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
  IMPRINT_RULE_M, IMPRINT_SKEW_DEG, STAMP_HALF_SHARE, type StampLayout,
  columnBox, columnCaps, columnFit, columnGlyphs, columnSetCap, mobileArtboard, roadRows, roadToWorld, speckleCell,
  stampHalfLength,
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
/**
 * The M6 the column law was SET on (cam6, 22:20: pos (0, 250, 33), look (0, 2.0155, 68.3923),
 * 30 mm), kept for the two positive controls below: ERRATA 2026-12-05 05:15 re-rules M6 to a frame
 * that leads with the printer (cam7 polish r2: the crane ends west of the plain, 52.5 mm), 1.7×
 * the CSS px per metre on the roads, where neither the r0 law nor a 30 m road can miss the 7.4 px
 * floor any more. The floor itself is still read at M6.
 */
const M6_SET = (() => {
  const c = new THREE.PerspectiveCamera(50, 390 / 844, 1, 5000);
  c.filmGauge = FILM_GAUGE;
  c.setFocalLength(30);
  c.up.set(0, 0, -1);
  c.position.set(0, 250, 33);
  c.lookAt(new THREE.Vector3(0, 2.0155, 68.3923));
  c.updateMatrixWorld(true);
  c.updateProjectionMatrix();
  return { cam: c, w: 390, h: 844 };
})();
/** The page's M6 hole at 390 × 844 (V 13.85): x, y, w, h in CSS px. */
const M6_HOLE = [16, 64, 358, 644] as const;
/**
 * How far road `r`'s column stamp reaches into the M6 hole: the largest inside-distance of its
 * four ink-box corners (rule and inset included, pressed at the hand skew), CSS px; <= 0 when no
 * part of it is in the frame. The set's cap is the one the atlas draws (GLYPH_W 0.95).
 */
function stampReachM6(r: { x: number; z: number; yawDeg: number; label: Parameters<typeof columnBox>[0] }): number {
  const f = columnBox(r.label, columnSetCap(roadRows(), 0.95), 0.95);
  const sk = (IMPRINT_SKEW_DEG * Math.PI) / 180;
  let best = -Infinity;
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const dx0 = (a * f.widthM) / 2, dz0 = (b * f.lenM) / 2;
    const [x, z] = roadToWorld(r, dx0 * Math.cos(sk) - dz0 * Math.sin(sk), dx0 * Math.sin(sk) + dz0 * Math.cos(sk));
    const p = new THREE.Vector3(x, 0.015, z).project(M6.cam);
    const sx = ((p.x + 1) / 2) * M6.w, sy = ((1 - p.y) / 2) * M6.h;
    const [hx, hy, hw, hh] = M6_HOLE;
    best = Math.max(best, Math.min(sx - hx, hx + hw - sx, sy - hy, hy + hh - sy));
  }
  return best;
}
const K6 = { cam: keyCam('K6', 1440, 900), w: 1440, h: 900 };

describe('oldRoads: the stamps read upright on both artboards (ERRATA 2026-12-04 22:20 item 4)', () => {
  it('M6, column: every letter IN THE FRAME has its right to screen right and its top up, within 15°, never mirrored', () => {
    // cam7 polish r2 (ERRATA 05:15's M6 re-rule): M6 now frames the printer and three of the six
    // stamps; the other three lie wholly outside the hole, where their letters cannot be read.
    const inFrame = roadRows().filter((r) => stampReachM6(r) > 0);
    expect(inFrame.length).toBeGreaterThanOrEqual(3);
    for (const r of inFrame) {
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
    // cam7 polish r2: graded on the stamps in the re-ruled M6's frame, the instrument above failing
    // it by over 60° (the 22:20 M6, straight down, read it within 20° of −90° / 0°; the r2 M6 looks
    // 56° down from the west, which turns the along set's tops up to 21° off the screen's right).
    for (const r of roadRows().filter((q) => stampReachM6(q) > 0)) {
      const a = glyphOnScreen(M6.cam, M6.w, M6.h, r, 'along');
      expect(Math.abs(a.right + 90), `road ${r.i} right ${a.right}`).toBeLessThan(25);
      expect(Math.abs(a.up), `road ${r.i} up ${a.up}`).toBeLessThan(25);
      expect(Math.abs(a.right), `road ${r.i} right ${a.right}`).toBeGreaterThan(60);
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

  it('is never squashed: every road\'s column, rule included, is inside its half-length cap (40 %) and the tape\'s 6 m', () => {
    const cap = columnSetCap(roadRows(), GLYPH_W);
    for (const r of roadRows()) {
      const f = columnBox(r.label, cap, GLYPH_W);
      expect(f.lenM, `road ${r.i}`).toBeLessThanOrEqual(2 * STAMP_HALF_SHARE.column * r.len * COLUMN_LEN_SHARE + 1e-9);
      expect(f.widthM).toBeLessThanOrEqual(IMPRINT_ACROSS + 1e-9);
      // The cell is lenM × IMPRINT_ACROSS, so the half length the patch is given is lenM / 2, under the cap.
      const halfL = stampHalfLength(r.len, { w: f.lenM, h: IMPRINT_ACROSS }, STAMP_HALF_SHARE.column);
      expect(halfL).toBeCloseTo(f.lenM / 2, 12);
      expect(halfL).toBeLessThan(STAMP_HALF_SHARE.column * r.len);
      // ...and a tear's SCORE_END_CLEAR (3 m) of bare tape stays past each end of the stamp.
      expect(r.len / 2 - halfL, `road ${r.i} end clear`).toBeGreaterThanOrEqual(3);
    }
  });

  it('POSITIVE CONTROL: the 40 % column would be squashed under the along set\'s 34 % half-length cap', () => {
    const cap = columnSetCap(roadRows(), GLYPH_W);
    const squashed = roadRows().filter((r) => {
      const f = columnBox(r.label, cap, GLYPH_W);
      return stampHalfLength(r.len, { w: f.lenM, h: IMPRINT_ACROSS }) < f.lenM / 2 - 1e-9;
    });
    expect(squashed.length).toBeGreaterThan(0);
    expect(STAMP_HALF_SHARE.along).toBe(0.34);   // the desktop set's law is unchanged
  });

  it('keeps the rule 0.12 m, 0.4 m off the letters, in metres', () => {
    const f = columnFit(60, 'TARGET HIT', GLYPH_W);
    const b = IMPRINT_RULE_INSET_M + IMPRINT_RULE_M;
    expect(f.lenM - columnCaps('TARGET HIT') * f.capM).toBeCloseTo(2 * b, 12);
    expect(f.widthM - GLYPH_W * f.capM).toBeCloseTo(2 * b, 12);
  });

  it('sets ONE cap for all six (kitA6 polish r1): the largest the tightest road allows, >= 2.6 m and >= 7.4 CSS px at M6 (the road-by-road law\'s smallest was 6.8)', () => {
    const cap = columnSetCap(roadRows(), GLYPH_W);
    expect(cap).toBe(Math.min(...roadRows().map((r) => columnFit(r.len, r.label, GLYPH_W).capM)));
    expect(cap).toBeGreaterThanOrEqual(2.6);
    expect(cap).toBeLessThanOrEqual(COLUMN_CAP_MAX_M);
    for (const r of roadRows()) {
      expect(columnFit(r.len, r.label, GLYPH_W).capM, `road ${r.i} allows the set's cap`).toBeGreaterThanOrEqual(cap);
      expect(cap * pxPerM(M6.cam, M6.w, M6.h, r), `road ${r.i} css px`).toBeGreaterThanOrEqual(7.4);
    }
  });

  it('POSITIVE CONTROL: fitted road by road, the caps would differ by over 10 % (not one set), and the smallest would miss 7.4 px at the M6 the law was set on', () => {
    const caps = roadRows().map((r) => columnFit(r.len, r.label, GLYPH_W).capM);
    expect(Math.max(...caps) / Math.min(...caps)).toBeGreaterThan(1.1);
    // The shipped r0 law (34 % half length, 0.22 letter gap, per road): road 1's STOPPED OUT at 2.21 m.
    const b = IMPRINT_RULE_INSET_M + IMPRINT_RULE_M;
    const r1 = roadRows()[1];
    const old = (2 * 0.34 * r1.len * COLUMN_LEN_SHARE - 2 * b) / (10 + 8 * 0.22 + COLUMN_WORD_GAP);
    expect(old * pxPerM(M6_SET.cam, M6_SET.w, M6_SET.h, r1)).toBeLessThan(7.4);
  });

  it('POSITIVE CONTROL: the floor can fail — the same column on a 30 m road, at the M6 the law was set on', () => {
    const r = roadRows()[1];
    expect(columnFit(30, r.label, GLYPH_W).capM * pxPerM(M6_SET.cam, M6_SET.w, M6_SET.h, r)).toBeLessThan(7.4);
  });

  it('cuts the speckle at a third of the stem, as the along set\'s 10 px is to its ~30-texel stems', () => {
    expect(speckleCell(30)).toBe(10);
    expect(speckleCell(9.3)).toBeCloseTo(3.1, 12);
    expect(speckleCell(4)).toBe(3);   // floor: the noise's own octave is cell / 2
  });

  it('defaults to the desktop artboard with no window (SSR, vitest)', () => {
    expect(mobileArtboard()).toBe(false);
  });
});
