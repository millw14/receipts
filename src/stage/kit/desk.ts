/**
 * src/stage/kit/desk.ts — the Caller's desk set. Owner `kitA`.
 *
 * DESIGN §1.3's six human-scale props at the one place in the piece where the camera comes
 * down to 1.40 m: the desk, the chair, the legal pad, the phone and the mug. The PEN is not
 * here — §1.3 places it in her right hand at socket `handR.pen`, so it is `fig`'s.
 *
 * The pad is the only one with behaviour. §2.6 gives its page space exactly: "u → +X (right
 * on the page), v → −Z toward her. Lines sit at v = 0.060, 0.074, 0.088 from the top edge — a
 * true 14 mm pitch. Cap height 9 mm", and the three lines are `SOL ↑ long` (3.5 cm),
 * `{tp} / {sl}` (7.5 cm) and `24h` (2.0 cm). `pad.reveal(line, u)` clips that line's
 * handwriting to the pen's u-progress, which is how "the ink matches the hand without
 * per-glyph IK" — the hand is `fig`'s IK and the ink is this canvas.
 *
 * THREE MESH DRAWS AND TWO LINE DRAWS, inside §9.3's six: the furniture merged into one mesh;
 * the paper props (the pad and the phone) merged into a second that ALSO carries everything
 * printed on them — the pad's page and the phone's screen share one sheet canvas (`SHEET`)
 * mapped onto the two bodies' top faces, so neither needs a quad, a material or a draw of its
 * own (kitA4 polish: they were two of the seven); the furniture's and paper's merged 1.1 px
 * outline; and THE MUG, its own mesh with its own outline since kitA4 (ERRATA 04:38 (b): "a
 * separate mug mesh on the Caller's handL.mug socket so the sip lifts the mug"), its violet band
 * printed on its own decal. `attachMug(socket)` + `setMugTime(T)` carry it from the desk to the
 * hand over `MUG_GRAB` and back over `MUG_RELEASE`; `fig` owns the hand and the socket.
 *
 * INKS. `mat`'s `PRINT_DECAL` path hard-codes printInk `#201C2C`; the sheet and the mug go
 * through `printBlocks`' ink selectors instead, so §2.6's handwriting is its violet `#443493`
 * and the screen is §1.3's paper-hi, each a pure channel of the one canvas.
 */
import * as THREE from 'three';
import { splitDotoNum, dotoWeight, type DotoRun } from '@/design/DotoNum';
import { edgeLinesFor, WIDTH } from '../materials/EdgeLines';
import { BITE, GRAIN } from '../materials/InkPaperMaterial';
import { canvasFont, ensureCanvasFonts, filterDecal, PRINT_INK } from '../textures/canvasText';
import { INK_SELECT, applyInkSelectors, liveDecal } from './printBlocks';
import { EXAMPLE_SOURCE, LIVE_SOURCE, isExampleMark } from './example';
import type { CreateDeskSet, DeskSetProp, Mats } from '../types';
// fig's put-down point and grip yaw: the desk stands its mug on them (ERRATA 2026-12-04 18:10).
// `figure/moves.ts` imports nothing from `kit/`, so this adds no cycle.
import { MUG_DOWN_AT, MUG_GRIP_YAW_DEG } from '../figure/moves';
import { PAD_MARGIN_U } from '../figure/pen';

// ---- §1.3's dimensions ----------------------------------------------------
/** Desk centre (−8.40, 0, 9.00), yaw 0: she faces +Z, her back to the printer. */
export const DESK_C = { x: -8.4, z: 9.0 } as const;
/** Top 1.30 × 0.65 × 0.04, its upper surface at y 0.75. */
export const TOP_W = 1.3;
export const TOP_D = 0.65;
export const TOP_T = 0.04;
export const TOP_Y = 0.75;
/** Trestle legs 0.04 square. */
export const LEG = 0.04;
/** §1.3: "Bevel 0.006" on the desk top — a true 45° chamfer, 0.006 in and 0.006 down. */
export const BEVEL = 0.006;

/**
 * The trestles: an A-frame at each end, 0.09 in from the top's ends. Each frame is two legs
 * that start 0.06 either side of the desk's centre line under the top and land 0.05 inside
 * its long edges, so each leg leans 16.85° out of vertical.
 */
export const LEG_XS = [DESK_C.x - TOP_W / 2 + 0.09, DESK_C.x + TOP_W / 2 - 0.09] as const;
/** The underside of the top, where every leg starts. */
export const LEG_TOP_Y = TOP_Y - TOP_T;
export const LEG_TOP_DZ = 0.06;
export const LEG_FOOT_DZ = TOP_D / 2 - 0.05;
/** The three stretchers, 0.04 square, at this height: one along Z per frame, one along X. */
export const STRETCHER_Y = 0.12;

export type Vec3 = readonly [number, number, number];
/** One trestle leg as its centre line: `top` under the desk top, `foot` on the ground. */
export interface TrestleLeg {
  readonly top: Vec3;
  readonly foot: Vec3;
}
/** ERRATA 12-03 20:33: each of the four legs is ONE straight member from `top` to `foot`. */
export const TRESTLE_LEGS: readonly TrestleLeg[] = LEG_XS.flatMap((x) => [-1, 1].map((sz) => ({
  top: [x, LEG_TOP_Y, DESK_C.z + sz * LEG_TOP_DZ] as Vec3,
  foot: [x, 0, DESK_C.z + sz * LEG_FOOT_DZ] as Vec3,
})));

/**
 * Chair: seat 0.44 × 0.42 at y 0.46, back 0.40 tall, at (−8.40, 0, 8.42).
 * ERRATA 12-04 03:35 (owner `fig`, round 5): moved 0.10 m toward the desk from §1.3's z 8.32, with
 * the seated root (`figure/cast.ts` `CALLER_REST`, z 8.36 → 8.46), so the pad is inside her reach
 * at §2.2's own spine lean and `SEATED_LEAN_FIX_DEG` is withdrawn.
 */
export const CHAIR_C = { x: -8.4, z: 8.42 } as const;
export const SEAT_W = 0.44;
export const SEAT_D = 0.42;
export const SEAT_Y = 0.46;
export const SEAT_T = 0.022;
export const BACK_H = 0.4;

/** Legal pad 0.21 × 0.30 × 0.008 at (−8.50, 0.755, 8.95), yaw −6°. */
export const PAD_C = { x: -8.5, y: 0.755, z: 8.95 } as const;
export const PAD_W = 0.21;
export const PAD_L = 0.3;
export const PAD_T = 0.008;
export const PAD_YAW = (-6 * Math.PI) / 180;
/** §1.3: "Canvas texture 512×768" — exactly the pad's 0.21 : 0.30 aspect. */
export const PAD_PX_W = 512;
export const PAD_PX_H = 768;
/** §2.6: the three baselines, metres from the pad's top edge, a true 14 mm pitch. */
export const PAD_LINES_V = [0.06, 0.074, 0.088] as const;
export const PAD_RULE_PITCH = 0.014;
/** §2.6: cap height 9 mm. */
export const PAD_CAP = 0.009;
/** §2.6: the three lines' lengths. */
export const PAD_LINE_LEN = [0.035, 0.075, 0.02] as const;
/** §2.6: the pen's contact is at pad top y 0.757, so the ink plane is the pad's top face. */
export const PAD_TOP_Y = 0.757;

