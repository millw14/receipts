/**
 * src/stage/kit/spike.test.ts — the `slipTop` anchor. Owner `kitB`.
 *
 * DESIGN §4.11's anchor was AMENDED on 2026-12-03 (ERRATA) because its two sentences were
 * mutually unsatisfiable: it printed the rest triple as (0, 10.95, 92.0), which is ON the pin's
 * yaw axis, and promised in the next breath that the proof card's leader line "stays attached …
 * while a flicked slip swings on its springs". A yaw about the pin fixes exactly the points
 * with x = 0, z = 92.
 *
 * This file reproduces that ruling's measurement in node, with no browser and no page, by
 * rebuilding the ONE transform `createSpike`'s `writeSlip` applies — root at `SPIKE_AT`, frame
 * at `(0, slipY(i), 0)` with Euler `'YXZ'` `(pitch, restYaw + Δyaw, 0)`, anchor as a child — and
 * driving Δyaw by hand. It grades three candidate local offsets against it: the shipped one, the
 * `R_rest⁻¹ · (0, 0.42, 0)` it replaced, and the plain `(0, 0.42, 0)` the old comment wrongly
 * named as the immovable alternative.
 *
 * Nothing here constructs the prop: `createSpike` draws a decal atlas on a `<canvas>` and
 * `vitest.config.ts` is `environment: "node"`. The geometry under test is module-level
 * arithmetic, which is why `SLIP_TOP_REST` was made a derivation rather than a literal.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { KEYS } from '../camera/keys';
import {
  BASE_H, BASE_R, SLIPS_CAST_SHADOW, SLIP_COUNT, SLIP_CZ, SLIP_D, SLIP_LOCAL, SLIP_REST_YAW, SLIP_T, SLIP_TOP_ARM,
  SLIP_TOP_INDEX, SLIP_TOP_LOCAL, SLIP_TOP_OFFSET, SLIP_TOP_REST, SLIP_W, SLIP_YAW_DEG,
  SLIP_YAW_JITTER_DEG, SPIKE_AT, TEAR_DEPTH, slipCz, slipLeanDeg, slipPitch, slipY,
  UNDERSIDE_NORMAL_Y, splitName, SLIP_DROPPED_WORD, SLIP_FAMILY_SEP, SLIP_LINE_CHARS, SPIKE_SLIP_NAMES, slipLines,
} from './spike';

const TOP = SLIP_COUNT - 1;

/** The transform `writeSlip` applies, with `Δyaw` forced. Returns the anchor's world point. */
function worldTop(local: THREE.Vector3, dYawDeg: number): THREE.Vector3 {
  const root = new THREE.Object3D();
  root.position.set(SPIKE_AT[0], SPIKE_AT[1], SPIKE_AT[2]);
  const frame = new THREE.Object3D();
  frame.rotation.order = 'YXZ';
  frame.position.set(0, slipY(TOP), 0);
  frame.rotation.set(slipPitch(TOP), SLIP_REST_YAW[TOP] + THREE.MathUtils.degToRad(dYawDeg), 0);
  root.add(frame);
  const anchor = new THREE.Object3D();
  anchor.position.copy(local);
  frame.add(anchor);
  root.updateMatrixWorld(true);
  return anchor.getWorldPosition(new THREE.Vector3());
}

/** How far a candidate anchor moves between rest and a Δyaw of `deg`. */
function swing(local: THREE.Vector3, deg: number): number {
  return worldTop(local, deg).distanceTo(worldTop(local, 0));
}

const NEW = new THREE.Vector3(SLIP_TOP_LOCAL[0], SLIP_TOP_LOCAL[1], SLIP_TOP_LOCAL[2]);
/** What the file carried before the amendment: the rest rotation's own inverse, pre-applied. */
const OLD = new THREE.Vector3(0, 0.42, 0).applyQuaternion(
  new THREE.Quaternion()
    .setFromEuler(new THREE.Euler(slipPitch(TOP), SLIP_REST_YAW[TOP], 0, 'YXZ'))
    .invert(),
);
/** What the old comment claimed would be stuck. */
const PLAIN = new THREE.Vector3(0, 0.42, 0);

