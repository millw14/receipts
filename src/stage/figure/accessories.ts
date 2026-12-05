/**
 * src/stage/figure/accessories.ts — DESIGN §2.3's accessory table, plus §1.3's pen. Owner `fig`.
 *
 * Every item is RIGIDLY parented rather than skinned — the parent's own `matrixWorld` carries
 * it, which is exact and free, and none of them crosses a joint.
 *
 * HEAD-LOCAL Y IS CENTRE-RELATIVE (fig2 polish, the art pass's first BLOCKER). The head bone's
 * origin is the CHIN; §2.2 marks the ovoid centre at +0.11. §2.3's numbers — headphones at
 * y +0.004, nose at +0.010, fringe at +0.052 — read from the root land on the jaw, the chin and
 * mid-face, which is what shipped: cups on her jaw, a band round her neck, his visor worn as a
 * collar. `design/figures/{caller,auditor}.svg` ("HEAD-LOCAL ORIGIN") resolve it: the numbers
 * are measured from the centre. So every head accessory here is authored about the centre, and
 * `buildPaper` parents them to one `headCentre` Object3D at bone-local (0, 0.11, 0) instead of
 * to the bone. `HEAD_CENTRE_Y` is that 0.11.
 *
 * THE CALLER'S HAIR is ERRATA 20:25's SHELL on the head's own ring ladder — not §2.1's extruded
 * side profile, which (built exactly, in fig2) rendered as a drum lying on its side from every
 * view but dead front and dead side: "a robot with a can for a head". Every head ring from the
 * chin to the crown is offset 12 mm out (on the flats front and back; the crown ring is lifted
 * 12 mm too) and the shell is widened 8 % across X, so the bob is fuller at the cheeks than it
 * is deep. Behind the ear plane (z 0, the hex's ±X vertices) it runs down to chin level and is
 * cut straight there — the hem; in front it stops at the fringe line, a ring of its own at
 * centre +0.052 — so the face shows below the fringe. The three cuts (hem, fringe, and the two
 * vertical cuts in the ear plane between them) are closed back to the head surface by rim
 * strips, so the bob reads as card with thickness, never as a hollow can. Same section as the
 * head (`HEAD_SIDES`), and the crown closes with the head's own raised fan.
 *
 * THE AUDITOR'S HAIR is auditor.svg's "HAIR — crop (derived)": a side profile extruded along X
 * with chamfered side faces, one piece (the crop's own lower edge runs from the temple back to
 * the nape; ERRATA 20:25 re-ruled only the Caller's bob, and his crop sits inside the visor).
 * Extruded 0.162 along X, NOT the sheet's 0.195 — measured, not chosen: the crop sits inside
 * the visor ring, whose outer wall is r 0.104, and a 0.195 slab's back corners at the ring's
 * height (|z| 0.069) reach r 0.111 even after the chamfer, so four dark tabs stuck out through
 * the eyeshade. At 0.162 the worst corner is r 0.1026, inside the wall. The cost is the head's
 * widest ring (x 0.0855 at y ≈ 0) showing 4 mm past the hair at the temple, where it reads as
 * an ear.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CALLER_RINGS, HEAD_Z_SCALE, RING_T, SEGMENT, headRadiusAt, type Slot } from './cast';
import { DEG, PEN_TIP_LOCAL, type Rig } from './rig';
import { CAP_APEX, HEAD_SIDES } from './skin';

/** §2.2: "head 0.24 (centre +0.11)". Every head accessory below is authored about it. */
export const HEAD_CENTRE_Y = 0.11;

/** §2.3: "fringe edge at head-local y +0.052" — centre-relative. ERRATA 20:25's fringe cut. */
export const FRINGE_Y = 0.052;
/** The 6 mm chamfer on the crop slab's side faces. */
export const HAIR_CHAMFER = 0.006;

/**
 * ERRATA 20:25's shell: 12 mm off the head, 8 % wider across X, hem at chin level (centre
 * −0.110), cut at the ear plane (z 0). `inset` is how far inside the head surface the rim
 * strips end, so no sliver of background shows where card meets skin.
 */
export const SHELL = { offset: 0.012, widenX: 1.08, hemY: -0.110, earZ: 0, inset: 0.002 } as const;

/** The Caller's head segment (§2.2: 0.24) — the shell is authored on her ladder. */
const HEAD_LEN = SEGMENT.head.len;
const HEAD_RINGS = CALLER_RINGS.head;

/** Centre-relative y of a head ring at fraction `t` of the head bone. */
export const headRingY = (t: number): number => t * HEAD_LEN - HEAD_CENTRE_Y;

/** The fringe line's fraction of the head bone: (0.11 + 0.052) / 0.24 = 0.675. */
export const FRINGE_T = (HEAD_CENTRE_Y + FRINGE_Y) / HEAD_LEN;

/**
 * The head SURFACE's ring radius (circumradius, before the Z squash) at centre-relative `y`:
 * piecewise-linear between the 7 head rings, because the faces between rings are planar.
 */
export function headSurfaceR(y: number): number {
  const ts = RING_T[7];
  const ys = ts.map(headRingY);
  if (y <= ys[0]) return headRadiusAt(HEAD_RINGS, 0);
  for (let i = 0; i + 1 < ts.length; i += 1) {
    if (y <= ys[i + 1]) {
      const k = (y - ys[i]) / (ys[i + 1] - ys[i]);
      return headRadiusAt(HEAD_RINGS, ts[i]) + k * (headRadiusAt(HEAD_RINGS, ts[i + 1]) - headRadiusAt(HEAD_RINGS, ts[i]));
    }
  }
  return headRadiusAt(HEAD_RINGS, 1);
}

export interface ShellRing {
  t: number;
  /** Centre-relative y. */
  y: number;
  /** The head's own ring radius here. */
  r: number;
  /** The shell's half-width along X (its ±X vertex) and its radius along Z before cos(π/n). */
  rx: number;
  rz: number;
}

/**
 * The shell's rings, chin to crown: the 7 head rings plus one at the fringe line. The crown
 * ring is lifted by the offset so the shell clears the head's own crown fan.
 */
export function shellRings(sides = HEAD_SIDES): ShellRing[] {
  const ts = [...RING_T[7].filter((t) => t < FRINGE_T), FRINGE_T, ...RING_T[7].filter((t) => t > FRINGE_T)];
  return ts.map((t) => {
    const y0 = headRingY(t);
    const r = headSurfaceR(y0);
    return {
      t,
      y: y0 + (t === 1 ? SHELL.offset : 0),
      r,
      rx: SHELL.widenX * (r + SHELL.offset),
      // On the flats (front and back) the offset is exactly `SHELL.offset`.
      rz: HEAD_Z_SCALE * r + SHELL.offset / Math.cos(Math.PI / sides),
    };
  });
}

/**
 * fig7: a shell ring at any centre-relative `y` between the ladder's own rings — ON the shell's
 * faceted surface, because `headSurfaceR` (and so `rx` and `rz`) is linear in y between the head
 * rings. `t` is the head bone's fraction there. Not for the crown ring (it is lifted).
 */
export function shellRingAt(y: number, sides = HEAD_SIDES): ShellRing {
  const r = headSurfaceR(y);
  return {
    t: (y + HEAD_CENTRE_Y) / HEAD_LEN,
    y,
    r,
    rx: SHELL.widenX * (r + SHELL.offset),
    rz: HEAD_Z_SCALE * r + SHELL.offset / Math.cos(Math.PI / sides),
  };
}

