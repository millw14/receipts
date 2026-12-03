/**
 * src/stage/kit/stamp.ts — THE STAMP. Owner `kitB`. DESIGN §1.3, §4.6.
 *
 * ```
 * Body    5.4 × 3.0 × 1.8, `printer`, uBite 0.94
 * Knob    r 1.1
 * Die     5.0 × 0.35 × 1.6, face carries `ON RECORD` IN MIRROR
 * Rod     telescoping, r 0.25, from the gate's beam at (0, 15.0, 26) down to the body
 * Rest    die bottom at y 5.5          Contact  die bottom at y 0.06
 * Slam    CONTACT at T 18.9; the 0.30 path-s fall on `--r-ease-slam` runs 18.60 -> 18.90,
 *         then the 0.94 squash 18.90 -> 18.96 and the 0.4 path-s hold to 19.36 (`SLAM`)
 * Lift    T 19.5–20.4 on `--r-ease-pen`
 * ```
 *
 * `setDrop(k)` is PURE in k, which is the whole reason the easing is not in here: the slam's
 * `cubic-bezier(.6,0,.95,.45)` and the lift's `pen` are `cam`'s `timeline/chapters.ts`, and a
 * prop that eased its own k would ease it twice.
 *
 * THE SQUASH CONSERVES VOLUME. `setSquash(0.94)` scales the body and die by 0.94 in y and by
 * 1/√0.94 in x and z, so the die spreads as it is pressed instead of simply getting shorter —
 * and so the die's printed face still covers the 5.0 × 1.6 imprint `kitA` reveals under it.
 * The y scale is applied about the DIE'S BOTTOM, not the group's origin, or a 6 % squash
 * would lift the die 0.33 m off the tape on the frame it is supposed to be touching it.
 */
import * as THREE from 'three';
import { BITE, GRAIN } from '../materials/InkPaperMaterial';
import { OUTLINE_HEX, THRESHOLD_PROP_DEG, WIDTH, outlineMaterial } from '../materials/EdgeLines';
import { LineSegments2 } from '../materials/lines/LineSegments2';
import { LineSegmentsGeometry } from '../materials/lines/LineSegmentsGeometry';
import { PRINT_INK, canvasFont, ensureCanvasFonts } from '../textures/canvasText';
import type { CreateStamp, Mats, StampProp } from '../types';

export const STAMP_Z = 26;
export const BODY_W = 5.4;
export const BODY_H = 3.0;
export const BODY_D = 1.8;
export const KNOB_R = 1.1;
export const DIE_W = 5.0;
export const DIE_H = 0.35;
export const DIE_D = 1.6;
export const ROD_R = 0.25;
/** DESIGN §1.3: rest has the DIE BOTTOM at y 5.5; contact puts it at y 0.06. */
export const REST_Y = 5.5;
export const CONTACT_Y = 0.06;
/** The gate's beam underside — where the telescoping rod hangs from (DESIGN §1.3). */
export const BEAM_Y = 15.0;
/** DESIGN §4.6: "squashes to 0.94 for 0.06 s". */
export const SQUASH = 0.94;

/**
 * THE SLAM SCHEDULE, in path-seconds. **T 18.9 IS CONTACT, NOT THE START OF THE FALL.**
 * RULED 2026-12-03 (ERRATA; BUILD-PLAN §5's kitB row), against this owner's own request to
 * move the accept to T 19.22 — the accept was right and the driver was wrong.
 *
 * DESIGN:1289 is one sentence and settles every number here: "Slam at T 18.9 (V 6.3). The
 * stamp falls from y 5.5 to 0.06 in 0.30 path-s on `--r-ease-slam`, squashes to 0.94 for
 * 0.06 s, then holds 0.4 s. … Lift. The stamp lifts slowly, T 19.5–20.4." The fall is
 * 0.30 path-s and §1.3 puts the squash AT contact, after it — so 18.9 is where the fall ENDS
 * and 18.60 is where it starts.
 *
 * The argument is physical, not lexical. §1.4 ramps the imprint FROM 18.9 and says the
 * imprint is made by the die, so a fall starting at 18.9 and landing at 19.20 would draw 60 %
 * of the imprint before the die touched the paper, and §2's startle would fire 0.3 s before
 * impact. The schedule below also closes §4.6 internally: the hold ends at 19.36, a clear
 * 0.14 path-s before the 19.5 lift, where a 19.20 contact runs the hold to 19.66 and the lift
 * cuts it 0.16 s short. Three other owners key off 18.9 — kitA's imprint ramp, fig's §2
 * startle, cam's §1.6 B2 light row — so moving it would desync all three.
 */