/** Slip `i`'s rest frame: the transform `writeSlip` applies at Δyaw 0, Δy 0. */
function restFrame(i: number): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(slipPitch(i), SLIP_REST_YAW[i], 0, 'YXZ'));
  return new THREE.Matrix4().compose(
    new THREE.Vector3(SPIKE_AT[0], SPIKE_AT[1] + slipY(i), SPIKE_AT[2]), q, new THREE.Vector3(1, 1, 1),
  );
}

/** The sheet's four corners in world space (the torn foot only shortens it). */
function corners(i: number): THREE.Vector3[] {
  const m = restFrame(i);
  const hx = SLIP_W / 2;
  const hz = SLIP_D / 2;
  return [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([x, z]) => new THREE.Vector3(x, 0, z + slipCz(i)).applyMatrix4(m));
}

/** The 25 slips' print-face n·v from a camera at `eye`, each to the sheet's own centre. */
function facing(eye: THREE.Vector3): number[] {
  return Array.from({ length: SLIP_COUNT }, (_, i) => {
    const m = restFrame(i);
    const n = new THREE.Vector3(0, 1, 0).transformDirection(m);
    const c = new THREE.Vector3(0, 0, slipCz(i)).applyMatrix4(m);
    return n.dot(eye.clone().sub(c).normalize());
  });
}

type Station = { pos: readonly [number, number, number]; look: readonly [number, number, number] };

/**
 * THE K7 THE LAW IS SOLVED AGAINST: `cam4`'s (intro-redesign-cam4 89be3a8, cam3's re-solve under
 * ERRATA 21:17), which replaces head's when cam4 merges. Graded here as a literal so this file is
 * green on either base; `HEAD_K7` is the station it replaces, kept as the positive control.
 */
const CAM4_K7: Station = { pos: [11.6231, 27.4011, 146.0507], look: [-6.4096, 6.2430, 86.1096] };
const HEAD_K7: Station = { pos: [-60.8458, 8.40, 92.00], look: [-0.1701, 8.4566, 87.4536] };
/** M7 keeps its position on both bases (ERRATA 01:16 (a)); cam4 re-aims its look only. */
const CAM4_M7: Station = { pos: [4.80, 6.60, 108], look: [0.012, 5.2755, 92.04] };

/** A station's eye turned `deg` of azimuth about its own look point. */
function eyeOf(k: Station, deg: number): THREE.Vector3 {
  const look = new THREE.Vector3(...k.look);
  const d = new THREE.Vector3(...k.pos).sub(look).applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(deg));
  return look.add(d);
}

/** Every station the census must pass: cam4's K7, and M7 under both its looks. */
function stations(): Record<string, Station> {
  return { K7: CAM4_K7, M7: KEYS.M7, M7cam4: CAM4_M7 };
}