/** Vertex `k` of a shell ring (k 0 at +X, rising through +Z — the front — like the head). */
export function shellPoint(ring: ShellRing, k: number, sides = HEAD_SIDES, proud = 0): THREE.Vector3 {
  const a = (k / sides) * Math.PI * 2;
  return new THREE.Vector3(Math.cos(a) * (ring.rx + proud), ring.y, Math.sin(a) * (ring.rz + proud));
}

/** A point on the head SURFACE at centre-relative y, bearing k, `SHELL.inset` inside it. */
function headInner(y: number, k: number, sides: number): THREE.Vector3 {
  const a = (k / sides) * Math.PI * 2;
  const r = headSurfaceR(y) - SHELL.inset;
  return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r * HEAD_Z_SCALE);
}

/** The shell's crown apex: the head's own raised fan (`CAP_APEX.end` of the crown radius). */
export function shellApex(sides = HEAD_SIDES): THREE.Vector3 {
  const rings = shellRings(sides);
  const c = rings[rings.length - 1];
  return new THREE.Vector3(0, c.y + CAP_APEX.end * c.rx, 0);
}

/** The shell's ridge half-width (its ±X vertex) at centre-relative y — where cups and band sit. */
export function shellRidgeX(y: number, sides = HEAD_SIDES): number {
  const rings = shellRings(sides);
  if (y <= rings[0].y) return rings[0].rx;
  for (let i = 0; i + 1 < rings.length; i += 1) {
    if (y <= rings[i + 1].y) {
      const k = (y - rings[i].y) / (rings[i + 1].y - rings[i].y);
      return rings[i].rx + k * (rings[i + 1].rx - rings[i].rx);
    }
  }
  return rings[rings.length - 1].rx;
}

/** auditor.svg "HAIR — crop (derived)", side profile, (z, y) about the centre. 14 points. */
export const CROP_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.066, 0.064], [0.060, 0.102], [0.038, 0.130], [0.002, 0.138],
  [-0.036, 0.130], [-0.062, 0.106], [-0.076, 0.066], [-0.080, 0.012],
  [-0.076, -0.018], [-0.040, -0.022], [-0.004, -0.016], [0.032, 0.006],
  [0.054, 0.034], [0.063, 0.050],
];
/** The crop's X extrusion — see the header for why it is not the sheet's 0.195. */
export const CROP_THICK = 0.162;

/** §2.3's headphone row: cylinders r 0.050 × 0.030 at head-local y +0.004 (ear height). */
export const CUP = { r: 0.050, h: 0.030, y: 0.004 } as const;
/** How far a cup's inner face sinks into the shell's ridge, so no hairline shows between. */
export const CUP_SINK = 0.002;
/** ERRATA 20:25: "the headphone cups sit at ear height on the shell's surface". Centre |x|. */
export const cupCentreX = (): number => shellRidgeX(CUP.y) - CUP_SINK + CUP.h / 2;
/**
 * §2.3's band, r 0.012; ERRATA 20:25: it "runs over the crown at the shell's radius + 1 mm".
 *
 * fig5 (ERRATA 12-04 03:42, "zero band px outside the union of the hair and cup silhouettes at
 * K1 T 9.5"): `tube` is the band's HALF-WIDTH along the head's Z and `proud` is where its CREST
 * runs, 1 mm over the shell's ridge; `rise` is the radial half-height of its section. Until fig5
 * the section was a round r 0.012 tube CENTRED on the + 1 mm path, so its crest stood 13 mm off
 * the hair — at K1 a black horn past the far crown: 236 band px outside the union of the hair
 * and cup silhouettes, measured at dpr 2 on the `?ids=1` mask against the same mask rendered
 * with `&hide=band`. Now it is a strap LAID ON the shell: crest at + 1 mm, the rest of the
 * section below it and mostly inside the hair. `rise` was scanned: 0.004 leaves 22 px outside,
 * 0.0086 leaves 7 (a 5 × 8 px sliver where the + 1 mm crest crosses the far crown's own
 * silhouette — the ruled 1 mm itself; only `proud` 0 removes it, and that buries the band).
 */
export const BAND = { tube: 0.012, proud: 0.001, rise: 0.0086 } as const;

/**
 * fig5 polish — the LOCK over the band (ERRATA 12-04 03:42's "ZERO band px outside the union of
 * the hair and cup silhouettes at K1 T 9.5", with 20:25's "shell's radius + 1 mm" still in force
 * along the band, so the fix is the hair's and not the band's).
 *
 * A strap 1 mm proud of a convex shell IS the outline wherever it runs over the horizon. At K1
 * that is the crown's far shoulder: the band's mitre at the shell's top ring on her left (+X),
 * where K1 looks across the crown fan at 16° and the band's fold — its hex section turns about
 * the corner's own normal while the shell's octagon falls away horizontally, so the strap's +Z
 * edge stands 2.1 mm off the bob there — showed past the hair: 7 device px at x 962–966,
 * y 642–649 of the 2880 × 1800 mask. In the head's frame the unbacked part of the band is the
 * fold itself, from 2.2 mm down the side to 1.4 mm up the crown, z 1.3–10.4 mm, and 0.8 mm of
 * the crest 8–11 mm up the crown run (a camera-line ray test at T 9.0 / 9.5 / 11.8: of 345,384
 * samples of the band, 496 at T 9.5 had no hair or cup anywhere on the line).
 *
 * So one lock of the bob laps over the band at that fold: a closed sleeve of hair on the band's
 * own surface, `over` above its top faces and `wide` outside its walls, from `down` along the
 * side run to `up` along the crown run, rooted `root` under the strap's edge inside the shell;
 * and its tail, a blade `over` above the crest and `tail` wide at its root, up the crown run to
 * the apex. With both: 0 of the 345,384 at all three T, and 0 band px outside on the masks
 * (512 band px at K1 T 9.5; the sleeve alone leaves 9 samples on the crest).
 * fig5 put it on her LEFT shoulder only (the right one faces K1, where it feared a hair stripe
 * across the strap). fig6, ERRATA 12-04 18:10 ("mirrors the crown hair lock"): the right shoulder
 * carries the same lock mirrored x → −x, so the bob is symmetric; rendered at K1 T 9.0 / 9.5 / 11.8.
 * The shell's rings, its apex and the band are untouched (`bandMesh` is vertex-for-vertex what it
 * was): 20:25's numbers are measured against `shellRings`.
 */
export const LOCK = { over: 0.0005, wide: 0.0006, up: 0.0022, down: 0.0032, root: 0.004, tail: 0.003 } as const;

/**
 * fig7, ERRATA 12-04 22:20 — "a hair silhouette break at the hood edge". The bob's hem ran dead
 * level round the jaw and met the window in a square corner each side, so the hood's lower edge
 * read as a helmet's rim. The NEAR window corner (her right, −x, the side K1 and M1 look across)
 * now ends in a TIP: a blade of the curtain's own card that hangs `drop` below the hem at the
 * corner, `fwd` forward and `in` toward the chin, closing to a point over the curtain's last hem
 * edge (corner → the next curtain vertex back). Its top is the hem rim itself, so the tip is
 * watertight with the bob and adds four triangles.
 *
 * fig7 polish: the far corner's tip is gone. From K1 it hung on the chin line and read as a dark
 * beard notch at T 9.0 (verifier note); the near one reads as the bob's pointed end.
 */
