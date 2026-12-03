/**
 * src/stage/kit/tape.ts — the road. Owner `kitA`.
 *
 * DESIGN §1.3's second hero prop: 8.0 m wide, 0.02 thick, out of the printer's slot, over the
 * lip, down the front face, onto the ground and 84 m down the road to a serrated tear.
 *
 * THE PATH PARAMETER `s` IS METRES ALONG THE TAPE PATH, WITH `s` = `z` ON THE FLAT RUN.
 * That is not a convenience, it is what makes `uPrintFront` work: DESIGN §1.4 tabulates every
 * print block by its `z` ("B2 call lines, z 7–17") and derives its print window from the one
 * authored front tween, and the two agree only if the front's metres are the flat run's z.
 * Check: `uPrintFront(T) = clamp(6 + 2.721(T − 2.4), 6, 24.5)` gives 7.007 at T 2.77 (B2's
 * near edge, z 7), 16.99 at T 6.44 (its far edge, z 17), 21.51 at T 8.10 and exactly 24.50 at
 * T 9.20 — §1.4's barcode window, z 21.5 → 24.5. So `s` = `z` downstream of touchdown, and
 * upstream it runs NEGATIVE back up the curl and the hanging face. The header block, "y 3–9
 * on the hanging part", therefore lives at s −7.565 … −1.565 and is printed at every T, which
 * is §1.4's "During the loader, by the open".
 *
 * THE CURL GEOMETRY, reconciled. §1.3 gives five numbers — out of the slot to y 10, curl
 * r 0.9 over the lip, hang at z 0.9, down to y 1.2, curl r 1.2 onto the ground, flat at y 0.02
 * from z 2.1. `printer-profile.svg` note 17 resolves them into one continuous path: the lip
 * curl is r 0.900 about (z 0, y 9.100), whose APEX is y 10.000 (§1.3's "to y 10") and whose
 * forward tangent is the vertical plane z 0.900 (§1.3's hang); the ground curl is r 1.200
 * about (z 2.100, y 1.220), tangent to that same plane at y 1.220 (§1.3's "down to y 1.2")
 * and to the ground at z 2.100 (§1.3's "flat from z 2.1"). Every one of the five numbers is
 * reproduced and the path is C0-continuous throughout.
 *
 * ONE CREASE, at the slot lip, and it is deliberate. The rise leaves the slot VERTICALLY at
 * z −0.600 — the aperture's centre line, and the only way to stay inside an aperture 0.400 m
 * deep in z. The curl's entry is at z −0.600 on a circle of r 0.900 about z 0, so
 * `cos th0 = −2/3` EXACTLY, and the arc's tangent there is `(0, −cos th0, sin th0)` =
 * `(0, 2/3, √5/3)`. The crease is therefore `acos(2/3)` = **48.189685104221404° off vertical**,
 * which is the number BUILD-PLAN §5's rewritten tangent clause names as "a 48° crease at the
 * rise → lip entry". (41.8° = `acos(√5/3)` is the entry RADIAL's angle off vertical, not the
 * tangent's; this header carried that number until 12-03 and it was simply the wrong one of
 * the two.)
 *
 * IT CANNOT BE MADE SMALLER THAN 8° AND KEEP §1.3. The vertical rise is tangent to a circle of
 * r 0.900 about (0, 9.100) only where the radius is horizontal, i.e. at z −0.900 — 0.100 m
 * behind the aperture's rear edge at z −0.800. §1.3's three curl numbers (r 0.9, apex y 10.0,
 * hang plane z 0.9) fix that centre completely, and §1.3 cue 4 fixes the aperture at
 * z −0.400 … −0.800, so no rise through the aperture is tangent to this curl. Moving the rise
 * to the aperture's rear EDGE would give `acos(8/9)` = 27.27°, still far over 8°, at the cost
 * of §1.3's own slot centre line and of all z-clearance from the throat's rear wall. A sheet
 * pulled over a tear bar creases exactly here; the alternative, a tangential rise, exits the
 * body about 1.28 m behind the aperture, through solid shell.
 *
 * Away from that one station the path is tangent-continuous: the lip curl → hanging run, the
 * hanging run → ground curl and the ground curl → flat run all meet at a shared tangent, so a
 * scan at 0.001 m steps reads a max |Δtangent| of 0.0637° (= step / 0.900 m, the lip curl's
 * own curvature) once the crease's own step is excluded.
 */