describe('the slip stack (kitB4 one-run law)', () => {
  it('keeps DESIGN 1.3s stack heights, seed and 7 deg jitter, and leans in one run', () => {
    expect(SLIP_COUNT).toBe(25);
    expect(slipY(0)).toBeCloseTo(0.45, 12);
    expect(slipY(TOP)).toBeCloseTo(10.53, 12);
    expect(slipLeanDeg(0)).toBe(6);
    expect(slipLeanDeg(1)).toBeCloseTo(18, 12);
    expect(slipLeanDeg(12)).toBeCloseTo(25, 12);
    expect(slipLeanDeg(23)).toBeCloseTo(32, 12);
    for (let i = 0; i < TOP; i += 1) expect(slipCz(i), `slip ${i} pierce`).toBe(SLIP_CZ);
    expect(SLIP_CZ).toBeCloseTo(-0.6, 12);
    expect(SLIP_REST_YAW).toHaveLength(25);
    expect(SLIP_YAW_JITTER_DEG).toBe(7);
    for (let i = 0; i < TOP; i += 1) {
      const jitter = THREE.MathUtils.radToDeg(SLIP_REST_YAW[i]) - SLIP_YAW_DEG;
      expect(Math.abs(jitter), `slip ${i} jitter`).toBeLessThanOrEqual(SLIP_YAW_JITTER_DEG);
    }
  });

  it('slip 24 keeps DESIGN 1.3s own pose, so slipTop stays on 4.11s ruled triple', () => {
    // ERRATA 2026-12-03 15:10 rules the rest triple; stub.test.ts pins it to six places. The same
    // mulberry32(0x53504B45) draw, at 1.3s 18 deg * 24 +- 7 and pitch -4 - 0.3 * 24, centred.
    expect(SLIP_TOP_INDEX).toBe(TOP);
    expect(THREE.MathUtils.radToDeg(slipPitch(TOP))).toBeCloseTo(-11.2, 12);
    expect(slipCz(TOP)).toBe(0);
    expect(THREE.MathUtils.radToDeg(SLIP_REST_YAW[TOP])).toBeCloseTo(436.2904458851554, 10);
  });

  it('ERRATA 21:17 / 01:16 (i): >= 12 of 25 face K7 and M7 with n.v >= 0.35 across +-10 deg azimuth', () => {
    for (const [id, st] of Object.entries(stations())) {
      let worst = Infinity;
      for (let deg = -10; deg <= 10; deg += 1) {
        const f = facing(eyeOf(st, deg));
        worst = Math.min(worst, f.filter((v) => v >= 0.35).length);
        // every slip 0-23 shows its PRINTED side, with margin: no underside reads (the M7 pagoda)
        for (let i = 0; i < TOP; i += 1) expect(f[i], `${id} ${deg} slip ${i}`).toBeGreaterThanOrEqual(id === 'K7' ? 0.5 : 0.33);
      }
      // measured: K7 24, M7 23 under both looks
      expect(worst, id).toBeGreaterThanOrEqual(id === 'K7' ? 24 : 23);
    }
  });

  it('the positive control: from head K7 (-x, at the stack height) this law scores 0', () => {
    // The census discriminates: the station this law is NOT solved for sees every slip edge-on.
    for (let deg = -10; deg <= 10; deg += 1) {
      expect(facing(eyeOf(HEAD_K7, deg)).filter((v) => Math.abs(v) >= 0.35).length).toBe(0);
    }
  });

  it('the positive control: DESIGN 1.3s old laws give 0 at K7, so the census can fail', () => {
    // yaw 18 deg * i (no jitter), pitch -4 - 0.3 * i, centred: the stack that read as fins.
    const eye = eyeOf(HEAD_K7, 0);
    const old = Array.from({ length: SLIP_COUNT }, (_, i) => {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        THREE.MathUtils.degToRad(-4 - 0.3 * i), THREE.MathUtils.degToRad(18 * i), 0, 'YXZ'));
      const n = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
      const c = new THREE.Vector3(SPIKE_AT[0], SPIKE_AT[1] + slipY(i), SPIKE_AT[2]);
      return n.dot(eye.clone().sub(c).normalize());
    });
    expect(old.filter((v) => Math.abs(v) >= 0.35).length).toBe(0);
  });

  it('no slip passes through the next, the base disc or the ground', () => {
    // Each sheet is a plane; two never meet if, over the overlap of their footprints, the upper
    // stays above the lower. A sufficient check: the lower sheet's corners lie under the upper
    // plane, and the upper's corners over the lower plane, wherever the other sheet reaches.
    const plane = (i: number) => {
      const m = restFrame(i);
      const n = new THREE.Vector3(0, 1, 0).transformDirection(m);
      const p = new THREE.Vector3().setFromMatrixPosition(m);
      return (x: number, z: number) => p.y - (n.x * (x - p.x) + n.z * (z - p.z)) / n.y;
    };
    const inside = (i: number, x: number, z: number) => {
      const inv = restFrame(i).invert();
      const l = new THREE.Vector3(x, plane(i)(x, z), z).applyMatrix4(inv);
      return Math.abs(l.x) <= SLIP_W / 2 && Math.abs(l.z - slipCz(i)) <= SLIP_D / 2;
    };
    let minGap = Infinity;
    for (let i = 0; i < SLIP_COUNT; i += 1) {
      for (let j = i + 1; j < Math.min(SLIP_COUNT, i + 8); j += 1) {
        // sample both footprints on a grid: where both sheets exist, the gap is upper − lower
        for (const k of [i, j]) {
          const m = restFrame(k);
          for (let a = -1; a <= 1.0001; a += 0.125) for (let b = -1; b <= 1.0001; b += 0.125) {
            const w = new THREE.Vector3(a * SLIP_W / 2, 0, b * SLIP_D / 2 + slipCz(k)).applyMatrix4(m);
            if (!inside(i, w.x, w.z) || !inside(j, w.x, w.z)) continue;
            minGap = Math.min(minGap, plane(j)(w.x, w.z) - plane(i)(w.x, w.z));
          }
        }
      }
    }
    expect(minGap).toBeGreaterThan(SLIP_T + 0.03);
    // over the base disc (r 1.2, top 0.30) and above the ground everywhere
    for (let i = 0; i < 3; i += 1) {
      for (const c of corners(i)) {
        const r = Math.hypot(c.x - SPIKE_AT[0], c.z - SPIKE_AT[2]);
        const atRim = r <= BASE_R ? c.y : plane(i)(SPIKE_AT[0] + (c.x - SPIKE_AT[0]) * BASE_R / r, SPIKE_AT[2] + (c.z - SPIKE_AT[2]) * BASE_R / r);
        expect(atRim, `slip ${i}`).toBeGreaterThan(BASE_H + 0.03);
        expect(c.y, `slip ${i}`).toBeGreaterThan(0.05);
      }
    }
  });

  it('prints each name in two balanced lines, and tears its foot', () => {
    expect(splitName('post_rejects_not_authority')).toEqual(['post_rejects_', 'not_authority']);
    expect(splitName('entrypoint_ok')).toEqual(['entrypoint_', 'ok']);
    expect(splitName('init_ok')).toEqual(['init_', 'ok']);
    expect(TEAR_DEPTH).toBeLessThan(SLIP_D / 10);
  });
});

