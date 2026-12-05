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
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMats } from '../materials/InkPaperMaterial';
import { INKPAPER_FRAG } from '../materials/inkpaper.glsl';
import {
  BEAM_Y, BODY_D, BODY_W, CONTACT_Y, CROWN_ABOVE_DIE, CUSHION_PROUD, DIE_CUSHION_H, DIE_D, DIE_H, DIE_RUBBER_H, DIE_W,
  IMPRINT_AIM, IMPRINT_ALPHA_NEEDLE, IMPRINT_CANVAS, IMPRINT_FADE, IMPRINT_FREEZE_T, IMPRINT_GRID, IMPRINT_REVEAL, IMPRINT_Y,
  KNOB_DOME_H, KNOB_DOME_R, KNOB_DOME_THETA, KNOB_GRIP_H, KNOB_LIFT, KNOB_PROFILE, KNOB_R, KNOB_SEAT, KNOB_STEM_H,
  NECK_H, REST_Y, RETRACT_RISE, RETRACT_T, SLAM, SQUASH, STAMP_Z, STOW_CLEAR, STOW_DEG, STOW_T, anamorphicGrid, createImprint,
  createStamp, imprintAt, knobCrease, patchImprintAlpha, retractFromBoard, slamDrop, slamSquash, stowAt,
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

// =========================================================================================
// kitB6: ERRATA 2026-12-04 22:20 — K3 stamp (option A), K2 imprint, K2 knob
// =========================================================================================

describe('the K3 retract (ERRATA 22:20, K3 stamp option A, driven by the board)', () => {
  it('rides the board\'s applied raise: 0 before the rise, eased into its park as the board stands, 1 after', () => {
    expect(RETRACT_T).toEqual([21.0, 22.2]);
    expect(retractFromBoard(20.99, 0)).toBe(0);
    expect(retractFromBoard(20.99, 0.5)).toBe(0);          // a stale raise before 21.0 moves nothing
    expect(retractFromBoard(RETRACT_T[0], 0)).toBe(0);
    expect(retractFromBoard(21.2, 0.5)).toBeCloseTo(0.75, 12);
    // the board stands (raise 1) — the stamp has parked, with zero velocity: d/dr r(2 − r) = 0 at 1
    expect(retractFromBoard(21.42, 1)).toBe(1);
    expect(1 - retractFromBoard(21.4, 0.99)).toBeCloseTo(0.0001, 10);
    // the 12 % overshoot holds it parked rather than lifting it through the beam
    expect(retractFromBoard(21.66, 1.12)).toBe(1);
    expect(retractFromBoard(RETRACT_T[1], 1)).toBe(1);
    // after the rise it stays up, even as the board folds at 27.0
    expect(retractFromBoard(27.3, 0.5)).toBe(1);
    expect(retractFromBoard(21.2, Number.NaN)).toBe(0);
    // monotone in the raise
    for (let r = 0; r < 1; r += 0.05) expect(retractFromBoard(21.5, r + 0.05)).toBeGreaterThan(retractFromBoard(21.5, r));
    // the slam's lift is over before the retract starts, so the two never sum mid-move
    expect(SLAM.liftT1).toBeLessThan(RETRACT_T[0]);
  });

  it('leaves by MOTION (ERRATA 05:15, 3a ghosts): the arm swings up behind the beam as the board stands, and stays for the K3 hold', () => {
    expect(STOW_T).toEqual([21.2, 22.2]);
    // inside the board's rise, starting once the retract has nearly parked (raise 0.97 by T 21.4)
    expect(STOW_T[0]).toBeGreaterThan(RETRACT_T[0]);
    expect(STOW_T[1]).toBeLessThanOrEqual(RETRACT_T[1]);
    expect(stowAt(STOW_T[0] - 0.01)).toBe(0);
    expect(stowAt(STOW_T[0])).toBe(0);
    expect(stowAt(21.7)).toBeCloseTo(0.5, 12);
    expect(stowAt(STOW_T[1])).toBe(1);
    for (const T of [24.0, 25.2, 26.4, 26.9]) expect(stowAt(T)).toBe(1);
    expect(stowAt(Number.NaN)).toBe(0);
    // a swing, not a cut: monotone, and no step over 0.08 between samples 0.05 T (1/60 V) apart
    for (let T = 21.0; T < 22.4; T += 0.01) {
      expect(stowAt(T + 0.01)).toBeGreaterThanOrEqual(stowAt(T));
      expect(Math.abs(stowAt(T + 0.05) - stowAt(T))).toBeLessThan(0.08);
    }
    // past level, so the head lies behind and above the beam's underside, not under it
    expect(STOW_DEG).toBeGreaterThan(90);
    expect(STOW_DEG).toBeLessThan(135);
  });

  it('parks the die bottom over the 7.68 m that clears the K3 board, with the crown clear of the beam for the swing', () => {
    const parked = REST_Y + RETRACT_RISE * retractFromBoard(24.0, 1);
    expect(parked).toBeCloseTo(8.0, 12);
    expect(parked).toBeGreaterThanOrEqual(7.68);
    expect(CROWN_ABOVE_DIE).toBeCloseTo(5.97, 12);
    expect(parked + CROWN_ABOVE_DIE).toBeLessThan(BEAM_Y);
    // the crown is the head's nearest point to the hinge; nearer than the beam's half-diagonal it
    // would sweep through the beam's section as the arm turns
    expect(BEAM_Y - (parked + CROWN_ABOVE_DIE)).toBeGreaterThan(STOW_CLEAR);
    // Positive control: kitB6's 8.9 park leaves the crown 0.13 m under the beam — no room to swing.
    expect(BEAM_Y - (8.9 + CROWN_ABOVE_DIE)).toBeLessThan(STOW_CLEAR);
    // Positive control: the rest height the K3 frame failed at (c293fb9) is under the bar.
    expect(REST_Y).toBeLessThan(7.68);
  });
});

describe('the knob reads as a cylinder and a dome (ERRATA 22:20, K2)', () => {
  it('a grip wall meets a shallow dome at a crease the shade law cannot smooth', () => {
    // the dome's sphere passes through the grip's rim and the crown
    expect(KNOB_DOME_R * Math.sin(KNOB_DOME_THETA)).toBeCloseTo(KNOB_R, 12);
    expect(KNOB_DOME_R * (1 - Math.cos(KNOB_DOME_THETA))).toBeCloseTo(KNOB_DOME_H, 12);
    // a 25° turn in the normal at the rim: well over a smooth lathe step (the old profile's
    // largest step was its own segment angle), so the wall and the dome land on two faces
    expect(knobCrease()).toBeGreaterThan(15);
    expect(knobCrease()).toBeCloseTo(25.05, 1);
    // the crown is where the sphere's top was, so every anchor is unchanged
    expect(KNOB_STEM_H + KNOB_GRIP_H + KNOB_DOME_H).toBeCloseTo(KNOB_SEAT + KNOB_LIFT + KNOB_R, 12);
  });
});

describe('the ON RECORD imprint (ERRATA 22:20, K2)', () => {
  // a rig eye in 2b's hold (T 20.25), measured on the running world (1440, 1920 and 1366 agree);
  // the world now re-aims from the drawing camera up to IMPRINT_FREEZE_T, so any 2b eye serves
  const RIG_EYE = [-11.5617, 2.4, 64.6236] as const;
  // K2's key, which 2b trucks away from
  const KEY_EYE = [-12.15, 2.4, 64.5] as const;
  const aspect = IMPRINT_CANVAS.w / IMPRINT_CANVAS.h;

  /** A world point's coordinates in `eye`'s tangent plane, looking at `at`. */
  function tangent(eye: readonly number[], at: readonly number[], p: THREE.Vector3): [number, number] {
    const e = new THREE.Vector3(eye[0], eye[1], eye[2]);
    const d = new THREE.Vector3(at[0], IMPRINT_Y, at[1]).sub(e).normalize();
    const right = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, d).normalize();
    const v = p.clone().sub(e);
    const z = v.dot(d);
    return [v.dot(right) / z, v.dot(up) / z];
  }
  const vert = (g: { position: Float32Array }, nu: number, i: number, j: number): THREE.Vector3 => {
    const k = (j * (nu + 1) + i) * 3;
    return new THREE.Vector3(g.position[k], g.position[k + 1], g.position[k + 2]);
  };
  /** The lean of the grid's left edge (bottom → top) seen from `eye`, degrees. */
  function lean(g: { position: Float32Array }, eye: readonly number[], at: readonly number[]): number {
    const [x0, y0] = tangent(eye, at, vert(g, IMPRINT_GRID.nu, 0, 0));
    const [x1, y1] = tangent(eye, at, vert(g, IMPRINT_GRID.nu, 0, IMPRINT_GRID.nv));
    return (Math.atan2(x1 - x0, y1 - y0) * 180) / Math.PI;
  }

  it('lies on the tape plane and is an exact screen rectangle from the eye it was aimed from', () => {
    const aim = { eye: RIG_EYE, ...IMPRINT_AIM.desktop };
    const g = anamorphicGrid(aim, aspect, IMPRINT_GRID.nu, IMPRINT_GRID.nv, IMPRINT_Y)!;
    expect(g).not.toBeNull();
    for (let k = 1; k < g.position.length; k += 3) expect(g.position[k]).toBe(Math.fround(IMPRINT_Y));
    // the middle vertex is `at`
    const mid = vert(g, IMPRINT_GRID.nu, IMPRINT_GRID.nu / 2, IMPRINT_GRID.nv / 2);
    expect(mid.x).toBeCloseTo(aim.at[0], 4);
    expect(mid.z).toBeCloseTo(aim.at[1], 4);
    // every vertex sits at its (u, v) in the eye's tangent plane: no shear, no keystone
    let worst = 0;
    for (let j = 0; j <= IMPRINT_GRID.nv; j += 1) {
      for (let i = 0; i <= IMPRINT_GRID.nu; i += 1) {
        const [x, y] = tangent(aim.eye, aim.at, vert(g, IMPRINT_GRID.nu, i, j));
        const wantX = (i / IMPRINT_GRID.nu - 0.5) * aim.hTan * aspect;
        const wantY = (j / IMPRINT_GRID.nv - 0.5) * aim.hTan;
        worst = Math.max(worst, Math.abs(x - wantX), Math.abs(y - wantY));
      }
    }
    expect(worst).toBeLessThan(1e-5);
    expect(Math.abs(lean(g, RIG_EYE, aim.at))).toBeLessThan(0.01);
    // the screen's top row is the far one
    const near = vert(g, IMPRINT_GRID.nu, 4, 0).distanceTo(new THREE.Vector3(...RIG_EYE));
    const far = vert(g, IMPRINT_GRID.nu, 4, IMPRINT_GRID.nv).distanceTo(new THREE.Vector3(...RIG_EYE));
    expect(far).toBeGreaterThan(near + 2);
    // wound counter-clockwise from +Y
    const [a, b, c] = g.index.slice(0, 3).map((n) => new THREE.Vector3(g.position[n * 3], g.position[n * 3 + 1], g.position[n * 3 + 2]));
    expect(new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).y).toBeGreaterThan(0);
  });

  it('aimed from the key instead of the rig eye, the letters lean (the defect it fixed)', () => {
    // Positive control for the lean above: the 0.59 m the rig has trucked off the key by T 20.25.
    const fromKey = anamorphicGrid({ eye: KEY_EYE, ...IMPRINT_AIM.desktop }, aspect, IMPRINT_GRID.nu, IMPRINT_GRID.nv, IMPRINT_Y)!;
    expect(Math.abs(lean(fromKey, RIG_EYE, IMPRINT_AIM.desktop.at))).toBeGreaterThan(5);
  });

  it('is null when the box would reach the horizon', () => {
    expect(anamorphicGrid({ eye: [0, 2.4, 64], at: [0, -200], hTan: 0.02 }, aspect, 2, 2, IMPRINT_Y)).toBeNull();
  });

  it('is in as the die lifts and out as the 3a move leaves K2s eye', () => {
    expect(imprintAt(19.49)).toBe(0);
    expect(imprintAt(IMPRINT_REVEAL[1])).toBe(1);
    expect(imprintAt(20.7)).toBe(1);          // 3a starts at T 20.7 (V 6.9)
    expect(imprintAt(IMPRINT_FADE[1])).toBe(0);
    expect(imprintAt(24.0)).toBe(0);          // never in the K3 hold
    // legible 1.0 path-s (0.33 V) before 3a
    expect(20.7 - IMPRINT_REVEAL[1]).toBeGreaterThanOrEqual(0.9);
    // re-aimed through the K2 hold, frozen from 2b's end (T 20.7) as 3a leaves K2
    expect(IMPRINT_FREEZE_T).toBe(20.7);
    expect(IMPRINT_FREEZE_T).toBeLessThanOrEqual(IMPRINT_FADE[0]);
    // it goes as the board's flat card comes (T 20.88 → 21.0), and is gone before the 3a move's
    // shear lays the letters flat (0° at T 21.0, 18° at 21.2, 60° at 21.4)
    expect(IMPRINT_FADE).toEqual([20.94, 21.0]);
    expect(IMPRINT_FADE[1]).toBeLessThanOrEqual(21.0);
  });

  it('ERRATA 05:15 (3a ghosts): no 0.02 V VIEW frame at 1440 (T = 3V) holds the mark part-printed, in or out', () => {
    expect(IMPRINT_REVEAL).toEqual([19.5, 19.56]);
    const partial: number[] = [];
    for (let i = 0; i <= 1000; i += 1) {
      const V = 6.0 + i * 0.002;
      if (Math.abs(V * 50 - Math.round(V * 50)) > 1e-9) continue;     // the 0.02 V frames only
      const k = imprintAt(3 * V);
      if (k > 0 && k < 1) partial.push(V);
    }
    expect(partial).toEqual([]);
    // the K2 hold's frames see it whole from V 6.52 to 6.98
    expect(imprintAt(3 * 6.52)).toBe(1);
    expect(imprintAt(3 * 6.98)).toBe(1);
    expect(imprintAt(3 * 7.0)).toBe(0);
    // Positive control: kitB6's spans (19.5 → 19.7 in, 20.7 → 21.1 out) held it part-printed on 9 frames.
    const old = (T: number) => Math.min(1, Math.max(0, (T - 19.5) / 0.2)) * (1 - Math.min(1, Math.max(0, (T - 20.7) / 0.4)));
    let n = 0;
    for (let V = 6.0; V <= 7.5 + 1e-9; V += 0.02) { const k = old(3 * Number(V.toFixed(2))); if (k > 1e-9 && k < 1 - 1e-9) n += 1; }
    expect(n).toBe(9);
  });

  it('its alpha is the ink coverage: one line of the shader, patched exactly once', () => {
    expect(INKPAPER_FRAG.split(IMPRINT_ALPHA_NEEDLE).length - 1).toBe(1);
    const out = patchImprintAlpha(INKPAPER_FRAG)!;
    expect(out).not.toBeNull();
    expect(out.includes('gl_FragColor = vec4(max(color, 0.0), inkCov);')).toBe(true);
    expect(out.includes(IMPRINT_ALPHA_NEEDLE)).toBe(false);
    // Positive controls: no needle, or two, is refused rather than half-patched.
    expect(patchImprintAlpha('void main() {}')).toBeNull();
    expect(patchImprintAlpha(`${IMPRINT_ALPHA_NEEDLE}\n${IMPRINT_ALPHA_NEEDLE}`)).toBeNull();
  });
});