export const TIP = { drop: 0.024, fwd: 0.006, in: 0.004 } as const;

/**
 * §2.3's visor row, plus auditor.svg's derived vertical placement (§2.3 gives none): the ring's
 * bottom at centre +0.085, just above `head.eyes`, its top at +0.129, flush with the crown.
 */
export const VISOR = {
  inner: 0.082, outer: 0.104, height: 0.044, brim: 0.100, tiltDeg: 15,
  bottomY: 0.085, topY: 0.129, thick: 0.004,
} as const;
/** The brim's width at bearing `a` (0 = the figure's left, π/2 = straight ahead, π = right):
 *  the full 0.100 forward, tapering to 12 mm at the temples — an eyeshade's crescent, not a
 *  hat brim round the ears. */
export const brimWidth = (a: number): number => VISOR.brim * (0.12 + 0.88 * Math.sin(a));

/**
 * ERRATA 23:35: the brim's underside and its leading edge (the 4 mm front rim) carry the world
 * ink `#3E2F8F` printed over the visor's `#E6E1EC` card at this coverage, so the brim reads
 * against the dawn sky instead of melting into it. Coverage mixes REFLECTANCE (linear light,
 * Murray–Davies), not sRGB bytes: 0.75 gives a lit colour of L* 55.0 (`visorInkLit`), 5 L*
 * under the ruled 60, the margin the grain's ± spread needs; the law's own shade of that ink
 * (bite 0.55) is darker still, so the underside is ≤ 60 lit or not. The minimum that meets 60
 * exactly is 0.678. The top of the brim, the band and the two brim ends stay bare card.
 */
export const VISOR_INK_DENSITY = 0.75;

/** The brim-underside ink as a lit hex: `mix(visor, WORLD_INK, VISOR_INK_DENSITY)` in linear. */
export function visorInkLit(visor: THREE.ColorRepresentation, ink: readonly [number, number, number]): string {
  const c = new THREE.Color(visor);
  c.lerp(new THREE.Color().setRGB(ink[0], ink[1], ink[2], THREE.LinearSRGBColorSpace), VISOR_INK_DENSITY);
  return `#${c.getHexString(THREE.SRGBColorSpace)}`;
}

/** §2.3's nose wedge: 0.052 long, base 0.030 × 0.022, at head-local (0, +0.010, +0.038). */
export const NOSE = { len: 0.052, w: 0.030, h: 0.022, at: [0, 0.010, 0.038] as const } as const;

/** §2.3: sleeve garters, tube r 0.006, at upperArm 78 %. */
export const GARTER = { tube: 0.006, at: 0.78 } as const;

/** §2.3: pencil, hex prism, length 0.14, across-flats 0.009. */
export const PENCIL = { len: 0.14, acrossFlats: 0.009 } as const;

/**
 * §1.3's P0 pen: "r 0.0045 × 0.14, in her right hand (socket handR.pen), violet barrel,
 * highlighter clip". The tip is the socket's origin (`rig.ts` `PEN_TIP_LOCAL`) — the point
 * `ik.ts` solves onto the pad — and the barrel runs back from it along `PEN_AXIS`. The last
 * 12 mm is a ballpoint cone. The clip is 0.030 × 0.006, 0.02 m from the back end, on the ridge
 * that faces K1 (see `penClipMesh`).
 */
export const PEN = { r: 0.0045, len: 0.14, cone: 0.012, clipLen: 0.030, clipW: 0.006, clipFromBack: 0.02 } as const;
/**
 * `PEN_EXIT`: the hand-local point where the barrel leaves the mitten. `PEN_AXIS`: the unit
 * vector, hand-local, from the barrel's back end toward the tip — the line through both.
 *
 * ERRATA 12-04 03:36: "the barrel exits between thumb and index edge at ~45° to the pad", graded
 * as "barrel px leave the mitten silhouette in its distal third, no barrel px inside the cuff
 * band". The exit is on the thumb-side skin of the curled mitten (`skin.ts` `MITTEN_CURL`), 76 %
 * of the way down its 0.161 m (−Y), so 89 mm of the pen is grip and nib and 51 mm stands out of
 * the fist; the back end is at hand-local y −0.130 (−0.163 since polish 2, below), the far end of the hand from the cuff.
 * Measured on the rolled wrist (`rig.ts` `WRIST_ROLL_DEG`): 44.1° / 47.6° / 46.7° off the pad at
 * T 9.0 / 9.5 / 11.8, penBack y 0.859 / 0.860 / 0.859, and on the `?ids=1` mask at K1 T 9.5 the
 * pen's px leave the mitten at 0.71–0.78 of its length with 0 px on or touching the forearm.
 *
 * What it replaced. fig4 leaned a pen whose tip stood 0.13 m off a flat palm back into the heel
 * of the fist (back end at hand-local (0.014, +0.059, 0.015), 61.4° off the pad): at K1 that read
 * as a stylus through the wrist — 30 of its px touched the forearm on the same mask.
 *
 * fig5 polish 2: the exit was (−0.030, −0.123, 0.017) until the writing wrist's roll came down to
 * 81° (`rig.ts` `WRIST_ROLL_DEG`) for the elbow floor; on that wrist the same barrel stood 46.1° /
 * 49.5° / 49.0° at T 9.0 / 9.5 / 11.8, and 49.9° on average over the 137 pen-down samples of the
 * write (T 7.4–12.02 every 0.02 s, tip within 0.5 mm of the pad; min 48.5, max 51.2). The barrel
 * is now turned about the TIP — the tip, the IK and the hand are untouched — down to 45.5° at
 * T 9.5 and 20° round world up toward the fingertips: pen-down mean 45.4° (min 44.6, max 46.3),
 * 43.5° / 45.5° / 45.9° at the three frames, 63.0° at the hold after her turn (was 66.8°).
 * Straight down alone (heading kept) cost the stub 2 px at K1 (16.0 / 16.5 / 16.5 css px of
 * unoccluded barrel at 1440 × 900, against 18.1 / 18.7 / 18.6); with the 20° the stub shows 18.7 /
 * 19.5 / 19.3. The exit moves 21.8 mm along the thumb side toward the curled fingers, at the same
 * 89.2 mm from the tip (so the same 51 mm stands out of the fist), and on the `?ids=1` mask at K1
 * T 9.5 the pen's px leave the mitten at 0.84–0.89 of its length, 0 px on or touching the forearm.
 */
export const PEN_EXIT = [-0.0319, -0.1436, 0.0238] as const;
export const PEN_AXIS = new THREE.Vector3(
  PEN_TIP_LOCAL[0] - PEN_EXIT[0], PEN_TIP_LOCAL[1] - PEN_EXIT[1], PEN_TIP_LOCAL[2] - PEN_EXIT[2],
).normalize();

export interface Accessory {
  mesh: THREE.Mesh;
  slot: Slot;
  bone: THREE.Object3D;
}

/** A closed (z, y) profile as a THREE.Shape in shape-space (x = z, y = y). */
const profileShape = (pts: ReadonlyArray<readonly [number, number]>): THREE.Shape => {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i += 1) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  return s;
};

/**
 * Extrude a side profile along X between `x0` and `x1`. Shape space is (z, y); ExtrudeGeometry
 * extrudes along shape +Z, and a −90° turn about Y sends shape-x to world +Z and the extrusion
 * to world −X. With `chamfer`, the two side faces are inset by it and joined to the walls by a
 * 45° chamfer, so the walls stay exactly on the authored profile.
 */