describe('slipTop (DESIGN 4.11, AMENDED 2026-12-03)', () => {
  it('rests on the middle of slip 24s raised top edge, ERRATA 15:10s ruled triple', () => {
    expect(SLIP_TOP_LOCAL).toEqual([0, SLIP_T / 2, SLIP_D / 2]);
    expect(SLIP_TOP_REST[0]).toBeCloseTo(0.760518885711107, 12);
    expect(SLIP_TOP_REST[1]).toBeCloseTo(10.69519703252947, 12);
    expect(SLIP_TOP_REST[2]).toBeCloseTo(92.18552887893854, 12);
    // the ruling's own six places, as stub.test.ts pins them
    expect(SLIP_TOP_REST[0]).toBeCloseTo(0.760519, 6);
    expect(SLIP_TOP_REST[1]).toBeCloseTo(10.695197, 6);
    expect(SLIP_TOP_REST[2]).toBeCloseTo(92.185529, 6);
    // The derivation, re-run: rise above the stack height, and the lever arm about the pin.
    expect(SLIP_TOP_OFFSET).toBeCloseTo(0.16519703252946952, 12);
    expect(SLIP_TOP_ARM).toBeCloseTo(0.7828217807671525, 12);
  });

  it('the exported rest triple IS what the frame construction produces', () => {
    const w = worldTop(NEW, 0);
    expect(w.x).toBeCloseTo(SLIP_TOP_REST[0], 15);
    expect(w.y).toBeCloseTo(SLIP_TOP_REST[1], 15);
    expect(w.z).toBeCloseTo(SLIP_TOP_REST[2], 15);
  });

  it('is OFF the pin axis, which the old (0, 10.95, 92.0) was not', () => {
    expect(Math.hypot(SLIP_TOP_REST[0], SLIP_TOP_REST[2] - 92)).toBeGreaterThan(0.5);
    const old = worldTop(OLD, 0);
    expect(Math.hypot(old.x, old.z - 92)).toBeLessThan(1e-15);   // 1.39e-17: on the axis
    expect(old.y).toBeCloseTo(10.95, 12);
  });

  it('swings as 2*arm*sin(dYaw/2), and clears the accepts 0.02 m at 5 deg', () => {
    for (const deg of [1, 5, 36.366, 37.549, 150]) {
      const chord = 2 * SLIP_TOP_ARM * Math.sin(THREE.MathUtils.degToRad(deg) / 2);
      expect(swing(NEW, deg), `${deg} deg`).toBeCloseTo(chord, 12);
    }
    // BUILD-PLAN 5's rewritten accept: peakDeltaDeg >= 5 and |slipTop move| > 0.02 m.
    expect(swing(NEW, 5)).toBeCloseTo(0.06829241298660053, 12);
    expect(swing(NEW, 5)).toBeGreaterThan(0.02);
    expect(swing(NEW, 37.549)).toBeCloseTo(0.5038935321910494, 12);
  });

  it('both rejected constructions fail that bound, which is why it discriminates', () => {
    // The shipped-at-178f3a4 offset: parallel to the yaw axis in the ROOT frame, so fixed.
    // Float noise only, under the 2.78e-17 (= 2*2^-56) the ruling measured through the page's
    // own matrixWorld path.
    expect(swing(OLD, 37.549)).toBeLessThan(2.7755575615628914e-17);
    expect(swing(OLD, 5)).toBeLessThan(2.7755575615628914e-17);
    expect(swing(OLD, 5)).toBeLessThan(0.02);
    // The plain child the old comment called immovable is the one that moves -- by its lever
    // arm 0.42 * sin 11.2 deg = 0.0816 m, still under the bound at 5 deg.
    expect(Math.hypot(PLAIN.x, PLAIN.z)).toBe(0);
    expect(swing(PLAIN, 37.549)).toBeCloseTo(0.05251111172395771, 12);
    expect(swing(PLAIN, 5)).toBeCloseTo(0.007116802060643009, 12);
    expect(swing(PLAIN, 5)).toBeLessThan(0.02);
  });
});

