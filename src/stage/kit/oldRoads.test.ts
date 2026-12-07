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
  columnBox, columnCaps, columnFit, columnGlyphs, columnSetCap, kthSmallest, mobileArtboard, roadRows, roadToWorld, speckleAlpha,
  speckleCell, stampCentre, stampHalfLength,
} from './oldRoads';
import { FILM_GAUGE, HOLE_CELLS, KEYS, holeCellsPerWidth, upOf } from '../camera/keys';
import { createCameraRig } from '../camera/rig';
import { createLadder } from '../timeline/ladder';
import { CANDLE_31_T } from '../timeline/chapters';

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

/**
 * ERRATA 2026-12-05 09:15 / 10:40, "4b road tape": the scene prints no TARGET HIT before candle
 * 31's snap (T 31.3). Graded through the SHIPPED rig on the desktop ladder over the whole 4b hold
 * up to the snap (T 28.2 – 31.3), at the four desktop artboards, in the K4 textL hole: no road
 * stamped TARGET HIT has any part of its stamp's box (its drawn half length + 25 %, the full 6 m
 * across) inside the hole. In page the art pass's green
 * TARGET HIT was road 0's stamp (projected (581, 802) at 1440, V 10.1; $SCR/out/kitA8/f/who.json).
 */
describe('oldRoads: no TARGET HIT in the 4b frame before candle 31 snaps (09:15 / 10:40)', () => {
  const g = globalThis as { window?: { innerWidth: number; innerHeight?: number } };
  const DESK: Array<[number, number]> = [[1440, 900], [1920, 1080], [1366, 768], [1280, 800]];
  /**
   * The along stamps' half lengths AS DRAWN, metres: `stampHalfLength` = IMPRINT_ACROSS / 2 × the
   * label's ink-box aspect (the 34 % share never binds), read in page at 1440 off
   * `parts.oldRoads.state().stampHalfL` — the atlas needs a canvas, which node has not. +25 % margin.
   */
  const HALF_L: Record<string, number> = { 'TARGET HIT': 8.2, 'STOPPED OUT': 9.04, EXPIRED: 6.89, 'ON RECORD': 8.29 };
  /** How far any part of road r's stamp box reaches inside the hole, CSS px (<= 0: none of it). */
  const reach = (c: THREE.PerspectiveCamera, w: number, h: number, H: { x: number; y: number; w: number; h: number },
    r: { x: number; z: number; yawDeg: number; len: number; stampDz: number }, label: string): number => {
    const hl = Math.min(1.25 * HALF_L[label], STAMP_HALF_SHARE.along * r.len); const hw = IMPRINT_ACROSS / 2;
    let best = -Infinity;
    for (let i = 0; i <= 24; i += 1) for (let j = 0; j <= 6; j += 1) {
      // where the desktop set lays it: centred, or slid (road 0, sceneF polish r1)
      const [x, z] = roadToWorld(r, -hw + (2 * hw * j) / 6, stampCentre(r, 'along') - hl + (2 * hl * i) / 24);
      const v = new THREE.Vector3(x, 0.015, z).project(c);
      if (v.z >= 1 || v.z <= -1) continue;
      const sx = ((v.x + 1) / 2) * w; const sy = ((1 - v.y) / 2) * h;
      best = Math.max(best, Math.min(sx - H.x, H.x + H.w - sx, sy - H.y, H.y + H.h - sy));
    }
    return best;
  };
  const sweep = (labelOf: (i: number) => string) => {
    const saved = g.window;
    const seen: Record<string, number> = {};
    try {
      for (const [w, h] of DESK) {
        g.window = { innerWidth: w, innerHeight: h };
        const rig = createCameraRig(createLadder('desktop'));
        rig.camera.aspect = w / h; rig.camera.updateProjectionMatrix();
        const cell = w / holeCellsPerWidth(w); const hc = HOLE_CELLS.textL;
        const H = { x: hc.left * cell, y: (hc.top ?? 0) * cell, w: w - (hc.left + hc.right) * cell, h: h - ((hc.top ?? 0) + (hc.bottom ?? 0)) * cell };
        for (let T = 28.2; T < CANDLE_31_T; T += 0.05) {
          rig.setTime(T, 'desktop');
          rig.camera.updateMatrixWorld(true);
          for (const r of roadRows()) {
            const k = `${labelOf(r.i)}#${r.i}`;
            seen[k] = Math.max(seen[k] ?? -Infinity, reach(rig.camera, w, h, H, r, labelOf(r.i)));
          }
        }
      }
    } finally { g.window = saved; }
    return seen;
  };

  it('frames road 0 (ON RECORD) and no TARGET HIT, at 1440, 1920, 1366 and 1280', () => {
    const seen = sweep((i) => roadRows()[i].label);
    expect(roadRows()[0].label).toBe('ON RECORD');
    // The instrument sees the stamp the art pass saw: road 0 is well inside the hole ...
    expect(seen['ON RECORD#0']).toBeGreaterThan(50);
    // ... and no TARGET HIT stamp reaches into it at all.
    for (const [k, v] of Object.entries(seen)) if (k.startsWith('TARGET HIT')) expect(v, k).toBeLessThanOrEqual(0);
  });

  it('POSITIVE CONTROLS: the r8 table fails it (road 0), and so does the first swap tried (road 3)', () => {
    const r8 = ['TARGET HIT', 'STOPPED OUT', 'EXPIRED', 'ON RECORD', 'TARGET HIT', 'STOPPED OUT'];
    expect(sweep((i) => r8[i])['TARGET HIT#0']).toBeGreaterThan(50);
    // Road 3's near end reaches into the hole's right edge at 16:9 (22 px as drawn): a TARGET HIT
    // there would print its first letters in the frame. The shipped table puts EXPIRED there.
    const swap03 = ['ON RECORD', 'STOPPED OUT', 'EXPIRED', 'TARGET HIT', 'TARGET HIT', 'STOPPED OUT'];
    expect(sweep((i) => swap03[i])['TARGET HIT#3']).toBeGreaterThan(0);
  });
});