function sideExtrude(
  pts: ReadonlyArray<readonly [number, number]>, x0: number, x1: number, chamfer: number,
): THREE.BufferGeometry {
  const width = x1 - x0;
  const depth = width - 2 * chamfer;
  const g = new THREE.ExtrudeGeometry(profileShape(pts), chamfer > 0 ? {
    depth, bevelEnabled: true, bevelThickness: chamfer, bevelSize: chamfer, bevelOffset: -chamfer,
    bevelSegments: 1, curveSegments: 1,
  } : { depth, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, -depth / 2);
  g.rotateY(-Math.PI / 2);
  g.translate((x0 + x1) / 2, 0, 0);
  g.deleteAttribute('uv');
  return g;
}

/** Push a triangle with its winding turned so its normal faces `ref`. */
function triOut(pos: number[], idx: number[], p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, ref: THREE.Vector3) {
  const n = p1.clone().sub(p0).cross(p2.clone().sub(p0));
  if (n.lengthSq() < 1e-16) return;
  const base = pos.length / 3;
  const pts = n.dot(ref) >= 0 ? [p0, p1, p2] : [p0, p2, p1];
  for (const p of pts) pos.push(p.x, p.y, p.z);
  idx.push(base, base + 1, base + 2);
}

/**
 * ERRATA 23:32: "the face window is bounded by the fringe line (+0.052) across the top, and by two
 * straight vertical cuts at |x| = 0.62 × the local head rx down to the hem at chin level". The
 * window's half-width at centre-relative `y` — 0.62 × the head surface's ±X half-width there
 * (`headSurfaceR`, the circumradius the hex's ±X vertex sits on). Read per ring: the cuts run
 * straight between rings, 0.0485 m at the fringe, 0.0536 at the widest ring, 0.0375 at the chin.
 */
export const BOB_WINDOW_K = 0.62;
export const bobWindowX = (y: number): number => BOB_WINDOW_K * headSurfaceR(y);

/**
 * fig7, ERRATA 12-04 22:20 — "a profile nose/brow notch and an ear cue cut into the existing face
 * plane's silhouette … no new face planes". The face plane is the head skin the window shows; its
 * outline is the window's two side cuts. So the features are cut INTO those two cuts, and nothing
 * is added to the face: each row moves the cut on one side outward (+) or inward (−) of 23:32's
 * `bobWindowX`, at one centre-relative `y`, metres along X.
 *
 * `far` is the cut on her LEFT (+x): from both human holds' cameras (K1 and M1 stand 34–41° to her
 * right) it is the face plane's far edge, the one a face in three-quarter view shows its profile
 * on — brow, the notch at the root of the nose, the nose, the mouth, the chin. A far cut moved
 * OUTWARD past the head's k1 vertex (x = 0.707 r) turns away from those cameras and projects
 * inward, so it reads as nothing: the far side is instead pulled in all the way down, and the
 * brow, nose and chin are the rows left near 23:32's line (the nose at the k1 limit).
 * `near` is her RIGHT (−x), the edge those cameras see across: the ear cue, a tab of skin where
 * the bob is tucked behind the ear, level with the cup's lower half. The near side is 23:32's
 * line at the fringe and from the bridge down; the rims and score lines follow every row.
 *
 * fig7 polish (verifier MF2): graded on the B1 part mask (/dev/figure K1 T 10.8, 1440 × 900 dpr 2),
 * not in cut space. K1 compresses a far cut to ~0.48 device px per mm and the face plane's own far
 * edge already runs inward ~0.56 px a row going down, and a cut pulled in drops ~0.18 rows per mm
 * on screen. So each feature is a pair of rows a few mm apart: the brow (0.012) sits 2 mm over the
 * notch (0.010, 34 mm further in) for a step, not a slant; the bridge row (−0.004, 43 mm in from
 * the nose) lands ~9 rows over the nose and the under-nose row (−0.034) ~11 under it, so the nose
 * stands out of the edge on both sides. The lip row is gone: it never cleared the inward run (0 px
 * on the mask) and only added jogs — the "torn hole" read. The ear tab moved up from the jaw (rows
 * −0.004…−0.036) to 0.020…0.010, beside the cup rather than under it.
 */
export const WINDOW_PROFILE: ReadonlyArray<{ y: number; far: number; near: number }> = [
  { y: FRINGE_Y, far: -0.010, near: 0 },
  { y: 0.020, far: -0.006, near: 0.024 },       // the ear tab, beside the cup
  { y: 0.012, far: 0.006, near: 0.022 },        // brow
  { y: 0.010, far: -0.028, near: 0.020 },       // the notch at the root of the nose
  { y: -0.004, far: -0.036, near: 0 },          // the bridge
  { y: -0.030, far: 0.0067, near: 0 },          // nose, at the k1 limit (0.087 r = 6.78 mm here)
  { y: -0.034, far: -0.034, near: 0 },          // under the nose
  { y: -0.062, far: -0.030, near: 0 },          // mouth
  { y: -0.084, far: 0.004, near: 0 },           // chin
  { y: SHELL.hemY, far: -0.030, near: 0 },
];

/** `WINDOW_PROFILE` at `y`, linear between its rows, 0 outside them. */
function windowProfileAt(y: number): { far: number; near: number } {
  const rows = WINDOW_PROFILE;
  for (let i = 0; i + 1 < rows.length; i += 1) {
    const hi = rows[i]; const lo = rows[i + 1];
    if (y <= hi.y + 1e-12 && y >= lo.y - 1e-12) {
      const k = hi.y === lo.y ? 0 : (y - lo.y) / (hi.y - lo.y);
      return { far: lo.far + k * (hi.far - lo.far), near: lo.near + k * (hi.near - lo.near) };
    }
  }
  return { far: 0, near: 0 };
}

/** The window's two side cuts at `y`: `plus` on her left (+x), `minus` (a magnitude) on her right. */
export function bobWindowXs(y: number): { plus: number; minus: number } {
  const c = bobWindowX(y);
  const p = windowProfileAt(y);
  return { plus: c + p.far, minus: c + p.near };
}

/**
 * The shell rings the window is cut on, hem to fringe: the ladder's own (`shellRings`) plus one at
 * every `WINDOW_PROFILE` row, so each side cut runs straight between two rows. `shellRings` itself
 * — and every band, cup and lock measured on it — is untouched.
 */
export function windowRings(sides = HEAD_SIDES): ShellRing[] {
  const ladder = shellRings(sides);
  const fi = ladder.findIndex((r) => r.t === FRINGE_T);
  const out = ladder.slice(0, fi + 1);
  for (const row of WINDOW_PROFILE) {
    if (!out.some((r) => Math.abs(r.y - row.y) < 1e-9)) out.push(shellRingAt(row.y, sides));
  }
  return out.sort((a, b) => a.y - b.y);
}

/** Where the front half (z > 0) of a polygon at one y crosses x = `x`. */
function frontCrossing(vert: (k: number) => THREE.Vector3, sides: number, x: number): THREE.Vector3 {
  for (let k = 0; k < sides / 2; k += 1) {
    const a = vert(k); const b = vert(k + 1);
    if ((a.x - x) * (b.x - x) <= 0 && a.x !== b.x) return a.clone().lerp(b, (a.x - x) / (a.x - b.x));
  }
  throw new Error(`bob: no front crossing at x ${x}`);
}

export interface BobCut {
  /** The shell's cut ring, from the +x window edge round the back to the −x window edge. */
  shell: THREE.Vector3[];
  /** The head-surface point (2 mm in) each shell point closes onto, for the hem rim. */
  head: THREE.Vector3[];
  /** The window across the front, +x edge to −x edge: shell, and the head points under it. */
  winShell: THREE.Vector3[];
  winHead: THREE.Vector3[];
}

/**
 * A shell ring cut by the face window: a FIXED-TOPOLOGY polyline (the same point count on every
 * ring, so consecutive rings band quad for quad): C+, the front vertices on the +x side (clamped to
 * C+ when they fall inside the window), v0, the back, v(n/2), the front vertices on the −x side
 * (clamped to C−), C−. A clamped pair is a zero-area quad, which `triOut` drops.
 */
export function bobCut(
  ring: ShellRing, sides = HEAD_SIDES, proud = 0,
  xs: { plus: number; minus: number } = bobWindowXs(ring.y),
): BobCut {
  const half = sides / 2;
  // fig7: the two sides are cut apart (`bobWindowXs`): `c` on +x, `cn` on −x. `xs` lets a test
  // cut the same ring on another line (23:32's straight one) as a control.
  const { plus: c, minus: cn } = xs;
  const S = (k: number) => shellPoint(ring, k, sides, proud);
  const H = (k: number) => headInner(ring.y, k, sides);
  const cp = frontCrossing(S, sides, c); const cm = frontCrossing(S, sides, -cn);
  const hp = frontCrossing(H, sides, c); const hm = frontCrossing(H, sides, -cn);
  const shell: THREE.Vector3[] = [cp]; const head: THREE.Vector3[] = [hp];
  // A curtain vertex closes onto ITS head vertex unless that one sits inside the window (the
  // head is narrower than the shell: at the chin H1 is at x 0.029 against the cut's 0.0375),
  // where it closes onto the cut's own head point instead, so no rim reaches into the window.
  for (let k = half - 1; k >= 1; k -= 1) {
    const v = S(k); const inCurtain = v.x > c;
    shell.push(inCurtain ? v : cp.clone()); head.push(inCurtain && H(k).x > c ? H(k) : hp.clone());
  }
  for (let k = sides; k >= half; k -= 1) { shell.push(S(k % sides)); head.push(H(k % sides)); }
  for (let k = half - 1; k >= 1; k -= 1) {
    const v = S(k); const inCurtain = v.x < -cn;
    shell.push(inCurtain ? v : cm.clone()); head.push(inCurtain && H(k).x < -cn ? H(k) : hm.clone());
  }
  shell.push(cm); head.push(hm);
  const winShell: THREE.Vector3[] = [cp]; const winHead: THREE.Vector3[] = [hp];
  for (let k = 1; k < half; k += 1) {
    const v = S(k);
    if (v.x < c && v.x > -cn) { winShell.push(v); winHead.push(H(k)); }
  }
  winShell.push(cm); winHead.push(hm);
  return { shell, head, winShell, winHead };
}

/**
 * The Caller's bob, ERRATA 23:32 over 20:25: the shell runs to the chin-level hem ALL ROUND, and
 * the face window — fringe across the top, two vertical cuts at ±`bobWindowX` — is the only
 * opening, so in front of the ear plane the shell continues as two side curtains. Rims close the
 * hem (straight, all round), the fringe across the window and both window sides back to the head
 * surface. The shell above the fringe, its offset, widening and crown are 20:25's, unchanged.
 * fig7 (ERRATA 12-04 22:20): the two cuts carry `WINDOW_PROFILE` (cut on `windowRings`), and
 * the hem ends in a `TIP` under each window corner.
 */
export function hairMesh(sides = HEAD_SIDES, lock = true): THREE.Mesh {
  const rings = shellRings(sides);
  const fi = rings.findIndex((r) => r.t === FRINGE_T);
  const pos: number[] = [];
  const idx: number[] = [];
  const P = (j: number, k: number) => shellPoint(rings[j], k, sides);
  const radial = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    const m = a.clone().add(b).add(c).multiplyScalar(1 / 3);
    return new THREE.Vector3(m.x, 0, m.z);
  };
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, ref?: THREE.Vector3) => {
    triOut(pos, idx, a, c, b, ref ?? radial(a, b, c));
    triOut(pos, idx, b, c, d, ref ?? radial(b, c, d));
  };
  // fig7: the window zone is cut on `windowRings` (the ladder + `WINDOW_PROFILE`'s rows).
  const cuts = windowRings(sides).map((r) => bobCut(r, sides));
  const wfi = cuts.length - 1;
  // The curtains and the back, hem to fringe: cut ring to cut ring.
  for (let j = 0; j < wfi; j += 1) {
    const A = cuts[j].shell; const B = cuts[j + 1].shell;
    for (let i = 0; i + 1 < A.length; i += 1) quad(A[i], A[i + 1], B[i], B[i + 1]);
  }
  // The full shell, fringe to crown. Its first band's lower edge is the fringe ring, which the
  // window's two corners (C±) split where they fall on a ring edge: that quad becomes a fan from
  // the ring above over the split edge, so the fringe line carries no T-junction (fig4 round 4:
  // without it the cut's C+ → C− and the shell's S1 → S2 left 4 unshared, colinear edges).
  const corners = [cuts[wfi].winShell[0], cuts[wfi].winShell.at(-1)!];
  for (let j = fi; j + 1 < rings.length; j += 1) {
    for (let k = 0; k < sides; k += 1) {
      const a = P(j, k); const b = P(j, k + 1);
      const ab = b.clone().sub(a);
      const on = j === fi ? corners
        .map((c) => ({ c, t: c.clone().sub(a).dot(ab) / ab.lengthSq() }))
        .filter(({ c, t }) => t > 1e-9 && t < 1 - 1e-9 && a.clone().addScaledVector(ab, t).distanceTo(c) < 1e-9)
        .sort((u, v) => u.t - v.t)
        .map(({ c }) => c) : [];
      if (on.length === 0) { quad(a, b, P(j + 1, k), P(j + 1, k + 1)); continue; }
      const fan = [a, ...on, b];
      const apexUp = P(j + 1, k);
      for (let i = 0; i + 1 < fan.length; i += 1) {
        triOut(pos, idx, fan[i], fan[i + 1], apexUp, radial(fan[i], fan[i + 1], apexUp));
      }
      triOut(pos, idx, b, P(j + 1, k + 1), apexUp, radial(b, P(j + 1, k + 1), apexUp));
    }
  }
  // The crown: the head's raised fan.
  const top = rings.length - 1;
  const apex = shellApex(sides);
  for (let k = 0; k < sides; k += 1) triOut(pos, idx, P(top, k), P(top, k + 1), apex, new THREE.Vector3(0, 1, 0));
  // Rims. The hem (straight, all round ring 0's cut) and the fringe (across the window) face down.
  const down = new THREE.Vector3(0, -1, 0);
  const strip = (S: THREE.Vector3[], H: THREE.Vector3[], ref: THREE.Vector3) => {
    for (let i = 0; i + 1 < S.length; i += 1) quad(S[i], S[i + 1], H[i], H[i + 1], ref);
  };
  strip(cuts[0].shell, cuts[0].head, down);
  // fig7: the hem's TIP (`TIP`) at the near (−x) window corner, closed by the hem rim above. The
  // far (+x, index 0) corner has none since the polish (it read as a beard notch at K1).
  {
    const S = cuts[0].shell; const H = cuts[0].head;
    for (const [i, step, sx] of [[S.length - 1, -1, -1]] as const) {
      // The corner, and the first curtain vertex behind it along the hem (clamped duplicates skipped).
      let j = i + step;
      while (j > 0 && j < S.length - 1 && S[j].distanceTo(S[i]) < 1e-9) j += step;
      const A = S[i]; const B = S[j]; const Ai = H[i]; const Bi = H[j];
      if (B.distanceTo(A) < 1e-9) continue;
      const T = A.clone().add(Ai).multiplyScalar(0.5).add(new THREE.Vector3(-sx * TIP.in, -TIP.drop, TIP.fwd));
      const out = (p: THREE.Vector3) => new THREE.Vector3(p.x, 0, p.z);
      triOut(pos, idx, A, B, T, out(A.clone().add(B).add(T)));                          // outer
      triOut(pos, idx, Ai, Bi, T, out(Ai.clone().add(Bi).add(T)).negate());             // inner
      triOut(pos, idx, A, Ai, T, new THREE.Vector3(-sx, 0, 0));                         // into the window
      triOut(pos, idx, B, Bi, T, B.clone().sub(A).setY(0));                             // back along the hem
    }
  }
  strip(cuts[wfi].winShell, cuts[wfi].winHead, down);
  // The window's two sides, hem to fringe, facing into the window.
  for (const [end, ref] of [[0, new THREE.Vector3(-1, 0, 0)], [-1, new THREE.Vector3(1, 0, 0)]] as const) {
    for (let j = 0; j < wfi; j += 1) {
      const a = cuts[j].shell.at(end)!; const b = cuts[j + 1].shell.at(end)!;
      const c = cuts[j].head.at(end)!; const d = cuts[j + 1].head.at(end)!;
      quad(a, c, b, d, ref);
    }
  }
  // The locks over the band's folds at the crown's shoulders (`LOCK`): a closed sleeve each.
  // (`lock` false builds the bob without them — the measurement's control, nothing draws it.)
  // fig6, ERRATA 12-04 18:10 ("mirrors the crown hair lock"): her left (+X) one closes the band
  // leak at K1; the right (−X) one is its mirror, the same sleeve and tail on the shell's top ring
  // on −X, so the bob is symmetric again.
  if (lock) {
    const { path, rings: band, normals } = bandRings(sides);
    const apexI = (path.length - 1) / 2;
    const Z = new THREE.Vector3(0, 0, 1);
    const mid = (r: THREE.Vector3[]) => r.reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(1 / r.length);
    const crest = bandPath(BAND.proud + LOCK.over, CUP.y, sides);
    const under = bandPath(-LOCK.root, CUP.y, sides);
    const at = (p: THREE.Vector3, z: number) => new THREE.Vector3(p.x, p.y, z);
    // `up` is +1 on +X (the apex lies at i + 1) and −1 on −X (at i − 1).
    for (const up of [1, -1] as const) {
      const i = apexI - up;                                 // the shell's top ring on that side
      const n = normals[i];
      const along = (j: number, s: number) => band[i].map((v, k) => v.clone().lerp(band[j][k], s / path[i].distanceTo(path[j])));
      const sect = [along(i - up, LOCK.down), band[i], along(i + up, LOCK.up)].map((r) => [
        r[5].clone().addScaledVector(n, -LOCK.root).addScaledVector(Z, -LOCK.wide),
        r[5].clone().addScaledVector(n, LOCK.over).addScaledVector(Z, -LOCK.wide),
        r[0].clone().addScaledVector(n, LOCK.over),
        r[1].clone().addScaledVector(n, LOCK.over).addScaledVector(Z, LOCK.wide),
        r[1].clone().addScaledVector(n, -LOCK.root).addScaledVector(Z, LOCK.wide),
      ]);
      for (let s = 0; s + 1 < sect.length; s += 1) {
        const axis = mid([...sect[s], ...sect[s + 1]]);
        for (let m = 0; m < 5; m += 1) {
          const a = sect[s][m]; const b = sect[s][(m + 1) % 5]; const c = sect[s + 1][m]; const d = sect[s + 1][(m + 1) % 5];
          quad(a, b, c, d, mid([a, b, c, d]).sub(axis));
        }
      }
      for (const [e, o] of [[0, 1], [sect.length - 1, sect.length - 2]] as const) {
        const out = mid(sect[e]).sub(mid(sect[o]));
        for (let m = 1; m + 1 < 5; m += 1) triOut(pos, idx, sect[e][0], sect[e][m], sect[e][m + 1], out);
      }
      // Its tail: a blade up the crown run's crest, fold to apex (`LOCK.tail` wide at its root).
      const w = LOCK.tail;
      const k = i + up;
      for (const sgn of [1, -1]) {
        quad(crest[i], crest[k], at(under[i], sgn * w), at(under[k], sgn * w), new THREE.Vector3(0, 0, sgn));
      }
      quad(at(under[i], w), at(under[k], w), at(under[i], -w), at(under[k], -w), under[i].clone().add(under[k]).multiplyScalar(-0.5));
      for (const [e, o] of [[i, k], [k, i]] as const) {
        triOut(pos, idx, crest[e], at(under[e], w), at(under[e], -w), crest[e].clone().sub(crest[o]));
      }
    }
  }
  const g = flatIndexed(pos, idx.map((_, i) => i));
  g.name = 'hair';
  const mesh = new THREE.Mesh(g);
  mesh.name = 'hair';
  return mesh;
}