import * as THREE from 'three';
import { edgeLinesFor, WIDTH } from '../materials/EdgeLines';
import { BITE, GRAIN } from '../materials/InkPaperMaterial';
import { HALF_W, SLOT_Z0, SLOT_Z1, THROAT_Y } from './printer';
import type { CreateTape, Mats, TapeProp } from '../types';

/** §1.3: the tape is 8.0 m wide — the paper width of note 13's roll. */
export const TAPE_W = 8.0;
export const TAPE_HALF = TAPE_W / 2;
/** §1.3: 0.02 thick. */
export const TAPE_T = 0.02;

/** §1.3: the rise leaves the slot at the aperture's centre line. */
export const RISE_Z = (SLOT_Z0 + SLOT_Z1) / 2;
/** Where the visible rise starts, inside the throat. 0.05 above the throat floor. */
export const RISE_Y0 = THROAT_Y + 0.05;

/** The lip curl: r 0.900 about (0, 9.100), apex y 10.000, forward tangent at z 0.900. */
export const LIP_R = 0.9;
export const LIP_CZ = 0;
export const LIP_CY = 9.1;
/** §1.3's "rises out of the slot to y 10" — the curl's apex. */
export const LIP_APEX_Y = LIP_CY + LIP_R;
/** §1.3: the hanging plane. */
export const HANG_Z = LIP_CZ + LIP_R;

/** The ground curl: r 1.200 about (2.100, 1.220). */
export const GND_R = 1.2;
export const GND_CZ = 2.1;
export const GND_CY = 1.22;
/** §1.3's "down to y 1.2" — the hanging run's lower tangency. */
export const HANG_Y1 = GND_CY;
/** §1.3's "lies flat at y 0.02 from z 2.1 to z 84". */
export const FLAT_Y = 0.02;
export const FLAT_Z0 = GND_CZ;
export const FLAT_Z1 = 84.0;

/** §1.3's serrated tear: 16 teeth, depth 0.35, at the z 84 end. */
export const TEAR_TEETH = 16;
export const TEAR_DEPTH = 0.35;

/** §1.8: `tape` `#F3F0E8`, L\* 94.8; shade `#625C89` / 41.3, back `#4E496D` / 32.9. */
export const TAPE_LIT = 0xf3f0e8;

/** §1.3's mesh density: 1 segment per 0.25 m along the curl, 1 per 2 m when flat. */
export const SEG_CURL = 0.25;
export const SEG_FLAT = 2.0;

// ---------------------------------------------------------------------------
// The path. One ordered list of segments, each with its own arc length, so `s` is a true
// arc-length parameter and `pathAt(s)` is exact rather than a lookup into a baked polyline.
// ---------------------------------------------------------------------------

/**
 * `nSign` is which radial direction the PRINTABLE side of the sheet faces on an arc: +1 the
 * outward radial, −1 the inward one. It is not a convention, it is the curvature sign, and the
 * two curls have opposite ones because the strip is an S-curve.
 *
 *   The lip curl bends the sheet AWAY from the road: the cylinder sits under the paper, the
 *   paper wraps its outside, so the printed face is the outer one (+1). Measured: at the curl's
 *   forward tangency the outward radial is +Z, which is the side the header has to be on.
 *
 *   The ground curl bends it back the other way: its centre (2.100, 1.220) is on the same side
 *   as the print — +Z of the hanging run and +Y of the flat run — so the printed face is the
 *   INNER one (−1). With +1 here the normal flips 180° at BOTH ends of that quarter circle,
 *   which is the bug this field exists to make impossible: the strip rendered with the road's
 *   print on its underside, and `pathAt(s).normal` handed every later owner a vector pointing
 *   into the ground. Found by sampling `pathAt` at 0.01 m and watching `|Δnormal|` read 2.0 at
 *   s 0.225 and s 2.105 — the two junctions — while `|Δpos|` stayed at exactly 0.01.
 */
