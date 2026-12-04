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
import type { CreateStamp, Mats, Prop, StampProp } from '../types';
import { PaperLines, at, mergeParts } from './gate';
import { INK_HEX, INK_SELECT, applyInkSelectors, liveDecal } from './printBlocks';

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const ramp = (T: number, t0: number, t1: number): number => clamp01((T - t0) / (t1 - t0));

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
 * THE KNOB IS A CYLINDER AND A DOME (ERRATA 2026-12-04 22:20, K2 imprint: "the stamp knob reads
 * as cylinder + dome with a hard terminator"). The turned lathe it replaces read as a melted vase
 * at K2: 13 profile points, every normal averaged with its neighbours, so no edge held a
 * terminator. Now three primitives, each with its OWN normals, so the light breaks at two creases:
 *
 *   stem   r `KNOB_STEM_R`, `KNOB_STEM_H` tall, standing in the neck's collar
 *   grip   r `KNOB_R` (DESIGN §1.3's r 1.1), `KNOB_GRIP_H` tall, flat underside
 *   dome   a spherical CAP on the grip, `KNOB_DOME_H` tall — less than a hemisphere, so its rim
 *          meets the grip's wall at `knobCrease()` degrees and the wall and the dome take the sun
 *          as two different faces
 *
 * The crown lands where the sphere's top did: KNOB_STEM_H + KNOB_GRIP_H + KNOB_DOME_H = 2.08 =
 * KNOB_SEAT + KNOB_LIFT + KNOB_R, so the rod and every anchor are unchanged.
 */
export const KNOB_STEM_R = 0.42;
export const KNOB_STEM_H = 0.34;
export const KNOB_GRIP_H = 1.04;
export const KNOB_DOME_H = 0.7;
/** The dome's sphere: a cap of height h on a base of radius r has R = (r² + h²) / 2h. */
export const KNOB_DOME_R = (KNOB_R * KNOB_R + KNOB_DOME_H * KNOB_DOME_H) / (2 * KNOB_DOME_H);
/** The cap's half-angle at the sphere's centre: where its rim meets the grip. */
export const KNOB_DOME_THETA = Math.asin(KNOB_R / KNOB_DOME_R);
/** The crease between the grip's wall and the dome's rim, degrees: 90° − the cap's half-angle. */
export function knobCrease(): number {
  return 90 - (KNOB_DOME_THETA * 180) / Math.PI;
}
/**
 * The knob's silhouette, (radius, height above its foot), foot to crown: the stem, the grip's
 * underside and wall, then the dome in 8 steps. Widest at `KNOB_R`; the crown is at 2.08.
 */
export const KNOB_PROFILE: ReadonlyArray<readonly [number, number]> = (() => {
  const g0 = KNOB_STEM_H;
  const g1 = KNOB_STEM_H + KNOB_GRIP_H;
  const c = g1 + KNOB_DOME_H - KNOB_DOME_R;       // the dome sphere's centre height
  const out: Array<readonly [number, number]> = [
    [0.001, 0], [KNOB_STEM_R, 0], [KNOB_STEM_R, g0], [KNOB_R, g0], [KNOB_R, g1],
  ];
  for (let i = 1; i < 8; i += 1) {
    const th = KNOB_DOME_THETA * (1 - i / 8);
    out.push([KNOB_DOME_R * Math.sin(th), c + KNOB_DOME_R * Math.cos(th)]);
  }
  out.push([0.001, g1 + KNOB_DOME_H]);
  return out;
})();
/**
 * ERRATA 2026-12-04 22:20, K3 stamp (option A): while the board rises (T 21.0–22.2) the stamp
 * RETRACTS this far above its rest, so its die bottom parks at REST_Y + RETRACT_RISE = 8.9 m —
 * over the ~7.68 m cam5 measured as the height that clears the K3 board by 8 px (7.66–7.69 at
 * 1440 / 1920 / 1366) — and its crown at 8.9 + 5.97 = 14.87, under the beam's 15.0.
 */
export const RETRACT_RISE = 3.4;
export const RETRACT_T: readonly [number, number] = [21.0, 22.2];
/** The crown above the die's bottom: the head, the neck less the seat, and the knob. */
export const CROWN_ABOVE_DIE = DIE_H + BODY_H + NECK_H - KNOB_SEAT + KNOB_STEM_H + KNOB_GRIP_H + KNOB_DOME_H;
/**
 * The retract's k at path-time T: 0 before the board's rise, 1 after it, smoothstepped so it
 * leaves rest and parks with zero velocity. Pure in T; the world drives it after `tl.time(T)`.
 */
export function retractAt(T: number): number {
  const p = ramp(T, RETRACT_T[0], RETRACT_T[1]);
  return p * p * (3 - 2 * p);
}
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
  /**
   * ERRATA 2026-12-04 22:20 (K3 stamp, option A): lift the head `RETRACT_RISE` × k above where
   * the drop puts it. Composes with `setDrop` (the slam is over by T 20.4; the retract starts at
   * 21.0), so neither setter has to know the other's schedule.
   */
  setRetract(k: number): void;
  /** The measured state BUILD-PLAN §5's "stamp die at y 0.06, squash .94" reads. */
  state(): {
    drop: number; retract: number; dieBottomY: number; crownY: number; squash: number; rodLength: number;
    draws: number; segments: number;
  };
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
  // `m.make` clones the decal texture into its uniforms; sample OUR texture so the redraw after
  // the fonts land reaches the GPU (printBlocks.ts `liveDecal`).
  liveDecal(mat, faceTex);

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
  // THE KNOB: a stem, a cylinder grip and a dome cap, three primitives with their own normals
  // (see `KNOB_PROFILE`). The grip keeps its flat underside, which faces away from the sun and
  // reads as a dark ellipse from K2's low eye; its top cap sits inside the dome and is never seen.
  const stemGeo = new THREE.CylinderGeometry(KNOB_STEM_R, KNOB_STEM_R, KNOB_STEM_H, 16, 1, true);
  stemGeo.translate(0, KNOB_STEM_H / 2, 0);
  const gripGeo = new THREE.CylinderGeometry(KNOB_R, KNOB_R, KNOB_GRIP_H, 32, 1, false);
  gripGeo.translate(0, KNOB_STEM_H + KNOB_GRIP_H / 2, 0);
  const domeGeo = new THREE.SphereGeometry(KNOB_DOME_R, 32, 6, 0, Math.PI * 2, 0, KNOB_DOME_THETA);
  domeGeo.translate(0, KNOB_STEM_H + KNOB_GRIP_H + KNOB_DOME_H - KNOB_DOME_R, 0);
  const knobGeos = [stemGeo, gripGeo, domeGeo];
  const KNOB_AT = HEAD_TOP + NECK_H - KNOB_SEAT;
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
    ...knobGeos.map((g) => ({ geo: g, at: at(0, KNOB_AT, 0), color: SOLID_LIT })),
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
  // The knob's two cut rims: the grip's underside and the crease where the dome meets the wall.
  // Each is a 32-gon on the grip's own vertices, so the line sits exactly on the edge it draws.
  for (const y of [KNOB_AT + KNOB_STEM_H, KNOB_AT + KNOB_STEM_H + KNOB_GRIP_H]) {
    const ring: Array<[number, number, number]> = [];
    for (let i = 0; i < 32; i += 1) {
      const a = (i / 32) * Math.PI * 2;
      ring.push([Math.sin(a) * KNOB_R, y, Math.cos(a) * KNOB_R]);
    }
    L.loop(ring);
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
  let retract = 0;

  let rodLength = 0;

  function apply(): void {
    const y = THREE.MathUtils.lerp(REST_Y, CONTACT_Y, drop) + RETRACT_RISE * retract;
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
    setRetract(k: number) {
      const next = clamp01(k);
      if (next === retract) return;
      retract = next;
      apply();
    },
    state() {
      return {
        drop,
        retract,
        dieBottomY: head.position.y,
        crownY: head.position.y + CROWN_ABOVE_DIE * squash,
        squash,
        rodLength,
        draws: [mesh, lines].filter((o) => o.visible).length,
        segments: L.count,
      };
    },
    dispose() {
      for (const g of [dieGeo, cushionGeo, bodyGeo, neckGeo, ...knobGeos, faceGeo, rodGeo, geo]) g.dispose();
      lines.geometry.dispose();
      faceTex.dispose();
      root.clear();
    },
  };

  apply();
  return prop;
}) satisfies CreateStamp;

// =========================================================================================
// THE IMPRINT — ERRATA 2026-12-04 22:20 (K2 imprint): "after the slam the tape shows a legible
// ON RECORD imprint at K2 (cap height ≥ 18 px at 1440, its texture mipmapped with the
// renderer's max anisotropy), in frame ≥ 0.3 V before the 3a move".
//
// WHY IT IS ANAMORPHIC. K2's eye stands 2.4 m up and ~40 m from the die: the tape is seen at
// 3.4°, and 1 m of tape depth is ~2.2 px of screen at 1440 (measured, kitB6 `t/k2scale.js`). The
// die's own 1.6 m footprint is ~4 px tall there, which is why beat 2's payoff was a hatched
// strip. An 18 px cap needs ~8 m of tape depth. So the imprint is laid out the way a ROAD
// MARKING is: drawn in K2's screen space and projected down onto the tape, so from the eye it
// stands upright at full size, and on the tape it is a long, stretched mark (like SLOW painted
// for a driver). It is centred a little in FRONT of the die (`IMPRINT_AIM.at`) so that, at K2,
// its top sits on the die's foot and the rest of it stands clear of the lifting stamp, and its
// far end stops short of kitA's barcode (z 21.6–24.45).
//
// THE TEXTURE IS ITS OWN (ERRATA 22:20, "kitB6 does the K2 imprint's own texture"): one canvas,
// mipmapped (CanvasTexture's default trilinear filter), and the renderer's max anisotropy, which
// only the world can read — `setAnisotropy` is called from `RoadWorld.render`. The mesh is a
// subdivided grid so the texture follows the projection: the GPU interpolates uv linearly in
// world space per triangle, the projection is linear in K2's SCREEN space, and 8 × 24 cells keep
// the difference under a texel.
//
// It prints in world violet through kitA's ink selectors (one channel, all three inks violet),
// arrives through the same Worley dissolve kitA's stamp used (`uDisA` over the whole canvas),
// and is alpha-blended (`inkCov` as alpha), because a projected quad is not a tape-aligned
// rectangle and must not paint paper over the ground at its corners.
// =========================================================================================

export const IMPRINT_TEXT = 'ON RECORD';
/** The canvas. Its aspect is the imprint's aspect in K2's screen. */
export const IMPRINT_CANVAS = { w: 1024, h: 176 } as const;
/** On the tape (y 0.02) and over kitA's print (y 0.03). */
export const IMPRINT_Y = 0.034;
export const IMPRINT_GRID = { nu: 8, nv: 24 } as const;
/**
 * The reveal: the lift starts at 19.5 (`SLAM.liftT0`), and by 19.7 the die is ~0.5 m up, which
 * at K2 clears ~20 px of the tape behind its foot. Legible from V 6.567: 0.33 V before the 3a
 * move at V 6.9.
 */
export const IMPRINT_REVEAL: readonly [number, number] = [19.5, 19.7];
/**
 * ...and the same dissolve run backwards as the 3a move leaves K2's eye. The mark is drawn for
 * that one eye: by V 7.13 it shears, and from V 7.2 it lies on the tape as thin stretched strokes
 * that read as the hatching the art pass called damage (kitB6 `r3a` frames). It goes in specks
 * while the stamp retracts, V 7.0 → 7.27, and the K3 hold never sees it.
 */
export const IMPRINT_FADE: readonly [number, number] = [21.0, 21.8];
/** The imprint's dissolve k at path-time T: in as the die lifts, out as the camera leaves K2. */
export function imprintAt(T: number): number {
  return ramp(T, IMPRINT_REVEAL[0], IMPRINT_REVEAL[1]) * (1 - ramp(T, IMPRINT_FADE[0], IMPRINT_FADE[1]));
}
/** The tape's paper (kit/tape.ts `TAPE_LIT`): what a half-covered ink texel mixes with. */
const IMPRINT_PAPER = '#F3F0E8';

/**
 * The path-time whose camera eye the imprint is aimed from: the middle of its legible window in
 * 2b (T 19.7 → 20.7, V 6.57 → 6.9 desktop). THE EYE IS THE RIG'S, NOT THE KEY'S: 2b trucks the
 * camera 0.35 m in x over the hold (−11.80 at V 6.4, −11.46 at V 6.9; the key says −12.15), and
 * a projected mark 8 m deep shears ~10° for every 0.45 m the eye is off (measured: aimed from
 * K2's key, the letters leaned like italics). The world samples `rig.setTime(IMPRINT_EYE_T)`.
 */
export const IMPRINT_EYE_T = 20.25;

/**
 * Where each mode's imprint is aimed. `at` is the ground point (x, z) the canvas is centred on;
 * `hTan` is the canvas's height in the eye's tangent plane (radians, near enough).
 *
 * Desktop: 0.02 × 1563 px (f 38 on a 1440 frame, 35 mm gauge) = 31 px of canvas height, so a
 * cap of ~0.75 of it is ~24 px: 18 px at 1440 with a third in hand, and more at 1920.
 */
export const IMPRINT_AIM = {
  desktop: { at: [0, 30] as const, hTan: 0.02 },
  mobile: { at: [0, 28.6] as const, hTan: 0.03 },
} as const;

export interface ImprintAim {
  eye: readonly [number, number, number];
  at: readonly [number, number];
  hTan: number;
}

/**
 * The imprint's grid: a `w/h`-aspect rectangle in the eye's tangent plane, centred on `at`,
 * projected from the eye onto the plane y = `y`. Rows run from the screen's bottom (v 0, nearest
 * the eye) to its top (v 1, farthest), which is the canvas's top under CanvasTexture's flipY.
 * Wound counter-clockwise from +Y. `null` if any row's ray misses the ground (the box would have
 * to reach the horizon).
 */
export function anamorphicGrid(
  aim: ImprintAim, aspect: number, nu: number, nv: number, y: number,
): { position: Float32Array; uv: Float32Array; index: number[] } | null {
  const eye = new THREE.Vector3(aim.eye[0], aim.eye[1], aim.eye[2]);
  const c = new THREE.Vector3(aim.at[0], y, aim.at[1]);
  const d = c.clone().sub(eye).normalize();
  const right = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, d).normalize();
  const H = aim.hTan;
  const W = H * aspect;
  const position = new Float32Array((nu + 1) * (nv + 1) * 3);
  const uv = new Float32Array((nu + 1) * (nv + 1) * 2);
  const dir = new THREE.Vector3();
  for (let j = 0; j <= nv; j += 1) {
    for (let i = 0; i <= nu; i += 1) {
      const u = i / nu;
      const v = j / nv;
      dir.copy(d).addScaledVector(right, (u - 0.5) * W).addScaledVector(up, (v - 0.5) * H);
      if (dir.y > -1e-4) return null;
      const t = (y - eye.y) / dir.y;
      const k = j * (nu + 1) + i;
      position[k * 3] = eye.x + dir.x * t;
      position[k * 3 + 1] = y;
      position[k * 3 + 2] = eye.z + dir.z * t;
      uv[k * 2] = u;
      uv[k * 2 + 1] = v;
    }
  }
  const index: number[] = [];
  for (let j = 0; j < nv; j += 1) {
    for (let i = 0; i < nu; i += 1) {
      const a = j * (nu + 1) + i;
      const b = a + 1;
      const cc = a + nu + 2;
      const dd = a + nu + 1;
      index.push(a, b, cc, a, cc, dd);
    }
  }
  return { position, uv, index };
}