/** The Auditor's crop: one chamfered slab, `CROP_THICK` wide. */
export function cropMesh(): THREE.Mesh {
  const g = sideExtrude(CROP_PROFILE, -CROP_THICK / 2, CROP_THICK / 2, HAIR_CHAMFER);
  g.name = 'hair';
  const mesh = new THREE.Mesh(g);
  mesh.name = 'hair';
  return mesh;
}

/** One headphone cup. §2.3's cylinder, axis along the head's X. */
export function cupMesh(side: 1 | -1): THREE.Mesh {
  const g = new THREE.CylinderGeometry(CUP.r, CUP.r, CUP.h, 10, 1);
  g.rotateZ(Math.PI / 2);                 // the cylinder's axis is +Y by default
  g.translate(cupCentreX() * side, CUP.y, 0);
  const mesh = new THREE.Mesh(g);
  mesh.name = `cup${side > 0 ? 'L' : 'R'}`;
  return mesh;
}

/**
 * ERRATA 20:25's band path, in the head's z 0 plane: up the shell's +X ridge from ear height,
 * over the crown fan's apex, down the −X ridge — every point `proud` metres out along the
 * ridge's own outward normal (mitred at the corners). The fringe ring is skipped (it sits 2 mm
 * above the 4/6 ring and would only add a kink).
 */