type Seg =
  | { kind: 'line'; len: number; z0: number; y0: number; dz: number; dy: number }
  | { kind: 'arc'; len: number; cz: number; cy: number; r: number; th0: number; th1: number; nSign: 1 | -1 };

/** The rise's top: where the vertical line at z −0.600 meets the lip curl, on its upper branch. */
const RISE_Y1 = LIP_CY + Math.sqrt(LIP_R * LIP_R - (RISE_Z - LIP_CZ) ** 2);
/** The lip curl's entry angle, measured about its own centre from +Z. */
const LIP_TH0 = Math.atan2(RISE_Y1 - LIP_CY, RISE_Z - LIP_CZ);

function buildSegments(): Seg[] {
  const segs: Seg[] = [];

  // S1 — the rise, vertical, out of the throat and through the aperture.
  segs.push({ kind: 'line', len: RISE_Y1 - RISE_Y0, z0: RISE_Z, y0: RISE_Y0, dz: 0, dy: 1 });

  // S2 — the lip curl, from the entry angle round the apex to the hanging tangent at th 0.
  segs.push({
    kind: 'arc', len: LIP_R * (LIP_TH0 - 0), cz: LIP_CZ, cy: LIP_CY, r: LIP_R,
    th0: LIP_TH0, th1: 0, nSign: 1,
  });

  // S3 — the hanging run, straight down the plane z 0.900.
  segs.push({ kind: 'line', len: LIP_CY - HANG_Y1, z0: HANG_Z, y0: LIP_CY, dz: 0, dy: -1 });

  // S4 — the ground curl, a quarter circle from th 180° to th 270°.
  segs.push({
    kind: 'arc', len: (GND_R * Math.PI) / 2, cz: GND_CZ, cy: GND_CY, r: GND_R,
    th0: Math.PI, th1: Math.PI * 1.5, nSign: -1,
  });

  // S5 — the flat run, to the valley line of the serrated tear.
  segs.push({
    kind: 'line', len: FLAT_Z1 - TEAR_DEPTH - FLAT_Z0, z0: FLAT_Z0, y0: FLAT_Y, dz: 1, dy: 0,
  });

  return segs;
}

const SEGS = buildSegments();

/**
 * `s` at the start of each segment, chosen so that `s` = `z` on the flat run (segment 5).
 * S5 starts at z 2.100, so its own start-`s` is 2.100 and every earlier segment's is that
 * minus the lengths in between — which puts the whole hanging face at a negative `s`.
 */
const S0: number[] = (() => {
  const out = new Array<number>(SEGS.length);
  out[4] = FLAT_Z0;
  // Segment i starts one of ITS OWN lengths before segment i + 1 starts.
  for (let i = 3; i >= 0; i -= 1) out[i] = out[i + 1] - SEGS[i].len;
  return out;
})();

/** The path's parameter at the first visible point, inside the throat. */
export const S_START = S0[0];
/** The path's parameter where the hanging face begins (its top, y 9.100). */
export const S_HANG_TOP = S0[2];
/** The path's parameter where the hanging face ends (its bottom, y 1.220). */
export const S_HANG_BOTTOM = S0[3];
/** The path's parameter at the serrated tear's tips. */
export const S_TEAR = FLAT_Z1;

export interface PathPoint { pos: THREE.Vector3; normal: THREE.Vector3; tangent: THREE.Vector3 }

/**
 * The tape's centreline frame at arc length `s`, clamped to the path's ends.
 *
 * `tangent` is the direction of travel (out of the printer and down the road); `normal` is the
 * sheet's printable side — up on the flat run, +Z on the hanging face. `pos` is on the
 * centreline of the sheet's printable surface, i.e. the mesh's top face.
 */