/** The one fragment line the imprint's alpha rewrites: the shader's opaque output. */
export const IMPRINT_ALPHA_NEEDLE = 'gl_FragColor = vec4(max(color, 0.0), 1.0);';
/** The opaque output, made `inkCov`-alpha; `null` if the needle is not there exactly once. */
export function patchImprintAlpha(frag: string): string | null {
  const i = frag.indexOf(IMPRINT_ALPHA_NEEDLE);
  if (i < 0 || frag.indexOf(IMPRINT_ALPHA_NEEDLE, i + 1) >= 0) return null;
  return frag.replace(IMPRINT_ALPHA_NEEDLE, 'gl_FragColor = vec4(max(color, 0.0), inkCov);');
}

export interface StampImprint extends Prop<'center'> {
  readonly mesh: THREE.Mesh;
  readonly texture: THREE.CanvasTexture;
  /** 0 → 1: the Worley dissolve in. At 0 the mesh is not drawn. */
  setReveal(k: number): void;
  /** The renderer's `capabilities.getMaxAnisotropy()`; re-uploads once if it changed. */
  setAnisotropy(n: number): void;
  state(): { reveal: number; drawn: boolean; anisotropy: number; mipmaps: boolean; capFrac: number; alphaPatched: boolean | null };
}

/** A small deterministic PRNG (mulberry32) for the ink's speckle. */
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createImprint(m: Mats, aim: ImprintAim): StampImprint {
  const root = new THREE.Object3D();
  root.name = 'stampImprint';

  const canvas = document.createElement('canvas');
  canvas.width = IMPRINT_CANVAS.w;
  canvas.height = IMPRINT_CANVAS.h;
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = 'stamp.imprint';
  // The channel is an ink SELECTOR, not a colour (printBlocks.ts): no sRGB decode.
  texture.colorSpace = THREE.NoColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  let capFrac = 0;

  function draw(): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);
    ctx.font = canvasFont('stencil', 800, 100);
    const mt = ctx.measureText(IMPRINT_TEXT);
    const asc = mt.actualBoundingBoxAscent > 0 ? mt.actualBoundingBoxAscent : 72;
    const s = Math.min((W * 0.92) / Math.max(mt.width, 1), (H * 0.8) / asc);
    const px = 100 * s;
    const cap = asc * s;
    capFrac = cap / H;
    // A degree off square, because a hand stamped it (kitA's imprint frame did the same).
    ctx.translate(W / 2, H / 2);
    ctx.rotate((-0.6 * Math.PI) / 180);
    ctx.font = canvasFont('stencil', 800, px);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = INK_SELECT.g;
    ctx.fillText(IMPRINT_TEXT, 0, cap / 2);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Ink pressure: rubber leaves pinholes where it did not take. Holes of 2–5 canvas px are
    // ~1–2 device px at K2 (the canvas is minified ~2.5× there at dpr 2), so they survive.
    ctx.globalCompositeOperation = 'destination-out';
    const rnd = mulberry32(0x0e2d);
    for (let i = 0; i < 1400; i += 1) {
      ctx.globalAlpha = 0.5 + 0.5 * rnd();
      ctx.beginPath();
      ctx.arc(rnd() * W, rnd() * H, 1 + 2.5 * rnd() * rnd(), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    texture.needsUpdate = true;
  }
  draw();
  void ensureCanvasFonts().then(draw);

  const grid = anamorphicGrid(aim, IMPRINT_CANVAS.w / IMPRINT_CANVAS.h, IMPRINT_GRID.nu, IMPRINT_GRID.nv, IMPRINT_Y);
  const geo = new THREE.BufferGeometry();
  if (grid) {
    geo.setAttribute('position', new THREE.BufferAttribute(grid.position, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(grid.uv, 2));
    const n = new Float32Array(grid.position.length);
    for (let i = 1; i < n.length; i += 3) n[i] = 1;
    geo.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    geo.setIndex(grid.index);
    geo.computeBoundingSphere();
  }

  const mat = m.make({
    lit: IMPRINT_PAPER,
    bite: BITE.paper,
    grain: GRAIN.paper,
    decal: { map: texture, printFront: { value: 1 }, s0: 0, s1: 1 },
  });
  liveDecal(mat, texture);
  const ink = applyInkSelectors(mat, { r: INK_HEX.violet, g: INK_HEX.violet, b: INK_HEX.violet });
  ink.uDisA.value.set(-1, -1, 2, 2);
  ink.uDisAk.value = 0;
  let alphaPatched: boolean | null = null;
  const inkPatch = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    inkPatch.call(mat, shader, renderer);
    const next = patchImprintAlpha(shader.fragmentShader);
    alphaPatched = next !== null;
    if (next !== null) shader.fragmentShader = next;
  };
  // Its own program: the ink selectors' key is shared by every OPAQUE print material.
  mat.customProgramCacheKey = () => 'rcpt-print-ink-2+imprint-alpha';
  mat.transparent = true;
  mat.depthWrite = false;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -3;
  mat.polygonOffsetUnits = -3;

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'stampImprint.mesh';
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.visible = false;
  root.add(mesh);

  const center = new THREE.Object3D();
  center.name = 'stampImprint.center';
  center.position.set(aim.at[0], IMPRINT_Y, aim.at[1]);
  root.add(center);

  let reveal = 0;
  return {
    root,
    anchors: { center },
    outlines: null,
    mesh,
    texture,
    setReveal(k: number) {
      reveal = clamp01(k);
      ink.uDisAk.value = reveal;
      mesh.visible = reveal > 0 && grid !== null;
    },
    setAnisotropy(n: number) {
      const a = Math.max(1, Math.floor(n));
      if (a === texture.anisotropy) return;
      texture.anisotropy = a;
      texture.needsUpdate = true;
    },
    state() {
      return {
        reveal, drawn: mesh.visible, anisotropy: texture.anisotropy,
        mipmaps: texture.generateMipmaps && texture.minFilter === THREE.LinearMipmapLinearFilter,
        capFrac, alphaPatched,
      };
    },
    dispose() {
      geo.dispose();
      texture.dispose();
      root.clear();
    },
  };
}