/**
 * sceneF polish r1 (the r18 art pass's carried K4 item): road 0's ON RECORD straddled the K4 hole's
 * left edge through all of 4b, so the payoff frame read 'N RECORD'. Its desktop stamp slides 7 m
 * down the road and lies WHOLLY inside the hole at 1440, 1920, 1366 and 1280, and stays wholly
 * inside every other hold that frames it (6h's nav hole, 7b's textL hole). Graded through the
 * shipped rig on the desktop ladder, every 0.05 T, on the stamp's as-drawn box (half length 8.29 m
 * read in page off `state().stampHalfL`, the full 6 m across).
 */
describe('oldRoads: road 0\'s stamp sits wholly inside the K4 hole (sceneF polish r1)', () => {
  const g = globalThis as { window?: { innerWidth: number; innerHeight?: number } };
  const DESK: Array<[number, number]> = [[1440, 900], [1920, 1080], [1366, 768], [1280, 800]];
  const HL_ON_RECORD = 8.29;
  /** Across a hold, the most and the least any point of road 0's stamp box lies inside the hole, CSS px. */
  const span = (dz: number, t0: number, t1: number, hole: keyof typeof HOLE_CELLS) => {
    const saved = g.window;
    const out: Record<string, { most: number; least: number }> = {};
    const r = roadRows()[0];
    const hw = IMPRINT_ACROSS / 2;
    try {
      for (const [w, h] of DESK) {
        g.window = { innerWidth: w, innerHeight: h };
        const rig = createCameraRig(createLadder('desktop'));
        rig.camera.aspect = w / h; rig.camera.updateProjectionMatrix();
        const cell = w / holeCellsPerWidth(w); const hc = HOLE_CELLS[hole];
        const H = { x: hc.left * cell, y: (hc.top ?? 0) * cell, w: w - (hc.left + hc.right) * cell, h: h - ((hc.top ?? 0) + (hc.bottom ?? 0)) * cell };
        let most = -Infinity, least = Infinity;
        for (let T = t0; T <= t1 + 1e-9; T += 0.05) {
          rig.setTime(T, 'desktop');
          rig.camera.updateMatrixWorld(true);
          for (let i = 0; i <= 32; i += 1) for (let j = 0; j <= 6; j += 1) {
            const [x, z] = roadToWorld(r, -hw + (2 * hw * j) / 6, dz - HL_ON_RECORD + (2 * HL_ON_RECORD * i) / 32);
            const v = new THREE.Vector3(x, 0.015, z).project(rig.camera);
            const sx = ((v.x + 1) / 2) * w; const sy = ((1 - v.y) / 2) * h;
            const q = v.z >= 1 || v.z <= -1 ? -Infinity : Math.min(sx - H.x, H.x + H.w - sx, sy - H.y, H.y + H.h - sy);
            most = Math.max(most, q); least = Math.min(least, q);
          }
        }
        out[`${w}x${h}`] = { most, least };
      }
    } finally { g.window = saved; }
    return out;
  };

  it('slides only the desktop set: road 0 by 7 m, every other road centred, the mobile column never', () => {
    for (const r of roadRows()) {
      expect(stampCentre(r, 'along'), `road ${r.i}`).toBe(r.i === 0 ? 7 : 0);
      expect(stampCentre(r, 'column'), `road ${r.i}`).toBe(0);
    }
    // ... and on the 44 m tape the slid box still ends >= 2 m short of the far tear's valleys
    const r0 = roadRows()[0];
    expect(r0.len / 2 - 0.35 - (r0.stampDz + HL_ON_RECORD)).toBeGreaterThanOrEqual(2);
  });

  it('lies wholly inside the K4 hole through the 4b hold (>= 20 px at 1440, 1920, 1366 and 1280)', () => {
    for (const [k, v] of Object.entries(span(roadRows()[0].stampDz, 28.2, 32.4, 'textL'))) expect(v.least, k).toBeGreaterThanOrEqual(20);
  });

  it('POSITIVE CONTROL: centred (the r18 table), the same box straddles the hole edge at every artboard', () => {
    for (const [k, v] of Object.entries(span(0, 28.2, 32.4, 'textL'))) {
      expect(v.most, k).toBeGreaterThan(50);
      expect(v.least, k).toBeLessThan(-50);
    }
  });

  it('stays wholly inside the holds that frame it after the slide: 6h (nav, >= 50 px) and 7b (textL, >= 15 px)', () => {
    for (const [k, v] of Object.entries(span(roadRows()[0].stampDz, 43.2, 45.0, 'nav'))) expect(v.least, `6h ${k}`).toBeGreaterThanOrEqual(50);
    for (const [k, v] of Object.entries(span(roadRows()[0].stampDz, 46.2, 51.0, 'textL'))) expect(v.least, `7b ${k}`).toBeGreaterThanOrEqual(15);
  });

  it('POSITIVE CONTROL: slid 10 m, the stamp\'s far end comes within 5 px of the 7b frame\'s edge at 1440', () => {
    expect(span(10, 46.2, 51.0, 'textL')['1440x900'].least).toBeLessThan(5);
  });
});

