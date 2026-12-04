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
 *
 * ---------------------------------------------------------------------------------------
 * TWO DRAWS (kitB4, ERRATA 2026-12-04 04:37: stamp ≤ 2). Die, body, neck, knob, the die's
 * printed face and the rod are ONE mesh — the face's decal material with `vertexColors` on
 * a white `uLit`, every non-face vertex sampling a blank texel — plus ONE `PaperLines`. The
 * mesh lives on `head`, so the drop and the squash are still one matrix; the rod, which hangs
 * from the beam and does not squash, has its 72 vertices rewritten in head space by `apply`.
 *
 * A STAMP, NOT A BOX WITH A KNOB (wave-2 art #28). The die is the inked rubber pad, `world.ink`
 * `#3E2F8F` per vertex; the knob stands on a turned neck instead of sinking into the body; and
 * the body carries a dashed rule (gate.ts `PaperLines`: world ink while its face is lit, `--r-dot`
 * while it is shaded) — the DOM receipt's dashed stamp zone, which is
 * where this stamp lands (ERRATA 2026-12-04 04:41: cut edges and scores on the props).
 */
import * as THREE from 'three';
import { BITE, GRAIN } from '../materials/InkPaperMaterial';
import { PRINT_INK, canvasFont, ensureCanvasFonts } from '../textures/canvasText';
import type { CreateStamp, Mats, StampProp } from '../types';
import { PaperLines, at, mergeParts } from './gate';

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
/** The turned neck the knob stands on: its height above the body, and the knob's centre above that. */
export const NECK_H = 0.6;
export const KNOB_LIFT = 0.92;
/** The die's two layers (kitB4 polish 1): inked rubber under a paper-light cushion, 0.35 m in all. */
export const DIE_RUBBER_H = 0.24;
export const DIE_CUSHION_H = DIE_H - DIE_RUBBER_H;
/** The cushion stands 4 cm proud of the rubber on every side, so its light edge reads from above. */
export const CUSHION_PROUD = 0.04;
/** How far the handle's foot sinks into the neck's collar. */
export const KNOB_SEAT = 0.06;
/**
 * The turned handle's profile, (radius, height above its foot), foot to crown. Widest at
 * `KNOB_R` (DESIGN §1.3's r 1.1); its crown lands where the sphere's top did: NECK_H − KNOB_SEAT
 * + 2.08 = NECK_H + KNOB_LIFT + KNOB_R (2.62 above the head's top).
 */
export const KNOB_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.001, 0], [0.6, 0], [0.58, 0.1], [0.46, 0.3], [0.5, 0.46], [0.74, 0.68], [0.98, 0.95],
  [1.1, 1.2], [1.07, 1.42], [0.94, 1.65], [0.7, 1.86], [0.38, 2.02], [0.001, 2.08],
];
/** The head's top, above the die's bottom: where the rod meets it. */
export const HEAD_TOP = DIE_H + BODY_H;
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
/** DESIGN §1.1 `world.ink` `#3E2F8F`: the inked rubber of the die. */
const DIE_INK = '#3E2F8F';
/** DESIGN §1.8 `stub` `#E6E1EC`: the die's cushion, a paper-light band between ink and body. */
const CUSHION_LIT = '#E6E1EC';

export interface KitBStampProp extends StampProp {
  /** The measured state BUILD-PLAN §5's "stamp die at y 0.06, squash .94" reads. */
  state(): { drop: number; dieBottomY: number; squash: number; rodLength: number; draws: number; segments: number };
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

  /**
   * `head` is translated so that its ORIGIN is the die's bottom face. Everything inside is
   * authored upward from 0, which is what makes both the drop (`head.position.y`) and the
   * squash (`head.scale.y` about the same origin) read directly off DESIGN's numbers.
   */
  const head = new THREE.Object3D();
  head.name = 'stamp.head';
  root.add(head);

  // ---- the die's printed face: `ON RECORD`, mirrored ----------------------------------
  const face = document.createElement('canvas');
  face.width = 512;
  face.height = 160;
  const faceTex = new THREE.CanvasTexture(face);
  faceTex.name = 'stamp.dieFace';
  faceTex.colorSpace = THREE.SRGBColorSpace;
  const faceFront = { value: 1 };
  /** A canvas corner `drawFace` never inks: every vertex but the face's reads it. */
  const BLANK_UV: [number, number] = [2.5 / face.width, 1 - 2.5 / face.height];
  // A decal material is never cached by `m.make`, so `vertexColors` reaches this mesh only.
  const mat = m.make({
    lit: '#ffffff',
    bite: BITE.structure,
    grain: GRAIN.clean,
    decal: { map: faceTex, printFront: faceFront, s0: -1, s1: 0 },
  });
  mat.vertexColors = true;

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

