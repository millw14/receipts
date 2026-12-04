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
 * FIVE MESH DRAWS AND TWO LINE DRAWS: the furniture merged into one mesh, the paper props
 * merged into a second, the pad's writing, the phone's screen, the furniture's merged 1.1 px
 * outline — and THE MUG, which is its own mesh with its own outline since kitA4 (ERRATA 04:38
 * (b): "a separate mug mesh on the Caller's handL.mug socket so the sip lifts the mug"). Its
 * violet band is no longer a third mesh: it is printed on the mug's own decal through
 * `printBlocks`' ink selectors, so the mug costs two calls and the set is seven, one over
 * §9.3's six. `attachMug(socket)` + `setMugTime(T)` carry it from the desk to the hand over
 * `MUG_GRAB` and back over `MUG_RELEASE`; `fig` owns the hand and the socket.
 *
 * ONE LIMITATION, filed in REQUESTS and shared with `printBlocks`: `mat`'s `PRINT_DECAL` path
 * hard-codes the decal ink to `printInk` `#201C2C`, so §2.6's violet `#443493` handwriting
 * and the phone's Doto rows print in printInk. The alternative — a non-decal material — has
 * no alpha channel at all and would draw a solid rectangle.
 */
import * as THREE from 'three';
import { splitDotoNum, dotoWeight, type DotoRun } from '@/design/DotoNum';
import { edgeLinesFor, WIDTH } from '../materials/EdgeLines';
import { BITE, GRAIN } from '../materials/InkPaperMaterial';
import { canvasFont, ensureCanvasFonts, PRINT_INK } from '../textures/canvasText';
import { INK_SELECT, applyInkSelectors } from './printBlocks';
import type { CreateDeskSet, DeskSetProp, Mats } from '../types';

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

/** Chair: seat 0.44 × 0.42 at y 0.46, back 0.40 tall, at (−8.40, 0, 8.32). */
export const CHAIR_C = { x: -8.4, z: 8.32 } as const;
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

/** Phone 0.072 × 0.150 × 0.008 at (−8.05, 0.76, 9.00), yaw 8°. */
export const PHONE_C = { x: -8.05, y: 0.76, z: 9.0 } as const;
export const PHONE_W = 0.072;
export const PHONE_L = 0.15;
export const PHONE_T = 0.008;
export const PHONE_YAW = (8 * Math.PI) / 180;

/**
 * Mug r 0.045 × 0.095 at (−7.95, 0.75, 9.15).
 *
 * §1.3 records WHY it is there: 0.34 m from the seated `handL` IK rest at (−8.20, 0.77, 8.92),
 * inside `handL`'s reach, so the P1 lift needs no re-pose. Checked here: the distance from
 * (−7.95, 0.75, 9.15) to that rest is 0.3406 m.
 */
export const MUG_C = { x: -7.95, y: 0.75, z: 9.15 } as const;
export const MUG_R = 0.045;
export const MUG_H = 0.095;
export const HANDL_REST: readonly [number, number, number] = [-8.2, 0.77, 8.92];

/**
 * The mug's yaw: its handle (the mug's local +X) turned toward the seated `handL` rest, so the
 * left hand meets the handle and not the far wall. atan2 of the rest's offset from the mug.
 */
export const MUG_YAW = Math.atan2(-(HANDL_REST[2] - MUG_C.z), HANDL_REST[0] - MUG_C.x);
/** The handle's grip point in the mug's own frame: the outside of the loop, at 55 % height. */
export const MUG_GRIP: readonly [number, number, number] = [MUG_R + 0.022, 0.55 * MUG_H, 0];
/** The band: 17 % of the mug's height, centred at 70 % — the band mesh's old extent. */
export const MUG_BAND: readonly [number, number] = [0.615, 0.785];
/**
 * The pick-up and the put-down, path-seconds: weights 0 → 1 and 1 → 0 on a smoothstep. Fitted
 * by sweeping the integrated intro's `handL.mug` socket at 0.25 s over T 37.5–46 (kitA4):
 * the socket comes closest to the handle (5.6 cm, mostly height) at T 40.0–40.25 inside
 * `caller.mugLift` (38.0 → 41.16), and in `caller.mugLower` (42.0 → 45.2) the held mug's base
 * meets the desk top at T 43.3 (0.757 m at 43.25, 0.736 at 43.5) — after which the socket goes
 * on down to y 0.700, so the release must finish there or the mug sinks 5 cm into the top.
 */