export function bandPath(proud: number, fromY: number = CUP.y, sides = HEAD_SIDES): THREE.Vector3[] {
  const rings = shellRings(sides).filter((r) => r.y > fromY + 0.02 && r.t !== FRINGE_T);
  const halfPts = [
    new THREE.Vector3(shellRidgeX(fromY, sides), fromY, 0),
    ...rings.map((r) => new THREE.Vector3(r.rx, r.y, 0)),
    shellApex(sides),
  ];
  const pts = [...halfPts, ...halfPts.slice(0, -1).reverse().map((p) => new THREE.Vector3(-p.x, p.y, 0))];
  const out: THREE.Vector3[] = [];
  const nrm = (a: THREE.Vector3, b: THREE.Vector3) => {
    const d = b.clone().sub(a).normalize();
    const n = new THREE.Vector3(d.y, -d.x, 0);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    return n.dot(mid) < 0 ? n.negate() : n;
  };
  for (let i = 0; i < pts.length; i += 1) {
    const nA = i > 0 ? nrm(pts[i - 1], pts[i]) : null;
    const nB = i + 1 < pts.length ? nrm(pts[i], pts[i + 1]) : null;
    let n: THREE.Vector3;
    if (nA && nB) {
      const bis = nA.clone().add(nB).normalize();
      n = bis.multiplyScalar(1 / Math.max(bis.dot(nA), 0.2));      // mitre
    } else n = (nA ?? nB)!.clone();
    out.push(pts[i].clone().addScaledVector(n, proud));
  }
  return out;
}