export function tapePathAt(s: number): PathPoint {
  const last = SEGS.length - 1;
  let i = 0;
  while (i < last && s > S0[i + 1]) i += 1;
  const seg = SEGS[i];
  const u = Math.min(Math.max(s - S0[i], i === 0 ? -Infinity : 0), i === last ? Infinity : seg.len);

  if (seg.kind === 'line') {
    const tangent = new THREE.Vector3(0, seg.dy, seg.dz);
    // Right-hand frame: the sheet's printable normal is tangent rotated +90° about +X for the
    // flat run (tangent +Z -> normal +Y) and for the hanging run (tangent −Y -> normal +Z).
    const normal = new THREE.Vector3(0, seg.dz, -seg.dy);
    return {
      pos: new THREE.Vector3(0, seg.y0 + seg.dy * u, seg.z0 + seg.dz * u),
      normal,
      tangent,
    };
  }

  const dir = seg.th1 > seg.th0 ? 1 : -1;
  const th = seg.th0 + dir * (u / seg.r);
  const cz = Math.cos(th);
  const sy = Math.sin(th);
  // The printable side is the radial the curl's own curvature puts the print on — see `nSign`.
  const normal = new THREE.Vector3(0, seg.nSign * sy, seg.nSign * cz);
  const tangent = new THREE.Vector3(0, dir * cz, -dir * sy);
  return {
    pos: new THREE.Vector3(0, seg.cy + seg.r * sy, seg.cz + seg.r * cz),
    normal,
    tangent,
  };
}

/** The `s` stations the strip mesh is built on, at §1.3's two densities. */
export function stations(): number[] {
  const out: number[] = [];
  SEGS.forEach((seg, i) => {
    const step = i === 4 ? SEG_FLAT : SEG_CURL;
    const n = Math.max(Math.ceil(seg.len / step), 1);
    for (let k = 0; k < n; k += 1) out.push(S0[i] + (seg.len * k) / n);
  });
  out.push(S0[SEGS.length - 1] + SEGS[SEGS.length - 1].len);
  return out;
}

function anchorAt(name: string, x: number, y: number, z: number): THREE.Object3D {
  const o = new THREE.Object3D();
  o.name = `tape.${name}`;
  o.position.set(x, y, z);
  return o;
}

// ---------------------------------------------------------------------------
// createTape
// ---------------------------------------------------------------------------

export interface TapeKit extends TapeProp {
  pathAt(s: number): PathPoint;
  /** The `s` of the hanging face's top and bottom, for `printBlocks`' header placement. */
  readonly hangSpan: readonly [number, number];
  readonly triangles: number;
}

export const createTape: CreateTape = (m: Mats) => createTapeKit(m);