describe('oldRoads: the speckle is the same speckle, cheaper (sceneF r18, PERF18-F6 boot long task)', () => {
  const mk = (W: number, H: number) => {
    const px = new Uint8ClampedArray(W * H * 4);
    let s = 7;
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
      s = (Math.imul(s, 1103515245) + 12345) >>> 0;
      if (((x >> 4) + (y >> 5)) % 2 === 0 || (s & 7) === 0) px[(y * W + x) * 4 + 3] = 128 + (s >>> 25);
    }
    return px;
  };
  const fnv = (px: Uint8ClampedArray) => {
    let h = 0x811c9dc5;
    for (let i = 3; i < px.length; i += 4) { h ^= px[i]; h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16);
  };

  it('drops exactly the texels the per-texel hash and full sort dropped (goldens from the r17 implementation)', () => {
    // [w, h, seed, frac, cell] -> [dropped share, FNV-1a of the alpha channel], read off a649c53's speckleAlpha
    const GOLD: Array<[[number, number, number, number, number], [number, string]]> = [
      [[512, 256, 0x5eed, 0.18, 10], [0.1799994574652778, 'fe3ae0bd']],
      [[300, 170, 42, 0.3, 6], [0.29996875325486927, '39d63f56']],
      [[64, 40, 3, 0.5, 6], [0.5, '70d5599c']],
    ];
    for (const [[w, h, seed, frac, cell], [share, hash]] of GOLD) {
      const px = mk(w, h);
      expect(speckleAlpha(px, w, h, seed, frac, cell)).toBe(share);
      expect(fnv(px)).toBe(hash);
    }
    // Positive control: the hash sees a different speckle (another seed)
    const px = mk(512, 256);
    speckleAlpha(px, 512, 256, 0x5eee, 0.18, 10);
    expect(fnv(px)).not.toBe('fe3ae0bd');
  });

  it('kthSmallest is the sorted array\'s k-th, ties and all', () => {
    let s = 11;
    const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    for (const n of [1, 2, 3, 10, 257, 4000]) {
      const v = Float64Array.from({ length: n }, () => Math.round(rnd() * 40) / 8);   // many ties
      const sorted = Float64Array.from(v).sort();
      for (const k of [0, n >> 1, n - 1, Math.floor(0.18 * n)]) expect(kthSmallest(Float64Array.from(v), k)).toBe(sorted[k]);
    }
  });
});
