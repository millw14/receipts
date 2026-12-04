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
  IMPRINT_AIM, IMPRINT_ALPHA_NEEDLE, IMPRINT_CANVAS, IMPRINT_EYE_T, IMPRINT_FADE, IMPRINT_GRID, IMPRINT_REVEAL, IMPRINT_Y,
  KNOB_DOME_H, KNOB_DOME_R, KNOB_DOME_THETA, KNOB_GRIP_H, KNOB_LIFT, KNOB_PROFILE, KNOB_R, KNOB_SEAT, KNOB_STEM_H,
  NECK_H, REST_Y, RETRACT_RISE, RETRACT_T, SLAM, SQUASH, anamorphicGrid, createImprint, createStamp, imprintAt,
  knobCrease, patchImprintAlpha, retractAt, slamDrop, slamSquash,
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

describe('the K3 retract (ERRATA 22:20, K3 stamp option A)', () => {
  it('is 0 before the board rises, 1 after, and leaves and parks with zero velocity', () => {
    expect(RETRACT_T).toEqual([21.0, 22.2]);
    expect(retractAt(20.99)).toBe(0);
    expect(retractAt(RETRACT_T[0])).toBe(0);
    expect(retractAt(21.6)).toBeCloseTo(0.5, 12);
    expect(retractAt(RETRACT_T[1])).toBe(1);
    expect(retractAt(26.9)).toBe(1);
    // smoothstep: the first step off each end is second-order small
    expect(retractAt(21.0 + 0.012)).toBeLessThan(0.001);
    expect(1 - retractAt(22.2 - 0.012)).toBeLessThan(0.001);
    // the slam's lift is over before the retract starts, so the two never sum mid-move
    expect(SLAM.liftT1).toBeLessThan(RETRACT_T[0]);
  });

  it('parks the die bottom over the 7.68 m that clears the K3 board, and the crown under the beam', () => {
    const parked = REST_Y + RETRACT_RISE * retractAt(24.0);
    expect(parked).toBeCloseTo(8.9, 12);
    expect(parked).toBeGreaterThanOrEqual(7.68);
    expect(CROWN_ABOVE_DIE).toBeCloseTo(5.97, 12);
    expect(parked + CROWN_ABOVE_DIE).toBeLessThan(BEAM_Y);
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
  // the rig eye at IMPRINT_EYE_T, measured on the running world (1440, 1920 and 1366 agree)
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
    expect(IMPRINT_EYE_T).toBeGreaterThan(IMPRINT_REVEAL[1]);
    expect(IMPRINT_EYE_T).toBeLessThan(20.7);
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
});