/**
 * Phone 0.072 × 0.150 × 0.008, yaw 8°, at (−8.13, 0.76, 9.08).
 *
 * §1.3 printed (−8.05, 0.76, 9.00). kit5 moved it 8 cm toward the Caller and 8 cm back when the
 * mug moved onto `MUG_DOWN_AT` (below): at the printed point the phone lay under the mug's new
 * base (its footprint reached 1.3 cm inside the mug's wall). At (−8.13, 9.08) its nearest corner
 * is 2.2 cm outside the mug's base, its far edge 7 cm short of the seated left hand's palm
 * (`handL.mug` at rest, (−8.27, 0.752, 9.05), measured), and its K1 anchor moves from hole
 * (.654, .535) to (.653, .542) against §3.1's (.67, .64) (1440 × 900, /?shot=1, V 3.6).
 */
export const PHONE_C = { x: -8.13, y: 0.76, z: 9.08 } as const;
export const PHONE_W = 0.072;
export const PHONE_L = 0.15;
export const PHONE_T = 0.008;
export const PHONE_YAW = (8 * Math.PI) / 180;

export const MUG_R = 0.045;
export const MUG_H = 0.095;
/** ERRATA 2026-12-04 18:10 (fig5): the seated left wrist's rest. */
export const HANDL_REST: readonly [number, number, number] = [-8.25, 0.784, 8.96];
/** The handle's grip point in the mug's own frame: the outside of the loop, at 55 % height. */
export const MUG_GRIP: readonly [number, number, number] = [MUG_R + 0.022, 0.55 * MUG_H, 0];

/**
 * The mug's yaw: fig5's grip yaw (`moves.ts` `MUG_GRIP_YAW_DEG`, 27°). The carrying hand's palm
 * normal is (−cos 27°, 0, sin 27°), toward the mug's body, so the handle — the mug's local +X,
 * which yaw θ turns to (cos θ, 0, −sin θ) — points the other way at θ = 27°. The desk mug and the
 * carried one then share one yaw, and the hand that sets it down lets go of it where it stands.
 */
export const MUG_YAW = THREE.MathUtils.degToRad(MUG_GRIP_YAW_DEG);

/**
 * Mug r 0.045 × 0.095, standing HANDLE-ON at `MUG_DOWN_AT` (ERRATA 2026-12-04 18:10: "the mug
 * sits on handL.mug at the sip and stands handle-on at MUG_DOWN_AT (kitI checks the desk side)").
 *
 * Its base centre is `MUG_DOWN_AT` less the grip turned by `MUG_YAW`: (−8.0557, 0.75, 8.9554).
 * `MUG_DOWN_AT.y` 0.802 is the desk top plus the grip's 0.05225, rounded; the base keeps the top's
 * 0.75 (0.25 mm above the unrounded figure). §1.3 printed (−7.95, 0.75, 9.15), 0.74 m from her
 * turned left shoulder against 0.52 m of arm (fig5's measurement, `moves.ts`); there the hand
 * could not reach the handle at all.
 */
export const MUG_C = {
  x: MUG_DOWN_AT[0] - MUG_GRIP[0] * Math.cos(MUG_YAW),
  y: 0.75,
  z: MUG_DOWN_AT[2] + MUG_GRIP[0] * Math.sin(MUG_YAW),
} as const;
/** The band: 17 % of the mug's height, centred at 70 % — the band mesh's old extent. */
export const MUG_BAND: readonly [number, number] = [0.615, 0.785];
/**
 * The pick-up and the put-down, path-seconds: weights 0 → 1 and 1 → 0 on a smoothstep. Re-fitted
 * by kit5 on the integrated intro (`handL.mug` socket swept at 0.1 s over T 37.5–46, /?shot=1):
 *
 *  - the put-down: `caller.mugLower` (42.0 → 45.2) carries the socket straight down onto
 *    `MUG_DOWN_AT`, 1.44 cm above it at 44.7, 0.95 cm at 44.8, ON it (0.0 mm) from 45.2. The mug
 *    stands handle-on there, so the hand's mug and the desk's mug coincide at 45.2 and the release
 *    ends exactly then;
 *  - the pick-up: `caller.mugLift` (38.0 → 41.16) eases from the resting hand straight to the sip
 *    point 22 cm above the handle; its socket comes no nearer the handle than 18.35 cm (T 39.9).
 *    The grab is centred there. The hand going down to the handle first is the figure's
 *    (filed for fig6); this window is the desk's best answer to the lift as it stands.
 */
export const MUG_GRAB: readonly [number, number] = [39.6, 40.2];
export const MUG_RELEASE: readonly [number, number] = [44.8, 45.2];

// ---- §1.8's palette -------------------------------------------------------
/** The furniture takes `printer` `#D8D3CC` at the paper bite: §1.8 tabulates no desk row. */
export const FURNITURE_LIT = 0xd8d3cc;
/** The paper props take `stub` `#E6E1EC`. */
export const PAPER_LIT = 0xe6e1ec;
/** The phone's screen: `tape.glow`'s albedo, the brightest paper in §1.8. */
export const SCREEN_LIT = 0xfdfbf4;
/** §1.8's `sweater` `#443493` with its EXPLICIT shade `#2A1F63` — the mug's violet band. */
export const VIOLET_LIT = 0x443493;
export const VIOLET_SHADE = 0x2a1f63;

// ---------------------------------------------------------------------------