describe('the props, built on a recording canvas (node has no DOM)', () => {
  const g = globalThis as Record<string, unknown>;
  let keepDoc: unknown;
  let keepGCS: unknown;
  beforeAll(() => {
    keepDoc = g.document;
    keepGCS = g.getComputedStyle;
    const ctx = new Proxy({} as Record<string, unknown>, {
      get(t, k) {
        if (k in t) return t[k as string];
        if (k === 'measureText') return (s: string) => ({ width: 50 * String(s).length, actualBoundingBoxAscent: 70 });
        return () => undefined;
      },
      set(t, k, v) { t[k as string] = v; return true; },
    });
    g.document = {
      createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }),
      documentElement: {},
    };
    g.getComputedStyle = () => ({ getPropertyValue: () => '' });
  });
  afterAll(() => {
    g.document = keepDoc;
    g.getComputedStyle = keepGCS;
  });

  it('createImprint: mipmapped, takes the renderer\'s max anisotropy, drawn only while revealed', () => {
    const im = createImprint(createMats(), { eye: [-11.5617, 2.4, 64.6236], ...IMPRINT_AIM.desktop });
    expect(im.root.name).toBe('stampImprint');
    expect(im.anchors.center.position.z).toBe(IMPRINT_AIM.desktop.at[1]);
    const s0 = im.state();
    expect(s0.mipmaps).toBe(true);
    expect(s0.drawn).toBe(false);
    expect(s0.capFrac).toBeGreaterThan(0.5);
    const v0 = im.texture.version;
    im.setAnisotropy(16);
    expect(im.state().anisotropy).toBe(16);
    expect(im.texture.version).toBeGreaterThan(v0);
    const v1 = im.texture.version;
    im.setAnisotropy(16);                       // idempotent: no second upload
    expect(im.texture.version).toBe(v1);
    im.setReveal(0.5);
    expect(im.state()).toMatchObject({ reveal: 0.5, drawn: true });
    const mat = im.mesh.material as THREE.ShaderMaterial;
    expect(mat.uniforms.uDisAk.value).toBe(0.5);
    expect(mat.uniforms.uDecalMap.value).toBe(im.texture);
    expect(mat.transparent).toBe(true);
    expect(mat.depthWrite).toBe(false);
    expect(mat.customProgramCacheKey()).toBe('rcpt-print-ink-2+imprint-alpha');
    // the compile hook runs the ink selectors, then the alpha
    const shader = { fragmentShader: mat.fragmentShader, vertexShader: mat.vertexShader, uniforms: mat.uniforms };
    mat.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
    expect(im.state().alphaPatched).toBe(true);
    expect(shader.fragmentShader.includes('vec4(max(color, 0.0), inkCov)')).toBe(true);
    im.setReveal(0);
    expect(im.state().drawn).toBe(false);
    im.dispose();
  });

  it('createImprint: reaim re-projects the grid from a new eye, upright from it, same vertex count', () => {
    const eye0 = [-11.5617, 2.4, 64.6236] as const;
    const im = createImprint(createMats(), { eye: eye0, ...IMPRINT_AIM.desktop });
    const P = im.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const n = P.count;
    const before = (P.array as Float32Array).slice();
    expect(im.reaim(eye0)).toBe(true);                       // same eye: a no-op
    expect(Array.from(P.array as Float32Array)).toEqual(Array.from(before));
    // §3.3's yaw orbit at K2: 0.035 rad about the lookAt ≈ 1.4 m sideways
    const eye1 = [eye0[0] + 1.4, eye0[1], eye0[2] - 0.05] as const;
    expect(im.reaim(eye1)).toBe(true);
    expect(P.count).toBe(n);
    expect(im.state().eye).toEqual([eye1[0], eye1[1], eye1[2]]);
    const want = anamorphicGrid({ eye: eye1, ...IMPRINT_AIM.desktop }, IMPRINT_CANVAS.w / IMPRINT_CANVAS.h, IMPRINT_GRID.nu, IMPRINT_GRID.nv, IMPRINT_Y)!;
    const got = P.array as Float32Array;
    for (let i = 0; i < want.position.length; i += 1) expect(got[i]).toBeCloseTo(want.position[i], 4);
    // positive control: the grid did move
    let moved = 0;
    for (let i = 0; i < before.length; i += 1) moved = Math.max(moved, Math.abs(before[i] - got[i]));
    expect(moved).toBeGreaterThan(0.1);
    im.dispose();
  });

  it('createStamp: setFade dissolves the mesh and its outline on one threshold, and draws nothing at 0', () => {
    const st = createStamp(createMats());
    const mesh = st.root.getObjectByName('stamp.mesh') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const lines = st.root.getObjectByName('stamp.outline') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    expect(mesh.material.uniforms.uDither.value).toBe(1);
    st.setFade(0.4);
    expect(mesh.material.uniforms.uDither.value).toBeCloseTo(0.4, 12);
    expect(lines.material.uniforms.uFade.value).toBeCloseTo(0.4, 12);
    expect(st.state()).toMatchObject({ fade: 0.4, draws: 2 });
    st.setFade(0);
    expect(st.state()).toMatchObject({ fade: 0, draws: 0 });
    expect(mesh.visible || lines.visible).toBe(false);
    st.setFade(1);
    expect(st.state().draws).toBe(2);
    // the outline's fade is its own: the shared kitB line material keeps 1
    st.setFade(0.2);
    const gateLike = createStamp(createMats());
    const other = gateLike.root.getObjectByName('stamp.outline') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    expect(other.material.uniforms.uFade.value).toBe(1);
    gateLike.dispose();
    st.dispose();
  });

  it('createStamp: the retract composes with the drop and moves the crown with the die', () => {
    const st = createStamp(createMats());
    st.setDrop(0);
    st.setRetract(0);
    expect(st.state().dieBottomY).toBeCloseTo(REST_Y, 12);
    st.setRetract(1);
    const s = st.state();
    expect(s.retract).toBe(1);
    expect(s.dieBottomY).toBeCloseTo(REST_Y + RETRACT_RISE, 12);
    expect(s.crownY).toBeCloseTo(REST_Y + RETRACT_RISE + CROWN_ABOVE_DIE, 6);
    expect(s.crownY).toBeLessThan(BEAM_Y);
    expect(s.rodLength).toBeGreaterThan(0);
    st.dispose();
  });

  it('createStamp: setStow swings the head and rod about the rod top, opaque, up behind the beam', () => {
    const st = createStamp(createMats());
    const mesh = st.root.getObjectByName('stamp.mesh') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    st.setDrop(0);
    st.setRetract(1);
    st.setStow(0);
    const hanging = st.state();
    // hanging: the head's lowest point is the die's bottom
    expect(hanging.lowestY).toBeCloseTo(REST_Y + RETRACT_RISE, 6);
    expect(hanging).toMatchObject({ stow: 0, fade: 1, draws: 2 });
    // the rod's top is the hinge, under the beam's centre, at every stow
    const rodTop = (): THREE.Vector3 => {
      st.root.updateMatrixWorld(true);
      const P = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      let top = -Infinity;
      const v = new THREE.Vector3();
      const best = new THREE.Vector3();
      for (let i = 0; i < P.count; i += 1) {
        v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld);
        const d = -v.distanceTo(new THREE.Vector3(0, BEAM_Y, STAMP_Z));
        if (d > top) { top = d; best.copy(v); }
      }
      return best;
    };
    expect(rodTop().distanceTo(new THREE.Vector3(0, BEAM_Y, STAMP_Z))).toBeLessThan(0.3);
    st.setStow(1);
    const stowed = st.state();
    expect(stowed).toMatchObject({ stow: 1, fade: 1, draws: 2 });
    expect(stowed.dieBottomY).toBeCloseTo(hanging.dieBottomY, 12);   // the stow turns the rod; the head stays on it
    expect(rodTop().distanceTo(new THREE.Vector3(0, BEAM_Y, STAMP_Z))).toBeLessThan(0.3);
    // nothing of the head hangs more than 0.7 m under the beam's underside
    expect(stowed.lowestY).toBeGreaterThan(BEAM_Y - 0.7);
    // and the die went BACK (−z, away from the story cameras), not forward
    st.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mesh);
    expect(box.min.z).toBeLessThan(STAMP_Z - 6);
    expect(box.max.z).toBeLessThan(STAMP_Z + 1.5);
    // scrubbed back, it hangs again
    st.setStow(0);
    expect(st.state().lowestY).toBeCloseTo(hanging.lowestY, 6);
    // positive control: half-way, the head is still well under the beam (the read-out is live)
    st.setStow(0.5);
    expect(st.state().lowestY).toBeLessThan(BEAM_Y - 2);
    st.dispose();
  });
});