export const SLAM = {
  /** Contact: the die bottom reaches `CONTACT_Y` here and stays until the lift. */
  contactT: 18.9,
  /** The fall, 0.30 path-s, ENDING at contact. */
  fallT0: 18.6,
  fallT1: 18.9,
  /** The squash, 0.94 for 0.06 path-s, AT contact — so it follows the fall. */
  squashT0: 18.9,
  squashT1: 18.96,
  /** The hold, 0.4 path-s from the end of the squash. */
  holdT0: 18.96,
  holdT1: 19.36,
  /** The lift, DESIGN:1289's own window. */
  liftT0: 19.5,
  liftT1: 20.4,
} as const;

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const ramp = (T: number, t0: number, t1: number): number => clamp01((T - t0) / (t1 - t0));

/**
 * `setDrop`'s k as a function of path-time: 0 → 1 over the fall, 1 through the squash and the
 * hold, 1 → 0 over the lift.
 *
 * LINEAR IN T ON PURPOSE. `--r-ease-slam` `cubic-bezier(.6,0,.95,.45)` and the lift's `pen`
 * are presentation curves applied to k by whoever drives it — `cam`'s `timeline/chapters.ts`
 * for the shipping timeline — and a prop or a schedule that eased k would ease it twice (see
 * this file's header). Both curves are 0 at p 0 and 1 at p 1, so every frame the accepts
 * grade — the fall's endpoints, contact, the hold, the lift's endpoints — is identical under
 * either, and only the mid-fall frames differ.
 */
export function slamDrop(T: number): number {
  return ramp(T, SLAM.fallT0, SLAM.fallT1) * (1 - ramp(T, SLAM.liftT0, SLAM.liftT1));
}

/** The squash factor at path-time `T`: `SQUASH` inside the 0.06 path-s window, else 1. */
export function slamSquash(T: number): number {
  return T >= SLAM.squashT0 && T < SLAM.squashT1 ? SQUASH : 1;
}

const SOLID_LIT = '#D8D3CC';

export interface KitBStampProp extends StampProp {
  /** The measured state BUILD-PLAN §5's "stamp die at y 0.06, squash .94" reads. */
  state(): { drop: number; dieBottomY: number; squash: number; rodLength: number };
}

/**
 * `satisfies CreateStamp` rather than `: CreateStamp`: the frozen contract type is checked in
 * full, and the richer return type survives for the dev harness and the acceptance
 * read-outs. Annotating the const would widen every caller back to the contract.
 */