class Mesher {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly idx: number[] = [];

  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): void {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (n.lengthSq() < 1e-18) return;
    n.normalize();
    const i0 = this.pos.length / 3;
    for (const v of [a, b, c, d]) {
      this.pos.push(v.x, v.y, v.z);
      this.nor.push(n.x, n.y, n.z);
    }
    this.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }

  box(cx: number, cy: number, cz: number, w: number, h: number, d: number): void {
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const x0 = cx - w / 2;
    const x1 = cx + w / 2;
    const y0 = cy - h / 2;
    const y1 = cy + h / 2;
    const z0 = cz - d / 2;
    const z1 = cz + d / 2;
    this.quad(V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1));
    this.quad(V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0));
    this.quad(V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1));
    this.quad(V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0));
    this.quad(V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0));
    this.quad(V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1));
  }

  /**
   * A closed solid lofted through `rings` of four corners each, bottom ring first. Every ring
   * runs (−X,+Z) → (+X,+Z) → (+X,−Z) → (−X,−Z) seen from above, the corner order `box` uses,
   * so each side quad winds outward and the end caps face −Y and +Y.
   *
   * Every edge is shared by exactly two quads with the same two endpoints, one in each
   * direction. That is the whole contract `EdgesGeometry` needs to pair an edge: a face laid
   * coincident over another one breaks it, because the second copy's triangulation diagonal
   * finds its partner already consumed and is drawn as a lone boundary edge.
   */
  loft(rings: readonly (readonly THREE.Vector3[])[]): void {
    for (let k = 0; k + 1 < rings.length; k += 1) {
      const b = rings[k];
      const t = rings[k + 1];
      for (let i = 0; i < 4; i += 1) {
        const j = (i + 1) % 4;
        this.quad(b[i], b[j], t[j], t[i]);
      }
    }
    const lo = rings[0];
    const hi = rings[rings.length - 1];
    this.quad(hi[0], hi[1], hi[2], hi[3]);
    this.quad(lo[3], lo[2], lo[1], lo[0]);
  }

  /** Merge an existing geometry, transformed. Used for the lathed and bent parts. */
  merge(geo: THREE.BufferGeometry, mx: THREE.Matrix4): void {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const nm = new THREE.Matrix3().getNormalMatrix(mx);
    const v = new THREE.Vector3();
    const i0 = this.pos.length / 3;
    for (let i = 0; i < p.count; i += 1) {
      v.fromBufferAttribute(p as THREE.BufferAttribute, i).applyMatrix4(mx);
      this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n as THREE.BufferAttribute, i).applyMatrix3(nm).normalize();
      this.nor.push(v.x, v.y, v.z);
    }
    for (let i = 0; i < p.count; i += 1) this.idx.push(i0 + i);
    if (g !== geo) g.dispose();
  }

  geometry(name: string): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.name = name;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }

  get triangles(): number { return this.idx.length / 3; }
}

// ---------------------------------------------------------------------------
// The paper sheet: the pad's page and the phone's screen in ONE canvas
// ---------------------------------------------------------------------------

/** A cell of the paper sheet, canvas px from its top-left. */
export interface SheetRect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/**
 * The paper props' one canvas (kitA4 polish: the desk set was 7 main-pass draws against §9.3's
 * 6, and the pad's ink quad and the phone's screen quad were two of them). The pad's 512 × 768
 * page (§1.3) and the phone's screen sit side by side with a 16 px gutter; the screen cell is the
 * phone's WHOLE top face at 1.78 k px/m both ways, so its 0.072 × 0.150 m maps with square
 * texels, and the lit screen is the inner 86 % × 90 % of it — the old screen quad's extent. Every other
 * face of the two bodies samples `bare`, a texel no ink ever reaches.
 */
export const SHEET = {
  w: 672,
  h: 768,
  pad: { x: 0, y: 0, w: PAD_PX_W, h: PAD_PX_H },
  screen: { x: 528, y: 0, w: 128, h: 267 },
  /** The screen's lit area inside its cell, as fractions of the cell. */
  screenInset: { x: 0.07, y: 0.05 },
  bare: { x: 600, y: 700 },
} as const;

/**
 * The phone's lit screen as a decal-UV rect (u0, v0, u1, v1) on the sheet: the screen cell's
 * inner `screenInset`, which `drawScreen` fills with the paper-hi selector. `CanvasTexture` flips
 * Y, so canvas row r is v 1 − r / H. Pure, for `desk.test.ts`.
 */
export function screenLitRect(): [number, number, number, number] {
  const c = SHEET.screen;
  const sx = c.w * SHEET.screenInset.x;
  const sy = c.h * SHEET.screenInset.y;
  return [
    (c.x + sx) / SHEET.w, 1 - (c.y + c.h - sy) / SHEET.h,
    (c.x + c.w - sx) / SHEET.w, 1 - (c.y + sy) / SHEET.h,
  ];
}

/**
 * A box `w × h × d` with its TOP face at local y 0, as a non-indexed buffer with UVs: the top
 * face samples `top` (a sheet cell) and the five other faces the bare texel.
 *
 * The top face's mapping is the one the pad's and the screen's own quads had (`tableQuad` until
 * kitA4): canvas x 0 at −X, canvas row 0 at −Z, so a reader at +Z looking −Z — the camera at K1
 * — reads the canvas upright. `CanvasTexture` flips Y, so canvas row r is texture v 1 − r / H.
 */
export function sheetBox(w: number, h: number, d: number, top: SheetRect | null): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.translate(0, -h / 2, 0);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const bu = (SHEET.bare.x + 0.5) / SHEET.w;
  const bv = 1 - (SHEET.bare.y + 0.5) / SHEET.h;
  for (let i = 0; i < p.count; i += 1) {
    if (top && n.getY(i) > 0.5) {
      const fu = (p.getX(i) + w / 2) / w;
      const fr = (p.getZ(i) + d / 2) / d;
      uv.setXY(i, (top.x + fu * top.w) / SHEET.w, 1 - (top.y + fr * top.h) / SHEET.h);
    } else {
      uv.setXY(i, bu, bv);
    }
  }
  return g;
}

/**
 * The paper props' ONE buffer: the pad's body (its top face at `PAD_TOP_Y`, the plane §2.6's
 * pen rides and `fig`'s own dev view already draws it at) and the phone's body, each at its §1.3
 * place and yaw, their tops mapped to `SHEET.pad` and `SHEET.screen`. Pure, for `desk.test.ts`.
 */
export function buildPaperGeometry(): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, THREE.Matrix4][] = [
    [sheetBox(PAD_W, PAD_T, PAD_L, SHEET.pad),
      new THREE.Matrix4().makeRotationY(PAD_YAW).setPosition(PAD_C.x, PAD_TOP_Y, PAD_C.z)],
    [sheetBox(PHONE_W, PHONE_T, PHONE_L, SHEET.screen),
      new THREE.Matrix4().makeRotationY(PHONE_YAW).setPosition(PHONE_C.x, PHONE_C.y, PHONE_C.z)],
  ];
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  for (const [g, mx] of parts) {
    g.applyMatrix4(mx);
    pos.push(...(g.getAttribute('position').array as Float32Array));
    nor.push(...(g.getAttribute('normal').array as Float32Array));
    uvs.push(...(g.getAttribute('uv').array as Float32Array));
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.name = 'desk.paper';
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  out.computeBoundingSphere();
  return out;
}

/**
 * ERRATA 04:41's score line and cut edge on the pad, in the pad cell's px. A legal pad's head:
 * the binding strip across the top, the perforated score line the sheets tear along under it,
 * the torn stubs of the sheets already taken, and a hairline round the cut page. The first
 * written line's cap top is at v 0.051 (§2.6: baseline 0.060, cap 0.009), so all of it sits above.
 */
export const PAD_HEAD = {
  /** The binding strip, metres from the page's top edge. */
  binding: 0.016,
  /** The score line's centre. */
  score: 0.024,
  /** The torn stubs' depth below the binding. */
  stub: 0.0035,
} as const;