describe('the slip underside and the stack shadow (kitB4 polish 2, the verifier M4 must-fixes)', () => {
  const ys = (sign: number) => {
    const out: number[] = [];
    for (let v = 0; v < SLIP_LOCAL.pos.length / 3; v += 1) {
      const y = SLIP_LOCAL.pos[v * 3 + 1];
      if (Math.sign(y) === sign && SLIP_LOCAL.nrm[v * 3 + 1] !== 0) out.push(SLIP_LOCAL.nrm[v * 3 + 1]);
    }
    return out;
  };

  it('shades the underside with the TOP face normal, so no slip face points down', () => {
    expect(UNDERSIDE_NORMAL_Y).toBe(1);
    const top = ys(1);
    const bottom = ys(-1);
    // Positive control: the top strip is there and faces up, so the read finds the strips.
    expect(top.length).toBeGreaterThan(0);
    expect(top.every((n) => n === 1)).toBe(true);
    // The bottom strip has as many vertices as the top, all carrying +y.
    expect(bottom.length).toBe(top.length);
    expect(bottom.every((n) => n === UNDERSIDE_NORMAL_Y)).toBe(true);
    let minY = Infinity;
    for (let v = 1; v < SLIP_LOCAL.nrm.length; v += 3) minY = Math.min(minY, SLIP_LOCAL.nrm[v]);
    expect(minY).toBeGreaterThanOrEqual(0);
  });

  it('keeps the bottom strip wound to face down, so only the normal changed, not the cull', () => {
    const P = SLIP_LOCAL.pos;
    const a = new THREE.Vector3(); const b = new THREE.Vector3(); const c = new THREE.Vector3();
    let up = 0; let down = 0;
    for (let t = 0; t < SLIP_LOCAL.index.length; t += 3) {
      const [i, j, k] = [SLIP_LOCAL.index[t], SLIP_LOCAL.index[t + 1], SLIP_LOCAL.index[t + 2]];
      a.fromArray(P, i * 3); b.fromArray(P, j * 3); c.fromArray(P, k * 3);
      if (a.y !== b.y || b.y !== c.y) continue;                 // walls
      const ny = b.clone().sub(a).cross(c.clone().sub(a)).y;
      if (a.y > 0 && ny > 0) up += 1;
      if (a.y < 0 && ny < 0) down += 1;
    }
    expect(up).toBeGreaterThan(0);
    expect(down).toBe(up);
  });

  it('the slips cast no shadow; the pin and base still do (they are not the slip mesh)', () => {
    expect(SLIPS_CAST_SHADOW).toBe(false);
  });
});