  // The die is the inked RUBBER (`DIE_RUBBER_H`) on a paper-light CUSHION (`DIE_CUSHION_H`):
  // 0.35 m in all, DESIGN's die, but the light band between the ink and the body is what makes
  // the pad read as a pad at K2, where the whole head stands in the violet shade (kitB4 polish 1).
  const dieGeo = new THREE.BoxGeometry(DIE_W, DIE_RUBBER_H, DIE_D);
  const cushionGeo = new THREE.BoxGeometry(DIE_W + CUSHION_PROUD * 2, DIE_CUSHION_H, DIE_D + CUSHION_PROUD * 2);
  const bodyGeo = new THREE.BoxGeometry(BODY_W, BODY_H, BODY_D);
  // The turned neck: a flared foot on the body, a waist, and a collar the knob sits in.
  const neckGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(0.78, 0),
    new THREE.Vector2(0.66, 0.08),
    new THREE.Vector2(0.42, 0.26),
    new THREE.Vector2(0.4, 0.42),
    new THREE.Vector2(0.62, 0.56),
    new THREE.Vector2(0.6, NECK_H),
    new THREE.Vector2(0.001, NECK_H),
  ], 16);
  // THE KNOB IS A TURNED HANDLE, not a ball (kitB4 polish 1; the verifier's "a box with a ball"
  // at K2). DESIGN §1.3's r 1.1 is its widest swell; it rises from the neck's collar through a
  // waist into a pear-shaped grip with a flattened crown, the way a rubber stamp's wooden handle
  // is turned. Same footprint and the same top (HEAD_TOP + NECK_H + KNOB_LIFT + KNOB_R) as the
  // sphere it replaces, so the rod and every anchor are unchanged.
  const knobGeo = new THREE.LatheGeometry(KNOB_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), 24);
  // The face: a quad just under the die, face DOWN toward the tape, carrying the decal.
  const faceGeo = new THREE.PlaneGeometry(DIE_W * 0.96, DIE_D * 0.96);
  faceGeo.rotateX(Math.PI / 2);
  // The telescoping rod, a unit open cylinder from y 0..1, rewritten every `apply`.
  const rodGeo = new THREE.CylinderGeometry(ROD_R, ROD_R, 1, 12, 1, true);
  rodGeo.translate(0, 0.5, 0);
  const rodTemplate = (rodGeo.toNonIndexed().attributes.position.array as Float32Array).slice();
  const ROD_VERTS = rodTemplate.length / 3;

  const geo = mergeParts([
    { geo: dieGeo, at: at(0, DIE_RUBBER_H / 2, 0), color: DIE_INK },
    { geo: cushionGeo, at: at(0, DIE_RUBBER_H + DIE_CUSHION_H / 2, 0), color: CUSHION_LIT },
    { geo: bodyGeo, at: at(0, DIE_H + BODY_H / 2, 0), color: SOLID_LIT },
    { geo: neckGeo, at: at(0, HEAD_TOP, 0), color: SOLID_LIT },
    { geo: knobGeo, at: at(0, HEAD_TOP + NECK_H - KNOB_SEAT, 0), color: SOLID_LIT },
    { geo: faceGeo, at: at(0, -0.002, 0), color: SOLID_LIT, keepUv: true },
    { geo: rodGeo, color: SOLID_LIT },
  ], BLANK_UV);
  const ROD0 = geo.attributes.position.count - ROD_VERTS;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'stamp.mesh';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  head.add(mesh);

  // ---- lines: the die's and body's cuts, and the stamp-zone rule on the body -------------
  const L = new PaperLines();
  L.edges(dieGeo, at(0, DIE_RUBBER_H / 2, 0));
  L.edges(cushionGeo, at(0, DIE_RUBBER_H + DIE_CUSHION_H / 2, 0));
  L.edges(bodyGeo, at(0, DIE_H + BODY_H / 2, 0));
  {
    const inset = 0.22;
    const x0 = -BODY_W / 2 + inset;
    const x1 = BODY_W / 2 - inset;
    const y0 = DIE_H + inset;
    const y1 = DIE_H + BODY_H - inset;
    for (const z of [BODY_D / 2 + 0.002, -BODY_D / 2 - 0.002]) {
      const f: [number, number, number] = [0, 0, Math.sign(z)];
      L.dash([x0, y0, z], [x1, y0, z], f).dash([x1, y0, z], [x1, y1, z], f);
      L.dash([x1, y1, z], [x0, y1, z], f).dash([x0, y1, z], [x0, y0, z], f);
    }
  }
  const lines = L.build('stamp.outline');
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

  let rodLength = 0;

  function apply(): void {
    const y = THREE.MathUtils.lerp(REST_Y, CONTACT_Y, drop);
    const sxz = 1 / Math.sqrt(squash);
    head.position.y = y;
    head.scale.set(sxz, squash, sxz);
    head.updateMatrix();
    // The rod spans the beam's underside down to the top of the squashed head. It does not
    // squash, so its world-space cylinder is written in HEAD space: x and z divided by the
    // head's 1/√s, y measured from the head's top in units of its y scale.
    const headTop = y + HEAD_TOP * squash;
    rodLength = Math.max(BEAM_Y - headTop, 0.001);
    const P = geo.attributes.position;
    for (let i = 0; i < ROD_VERTS; i += 1) {
      P.setXYZ(
        ROD0 + i,
        rodTemplate[i * 3] / sxz,
        HEAD_TOP + (rodTemplate[i * 3 + 1] * rodLength) / squash,
        rodTemplate[i * 3 + 2] / sxz,
      );
    }
    P.needsUpdate = true;
    geo.computeBoundingSphere();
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
        rodLength,
        draws: [mesh, lines].filter((o) => o.visible).length,
        segments: L.count,
      };
    },
    dispose() {
      for (const g of [dieGeo, bodyGeo, neckGeo, knobGeo, faceGeo, rodGeo, geo]) g.dispose();
      lines.geometry.dispose();
      faceTex.dispose();
      root.clear();
    },
  };

  apply();
  return prop;
}) satisfies CreateStamp;