/**
 * The band's swept section: its path (ends on the cups' centres, see `bandMesh`), the section's
 * outward normal at each path point, and one hex ring per point — vertex 0 the crest, ON the
 * path; 1 and 5 the strap's two edges (+Z and −Z); the rest below. `bandMesh` sweeps it and the
 * bob's `LOCK` laps over it, so the two cannot drift apart.
 */
function bandRings(sides = HEAD_SIDES): { path: THREE.Vector3[]; normals: THREE.Vector3[]; rings: THREE.Vector3[][] } {
  const path = bandPath(BAND.proud, CUP.y, sides);
  path[0] = new THREE.Vector3(cupCentreX(), CUP.y, 0);
  path[path.length - 1] = new THREE.Vector3(-cupCentreX(), CUP.y, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  const normals = path.map((p, i) => {
    const a = path[Math.max(i - 1, 0)];
    const b = path[Math.min(i + 1, path.length - 1)];
    const t = b.clone().sub(a).normalize();
    const n = new THREE.Vector3(t.y, -t.x, 0);
    return n.dot(p) < 0 ? n.negate() : n;
  });
  const rings = path.map((p, i) => Array.from({ length: 6 }, (_, k) => {
    const ang = (k / 6) * Math.PI * 2;
    // The crest (ang 0) is ON the path; every other vertex of the section is below it.
    return p.clone().addScaledVector(normals[i], (Math.cos(ang) - 1) * BAND.rise).addScaledVector(Z, Math.sin(ang) * BAND.tube);
  }));
  return { path, normals, rings };
}

/**
 * The band (ERRATA 20:25): a hex-section strap, §2.3's r 0.012 across, swept with its CREST on
 * `bandPath` at the shell's radius + 1 mm (see `BAND`), ends closed. Its two ends run down into
 * the cups.
 *
 * fig4 (the round-2 art pass's POLISH: "the band end pokes past the cup as a spike about
 * 3 CSS px long at K1"): the path's end points were the ridge + 1 mm at ear height, 2 mm
 * OUTSIDE the cup's inner face, so the end ring's inner vertices (r 0.012 about it) sat in
 * the 3 mm gap between the shell's hex faces and the sunk cup, outside both. The ends are now
 * the cups' own centres (`cupCentreX`, `CUP.y`), on the cup's centre plane as the art pass
 * asked, and every vertex of the end ring lies inside the cup cylinder (`figure.test.ts`).
 * `bandPath` itself — the crest score's path too — is unchanged.
 */
export function bandMesh(sides = HEAD_SIDES): THREE.Mesh {
  const { path, rings: rs } = bandRings(sides);
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i + 1 < rs.length; i += 1) {
    const mid = path[i].clone().add(path[i + 1]).multiplyScalar(0.5);
    for (let k = 0; k < 6; k += 1) {
      const a = rs[i][k]; const b = rs[i][(k + 1) % 6]; const c = rs[i + 1][k]; const d = rs[i + 1][(k + 1) % 6];
      triOut(pos, idx, a, c, b, a.clone().add(b).add(c).multiplyScalar(1 / 3).sub(mid));
      triOut(pos, idx, b, c, d, b.clone().add(c).add(d).multiplyScalar(1 / 3).sub(mid));
    }
  }
  for (const [i, j] of [[0, 1], [path.length - 1, path.length - 2]] as const) {
    const out = path[i].clone().sub(path[j]);
    for (let k = 0; k < 6; k += 1) triOut(pos, idx, rs[i][k], rs[i][(k + 1) % 6], path[i], out);
  }
  const g = flatIndexed(pos, idx.map((_, i) => i));
  g.name = 'band';
  const mesh = new THREE.Mesh(g);
  mesh.name = 'band';
  return mesh;
}

/**
 * Flat-shaded indexed geometry from a triangle soup: every face gets its own three vertices
 * (so `computeVertexNormals` gives the face normal) and a trivial index (so `hardEdges`, which
 * welds by position, can still measure each edge's dihedral).
 */
function flatIndexed(pos: number[], idx: number[]): THREE.BufferGeometry {
  const out: number[] = [];
  for (const i of idx) out.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.setIndex(Array.from({ length: idx.length }, (_, i) => i));
  g.computeVertexNormals();
  return g;
}

/**
 * The eyeshade visor, about the head centre: a ring band (inner 0.082, outer 0.104) from
 * y +0.085 to +0.129, and a brim off the band's bottom edge over the FRONT half — bearing
 * a ∈ [0, π] with z = sin a ≥ 0, centred on +Z (the first build ran −π/2 → π/2, which centres
 * on +X and stuck the brim out of his left ear) — tilted 15° down, 4 mm of card. Two groups:
 * 0 the card (band, brim top, brim ends), 1 the inked brim underside and leading edge (23:35).
 */
