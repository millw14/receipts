/**
 * src/stage/kit/stamp.test.ts — the slam schedule. Owner `kitB`.
 *
 * This file exists because of a ruling, not a hunch. BUILD-PLAN §5's kitB accept photographs
 * `&key=K2&T=18.9` and asks for the die at y 0.06 with squash 0.94; the dev driver shipped at
 * 178f3a4 ran `span(T, 18.9, 19.2)`, which put drop 0 and dieBottomY 5.5 on that exact frame.
 * The orchestrator RULED on 2026-12-03 that **T 18.9 is CONTACT** and the driver was the
 * defect. These assertions grade DESIGN:1289's four durations against `SLAM`, so a driver that
 * starts the fall at contact again fails in node instead of in a screenshot.
 *
 * No part of this touches the prop: `createStamp` builds a canvas and `vitest.config.ts` is
 * `environment: "node"`. The schedule is pure arithmetic on path-seconds, which is why it was
 * put in `kit/stamp.ts` beside the prop rather than inside the dev world.
 *
 * Binary floating point: 18.9 − 18.6 is 0.29999999999999716 and 19.36 − 18.96 is
 * 0.3999999999999986, so the durations are compared with `toBeCloseTo(…, 10)` — a tolerance
 * of 5e−11 against residuals of ~3e−15. Nothing is rounded before a comparison.
 */
import { describe, expect, it } from 'vitest';
import {
  BODY_D, BODY_W, CONTACT_Y, CUSHION_PROUD, DIE_CUSHION_H, DIE_D, DIE_H, DIE_RUBBER_H, DIE_W, KNOB_LIFT,
  KNOB_PROFILE, KNOB_R, KNOB_SEAT, NECK_H, REST_Y, SLAM, SQUASH, slamDrop, slamSquash,
} from './stamp';

describe('the slam schedule (DESIGN:1289, RULED 2026-12-03)', () => {
  it('DESIGN:1289s four durations', () => {
    // "falls from y 5.5 to 0.06 in 0.30 path-s"
    expect(SLAM.fallT1 - SLAM.fallT0).toBeCloseTo(0.3, 10);
    // "squashes to 0.94 for 0.06 s"
    expect(SLAM.squashT1 - SLAM.squashT0).toBeCloseTo(0.06, 10);
    // "then holds 0.4 s"
    expect(SLAM.holdT1 - SLAM.holdT0).toBeCloseTo(0.4, 10);
    // "the stamp lifts slowly, T 19.5-20.4"
    expect(SLAM.liftT0).toBe(19.5);
    expect(SLAM.liftT1).toBe(20.4);
  });

  it('T 18.9 is contact: the fall ENDS there and the squash follows it', () => {
    expect(SLAM.contactT).toBe(18.9);
    expect(SLAM.fallT1).toBe(SLAM.contactT);
    expect(SLAM.fallT0).toBe(18.6);
    // DESIGN 1.3 puts the squash AT contact, so it begins where the fall ends.
    expect(SLAM.squashT0).toBe(SLAM.contactT);
    expect(SLAM.holdT0).toBe(SLAM.squashT1);
  });

  it('the hold ends clear of the lift, which a 19.2 contact did not', () => {
    expect(SLAM.holdT1).toBeLessThan(SLAM.liftT0);
    expect(SLAM.liftT0 - SLAM.holdT1).toBeCloseTo(0.14, 10);
    // The refused alternative, for the record: contact at 19.20 runs squash + hold to
    // 19.659999999999997, and the 19.5 lift cuts it 0.16 path-s short.
    expect(19.2 + 0.06 + 0.4).toBeGreaterThan(SLAM.liftT0);
  });

  it('slamDrop reaches 1 exactly at contact and holds it to the lift', () => {
    expect(slamDrop(18.59)).toBe(0);
    expect(slamDrop(SLAM.fallT0)).toBe(0);
    expect(slamDrop(18.75)).toBeCloseTo(0.5, 10);     // mid-fall, linear in this harness
    expect(slamDrop(SLAM.contactT)).toBe(1);
    expect(slamDrop(SLAM.squashT1)).toBe(1);
    expect(slamDrop(SLAM.holdT1)).toBe(1);
    expect(slamDrop(SLAM.liftT0)).toBe(1);
    expect(slamDrop(19.95)).toBeCloseTo(0.5, 10);     // mid-lift
    expect(slamDrop(SLAM.liftT1)).toBe(0);
    expect(slamDrop(48.6)).toBe(0);                   // K7, long after
  });

  it('the die bottom is at y 0.06 at T 18.9 and y 5.5 before the fall', () => {
    // `setDrop` lerps REST_Y -> CONTACT_Y in k, so the accept's "die at y 0.06" is this.
    const dieBottomY = (T: number): number => REST_Y + (CONTACT_Y - REST_Y) * slamDrop(T);
    expect(dieBottomY(SLAM.fallT0)).toBeCloseTo(5.5, 12);
    expect(dieBottomY(SLAM.contactT)).toBeCloseTo(0.06, 12);
    expect(dieBottomY(SLAM.liftT1)).toBeCloseTo(5.5, 12);
  });

  it('the squash window is 0.94 at contact and 1 on either side', () => {
    expect(slamSquash(18.89)).toBe(1);
    expect(slamSquash(SLAM.contactT)).toBe(SQUASH);
    expect(slamSquash(18.95)).toBe(SQUASH);
    expect(slamSquash(SLAM.squashT1)).toBe(1);
    // The frame BUILD-PLAN 5 photographs: drop 1 and squash 0.94 together, at T 18.9.
    expect([slamDrop(18.9), slamSquash(18.9)]).toEqual([1, 0.94]);
  });
});

describe('the stamp reads as a stamp (kitB4 polish 1)', () => {
  it('the turned handle keeps DESIGN 1.3s knob r 1.1 and the sphere it replaced tops out at the same height', () => {
    const rMax = Math.max(...KNOB_PROFILE.map(([r]) => r));
    expect(rMax).toBe(KNOB_R);
    const crown = KNOB_PROFILE[KNOB_PROFILE.length - 1][1];
    expect(NECK_H - KNOB_SEAT + crown).toBeCloseTo(NECK_H + KNOB_LIFT + KNOB_R, 12);
    // a lathe profile: heights never fall from foot to crown, and the handle has a waist
    for (let k = 1; k < KNOB_PROFILE.length; k += 1) expect(KNOB_PROFILE[k][1]).toBeGreaterThanOrEqual(KNOB_PROFILE[k - 1][1]);
    expect(Math.min(...KNOB_PROFILE.slice(1, 6).map(([r]) => r))).toBeLessThan(0.5);
  });

  it('the die is DESIGN 1.3s 0.35 m: inked rubber on a cushion that stays inside the body', () => {
    expect(DIE_RUBBER_H + DIE_CUSHION_H).toBeCloseTo(DIE_H, 12);
    expect(DIE_RUBBER_H).toBeGreaterThan(DIE_CUSHION_H);
    expect(DIE_W + 2 * CUSHION_PROUD).toBeLessThan(BODY_W);
    expect(DIE_D + 2 * CUSHION_PROUD).toBeLessThan(BODY_D);
  });
});