function anchorAt(name: string, x: number, y: number, z: number): THREE.Object3D {
  const o = new THREE.Object3D();
  o.name = `desk.${name}`;
  o.position.set(x, y, z);
  return o;
}

/** Set `runs` from `x0` on baseline `y` and return their advance; `draw: false` only measures. */
function drawRuns(ctx: CanvasRenderingContext2D, runs: readonly DotoRun[], x0: number, y: number, px: number,
  draw = true, ink?: { right: number }): number {
  let x = x0;
  for (const run of runs) {
    if (run.t === 'dp') {
      const side = 0.16 * px;
      if (draw) ctx.fillRect(x, y - side, side, side);
      if (ink) ink.right = Math.max(ink.right, x + side);
      x += side * 1.35;
      continue;
    }
    ctx.font = run.t === 'mono'
      ? canvasFont('mono', 500, Math.round(0.62 * px))
      : canvasFont('doto', dotoWeight(px), px);
    if (run.t === 'mono') x += 0.08 * px;
    if (draw) ctx.fillText(run.s, x, y);
    const m = ctx.measureText(run.s);
    // The run's INK right edge (its glyphs' bounds, not their advance): a trailing side bearing
    // is blank paper. A context without the bound reports the advance.
    if (ink) ink.right = Math.max(ink.right, x + (Number.isFinite(m.actualBoundingBoxRight) ? m.actualBoundingBoxRight : m.width));
    x += m.width;
  }
  return x - x0;
}

// ---------------------------------------------------------------------------
// buildDeskFurniture — the desk, the chair and the mug body, merged. No DOM.
// ---------------------------------------------------------------------------

export interface DeskFurniture {
  readonly geometry: THREE.BufferGeometry;
  /** Triangles per §1.3 row: the desk (top, legs, stretchers) and the chair. */
  readonly tris: { readonly desk: number; readonly chair: number };
}

/**
 * The one merged furniture mesh's geometry: the desk and the chair. Split out of
 * `createDeskKit` because it touches no canvas, so `desk.test.ts` can grade the shipped
 * geometry under vitest's `node` environment. The mug left this buffer in kitA4.
 */
export function buildDeskFurniture(): DeskFurniture {
  const f = new Mesher();
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  // ---- the desk: a 1.30 × 0.65 × 0.04 top at y 0.75 on two trestles -------------------------
  // The top is ONE closed solid: the full 1.30 × 0.65 footprint up to 0.006 below the surface,
  // then a 45° chamfer to the 1.288 × 0.638 upper face. Under §1.7's 35° prop threshold both
  // chamfer creases ink, so the edge reads as a bevel, not as a hard box corner. (Until
  // 12-03 the box itself was inset and a second quad lay coincident on its top face; that
  // quad's diagonal had no partner left to pair with and inked right across the desk.)
  const slabRing = (hw: number, hd: number, y: number) => [
    V(DESK_C.x - hw, y, DESK_C.z + hd),
    V(DESK_C.x + hw, y, DESK_C.z + hd),
    V(DESK_C.x + hw, y, DESK_C.z - hd),
    V(DESK_C.x - hw, y, DESK_C.z - hd),
  ];
  f.loft([
    slabRing(TOP_W / 2, TOP_D / 2, TOP_Y - TOP_T),
    slabRing(TOP_W / 2, TOP_D / 2, TOP_Y - BEVEL),
    slabRing(TOP_W / 2 - BEVEL, TOP_D / 2 - BEVEL, TOP_Y),
  ]);

  // The four legs. Each is one straight 0.04-square member from the underside of the top to
  // the ground, with both ends cut level: so the foot sits flat on the floor and the top sits
  // flat under the desk, and the level cut is 0.04 / cos θ deep in Z where θ is the lean.
  const h = LEG / 2;
  for (const { top, foot } of TRESTLE_LEGS) {
    const rise = top[1] - foot[1];
    const dz = (h * Math.hypot(rise, top[2] - foot[2])) / rise;
    const legRing = (y: number, z: number) => [
      V(top[0] - h, y, z + dz),
      V(top[0] + h, y, z + dz),
      V(top[0] + h, y, z - dz),
      V(top[0] - h, y, z - dz),
    ];
    f.loft([legRing(foot[1], foot[2]), legRing(top[1], top[2])]);
  }
  // The stretchers: one along Z through each A-frame, its ends buried in the two legs, and
  // one along X between the frames.
  for (const lx of LEG_XS) f.box(lx, STRETCHER_Y, DESK_C.z, LEG, LEG, TOP_D - 0.16);
  f.box(DESK_C.x, STRETCHER_Y, DESK_C.z, LEG_XS[1] - LEG_XS[0], LEG, LEG);
  const deskTris = f.triangles;

  // ---- the chair: lathe legs and a bentwood loop back --------------------------------------
  f.box(CHAIR_C.x, SEAT_Y - SEAT_T / 2, CHAIR_C.z, SEAT_W, SEAT_T, SEAT_D);
  const legGeo = new THREE.CylinderGeometry(0.014, 0.019, SEAT_Y - SEAT_T, 7, 1, false);
  const mx = new THREE.Matrix4();
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      f.merge(legGeo, mx.makeTranslation(
        CHAIR_C.x + sx * (SEAT_W / 2 - 0.035),
        (SEAT_Y - SEAT_T) / 2,
        CHAIR_C.z + sz * (SEAT_D / 2 - 0.035),
      ));
    }
  }
  // The loop: a half torus standing in the X-Y plane at the seat's rear edge, with two
  // uprights carrying it. Bentwood is one continuous member, so the loop and the uprights are
  // the same radius.
  const loopR = SEAT_W / 2 - 0.02;
  const loopGeo = new THREE.TorusGeometry(loopR, 0.013, 5, 14, Math.PI);
  f.merge(loopGeo, new THREE.Matrix4()
    .makeTranslation(CHAIR_C.x, SEAT_Y + BACK_H - loopR, CHAIR_C.z - SEAT_D / 2 + 0.02));
  const postGeo = new THREE.CylinderGeometry(0.013, 0.013, BACK_H - loopR, 6, 1, false);
  for (const sx of [-1, 1]) {
    f.merge(postGeo, mx.makeTranslation(
      CHAIR_C.x + sx * loopR,
      SEAT_Y + (BACK_H - loopR) / 2,
      CHAIR_C.z - SEAT_D / 2 + 0.02,
    ));
  }
  const chairTris = f.triangles - deskTris;

  legGeo.dispose();
  loopGeo.dispose();
  postGeo.dispose();

  return {
    geometry: f.geometry('desk.furniture'),
    tris: { desk: deskTris, chair: chairTris },
  };
}

/** A texel the mug's decal leaves bare: the caps and the handle map here. */
const MUG_BARE_UV: readonly [number, number] = [0.5, 0.02];

