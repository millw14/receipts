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
import {
  SLIP_COUNT, SLIP_D, SLIP_REST_YAW, SLIP_T, SLIP_TOP_ARM, SLIP_TOP_LOCAL, SLIP_TOP_OFFSET,
  SLIP_TOP_REST, SPIKE_AT, slipPitch, slipY,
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

describe('the slip stack', () => {
  it('DESIGN 1.3s stacking, yaw and pitch laws', () => {
    expect(SLIP_COUNT).toBe(25);
    expect(slipY(0)).toBeCloseTo(0.45, 12);
    expect(slipY(TOP)).toBeCloseTo(10.53, 12);
    expect(THREE.MathUtils.radToDeg(slipPitch(0))).toBeCloseTo(-4, 12);
    expect(THREE.MathUtils.radToDeg(slipPitch(TOP))).toBeCloseTo(-11.2, 12);
    expect(SLIP_REST_YAW).toHaveLength(25);
    // 18 deg per slip plus a seeded +-7: slip 24's draw is +4.29044588515535 deg.
    for (let i = 0; i < SLIP_COUNT; i += 1) {
      const jitter = THREE.MathUtils.radToDeg(SLIP_REST_YAW[i]) - 18 * i;
      expect(Math.abs(jitter), `slip ${i} jitter`).toBeLessThanOrEqual(7);
    }
    expect(THREE.MathUtils.radToDeg(SLIP_REST_YAW[TOP])).toBeCloseTo(436.2904458851554, 10);
  });
});

describe('slipTop (DESIGN 4.11, AMENDED 2026-12-03)', () => {
  it('rests on the middle of slip 24s leading top edge', () => {
    expect(SLIP_TOP_LOCAL).toEqual([0, SLIP_T / 2, SLIP_D / 2]);
    expect(SLIP_TOP_REST[0]).toBeCloseTo(0.760518885711107, 12);
    expect(SLIP_TOP_REST[1]).toBeCloseTo(10.69519703252947, 12);
    expect(SLIP_TOP_REST[2]).toBeCloseTo(92.18552887893854, 12);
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
    // Float noise only -- 0 at 37.549 deg here, 1.39e-17 at 5 deg, against the ruling's
    // 2.78e-17 (= 2*2^-56) measured through the page's own matrixWorld path.
    expect(swing(OLD, 37.549)).toBeLessThan(2.7755575615628914e-17);
    expect(swing(OLD, 5)).toBeLessThan(2.7755575615628914e-17);
    expect(swing(OLD, 5)).toBeLessThan(0.02);
    // The plain child the old comment called immovable is the one that moves -- but only by
    // its 0.0816 m lever arm, which is under the bound at the accept's 5 deg floor.
    expect(Math.hypot(PLAIN.x, PLAIN.z)).toBe(0);
    expect(swing(PLAIN, 37.549)).toBeCloseTo(0.05251111172395771, 12);
    expect(swing(PLAIN, 5)).toBeCloseTo(0.007116802060643009, 12);
    expect(swing(PLAIN, 5)).toBeLessThan(0.02);
  });
});