export function createTapeKit(m: Mats): TapeKit {
  const root = new THREE.Object3D();
  root.name = 'tape';

  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  const push = (p: THREE.Vector3, n: THREE.Vector3, u: number, v: number): number => {
    const i = pos.length / 3;
    pos.push(p.x, p.y, p.z);
    nor.push(n.x, n.y, n.z);
    uv.push(u, v);
    return i;
  };
  /**
   * Emit a triangle in whichever order agrees with the normal its own vertices carry.
   *
   * Not a convenience. Shipped with a hand-written order, EVERY face of this strip came out
   * wound inside out: three culls `FrontSide` by winding but shades by the vertex normal, so
   * the printable face was culled and the camera saw the 0.02 m back face THROUGH it, with a
   * normal pointing at the sun. The visible result at K0 was a hanging tape at L* 41.95 — the
   * §1.8 `tape` SHADE — where §4's hero calls for `tape.glow` #FDFBF4 at L* 98.6, an 11.82:1
   * read against the printer that was instead measuring 5.0:1. `uGlow` was 1 the whole time
   * and the glow line is gated on `back`, which is 0 on the face we were actually seeing.
   *
   * Deriving the order from the data makes that class of bug unreachable: a later edit to the
   * ring order, to the tear, or to `nSign` cannot silently invert a face again.
   */
  const emitInto = (into: number[], a: number, b: number, c: number) => {
    const P = (i: number) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    const wind = new THREE.Vector3().subVectors(P(b), P(a)).cross(new THREE.Vector3().subVectors(P(c), P(a)));
    const want = new THREE.Vector3(nor[a * 3], nor[a * 3 + 1], nor[a * 3 + 2]);
    if (wind.dot(want) < 0) into.push(a, c, b);
    else into.push(a, b, c);
  };
  const emit = (a: number, b: number, c: number) => emitInto(idx, a, b, c);
  const quad = (a: number, b: number, c: number, d: number) => { emit(a, b, c); emit(a, c, d); };
  /**
   * The PRINTABLE FACE ALONE, as an index list over the same vertices, for the outline.
   *
   * kitA3. The outline was `edgeLinesFor([mesh])` over the whole 0.02 m sheet, and the edge
   * rails meet both faces at 90°, so every edge carried TWO rules 2 cm apart — the printable
   * face's and the back face's — and the tear's sixteen teeth carried two zigzags. Wherever a
   * rail shows (the road at K1, the hanging face's right edge at K0) that read as a doubled
   * line. One sheet of paper takes one rule: the outline is now the printable face's own
   * boundary and creases, so the authored 48° rise → lip crease keeps its line and the back
   * face contributes none. The 0.02 m thickness still renders; it is the outline that is single.
   */
  const top: number[] = [];

  const ss = stations();
  const total = ss[ss.length - 1] - ss[0];

  // Four rails per station: top-left, top-right, bottom-left, bottom-right, where "bottom" is
  // the back of the sheet, TAPE_T along −normal.
  /**
   * Eight vertices per station, not four: the two edge rails get their OWN ±X normals rather
   * than borrowing the sheet's. A rail that borrows the sheet normal is a 0.02 m sliver lit as
   * if it faced the way the sheet does, and — worse — `emit` cannot orient it, because the
   * winding normal it would be compared against is perpendicular to the borrowed one.
   */
  interface Ring {
    tl: number; tr: number; bl: number; br: number;
    xrT: number; xrB: number; xlT: number; xlB: number;
  }
  const PX = new THREE.Vector3(1, 0, 0);
  const NX = new THREE.Vector3(-1, 0, 0);
  const rings: Ring[] = ss.map((s) => {
    const f = tapePathAt(s);
    const n = f.normal.clone().normalize();
    const back = f.pos.clone().addScaledVector(n, -TAPE_T);
    const v = (s - ss[0]) / total;
    const nb = n.clone().negate();
    return {
      tl: push(new THREE.Vector3(-TAPE_HALF, f.pos.y, f.pos.z), n, 0, v),
      tr: push(new THREE.Vector3(TAPE_HALF, f.pos.y, f.pos.z), n, 1, v),
      bl: push(new THREE.Vector3(-TAPE_HALF, back.y, back.z), nb, 0, v),
      br: push(new THREE.Vector3(TAPE_HALF, back.y, back.z), nb, 1, v),
      xrT: push(new THREE.Vector3(TAPE_HALF, f.pos.y, f.pos.z), PX, 1, v),
      xrB: push(new THREE.Vector3(TAPE_HALF, back.y, back.z), PX, 1, v),
      xlT: push(new THREE.Vector3(-TAPE_HALF, f.pos.y, f.pos.z), NX, 0, v),
      xlB: push(new THREE.Vector3(-TAPE_HALF, back.y, back.z), NX, 0, v),
    };
  });

  for (let i = 0; i < rings.length - 1; i += 1) {
    const a = rings[i];
    const b = rings[i + 1];
    quad(a.tl, a.tr, b.tr, b.tl);            // printable face
    // The outline's copy of the printable face. The last segment is left to the tear block,
    // which splits its far edge at the valleys (below).
    if (i < rings.length - 2) { emitInto(top, a.tl, a.tr, b.tr); emitInto(top, a.tl, b.tr, b.tl); }
    quad(a.br, a.bl, b.bl, b.br);            // back face
    quad(a.xrT, a.xrB, b.xrB, b.xrT);        // +X edge rail
    quad(a.xlB, a.xlT, b.xlT, b.xlB);        // −X edge rail
  }

  // ---- §1.3's serrated tear: 16 teeth, depth 0.35, at z 84 ------------------------------
  // Valleys on the flat run's last ring at z 83.65, tips at z 84.000.
  {
    const vz = FLAT_Z1 - TEAR_DEPTH;
    const pitch = TAPE_W / TEAR_TEETH;
    const up = new THREE.Vector3(0, 1, 0);
    const down = new THREE.Vector3(0, -1, 0);
    const valley: number[] = [];
    for (let t = 0; t < TEAR_TEETH; t += 1) {
      const xl = -TAPE_HALF + pitch * t;
      const xr = xl + pitch;
      const xc = (xl + xr) / 2;
      const tTL = push(new THREE.Vector3(xl, FLAT_Y, vz), up, 0, 1);
      const tTR = push(new THREE.Vector3(xr, FLAT_Y, vz), up, 1, 1);
      const tTC = push(new THREE.Vector3(xc, FLAT_Y, FLAT_Z1), up, 0.5, 1);
      emit(tTL, tTR, tTC);
      emitInto(top, tTL, tTR, tTC);
      valley.push(tTL);
      if (t === TEAR_TEETH - 1) valley.push(tTR);
      const yb = FLAT_Y - TAPE_T;
      const bTL = push(new THREE.Vector3(xl, yb, vz), down, 0, 1);
      const bTR = push(new THREE.Vector3(xr, yb, vz), down, 1, 1);
      const bTC = push(new THREE.Vector3(xc, yb, FLAT_Z1), down, 0.5, 1);
      emit(bTR, bTL, bTC);
      // The two slanted cut edges, so the tear has thickness in silhouette.
      const el = new THREE.Vector3(-(FLAT_Z1 - vz), 0, -(xc - xl)).normalize();
      const er = new THREE.Vector3(FLAT_Z1 - vz, 0, -(xr - xc)).normalize();
      const l0 = push(new THREE.Vector3(xl, FLAT_Y, vz), el, 0, 1);
      const l1 = push(new THREE.Vector3(xc, FLAT_Y, FLAT_Z1), el, 1, 1);
      const l2 = push(new THREE.Vector3(xc, yb, FLAT_Z1), el, 1, 0);
      const l3 = push(new THREE.Vector3(xl, yb, vz), el, 0, 0);
      quad(l0, l1, l2, l3);
      const r0 = push(new THREE.Vector3(xc, FLAT_Y, FLAT_Z1), er, 0, 1);
      const r1 = push(new THREE.Vector3(xr, FLAT_Y, vz), er, 1, 1);
      const r2 = push(new THREE.Vector3(xr, yb, vz), er, 1, 0);
      const r3 = push(new THREE.Vector3(xc, yb, FLAT_Z1), er, 0, 0);
      quad(r0, r1, r2, r3);
    }
    // The outline's last segment: a fan from the second-to-last ring to the 17 valley points,
    // so its far edge is split exactly where the teeth's bases are and pairs with them edge
    // for edge. Left whole, the ring's one 8 m edge pairs with none of the sixteen bases and
    // EdgesGeometry draws a straight rule across the tape at the valleys, under the zigzag.
    const a = rings[rings.length - 2];
    for (let k = 0; k < valley.length - 1; k += 1) emitInto(top, a.tl, valley[k], valley[k + 1]);
    emitInto(top, a.tl, valley[valley.length - 1], a.tr);
  }

  const geo = new THREE.BufferGeometry();
  geo.name = 'tape.strip';
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();

  /**
   * ONE material and therefore ONE draw call, which is DESIGN §9.3's "tape 1".
   *
   * `glow: true` is safe for the whole sheet because the shader gates it on `back` — §1.8's
   * "backlit faces: N·L < 0 and the sun behind the sheet". The road's printable face has
   * N = +Y and the sun never drops below 10° of elevation (§1.6), so the flat run never
   * glows; the hanging face at z 0.900 faces +Z, away from the sun from the loader to T 34,
   * so it does, which is the one surface §1.3 says may take it. When the drift carries the
   * azimuth past −90° the sheet front-lights and the glow switches itself off, which is the
   * physics the uniform encodes.
   *
   * SAFE FOR THE SHEET, NOT FOR THE PRINT ON IT. The glow line is
   * `color = mix(color, uGlowColor, uGlow * back)`, a replacement, and it runs AFTER the
   * decal's ink has been mixed into `lit_lin` — so wherever `back` is 1 the hanging face's
   * header reads as flat #FDFBF4 and §1.4's "During the loader, by the open" is invisible.
   * That is the whole hero. See the long note beside `glow: id === 'header'` in
   * `printBlocks.ts`, the `?glow=0` knob in `_worlds/kitA.ts` that measures it, and the
   * one-line shader request filed against `mat`.
   */
  const mat = m.make({ lit: TAPE_LIT, bite: BITE.paper, grain: GRAIN.paper, glow: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'tape.mesh';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);

  const anchors = {
    mid: anchorAt('mid', 0, FLAT_Y, 43),
    end: anchorAt('end', 0, FLAT_Y, FLAT_Z1),
    endR: anchorAt('endR', TAPE_HALF, FLAT_Y, FLAT_Z1),
    tear: anchorAt('tear', 0, FLAT_Y, FLAT_Z1),
  };
  for (const a of Object.values(anchors)) root.add(a);

  const outlines = new THREE.Object3D();
  outlines.name = 'tape.outlines';
  root.add(outlines);
  root.updateWorldMatrix(false, true);
  {
    // The printable face alone (see `top`), as a CPU-only helper that is never added to the
    // scene: `edgeLinesFor` bakes it in its own frame, which is the tape root's, as `mesh`'s is.
    const topGeo = new THREE.BufferGeometry();
    topGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    topGeo.setIndex(top);
    outlines.add(edgeLinesFor([new THREE.Mesh(topGeo)], { widthPx: WIDTH.prop }));
    topGeo.dispose();
  }

  /**
   * The print front, in metres along the path. §1.4's authored tween is `cam`'s to drive
   * through `timeline/chapters.ts`.
   *
   * THIS PLAIN OBJECT IS A PLACEHOLDER, NOT THE SHARED UNIFORM. The tape module has no
   * opinion about §1.4, so it publishes somewhere for the property to point and nothing more;
   * it holds the §1.4 start value and it does NOT clamp. `createPrintBlocksKit` — which owns
   * §1.4 — then re-points `tape.uPrintFront` at its own clamping accessor with
   * `Object.defineProperty`, and from that moment `tape.uPrintFront === blocks.uPrintFront`
   * and one write through either moves all eleven blocks and takes the 24.5 m clamp. Until
   * `createPrintBlocks` has run, a write here reaches no decal, because no decal exists yet;
   * the tape's own mesh has no decal and never reads this.
   *
   * So the ORDER matters for a consumer: build the tape, build the blocks, then drive
   * `tape.uPrintFront.value`. A stale claim that this object is itself the shared uniform was
   * the 12-03 Wave 2 blocker — it sent `road` to write a dead cell.
   */
  const uPrintFront = { value: PRINT_FRONT_START };

  const prop: TapeKit = {
    root,
    anchors,
    outlines,
    uPrintFront,
    hangSpan: [S_HANG_TOP, S_HANG_BOTTOM],
    triangles: idx.length / 3,
    pathAt: tapePathAt,
    dispose() {
      geo.dispose();
      root.clear();
    },
  };
  return prop;
}

/** §1.4: `uPrintFront` is held at 6.0 m through the hero (T 0–2.4). */
export const PRINT_FRONT_START = 6.0;
/** §1.4: and CLAMPED at 24.5 m. The five blocks past it are driven by `setReveal`, never this. */
export const PRINT_FRONT_CLAMP = 24.5;
/** §1.4's authored tween: `clamp(6.0 + 2.721 · (T − 2.4), 6.0, 24.5)`, T in path-seconds. */
export function printFrontAt(T: number): number {
  return Math.min(Math.max(PRINT_FRONT_START + 2.721 * (T - 2.4), PRINT_FRONT_START), PRINT_FRONT_CLAMP);
}

/** The printer's own extents, re-exported so a consumer need not import two kit modules. */
export { HALF_W as PRINTER_HALF_W };