describe('no two visible slip lines read the same (ERRATA 2026-12-04 22:20, K7 slips)', () => {
  it('every slip\'s visible line is its own, carries its family, and fits the line', () => {
    expect(SPIKE_SLIP_NAMES).toHaveLength(SLIP_COUNT);
    const seen = new Map<string, string>();
    for (const n of SPIKE_SLIP_NAMES) {
      const [top, bottom] = slipLines(n);
      expect(seen.get(bottom), `${n} reads the same as ${seen.get(bottom)}`).toBeUndefined();
      seen.set(bottom, n);
      expect(bottom.startsWith(`${n.split('_')[0]}${SLIP_FAMILY_SEP}`), n).toBe(true);
      expect(bottom.length, n).toBeLessThanOrEqual(SLIP_LINE_CHARS);
      // ONE line (kitB6 polish): nothing peeks out from under the slip above
      expect(top, n).toBe('');
      // nothing dropped but the shared verb: the line is the name's words, in order
      const words = n.split('_').filter((w) => w !== SLIP_DROPPED_WORD);
      expect([words[0], ...bottom.slice(words[0].length + 1).split('_')]).toEqual(words);
    }
  });

  it('the pairs that collided differ on the line that shows, and every rejection drops its verb alike', () => {
    expect(slipLines('init_rejects_wrong_owner')).toEqual(['', 'init\u00b7wrong_owner']);
    expect(slipLines('post_rejects_wrong_owner')).toEqual(['', 'post\u00b7wrong_owner']);
    expect(slipLines('post_stamps_clock')).toEqual(['', 'post\u00b7stamps_clock']);
    expect(slipLines('post_rejects_uninitialized')).toEqual(['', 'post\u00b7uninitialized']);
    // the one rejection that fit with its verb (`post·rejects_full`) now reads like its siblings
    expect(slipLines('post_rejects_full')).toEqual(['', 'post\u00b7full']);
    expect(SPIKE_SLIP_NAMES.filter((n) => slipLines(n)[1].includes(SLIP_DROPPED_WORD))).toEqual([]);
    expect(slipLines('read_write_far')[1]).not.toBe(slipLines('mem_write_far')[1]);
    // a name over budget still moves its leading words up rather than overflowing
    expect(slipLines('post_some_very_long_theorem_name')).toEqual(['some_very_long', 'post\u00b7theorem_name']);
  });

  it('positive control: the first build\'s two-line split put a first line on ten slips', () => {
    // (the verifier saw nine of them half-clipped at 1440 V 17.0; post_rejects_uninitialized's sat under its neighbour)
    // its rule: keep `rejects`, and move leading words up while the line is over 18
    const twoLine = (n: string): string => {
      const w = n.split('_');
      let k = 1;
      while (k < w.length - 1 && w[0].length + 1 + w.slice(k).join('_').length > SLIP_LINE_CHARS) k += 1;
      return w.slice(1, k).join('_');
    };
    expect(SPIKE_SLIP_NAMES.filter((n) => twoLine(n) !== '')).toHaveLength(10);
  });

  it('positive control: the balanced split it replaced DID repeat visible lines', () => {
    const second = SPIKE_SLIP_NAMES.map((n) => splitName(n)[1]);
    const dupes = second.filter((b, i) => second.indexOf(b) !== i);
    expect(dupes.length).toBeGreaterThanOrEqual(7);
    expect(dupes).toContain('wrong_owner');
    expect(dupes).toContain('ok');
  });
});