export const createStamp = ((m: Mats): KitBStampProp => {
  const root = new THREE.Object3D();
  root.name = 'stamp';
  root.position.set(0, 0, STAMP_Z);

  const mat = m.make({ lit: SOLID_LIT, bite: BITE.structure, grain: GRAIN.clean });

  /**
   * `head` is translated so that its ORIGIN is the die's bottom face. Everything inside is
   * authored upward from 0, which is what makes both the drop (`head.position.y`) and the
   * squash (`head.scale.y` about the same origin) read directly off DESIGN's numbers.
   */
  const head = new THREE.Object3D();
  head.name = 'stamp.head';
  root.add(head);

  const meshes: THREE.Mesh[] = [];
  const box = (w: number, h: number, d: number, y: number, name: string): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.name = name;
    mesh.position.set(0, y, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    head.add(mesh);
    meshes.push(mesh);
    return mesh;
  };

  const die = box(DIE_W, DIE_H, DIE_D, DIE_H / 2, 'stamp.die');
  const body = box(BODY_W, BODY_H, BODY_D, DIE_H + BODY_H / 2, 'stamp.body');

  const knob = new THREE.Mesh(new THREE.SphereGeometry(KNOB_R, 16, 10), mat);
  knob.name = 'stamp.knob';
  knob.position.set(0, DIE_H + BODY_H + KNOB_R * 0.6, 0);
  knob.castShadow = true;
  knob.receiveShadow = true;
  head.add(knob);

  // ---- the die's printed face: `ON RECORD`, mirrored ----------------------------------
  const face = document.createElement('canvas');
  face.width = 512;
  face.height = 160;
  const faceTex = new THREE.CanvasTexture(face);
  faceTex.name = 'stamp.dieFace';
  faceTex.colorSpace = THREE.SRGBColorSpace;
  const faceFront = { value: 1 };
  const faceMat = m.make({
    lit: SOLID_LIT,
    bite: BITE.structure,
    grain: GRAIN.clean,
    decal: { map: faceTex, printFront: faceFront, s0: -1, s1: 0 },
  });

  function drawFace(): void {
    const ctx = face.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, face.width, face.height);
    ctx.save();
    // IN MIRROR. A stamp die reads backwards; the imprint `kitA` reveals on the tape reads
    // forwards. `ctx.scale(-1, 1)` about the canvas centre is the mirror.
    ctx.translate(face.width, 0);
    ctx.scale(-1, 1);
    ctx.fillStyle = PRINT_INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = canvasFont('stencil', 800, 64);
    ctx.fillText('ON RECORD', face.width / 2, face.height / 2);
    ctx.restore();
    faceTex.needsUpdate = true;
  }
  drawFace();
  void ensureCanvasFonts().then(drawFace);

  // A separate quad just under the die, so the face carries the decal and the die's other
  // five faces do not. 2 triangles.
  const faceQuad = new THREE.Mesh(new THREE.PlaneGeometry(DIE_W * 0.96, DIE_D * 0.96), faceMat);
  faceQuad.name = 'stamp.dieFaceQuad';
  faceQuad.rotation.x = Math.PI / 2;        // face DOWN, toward the tape
  faceQuad.position.set(0, -0.002, 0);
  faceQuad.castShadow = false;
  faceQuad.receiveShadow = false;
  head.add(faceQuad);

  // ---- the telescoping rod -------------------------------------------------------------
  // Authored as a unit cylinder from y 0..1 and scaled in y, so one geometry carries every
  // extension. It hangs from the beam, so it lives on the ROOT and not on the head.
  const rodGeo = new THREE.CylinderGeometry(ROD_R, ROD_R, 1, 12, 1, true);
  rodGeo.translate(0, 0.5, 0);
  const rod = new THREE.Mesh(rodGeo, mat);
  rod.name = 'stamp.rod';
  rod.castShadow = true;
  rod.receiveShadow = true;
  root.add(rod);

  // ---- outline --------------------------------------------------------------------------
  const pts: number[] = [];
  const v = new THREE.Vector3();
  for (const mesh of [die, body]) {
    const edges = new THREE.EdgesGeometry(mesh.geometry, THRESHOLD_PROP_DEG);
    const a = edges.attributes.position;
    for (let i = 0; i < a.count; i += 1) {
      v.fromBufferAttribute(a, i).add(mesh.position);
      pts.push(v.x, v.y, v.z);
    }
    edges.dispose();
  }
  const lineGeo = new LineSegmentsGeometry().setPositions(pts);
  const lines = new LineSegments2(lineGeo, outlineMaterial(WIDTH.prop, OUTLINE_HEX));
  lines.name = 'stamp.outline';
  lines.renderOrder = 1;
  head.add(lines);

  // ---- anchors --------------------------------------------------------------------------
  const anchorAt = (name: string, parent: THREE.Object3D, at: [number, number, number]) => {
    const o = new THREE.Object3D();
    o.name = `stamp.${name}`;
    o.position.set(at[0], at[1], at[2]);
    parent.add(o);
    return o;
  };
  // `mid` rides the head (the die's own mid-height); `rest` and `contact` are fixed marks.
  const mid = anchorAt('mid', head, [0, DIE_H + BODY_H / 2, 0]);
  const rest = anchorAt('rest', root, [0, REST_Y, 0]);
  const contact = anchorAt('contact', root, [0, CONTACT_Y, 0]);

  // ---- state ----------------------------------------------------------------------------
  let drop = 0;
  let squash = 1;

  function apply(): void {
    const y = THREE.MathUtils.lerp(REST_Y, CONTACT_Y, drop);
    head.position.y = y;
    head.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
    head.updateMatrix();
    // The rod spans the beam's underside down to the top of the squashed head.
    const headTop = y + (DIE_H + BODY_H) * squash;
    rod.position.y = headTop;
    rod.scale.set(1, Math.max(BEAM_Y - headTop, 0.001), 1);
    rod.updateMatrix();
  }

  const prop: KitBStampProp = {
    root,
    anchors: { mid, rest, contact },
    outlines: lines,
    setDrop(k: number) {
      drop = THREE.MathUtils.clamp(k, 0, 1);
      apply();
    },
    setSquash(s: number) {
      squash = THREE.MathUtils.clamp(s, 0.5, 1);
      apply();
    },
    state() {
      return {
        drop,
        dieBottomY: head.position.y,
        squash,
        rodLength: rod.scale.y,
      };
    },
    dispose() {
      for (const mesh of meshes) mesh.geometry.dispose();
      knob.geometry.dispose();
      faceQuad.geometry.dispose();
      rodGeo.dispose();
      lineGeo.dispose();
      faceTex.dispose();
      root.clear();
    },
  };

  apply();
  return prop;
}) satisfies CreateStamp;