/**
 * The mug in its OWN frame — base centre at the origin, handle on +X — as one non-indexed
 * buffer with UVs: a 12-sided lathe (wall UVs run u around, v up) and a half-torus handle whose
 * ends sink into the wall. The caps and the handle take `MUG_BARE_UV`, so only the wall's band
 * prints. Pure, for `desk.test.ts`.
 */
export function buildMugGeometry(): THREE.BufferGeometry {
  const body = new THREE.CylinderGeometry(MUG_R, MUG_R * 0.92, MUG_H, 12, 1, false);
  body.translate(0, MUG_H / 2, 0);
  const handle = new THREE.TorusGeometry(0.028, 0.006, 5, 10, Math.PI);
  // The arc runs from +X CCW; turned −90° about Z it runs bottom → outside → top, on +X.
  handle.rotateZ(-Math.PI / 2);
  handle.translate(MUG_R - 0.006, 0.55 * MUG_H, 0);
  const parts: THREE.BufferGeometry[] = [];
  const bodyNI = body.toNonIndexed();
  {
    // CylinderGeometry's groups: 0 the wall, 1 the top cap, 2 the bottom cap.
    const uv = bodyNI.getAttribute('uv') as THREE.BufferAttribute;
    const wall = body.groups[0];
    for (let i = wall.count; i < uv.count; i += 1) uv.setXY(i, MUG_BARE_UV[0], MUG_BARE_UV[1]);
  }
  parts.push(bodyNI);
  const handleNI = handle.toNonIndexed();
  {
    const uv = handleNI.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, MUG_BARE_UV[0], MUG_BARE_UV[1]);
  }
  parts.push(handleNI);
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  for (const g of parts) {
    pos.push(...(g.getAttribute('position').array as Float32Array));
    nor.push(...(g.getAttribute('normal').array as Float32Array));
    uvs.push(...(g.getAttribute('uv').array as Float32Array));
    g.dispose();
  }
  body.dispose();
  handle.dispose();
  const out = new THREE.BufferGeometry();
  out.name = 'desk.mug';
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  out.computeBoundingSphere();
  return out;
}

/** The mug's weight in the hand at T: 0 on the desk, 1 in the hand. Smoothstep in and out. */
export function mugHold(T: number, grab: readonly [number, number] = MUG_GRAB,
  release: readonly [number, number] = MUG_RELEASE): number {
  const ss = (a: number, b: number, x: number) => {
    const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
  };
  return ss(grab[0], grab[1], T) * (1 - ss(release[0], release[1], T));
}

// ---------------------------------------------------------------------------
// createDeskSet
// ---------------------------------------------------------------------------

export interface DeskKit extends DeskSetProp {
  /** The three §2.6 lines' current u-progress, for a harness and for `fig`'s own check. */
  revealOf(line: 0 | 1 | 2): number;
  readonly triangles: number;
  /**
   * The mug's base centre's distance from the seated left wrist (`HANDL_REST`). §1.3 derived
   * 0.34 m for its printed mug; on `MUG_DOWN_AT` it is 0.197 m.
   */
  readonly mugReach: number;
  /**
   * The live digits §1.3 asks the pad and the phone to carry: the pad's `{tp} / {sl}` line
   * and the phone's three Doto rows.
   *
   * NOT on the frozen `DeskSetProp`, which takes no `setData`: §4 gives the desk set no data
   * channel, and adding one to `types.ts` is a seam-file change. `road` calls it through
   * `world.parts.desk as DeskKit` at build time, the way the contract's own comment says to
   * narrow (`world.parts.spike as SpikeProp`).
   */
  setStory(tp: number, sl: number, mark: number, example?: boolean): void;
  /**
   * The phone screen's three rows as drawn: `SOL-PERP`, the mark, and its source — `EXAMPLE` when
   * `setStory` was told the mark is the example call's (its 4th argument; by default when the mark
   * is the pinned example's entry, exampleCall.ts), `PHOENIX` otherwise (ERRATA 2026-12-04 18:15).
   */
  screenRows(): [string, string, string];
  /** The mug's own group: its mesh and its outline. A child of `root`, placed in world space. */
  readonly mug: THREE.Object3D;
  /**
   * Hand the mug to a socket (`fig`'s `handL.mug`). From then on `setMugTime(T)` places it: on
   * the desk at hold 0, with its handle's grip point ON the socket at hold 1, upright and at
   * its desk yaw in between, on `mugHold(T, grab, release)`. `null` returns it to the desk.
   */
  attachMug(socket: THREE.Object3D | null, schedule?: { grab?: readonly [number, number]; release?: readonly [number, number] }): void;
  /** Place the mug for T. Call after the figure's own `setTime(T)` so the socket is current. */
  setMugTime(T: number): void;
  /** The mug's current hold (0..1) and world position, for a probe. */
  mugState(): { hold: number; pos: [number, number, number] };
}

export const createDeskSet: CreateDeskSet = (m: Mats) => createDeskKit(m);