export const MUG_GRAB: readonly [number, number] = [39.7, 40.3];
export const MUG_RELEASE: readonly [number, number] = [42.8, 43.3];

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

/** A flat quad in the X-Z plane at `y`, facing +Y, with UVs for a canvas read from +Z. */
function tableQuad(w: number, d: number, y: number): THREE.BufferGeometry {
  const hw = w / 2;
  const hd = d / 2;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    -hw, y, hd, hw, y, hd, hw, y, -hd, -hw, y, -hd,
  ], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  // §2.6's page space: u -> +X, v -> −Z toward her, with v 0 at the TOP (far, +Z) edge.
  // `CanvasTexture` flips Y, so texture v 1 is the canvas's first row, which is the far edge.
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeBoundingSphere();
  return g;
}

function anchorAt(name: string, x: number, y: number, z: number): THREE.Object3D {
  const o = new THREE.Object3D();
  o.name = `desk.${name}`;
  o.position.set(x, y, z);
  return o;
}

function drawRuns(ctx: CanvasRenderingContext2D, runs: readonly DotoRun[], x0: number, y: number, px: number): number {
  let x = x0;
  for (const run of runs) {
    if (run.t === 'dp') {
      const side = 0.16 * px;
      ctx.fillRect(x, y - side, side, side);
      x += side * 1.35;
      continue;
    }
    ctx.font = run.t === 'mono'
      ? canvasFont('mono', 500, Math.round(0.62 * px))
      : canvasFont('doto', dotoWeight(px), px);
    if (run.t === 'mono') x += 0.08 * px;
    ctx.fillText(run.s, x, y);
    x += ctx.measureText(run.s).width;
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
  /** DESIGN §1.3's own derivation: the mug is 0.34 m from the seated `handL` IK rest. */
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
  setStory(tp: number, sl: number, mark: number): void;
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
  const paper = new Mesher();

  // ---- the paper props: the pad's body and the phone's body --------------------------------
  const padBody = new Mesher();
  padBody.box(0, -PAD_T / 2, 0, PAD_W, PAD_T, PAD_L);
  const padRoot = new THREE.Object3D();
  padRoot.name = 'desk.padRoot';
  padRoot.position.set(PAD_C.x, PAD_C.y, PAD_C.z);
  padRoot.rotation.y = PAD_YAW;
  paper.merge(padBody.geometry('pad.body'), new THREE.Matrix4()
    .makeRotationY(PAD_YAW)
    .setPosition(PAD_C.x, PAD_C.y, PAD_C.z));

  const phoneBody = new Mesher();
  phoneBody.box(0, -PHONE_T / 2, 0, PHONE_W, PHONE_T, PHONE_L);
  paper.merge(phoneBody.geometry('phone.body'), new THREE.Matrix4()
    .makeRotationY(PHONE_YAW)
    .setPosition(PHONE_C.x, PHONE_C.y, PHONE_C.z));

  const furnitureMat = m.make({ lit: FURNITURE_LIT, bite: BITE.paper, grain: GRAIN.paper });
  const furnitureMesh = new THREE.Mesh(furniture.geometry, furnitureMat);
  furnitureMesh.name = 'desk.furniture';
  furnitureMesh.castShadow = true;
  furnitureMesh.receiveShadow = true;
  root.add(furnitureMesh);

  const paperMat = m.make({ lit: PAPER_LIT, bite: BITE.paper, grain: GRAIN.paper });
  const paperMesh = new THREE.Mesh(paper.geometry('desk.paper'), paperMat);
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
  mugTex.generateMipmaps = false;
  mugTex.minFilter = THREE.LinearFilter;
  const mugMat = m.make({
    lit: FURNITURE_LIT,
    bite: BITE.paper,
    grain: GRAIN.paper,
    decal: { map: mugTex, printFront: { value: 1 }, s0: 0, s1: 1 },
  });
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

  // ---- the pad's canvas -------------------------------------------------------------------
  const padCanvas = document.createElement('canvas');
  padCanvas.width = PAD_PX_W;
  padCanvas.height = PAD_PX_H;
  const padCtx = padCanvas.getContext('2d');
  if (!padCtx) throw new Error('desk: no 2d context for the pad canvas');
  const padTex = new THREE.CanvasTexture(padCanvas);
  padTex.name = 'desk.pad';
  padTex.colorSpace = THREE.SRGBColorSpace;
  padTex.anisotropy = 4;

  /** Pixels per metre on the pad canvas. 512 / 0.21 across, 768 / 0.30 along. */
  const PPM_U = PAD_PX_W / PAD_W;
  const PPM_V = PAD_PX_H / PAD_L;
  /** §2.6's left margin, so line 2's 7.5 cm fits inside the 21 cm page. */
  const PAD_X0 = 0.025;

  const reveals: [number, number, number] = [0, 0, 0];
  let lens: { uv: [number, number]; r: number } | null = null;

  const padText = (line: 0 | 1 | 2, tp: number, sl: number): string => {
    if (line === 0) return 'SOL ↑ long';
    if (line === 2) return '24h';
    return `${tp.toFixed(2)} / ${sl.toFixed(2)}`;
  };

  let padTp = 0;
  let padSl = 0;

  const drawPad = () => {
    const ctx = padCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, PAD_PX_W, PAD_PX_H);

    // The rules. A 14 mm pitch from the first baseline to the foot of the page.
    ctx.strokeStyle = PRINT_INK;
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
    ctx.fillStyle = PRINT_INK;
    ctx.strokeStyle = PRINT_INK;
    ctx.textBaseline = 'alphabetic';
    for (let i = 0; i < 3; i += 1) {
      const u = reveals[i];
      if (u <= 0) continue;
      const line = i as 0 | 1 | 2;
      const x0 = PAD_X0 * PPM_U;
      const w = PAD_LINE_LEN[line] * PPM_U;
      const y = Math.round(PAD_LINES_V[line] * PPM_V);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y - capPx * 1.8, w * Math.min(u, 1), capPx * 2.6);
      ctx.clip();
      if (line === 1) {
        // §5.10: the numbers go through `splitDotoNum`, not a raw Doto string, and `/` is a
        // Martian Mono symbol run. The hand face carries the words; the figures do not.
        let x = x0;
        x += drawRuns(ctx, splitDotoNum(padTp, { frac: 2 }), x, y, fontPx * 0.78);
        x += drawRuns(ctx, [{ t: 'mono', s: '/' }], x, y, fontPx * 0.78);
        drawRuns(ctx, splitDotoNum(padSl, { frac: 2 }), x, y, fontPx * 0.78);
      } else {
        ctx.font = canvasFont('hand', 400, fontPx);
        ctx.lineWidth = Math.max(0.012 * fontPx, 0.5);
        ctx.fillText(padText(line, padTp, padSl), x0, y);
        ctx.strokeText(padText(line, padTp, padSl), x0, y);
      }
      ctx.restore();
    }

    // §2.6's heat lens is P1, cut #3, and its specified form is a 0.018 m scorch BAND that
    // follows the pen's path 0.9 s behind the tip — "there is no noisy hover radius". That
    // band needs the pen's path, which lives in `fig`'s `figure/pen.ts`, not here. So
    // `setLens` records the request and draws nothing: a radial hover would be the one form
    // §2.6 explicitly rules out.
    void lens;
    padTex.needsUpdate = true;
  };

  const padQuadGeo = tableQuad(PAD_W, PAD_L, 0);
  const padMat = m.make({
    lit: PAPER_LIT,
    bite: BITE.paper,
    grain: GRAIN.paper,
    decal: { map: padTex, printFront: { value: 1 }, s0: 0, s1: 1 },
  });
  padMat.polygonOffset = true;
  padMat.polygonOffsetFactor = -2;
  padMat.polygonOffsetUnits = -2;
  const padInk = new THREE.Mesh(padQuadGeo, padMat);
  padInk.name = 'desk.padInk';
  padInk.position.set(0, PAD_TOP_Y - PAD_C.y, 0);
  padInk.userData.noOutline = true;
  padRoot.add(padInk);
  root.add(padRoot);

  // ---- the phone's screen: three Doto rows -------------------------------------------------
  const scrCanvas = document.createElement('canvas');
  scrCanvas.width = 128;
  scrCanvas.height = 256;
  const scrCtx = scrCanvas.getContext('2d');
  if (!scrCtx) throw new Error('desk: no 2d context for the phone screen');
  const scrTex = new THREE.CanvasTexture(scrCanvas);
  scrTex.name = 'desk.phoneScreen';
  scrTex.colorSpace = THREE.SRGBColorSpace;

  let screenMark = 0;
  const drawScreen = () => {
    const ctx = scrCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, 128, 256);
    ctx.fillStyle = PRINT_INK;
    ctx.textBaseline = 'alphabetic';
    const px = 26;
    ctx.font = canvasFont('mono', 500, 13);
    ctx.fillText('SOL-PERP', 10, 60);
    drawRuns(ctx, splitDotoNum(screenMark, { frac: 2 }), 10, 98, px);
    ctx.font = canvasFont('mono', 500, 11);
    ctx.fillText('PHOENIX', 10, 128);
    scrTex.needsUpdate = true;
  };

  const scrGeo = tableQuad(PHONE_W * 0.86, PHONE_L * 0.9, 0);
  const scrMat = m.make({
    lit: SCREEN_LIT,
    bite: BITE.paper,
    grain: GRAIN.clean,
    decal: { map: scrTex, printFront: { value: 1 }, s0: 0, s1: 1 },
  });
  scrMat.polygonOffset = true;
  scrMat.polygonOffsetFactor = -2;
  scrMat.polygonOffsetUnits = -2;
  const screen = new THREE.Mesh(scrGeo, scrMat);
  screen.name = 'desk.phoneScreen';
  screen.position.set(PHONE_C.x, PHONE_C.y + 0.0012, PHONE_C.z);
  screen.rotation.y = PHONE_YAW;
  screen.userData.noOutline = true;
  root.add(screen);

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
      + paper.triangles + 2 + 2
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
    pad: {
      /** §2.6: clip line `line`'s ink to the pen's u-progress on that line. */
      reveal(line: 0 | 1 | 2, u: number) {
        reveals[line] = Math.min(Math.max(u, 0), 1);
        drawPad();
      },
      setLens(uv: [number, number] | null, r: number) {
        lens = uv ? { uv, r } : null;
        drawPad();
      },
    },
    revealOf(line) { return reveals[line]; },
    setStory(tp: number, sl: number, mark: number) {
      padTp = tp;
      padSl = sl;
      screenMark = mark;
      drawPad();
      drawScreen();
    },
    dispose() {
      furnitureMesh.geometry.dispose();
      paperMesh.geometry.dispose();
      mugGeo.dispose();
      mugTex.dispose();
      padQuadGeo.dispose();
      scrGeo.dispose();
      padTex.dispose();
      scrTex.dispose();
      root.clear();
    },
  };

  return prop;
}