export function visorMesh(): THREE.Mesh {
  const seg = 16;
  const pos: number[] = [];
  const idx: number[] = [];
  const push = (x: number, y: number, z: number) => { pos.push(x, y, z); return pos.length / 3 - 1; };

  const ring = (r: number, y: number): number[] => {
    const ids: number[] = [];
    for (let i = 0; i < seg; i += 1) {
      const a = (i / seg) * Math.PI * 2;
      ids.push(push(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    return ids;
  };
  const yT = VISOR.topY;
  const yB = VISOR.bottomY;
  const ot = ring(VISOR.outer, yT);
  const ob = ring(VISOR.outer, yB);
  const it = ring(VISOR.inner, yT);
  const ib = ring(VISOR.inner, yB);
  const quad = (a: number, b: number, c: number, d: number) => { idx.push(a, b, c, a, c, d); };
  for (let i = 0; i < seg; i += 1) {
    const j = (i + 1) % seg;
    quad(ot[i], ob[i], ob[j], ot[j]);       // outer wall
    quad(it[j], ib[j], ib[i], it[i]);       // inner wall
    quad(ot[j], it[j], it[i], ot[i]);       // top annulus
    quad(ob[i], ib[i], ib[j], ob[j]);       // bottom annulus
  }

  const bs = 10;
  const tilt = Math.tan(VISOR.tiltDeg * DEG);
  const inner: number[] = [];
  const outer: number[] = [];
  const innerU: number[] = [];
  const outerU: number[] = [];
  for (let i = 0; i <= bs; i += 1) {
    const a = (i / bs) * Math.PI;
    const cx = Math.cos(a); const cz = Math.sin(a);
    const r0 = VISOR.outer;
    const w = brimWidth(a);
    const r1 = r0 + w;
    inner.push(push(cx * r0, yB, cz * r0));
    outer.push(push(cx * r1, yB - w * tilt, cz * r1));
    innerU.push(push(cx * r0, yB - VISOR.thick, cz * r0));
    outerU.push(push(cx * r1, yB - w * tilt - VISOR.thick, cz * r1));
  }
  for (let i = 0; i < bs; i += 1) quad(inner[i], outer[i], outer[i + 1], inner[i + 1]);   // brim top
  quad(inner[0], innerU[0], outerU[0], outer[0]);                 // the two brim ends
  quad(inner[bs], outer[bs], outerU[bs], innerU[bs]);
  // ERRATA 23:35: the inked faces go LAST, as group 1, so one geometry keeps one set of edge
  // dihedrals (the brim's front crease is not split into two open boundaries).
  const card = idx.length;
  for (let i = 0; i < bs; i += 1) {
    quad(innerU[i + 1], outerU[i + 1], outerU[i], innerU[i]);     // brim underside
    quad(outer[i], outerU[i], outerU[i + 1], outer[i + 1]);       // brim front rim (leading edge)
  }

  const g = flatIndexed(pos, idx);
  g.addGroup(0, card, 0);
  g.addGroup(card, idx.length - card, 1);
  g.name = 'visor';
  const mesh = new THREE.Mesh(g);
  mesh.name = 'visor';
  return mesh;
}

/** §2.3's nose: a 3-face prism pointing +Z, rooted at head-local (0, +0.010, +0.038). */
export function noseMesh(): THREE.Mesh {
  const { len, w, h, at } = NOSE;
  const pos: number[] = [
    -w / 2, -h / 2, 0, w / 2, -h / 2, 0, 0, h / 2, 0,
    -w / 2, -h / 2, len, w / 2, -h / 2, len, 0, h / 2, len,
  ];
  const idx = [0, 2, 1, 3, 4, 5, 0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4, 2, 0, 3, 2, 3, 5];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.translate(at[0], at[1], at[2]);
  g.computeVertexNormals();
  g.name = 'nose';
  const mesh = new THREE.Mesh(g);
  mesh.name = 'nose';
  return mesh;
}

/** A sleeve garter: a ring around the upper arm at 78 % of its length. */
export function garterMesh(rig: Rig, side: 'L' | 'R'): THREE.Mesh {
  const bone = side === 'L' ? 'upperArmL' : 'upperArmR';
  const seg = rig.segment[bone];
  const r = rig.ringRadius(bone, GARTER.at) + GARTER.tube * 0.5;
  const g = new THREE.TorusGeometry(r, GARTER.tube, 5, 10);
  g.rotateX(Math.PI / 2);                  // the torus lies in XY; the arm runs −Y
  g.translate(0, -seg.len * GARTER.at, 0);
  g.name = `garter${side}`;
  const mesh = new THREE.Mesh(g);
  mesh.name = `garter${side}`;
  return mesh;
}

/** §2.3's pencil: a hex prism in `hiWorld`, behind the right ear. */
export function pencilMesh(): THREE.Mesh {
  const circum = PENCIL.acrossFlats / 2 / Math.cos(Math.PI / 6);
  const g = new THREE.CylinderGeometry(circum, circum, PENCIL.len, 6, 1);
  // Lying along the head's Z, tipped 12° so it reads as tucked rather than skewered.
  g.rotateX(Math.PI / 2);
  g.rotateY(12 * DEG);
  g.name = 'pencil';
  const mesh = new THREE.Mesh(g);
  mesh.name = 'pencil';
  return mesh;
}

/**
 * fig5: the pen's roll about its own axis, degrees, so the clip's ridge faces K1. With the
 * barrel re-aimed (ERRATA 12-04 03:36) the +Z ridge of the un-rolled frame stood 67°–76° round
 * the barrel from the camera at T 9.0 / 9.5 / 11.8 (measured: 67.1, 75.5, 72.9).
 *
 * fig6, ERRATA 12-04 18:10 ("re-tunes PEN_ROLL_DEG so the clip faces K1"): fig5's polish turned the
 * barrel 20° about world up (`PEN_EXIT`) and left the roll at 72, so the ridge faced the camera at
 * only 0.930 / 0.873 / 0.887 (21.6° / 29.2° / 27.5° off). A 1° scan on the shipped axis (zz probe,
 * the K1 pen test's own formula) peaks at 94 / 101 / 99 per frame; 97 is the minimax over the
 * three: 0.998 / 0.997 / 0.999 (3.5° / 4.1° / 2.4° off).
 */
export const PEN_ROLL_DEG = 97;

/** The rotation that takes +Y onto `PEN_AXIS` (a Y-axis cylinder lies along the pen), rolled. */
const penFrame = (): THREE.Quaternion => new THREE.Quaternion()
  .setFromAxisAngle(PEN_AXIS, THREE.MathUtils.degToRad(PEN_ROLL_DEG))
  .multiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), PEN_AXIS));

/**
 * §1.3's pen barrel, in the `handR.pen` socket's frame: a 6-sided prism r 0.0045 and a 12 mm
 * ballpoint cone, 0.14 m in all, the cone's point EXACTLY at the socket origin.
 */
export function penMesh(): THREE.Mesh {
  const barrelLen = PEN.len - PEN.cone;
  const barrel = new THREE.CylinderGeometry(PEN.r, PEN.r, barrelLen, 6, 1);
  barrel.translate(0, -(PEN.cone + barrelLen / 2), 0);       // +Y toward the tip, tip at 0
  const cone = new THREE.CylinderGeometry(PEN.r, 0.0006, PEN.cone, 6, 1);
  cone.rotateX(Math.PI);                                       // wide end back, point forward
  cone.translate(0, -PEN.cone / 2, 0);
  const parts = [barrel.toNonIndexed(), cone.toNonIndexed()];
  for (const p of parts) p.deleteAttribute('uv');
  const merged = mergeGeometries(parts, false)!;
  barrel.dispose(); cone.dispose(); for (const p of parts) p.dispose();
  merged.applyQuaternion(penFrame());
  // Re-index trivially so the 65° edge pass can weld and measure it (see `flatIndexed`).
  merged.setIndex(Array.from({ length: merged.getAttribute('position').count }, (_, i) => i));
  merged.computeVertexNormals();
  merged.name = 'pen';
  const mesh = new THREE.Mesh(merged);
  mesh.name = 'pen';
  return mesh;
}

/**
 * The pen's highlighter clip: 0.030 × 0.006, 1.5 mm proud, 0.02 m from the back end. fig4: at
 * 0.004 wide its own 1.2 px outlines covered it at K1 and dpr 1.
 */
export function penClipMesh(): THREE.Mesh {
  const g = new THREE.BoxGeometry(PEN.clipW, PEN.clipLen, 0.0015);
  // Centre 0.02 m + half the clip from the back end. A three hex cylinder has a VERTEX ridge
  // on ±Z, so the clip sits r + half its thickness out on one of them: the +Z ridge, which
  // `penFrame`'s roll (`PEN_ROLL_DEG`) turns to face K1 — the ridge's direction against the
  // camera's, resolved across the barrel, is 0.998 / 0.997 / 0.999 at T 9.0 / 9.5 / 11.8 (fig6).
  const fromTip = PEN.len - PEN.clipFromBack - PEN.clipLen / 2;
  g.translate(0, -fromTip, PEN.r + 0.00075);
  g.applyQuaternion(penFrame());
  g.deleteAttribute('uv');
  g.name = 'penClip';
  const mesh = new THREE.Mesh(g);
  mesh.name = 'penClip';
  return mesh;
}