export function createDeskKit(m: Mats): DeskKit {
  const root = new THREE.Object3D();
  root.name = 'desk';

  const furniture = buildDeskFurniture();

  // ---- the paper props: the pad and the phone, their page and screen on ONE sheet canvas ----
  const sheet = document.createElement('canvas');
  sheet.width = SHEET.w;
  sheet.height = SHEET.h;
  const sheetCtx = sheet.getContext('2d');
  if (!sheetCtx) throw new Error('desk: no 2d context for the paper sheet');
  const sheetTex = new THREE.CanvasTexture(sheet);
  sheetTex.name = 'desk.sheet';
  // The channels are ink SELECTORS (printBlocks' `applyInkSelectors`), not colour.
  sheetTex.colorSpace = THREE.NoColorSpace;
  filterDecal(sheetTex);                // mips, trilinear, the renderer's max anisotropy (ERRATA 22:20 item 5)
  const paperGeo = buildPaperGeometry();

  const furnitureMat = m.make({ lit: FURNITURE_LIT, bite: BITE.paper, grain: GRAIN.paper });
  const furnitureMesh = new THREE.Mesh(furniture.geometry, furnitureMat);
  furnitureMesh.name = 'desk.furniture';
  furnitureMesh.castShadow = true;
  furnitureMesh.receiveShadow = true;
  root.add(furnitureMesh);

  // ONE draw for both paper props and everything printed on them. Three inks by selector:
  // red = the screen's paper-hi (§1.3 "screen in paper-hi"; `tape.glow`'s albedo, which the
  // separate screen quad carried as its `lit`), green = §2.6's violet handwriting (`#443493` —
  // the decal path alone could only print printInk, filed since kitA2), blue = printInk.
  const paperMat = m.make({
    lit: PAPER_LIT,
    bite: BITE.paper,
    grain: GRAIN.paper,
    decal: { map: sheetTex, printFront: { value: 1 }, s0: 0, s1: 1 },
  });
  liveDecal(paperMat, sheetTex);
  const paperInks = applyInkSelectors(paperMat, { r: SCREEN_LIT, g: VIOLET_LIT, b: PRINT_INK });
  // §1.3's screen is LIT paper-hi: the one rect of this mesh that takes no cast shadow, as the
  // separate screen quad it replaced did (receiveShadow false). The pad and both bodies still
  // receive: at B1 the Caller's shadow lies across them and the screen stays bright in it.
  paperInks.uLitRect.value.set(...screenLitRect());
  const paperMesh = new THREE.Mesh(paperGeo, paperMat);
  paperMesh.name = 'desk.paper';
  paperMesh.castShadow = true;
  paperMesh.receiveShadow = true;
  root.add(paperMesh);

  // ---- the mug: its own mesh, so the hand can take it -------------------------------------
  // The violet band is §1.8's `sweater` ink printed on the mug's wall through the ink selectors
  // (green channel → `VIOLET_LIT`), not a third mesh. `VIOLET_SHADE`'s explicit shade is not
  // reproduced: the band takes the mug's own paper shade law on its shadow side.
  const mugCanvas = document.createElement('canvas');
  mugCanvas.width = 64;
  mugCanvas.height = 64;
  const mugCtx = mugCanvas.getContext('2d');
  if (!mugCtx) throw new Error('desk: no 2d context for the mug');
  mugCtx.fillStyle = INK_SELECT.g;
  // CanvasTexture flips Y: wall v 1 (the rim) is canvas row 0.
  mugCtx.fillRect(0, (1 - MUG_BAND[1]) * 64, 64, (MUG_BAND[1] - MUG_BAND[0]) * 64);
  const mugTex = new THREE.CanvasTexture(mugCanvas);
  mugTex.name = 'desk.mugBand';
  mugTex.colorSpace = THREE.NoColorSpace;
  filterDecal(mugTex);                  // 64 × 64, a power of two: the mip chain is 7 levels
  const mugMat = m.make({
    lit: FURNITURE_LIT,
    bite: BITE.paper,
    grain: GRAIN.paper,
    decal: { map: mugTex, printFront: { value: 1 }, s0: 0, s1: 1 },
  });
  liveDecal(mugMat, mugTex);
  applyInkSelectors(mugMat, { r: VIOLET_LIT, g: VIOLET_LIT, b: PRINT_INK });
  const mugGeo = buildMugGeometry();
  const mugMesh = new THREE.Mesh(mugGeo, mugMat);
  mugMesh.name = 'desk.mugBody';
  mugMesh.castShadow = true;
  mugMesh.receiveShadow = true;
  const mug = new THREE.Group();
  mug.name = 'desk.mug';
  mug.add(mugMesh);
  const mugRestPos = new THREE.Vector3(MUG_C.x, MUG_C.y, MUG_C.z);
  mug.position.copy(mugRestPos);
  mug.rotation.y = MUG_YAW;
  root.add(mug);
  mug.updateWorldMatrix(true, true);
  mug.add(edgeLinesFor([mugMesh], { widthPx: WIDTH.prop }));
  void VIOLET_SHADE;

  // ---- the pad's page (the sheet's pad cell) --------------------------------------------------
  /** Pixels per metre on the pad canvas. 512 / 0.21 across, 768 / 0.30 along. */
  const PPM_U = PAD_PX_W / PAD_W;
  const PPM_V = PAD_PX_H / PAD_L;
  /**
   * §2.6's left margin, so line 2's 7.5 cm fits inside the 21 cm page. It is the pen's own
   * `PAD_MARGIN_U` (figure/pen.ts): the ink starts where the nib touches down (scene10 polish).
   */
  const PAD_X0 = PAD_MARGIN_U;

  const reveals: [number, number, number] = [0, 0, 0];
  let lens: { uv: [number, number]; r: number } | null = null;

  const padText = (line: 0 | 1 | 2, tp: number, sl: number): string => {
    if (line === 0) return 'SOL ↑ long';
    if (line === 2) return '24h';
    return `${tp.toFixed(2)} / ${sl.toFixed(2)}`;
  };

  let padTp = 0;
  let padSl = 0;

  /**
   * Line 1's runs from `x0` on baseline `y`, at the hand's `fontPx`. Returns the width of its INK
   * (px from `x0` to the last glyph's right bound, plus one pixel of antialias), not its advance:
   * the reveal clips to it and the nib's contact ends on it, so both stop on the ink itself and not
   * on the last digit's trailing side bearing (scene10 polish).
   */
  const line1Runs = (ctx: CanvasRenderingContext2D, x0: number, y: number, fontPx: number, draw: boolean): number => {
    let x = x0;
    const ink = { right: x0 };
    x += drawRuns(ctx, splitDotoNum(padTp, { frac: 2 }), x, y, fontPx * 0.78, draw, ink);
    x += drawRuns(ctx, [{ t: 'mono', s: '/' }], x, y, fontPx * 0.78, draw, ink);
    x += drawRuns(ctx, splitDotoNum(padSl, { frac: 2 }), x, y, fontPx * 0.78, draw, ink);
    void x;
    return ink.right - x0 + 1;
  };
  /**
   * REPIN Critic F9 (scene10): where line 1's ink ENDS, metres from the pad's left edge — the
   * pen's `u` (figure/pen.ts `padToWorld`: u 0 at the pad's left edge, the canvas's x 0). It is
   * the ink width `drawPad` clips line 1's reveal to (the last glyph's bound, not its advance),
   * measured on the sheet's own context with the
   * story's levels, so the nib's contact (RoadWorld passes it to `callerMoves`) ends on the last
   * glyph whatever the levels and the face's metrics are. Cached per (tp, sl): `measureText` is
   * not free, and the pen reads it on every frame of its stroke.
   */
  let inkEndMemo: { tp: number; sl: number; u: number } | null = null;
  const line1InkEndU = (): number => {
    if (inkEndMemo && inkEndMemo.tp === padTp && inkEndMemo.sl === padSl) return inkEndMemo.u;
    const fontPx = Math.round((PAD_CAP * PPM_V) / 0.72);
    sheetCtx.save();
    const adv = line1Runs(sheetCtx, 0, 0, fontPx, false);
    sheetCtx.restore();
    const w = PAD_LINE_LEN[1] * PPM_U;
    const span = adv > 0 && Number.isFinite(adv) ? Math.min(adv, w) : w;
    inkEndMemo = { tp: padTp, sl: padSl, u: PAD_X0 + span / PPM_U };
    return inkEndMemo.u;
  };

  /** ERRATA 04:41 on the pad: binding, score line, torn stubs and the cut page's hairline. */
  const drawPadHead = (ctx: CanvasRenderingContext2D) => {
    const W = PAD_PX_W;
    const yB = PAD_HEAD.binding * PPM_V;
    ctx.fillStyle = INK_SELECT.b;
    ctx.strokeStyle = INK_SELECT.b;
    // The binding: a solid strip of the dark ink across the head.
    ctx.globalAlpha = 0.86;
    ctx.fillRect(0, 0, W, yB);
    // The torn stubs under it: the sheets already torn off left a serrated paper edge, the DOM
    // cards' 8 / 4 serration at this canvas's scale (a 4 mm period, half as deep).
    const period = 0.004 * PPM_U;
    const depth = PAD_HEAD.stub * PPM_V;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(0, yB);
    for (let x = 0; x <= W + period; x += period) {
      ctx.lineTo(x + period / 2, yB + depth);
      ctx.lineTo(x + period, yB);
    }
    ctx.lineTo(W, yB);
    ctx.closePath();
    ctx.fill();
    // The score line: the DOM `.perf` (dash and gap equal, a punched hole on every period) at
    // the pad's scale, so the page reads as torn from a pad and not cut from a block.
    const ys = PAD_HEAD.score * PPM_V;
    const dash = 0.0028 * PPM_U;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = Math.max(0.0005 * PPM_V, 1);
    ctx.setLineDash([dash, dash]);
    ctx.beginPath();
    ctx.moveTo(0, ys);
    ctx.lineTo(W, ys);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = Math.max(0.0004 * PPM_V, 1);
    for (let x = dash * 1.5; x < W; x += dash * 2) {
      ctx.beginPath();
      ctx.arc(x, ys, 0.0007 * PPM_U, 0, Math.PI * 2);
      ctx.stroke();
    }
    // The cut page: a hairline just inside its three cut sides, like the cards' 1 px --r-hair.
    const inset = 0.0012 * PPM_U;
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = Math.max(0.0005 * PPM_V, 1);
    ctx.beginPath();
    ctx.moveTo(inset, yB + depth);
    ctx.lineTo(inset, PAD_PX_H - inset);
    ctx.lineTo(W - inset, PAD_PX_H - inset);
    ctx.lineTo(W - inset, yB + depth);
    ctx.stroke();
    ctx.globalAlpha = 1;
  };

  const drawPad = () => {
    const ctx = sheetCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const c = SHEET.pad;
    ctx.clearRect(c.x, c.y, c.w, c.h);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.beginPath();
    ctx.rect(0, 0, c.w, c.h);
    ctx.clip();
    drawPadHead(ctx);

    // The rules. A 14 mm pitch from the first baseline to the foot of the page.
    ctx.strokeStyle = INK_SELECT.b;
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = Math.max(PPM_V * 0.0004, 1);
    for (let v = PAD_LINES_V[0]; v < PAD_L - 0.012; v += PAD_RULE_PITCH) {
      const y = Math.round(v * PPM_V);
      ctx.beginPath();
      ctx.moveTo(PAD_X0 * PPM_U * 0.6, y);
      ctx.lineTo(PAD_PX_W - PAD_X0 * PPM_U * 0.6, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // The handwriting, clipped to the pen's u-progress on each line. §2.6: Nanum Pen Script,
    // with the 0.012 em stroke that CSS gets from `-webkit-text-stroke`.
    const capPx = PAD_CAP * PPM_V;
    const fontPx = Math.round(capPx / 0.72);
    // §2.6: the pen's violet `#443493`, through the green selector.
    ctx.fillStyle = INK_SELECT.g;
    ctx.strokeStyle = INK_SELECT.g;
    ctx.textBaseline = 'alphabetic';
    // §5.10: line 1's numbers go through `splitDotoNum`, not a raw Doto string, and `/` is a
    // Martian Mono symbol run. The hand face carries the words; the figures do not.
    const line1 = (x0: number, y: number, draw: boolean): number => line1Runs(ctx, x0, y, fontPx, draw);
    for (let i = 0; i < 3; i += 1) {
      const u = reveals[i];
      if (u <= 0) continue;
      const line = i as 0 | 1 | 2;
      const x0 = PAD_X0 * PPM_U;
      const w = PAD_LINE_LEN[line] * PPM_U;
      const y = Math.round(PAD_LINES_V[line] * PPM_V);
      // ERRATA 2026-12-06 17:00 ("The pad's pen reveal", REPIN critic F9): line 1 writes fully and
      // its reveal stops at its LAST GLYPH. The levels are the example's (exampleCall.ts) and their
      // ink is shorter than §2.6's 7.5 cm stroke, so a clip on the stroke length ran on over blank
      // paper for its last quarter (measured 140 of 182.9 px; the old levels inked 170). The clip
      // now spans the ink's own extent (its last glyph's bound), so u 1 is the last digit; lines 0 and
      // 2 keep the stroke.
      const inkW = line === 1 ? line1(x0, y, false) : w;
      const span = inkW > 0 && Number.isFinite(inkW) ? Math.min(inkW, w) : w;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y - capPx * 1.8, span * Math.min(u, 1), capPx * 2.6);
      ctx.clip();
      if (line === 1) {
        line1(x0, y, true);
      } else {
        // §2.6 gives each line BOTH a cap (9 mm) and a length (3.5 / 2.0 cm), and the pen's
        // stroke covers that length. Nanum Pen Script at a 9 mm cap sets 'SOL ↑ long' wider
        // than 3.5 cm, so the u-clip cut it to 'SOL ↑ lc' at u 1. The line keeps its cap and
        // its length and the hand writes narrower: x-only condense to the §2.6 length.
        const s = padText(line, padTp, padSl);
        ctx.font = canvasFont('hand', 400, fontPx);
        const k = Math.min(1, w / Math.max(ctx.measureText(s).width, 1));
        ctx.translate(x0, y);
        ctx.scale(k, 1);
        ctx.lineWidth = Math.max(0.012 * fontPx, 0.5);
        ctx.fillText(s, 0, 0);
        ctx.strokeText(s, 0, 0);
      }
      ctx.restore();
    }

    // §2.6's heat lens is P1, cut #3, and its specified form is a 0.018 m scorch BAND that
    // follows the pen's path 0.9 s behind the tip — "there is no noisy hover radius". That
    // band needs the pen's path, which lives in `fig`'s `figure/pen.ts`, not here. So
    // `setLens` records the request and draws nothing: a radial hover would be the one form
    // §2.6 explicitly rules out.
    void lens;
    ctx.restore();
    sheetTex.needsUpdate = true;
  };

  // ---- the phone's screen: three Doto rows on paper-hi (the sheet's screen cell) --------------
  let screenMark = 0;
  /**
   * The third row names the price's source: `PHOENIX` under a live mark, `EXAMPLE` under the
   * example call's (ERRATA 2026-12-04 18:15; the intro always builds on `exampleData`, so the
   * intro's phone says EXAMPLE under the example's entry, exampleCall.ts).
   */
  let screenExample = false;
  const screenSource = () => (screenExample ? EXAMPLE_SOURCE : LIVE_SOURCE);
  const drawScreen = () => {
    const ctx = sheetCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const c = SHEET.screen;
    ctx.clearRect(c.x, c.y, c.w, c.h);
    ctx.save();
    // The lit screen is the cell's inner 86 % × 90 %, laid out on the 128 × 256 grid the
    // separate screen canvas used, so the three rows keep their size and place.
    const sx = c.w * SHEET.screenInset.x;
    const sy = c.h * SHEET.screenInset.y;
    ctx.translate(c.x + sx, c.y + sy);
    ctx.scale((c.w - 2 * sx) / 128, (c.h - 2 * sy) / 256);
    ctx.fillStyle = INK_SELECT.r;
    ctx.fillRect(0, 0, 128, 256);
    ctx.fillStyle = INK_SELECT.b;
    ctx.textBaseline = 'alphabetic';
    const px = 26;
    ctx.font = canvasFont('mono', 500, 13);
    ctx.fillText('SOL-PERP', 10, 60);
    drawRuns(ctx, splitDotoNum(screenMark, { frac: 2 }), 10, 98, px);
    ctx.font = canvasFont('mono', 500, 11);
    ctx.fillText(screenSource(), 10, 128);
    ctx.restore();
    sheetTex.needsUpdate = true;
  };

  drawPad();
  drawScreen();
  void ensureCanvasFonts().then(() => { drawPad(); drawScreen(); }).catch(() => {});

  // ---- anchors -----------------------------------------------------------------------------
  const anchors = {
    desk: anchorAt('desk', DESK_C.x, TOP_Y, DESK_C.z),
    deskFL: anchorAt('deskFL', LEG_XS[0], 0, DESK_C.z + LEG_FOOT_DZ),
    deskFR: anchorAt('deskFR', LEG_XS[1], 0, DESK_C.z + LEG_FOOT_DZ),
    pad: anchorAt('pad', PAD_C.x, PAD_TOP_Y, PAD_C.z),
    phone: anchorAt('phone', PHONE_C.x, PHONE_C.y, PHONE_C.z),
    mug: anchorAt('mug', MUG_C.x, MUG_C.y + MUG_H, MUG_C.z),
    chair: anchorAt('chair', CHAIR_C.x, SEAT_Y, CHAIR_C.z),
  };
  for (const a of Object.values(anchors)) root.add(a);

  const outlines = new THREE.Object3D();
  outlines.name = 'desk.outlines';
  root.add(outlines);
  root.updateWorldMatrix(false, true);
  outlines.add(edgeLinesFor([furnitureMesh, paperMesh], { widthPx: WIDTH.prop }));

  // ---- the mug's schedule --------------------------------------------------------------------
  let mugSocket: THREE.Object3D | null = null;
  let mugGrab: readonly [number, number] = MUG_GRAB;
  let mugRelease: readonly [number, number] = MUG_RELEASE;
  let mugHoldNow = 0;
  const gripLocal = new THREE.Vector3(...MUG_GRIP);
  const mugQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), MUG_YAW);
  const sockWorld = new THREE.Vector3();
  const inHand = new THREE.Vector3();
  const toRoot = new THREE.Matrix4();

  const mugReach = Math.hypot(
    MUG_C.x - HANDL_REST[0], MUG_C.y - HANDL_REST[1], MUG_C.z - HANDL_REST[2],
  );

  const prop: DeskKit = {
    root,
    anchors,
    outlines,
    triangles: furniture.tris.desk + furniture.tris.chair
      + paperGeo.getAttribute('position').count / 3
      + mugGeo.getAttribute('position').count / 3,
    mugReach,
    mug,
    attachMug(socket, schedule) {
      mugSocket = socket;
      mugGrab = schedule?.grab ?? MUG_GRAB;
      mugRelease = schedule?.release ?? MUG_RELEASE;
      if (!socket) {
        mugHoldNow = 0;
        mug.position.copy(mugRestPos);
      }
    },
    setMugTime(T: number) {
      const hold = mugSocket ? mugHold(T, mugGrab, mugRelease) : 0;
      mugHoldNow = hold;
      if (hold <= 0 || !mugSocket) {
        mug.position.copy(mugRestPos);
        return;
      }
      mugSocket.updateWorldMatrix(true, false);
      sockWorld.setFromMatrixPosition(mugSocket.matrixWorld);
      // The mug's position in WORLD space with its grip on the socket, then into root's frame.
      inHand.copy(gripLocal).applyQuaternion(mugQuat);
      inHand.subVectors(sockWorld, inHand);
      root.updateWorldMatrix(true, false);
      toRoot.copy(root.matrixWorld).invert();
      inHand.applyMatrix4(toRoot);
      mug.position.lerpVectors(mugRestPos, inHand, hold);
      // Never through the desk top: the mug's base is at its rest height or above.
      if (mug.position.y < mugRestPos.y) mug.position.y = mugRestPos.y;
    },
    mugState() {
      mug.updateWorldMatrix(true, false);
      const p = new THREE.Vector3().setFromMatrixPosition(mug.matrixWorld);
      return { hold: mugHoldNow, pos: [p.x, p.y, p.z] };
    },
    // The sheet redraws, and so re-uploads its 672 × 768 canvas with mips, ONLY when what it
    // shows changes: road calls `reveal` three times on every setTime, and before this each
    // call redrew and uploaded (+3 texture versions per setTime at every T; kitA4v r1).
    pad: {
      /** §2.6: clip line `line`'s ink to the pen's u-progress on that line. */
      reveal(line: 0 | 1 | 2, u: number) {
        const v = Math.min(Math.max(Number.isFinite(u) ? u : 0, 0), 1);
        if (reveals[line] === v) return;
        reveals[line] = v;
        drawPad();
      },
      inkEnd(line: 0 | 1 | 2): number {
        return line === 1 ? line1InkEndU() : PAD_X0 + PAD_LINE_LEN[line];
      },
      setLens(uv: [number, number] | null, r: number) {
        const next = uv ? { uv, r } : null;
        const same = next === null ? lens === null
          : lens !== null && lens.r === next.r && lens.uv[0] === next.uv[0] && lens.uv[1] === next.uv[1];
        if (same) return;
        lens = next;
        drawPad();
      },
    },
    revealOf(line) { return reveals[line]; },
    screenRows() { return ['SOL-PERP', screenMark.toFixed(2), screenSource()]; },
    setStory(tp: number, sl: number, mark: number, example: boolean = isExampleMark(mark)) {
      const padSame = tp === padTp && sl === padSl;
      const screenSame = mark === screenMark && example === screenExample;
      padTp = tp;
      padSl = sl;
      screenMark = mark;
      screenExample = example;
      if (!padSame) drawPad();
      if (!screenSame) drawScreen();
    },
    dispose() {
      furnitureMesh.geometry.dispose();
      paperMesh.geometry.dispose();
      mugGeo.dispose();
      mugTex.dispose();
      sheetTex.dispose();
      root.clear();
    },
  };

  return prop;
}
