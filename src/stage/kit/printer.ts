/**
 * src/stage/kit/printer.ts — the RCPT-1. Owner `kitA`.
 *
 * DESIGN §1.3's hero prop and the one object the whole intro depends on reading correctly:
 * its acceptance is a BLIND READ of the K0 and M0 stills, so every cue below is here to make
 * a reviewer with no caption say "receipt printer".
 *
 * The authored section is `$SCR/design/printer-profile.svg` rev A (committed in Wave 0 and
 * reviewed at the 12-03 10:00 checkpoint). Its fourteen profile points are reproduced in
 * `PROFILE_TABLE` below for review, but the geometry is built from the ARCS ANALYTICALLY, as
 * that sheet's own note on the table instructs ("Arcs are given analytically — tessellate
 * them in printer.ts; do not polyline this table").
 *
 * THE SEVEN P0 CUES, and where each one is:
 *   1. rear-top roll bulge — `topArcY`, the swept profile's crown. Apex y 13.853 at z −12.2.
 *   2. roll end — `rollEndSpiral()`, a 0.9 device-px spiral groove on the LEFT panel.
 *   3. hinged lid seam — the P9/P10/P11 V-groove at z −11.400 plus `hingeBarrels()`.
 *   4. slot + 36-tooth tear bar — `slotThroat()` cuts the sweep; `tearBar()` instances 36.
 *   5. FEED and LED — `controls()`, hiWorld, flat-emissive.
 *   6. `RCPT1` badge — `badge()`, 5 × 7 dot glyphs on the LEFT panel in `#3B3266`.
 *   7. panel seam at y 7.600 — in the swept profile (P2–P4) and scribed on both panels.
 *
 * `profileAt(z)` EVALUATES THE TOP ARC, EXTENDED — not the material silhouette. BUILD-PLAN
 * §5's kitA row is explicit about this and about why: the two differ by 0.618 m at z 0, where
 * the sheet's tabled profile tops out at P5 = 8.382 (the front fillet's tangency on the face)
 * and the arc reads exactly 9.000. The arc is the quoted datum for "front top edge y 9.0" and
 * the thing the accept measures, so that is what this function returns.
 *
 * DRAW CALLS: FOUR IN ALL, ERRATA 2026-12-04 04:37's "printer ≤ 4" (road measured 6). One
 * merged body (shell, skirt, feet, barrels, throat AND the 36 teeth, which share its material),
 * one instanced badge, one merged controls group, and ONE line draw: the 1.1 px prop outline
 * with cue 2's spiral and cue 7's scribes appended to it. The spiral was its own 0.9 px draw
 * because §1.3 cue 2 names 0.9 and `LineMaterial` keys a program on its width; it now prints
 * at the prop's 1.1 (a 0.2 device-px deviation from cue 2, filed). `adoptOutline(tape)` folds
 * the tape's outline into the same draw, so the tape is one call too (its target is 1).
 *
 * THE SKIRT (kitA4). The body stands on four 1.2 m feet with a 0.3 m gap under it (note 10).
 * At the hero's low sun (elevation 8–10°) that gap is a 0.3 m slot the light passes straight
 * through, and the printer's 70 m shadow carried a lit streak along its length — kitC measured
 * it at az −13 inside the K0 hole. A skirt from the ground to the underside on all four outer
 * faces closes the caster. It stands flush with the body, not inset: an inset ring leaves the
 * corners open to a ray that cuts across them. The feet are still built (inside the skirt) so
 * note 10's geometry is unchanged; `createPrinterKit(m, { skirt: false })` is the positive
 * control the sliver measurement runs against.
 */
import * as THREE from 'three';
import { edgeLinesFor, WIDTH } from '../materials/EdgeLines';
import { BITE, GRAIN } from '../materials/InkPaperMaterial';
import { LineSegments2 } from '../materials/lines/LineSegments2';
import { LineSegmentsGeometry } from '../materials/lines/LineSegmentsGeometry';
import type { CreatePrinter, Mats, PrinterProp } from '../types';

// ---------------------------------------------------------------------------
// §1.3's dimensions. Every number is DESIGN v1.1 §1.2/§1.3 or derived here with its working.
// ---------------------------------------------------------------------------

/** Body 14.5 W. x −7.25 .. +7.25 (§1.2: 14.5 is a WIDTH, never a height). */
export const HALF_W = 7.25;
/** Body 19.0 D. The front face is the plane z = 0; the body is z −19 .. 0. */
export const DEPTH = 19.0;
/** Note 10: the body underside, with the four feet standing in the 0.300 gap below it. */
export const UNDERSIDE_Y = 0.3;
/** The quoted front top edge. A DATUM on the top arc, not material: the fillet cuts it. */
export const FRONT_TOP_Y = 9.0;
/** The quoted rear top edge, at z −19. */
export const REAR_TOP_Y = 12.5;

/**
 * The top arc. §1.3: "a circular arc of radius 17.8 m centred at (0, −3.91, −12.2)".
 *
 * DERIVED EXACTLY, because 17.8 is that radius to one decimal place and the accept's band is
 * ± 0.1 m: the circle centred at z −12.200 through (z 0, y 9.000) and (z −19, y 12.500) has
 *
 *     (0 + 12.2)² + (9 − c)²  =  (−19 + 12.2)² + (12.5 − c)²
 *     229.84 − 18c            =  202.49 − 25c
 *     c = −27.35 / 7 = −547/140 = −3.9071428571…
 *     R = √(12.2² + (9 − c)²) = √315.43434… = 17.7604713…
 *
 * and its apex is c + R = 13.8533284 at z −12.200, which is §1.3's 13.85. `printer-profile.svg`
 * DETAIL F prints all three centre-to-point distances and note 5 records that the rounded form
 * also passes; this module uses the exact one so the fitted radius lands mid-band.
 */
export const ARC_CZ = -12.2;
export const ARC_CY = -547 / 140;
export const ARC_R = Math.hypot(ARC_CZ, FRONT_TOP_Y - ARC_CY);
/** The crown. §1.3's "apex y 13.85 at z −12.2". */
export const CROWN_Y = ARC_CY + ARC_R;

/**
 * The front fillet, r 1.400 (§1.3). Tangent to the front face (so its centre is at z = −r)
 * and INTERNALLY tangent to the top arc, which fixes its centre height:
 *
 *     |centre_f − centre_arc| = R_arc − 1.4
 *     (−1.4 + 12.2)² + (cy + 3.9071…)² = 16.3604713…²
 *     cy = 8.3820807…
 *
 * matching the sheet's P5 = 8.382 and its tangency P7 = (−0.476, 9.434).
 */
export const FILLET_R = 1.4;
export const FILLET_CZ = -FILLET_R;
export const FILLET_CY = ARC_CY
  + Math.sqrt((ARC_R - FILLET_R) ** 2 - (FILLET_CZ - ARC_CZ) ** 2);

/** Cue 4: the slot aperture, 8.600 (X) × 0.400 (Z), z −0.400 .. −0.800. */
export const SLOT_W = 8.6;
export const SLOT_Z0 = -0.4;
export const SLOT_Z1 = -0.8;
/**
 * The throat floor. DERIVED, not tabled: §1.3 fixes the aperture and the anchor datum but not
 * a depth. The anchor `printer.slot` is at y 9.000, which note 8 of the sheet records as
 * sitting 0.542 BELOW the shell line at that station — so the throat has to be at least that
 * deep for the anchor to be inside it. 8.40 clears the anchor by 0.60 and keeps the opening
 * reading as a dark aperture rather than a painted line at the 103 m of K0.
 */
export const THROAT_Y = 8.4;

/** Cue 4's tear bar: 36 teeth, base 0.240 = pitch, height 0.300 in +Y from the forward lip. */
export const TEETH = 36;
export const TOOTH_BASE = 0.24;
export const TOOTH_H = 0.3;
/** Note 9: 36 × 0.240 = 8.640 overall, centred on the 8.600 slot; end teeth overhang 0.020. */
export const TEAR_BAR_W = TEETH * TOOTH_BASE;
/** DERIVED: the teeth need a thickness in Z and §1.3 gives none. 0.08 reads at K0 and K5. */
export const TOOTH_THICK = 0.08;

/** Cue 7: a 0.060 × 0.060 V-groove at y 7.600. */
export const PANEL_SEAM_Y = 7.6;
export const GROOVE = 0.06;

/** Cue 3: a 0.060 × 0.060 V-groove across the full width at z −11.400. */
export const LID_SEAM_Z = -11.4;
/** Cue 3's hinge barrels, r 0.220 × 0.900 long in X, axes along X on the shell at that station. */
export const BARREL_R = 0.22;
export const BARREL_L = 0.9;
export const BARREL_X = 5.4;

/** Note 10: feet 1.200 × 0.300 × 1.200, inset 0.600 from the body's x and z extremes. */
export const FOOT = 1.2;
export const FOOT_INSET = 0.6;

/** Cue 5: FEED r 0.550 at (5.200, 2.600, 0.050); LED r 0.180 at (5.200, 4.000, 0.050). */
export const FEED_R = 0.55;
export const LED_R = 0.18;
export const CONTROL_X = 5.2;
export const FEED_Y = 2.6;
export const LED_Y = 4.0;
export const CONTROL_PROUD = 0.05;

/** Cue 2: the roll-end spiral, outer r 3.600, inner r 1.100, 11 turns, groove inset 0.050. */
export const ROLL_R_OUT = 3.6;
export const ROLL_R_IN = 1.1;
export const ROLL_TURNS = 11;
export const ROLL_INSET = 0.05;
/** Note 13: the paper-roll axis (0, 9.700, −12.200) — the spiral's centre on the left panel. */
export const ROLL_AXIS_Y = 9.7;
/**
 * The spiral's segments per turn. 48 (scene9 r11 checker POLISH: at 24 the outer turn's facets
 * showed at 1440 dpr 2, V 5.0, its bottom coming to a point): the outer ring's sagitta is 0.8 cm,
 * a tenth of a device px there. One instanced draw at every count; every turn takes the same, so a
 * level stays `instanceCount` (ROLL_LEVELS).
 */
export const ROLL_PER_TURN = 48;

/** Cue 6: dots are cylinders r 0.160 standing 0.120 proud; pitch 0.400; advance 2.400. */
export const DOT_R = 0.16;
export const DOT_PROUD = 0.12;
export const DOT_PITCH = 0.4;
export const GLYPH_ADVANCE = 2.4;
/** Note 15: the badge ink box is centred (−7.250, 3.950, −9.500) on the left panel. */
export const BADGE_Y = 3.95;
export const BADGE_Z = -9.5;

// ---- §1.8's palette -------------------------------------------------------
/** `printer` `#D8D3CC`, L\* 84.8. The shade the law gives it is `#43368D` / 28.8. */
export const PRINTER_LIT = 0xd8d3cc;
/** `badge` `#3B3266`, L\* 24.2 — "unlit" in §1.8's shade column. */
export const BADGE_LIT = 0x3b3266;
/** `hiWorld` `#E9E64A` with §1.8's EXPLICIT shade `#9C9A3A`. */
export const HI_LIT = 0xe9e64a;
export const HI_SHADE = 0x9c9a3a;

/**
 * The sheet's P1–P14, for review against `design/printer-profile.svg` rev A. NOT the build
 * input: the loop below evaluates the arcs. `z`/`y` are the sheet's printed values, so the
 * arc points differ from the analytic ones in the third decimal — which is exactly why the
 * sheet says to tessellate rather than polyline.
 */
export const PROFILE_TABLE: ReadonlyArray<readonly [number, number, string]> = [
  [+0.0, 0.3, 'P1  front face / body underside'],
  [+0.0, 7.57, 'P2  panel seam groove, lower edge'],
  [-0.06, 7.6, 'P3  panel seam groove, root'],
  [+0.0, 7.63, 'P4  panel seam groove, upper edge'],
  [+0.0, 8.382, 'P5  front fillet, tangency on face'],
  [-0.4, 9.362, 'P6  slot aperture, forward lip'],
  [-0.476, 9.434, 'P7  fillet / top-arc tangency'],
  [-0.8, 9.712, 'P8  slot aperture, rear lip'],
  [-11.37, 13.834, 'P9  lid seam groove, front edge'],
  [-11.403, 13.775, 'P10 lid seam groove, root'],
  [-11.43, 13.837, 'P11 lid seam groove, rear edge'],
  [-12.2, 13.853, 'P12 crown — top-arc apex'],
  [-19.0, 12.5, 'P13 rear top edge'],
  [-19.0, 0.3, 'P14 rear face / body underside'],
];

// ---------------------------------------------------------------------------
// The profile, analytically.
// ---------------------------------------------------------------------------

/**
 * The top ARC, extended, at a station `z`. Cue 1 and the accept's measurement.
 *
 * Defined for every z the circle reaches (|z + 12.2| <= R), which includes z 0 — where it
 * reads exactly 9.000 although the material there is the fillet at 8.382. See the header.
 */
export function topArcY(z: number): number {
  const dz = z - ARC_CZ;
  const r2 = ARC_R * ARC_R - dz * dz;
  return ARC_CY + Math.sqrt(Math.max(r2, 0));
}

/** The front fillet's surface at a station `z`, for z in [−1.4, 0]. */
function filletY(z: number): number {
  const dz = z - FILLET_CZ;
  return FILLET_CY + Math.sqrt(Math.max(FILLET_R * FILLET_R - dz * dz, 0));
}

/** The fillet/top-arc tangency P7 — on the ray from the arc centre through the fillet centre. */
function tangency(): { z: number; y: number } {
  const dz = FILLET_CZ - ARC_CZ;
  const dy = FILLET_CY - ARC_CY;
  const d = Math.hypot(dz, dy);
  return { z: ARC_CZ + (ARC_R * dz) / d, y: ARC_CY + (ARC_R * dy) / d };
}

/** The shell's material surface at a station `z` on the top: the fillet, then the arc. */
export function shellTopY(z: number): number {
  const t = tangency();
  return z > t.z ? filletY(z) : topArcY(z);
}

interface PPoint {
  z: number;
  y: number;
  /** True when the segment from THIS point to the next lies inside the slot aperture. */
  slot: boolean;
}

/** The top arc's polar angle about its own centre, for a point on it. */
function arcTheta(z: number, y: number): number {
  return Math.atan2(y - ARC_CY, z - ARC_CZ);
}

/**
 * The closed section at x = 0, front face up and over the crown to the rear face, as a
 * polyline in (z, y) wound counter-clockwise in the z-up-y plane.
 *
 * `ARC_SEGS` sets the crown's tessellation. At 26 segments across the 63.8° of arc the
 * sagitta of one segment is R(1 − cos 1.23°) = 0.004 m, which is a quarter of a pixel at
 * K0's 103 m — so the crown reads as a curve, not a fan.
 */
export const ARC_SEGS = 26;

export function profilePoints(): PPoint[] {
  const t = tangency();
  const pts: PPoint[] = [];
  const push = (z: number, y: number, slot = false) => { pts.push({ z, y, slot }); };

  // Front face, bottom to top, with cue 7's V-groove at y 7.600.
  push(0, UNDERSIDE_Y);
  push(0, PANEL_SEAM_Y - GROOVE / 2);
  push(-GROOVE, PANEL_SEAM_Y);
  push(0, PANEL_SEAM_Y + GROOVE / 2);
  push(0, FILLET_CY);                                 // P5, the fillet's tangency on the face

  // The fillet, P5 to the slot's forward lip P6, then the lip itself.
  const thF0 = 0;                                     // P5 is at polar angle 0 from +Z
  const thF1 = Math.atan2(filletY(SLOT_Z0) - FILLET_CY, SLOT_Z0 - FILLET_CZ);
  const FILLET_SEGS = 5;
  for (let i = 1; i < FILLET_SEGS; i += 1) {
    const th = thF0 + ((thF1 - thF0) * i) / FILLET_SEGS;
    push(FILLET_CZ + FILLET_R * Math.cos(th), FILLET_CY + FILLET_R * Math.sin(th));
  }
  push(SLOT_Z0, filletY(SLOT_Z0), true);              // P6 — the slot starts here

  // Inside the aperture: the rest of the fillet, the tangency, and the arc to the rear lip.
  push(t.z, t.y, true);                               // P7
  push(SLOT_Z1, topArcY(SLOT_Z1));                    // P8 — the slot ends here

  // The top arc, rear lip to the rear top edge, with cue 3's lid seam inserted.
  const thA0 = arcTheta(SLOT_Z1, topArcY(SLOT_Z1));
  const thA1 = arcTheta(-DEPTH, REAR_TOP_Y);
  const seamFront = LID_SEAM_Z + GROOVE / 2;
  const seamRear = LID_SEAM_Z - GROOVE / 2;
  const thSeamF = arcTheta(seamFront, topArcY(seamFront));
  const thSeamR = arcTheta(seamRear, topArcY(seamRear));
  const stops: number[] = [];
  for (let i = 1; i < ARC_SEGS; i += 1) {
    const th = thA0 + ((thA1 - thA0) * i) / ARC_SEGS;
    if (th > thSeamF && th < thSeamR) continue;        // the groove supplies its own points
    stops.push(th);
  }
  stops.push(thSeamF, thSeamR);
  stops.sort((a, b) => a - b);
  for (const th of stops) {
    const z = ARC_CZ + ARC_R * Math.cos(th);
    push(z, ARC_CY + ARC_R * Math.sin(th));
    // P10: the groove's root, 0.060 in from the shell. Not on the arc.
    if (th === thSeamF) push(LID_SEAM_Z, topArcY(LID_SEAM_Z) - GROOVE);
  }
  push(-DEPTH, REAR_TOP_Y);                           // P13

  // Rear face down, then the underside back to P1.
  push(-DEPTH, UNDERSIDE_Y);                          // P14
  return pts;
}

// ---------------------------------------------------------------------------
// Geometry helpers. Everything is written into one position/normal/index triple so the body
// is a single draw call (DESIGN §9.3's "printer 4").
// ---------------------------------------------------------------------------

class Mesher {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly idx: number[] = [];

  /** A quad a→b→c→d, wound so the normal comes out of the a→b→c cross product. */
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): void {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (n.lengthSq() < 1e-16) return;
    n.normalize();
    const i0 = this.pos.length / 3;
    for (const v of [a, b, c, d]) {
      this.pos.push(v.x, v.y, v.z);
      this.nor.push(n.x, n.y, n.z);
    }
    this.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }

  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): void {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (n.lengthSq() < 1e-16) return;
    n.normalize();
    const i0 = this.pos.length / 3;
    for (const v of [a, b, c]) {
      this.pos.push(v.x, v.y, v.z);
      this.nor.push(n.x, n.y, n.z);
    }
    this.idx.push(i0, i0 + 1, i0 + 2);
  }

  /** A flat-shaded box. Used for the feet and the two panel scribes. */
  box(min: THREE.Vector3, max: THREE.Vector3): void {
    const { x: x0, y: y0, z: z0 } = min;
    const { x: x1, y: y1, z: z1 } = max;
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    this.quad(V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1));  // +Z
    this.quad(V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0));  // −Z
    this.quad(V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1));  // +X
    this.quad(V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0));  // −X
    this.quad(V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0));  // +Y
    this.quad(V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1));  // −Y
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

/** An X-axis cylinder, for the two hinge barrels. Open-ended caps are added explicitly. */
function barrel(me: Mesher, cx: number, cy: number, cz: number, r: number, len: number, segs = 10): void {
  const x0 = cx - len / 2;
  const x1 = cx + len / 2;
  const at = (i: number) => {
    const th = (i / segs) * Math.PI * 2;
    return { y: cy + r * Math.cos(th), z: cz + r * Math.sin(th) };
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (let i = 0; i < segs; i += 1) {
    const a = at(i);
    const b = at(i + 1);
    me.quad(V(x0, a.y, a.z), V(x1, a.y, a.z), V(x1, b.y, b.z), V(x0, b.y, b.z));
    me.tri(V(x1, cy, cz), V(x1, a.y, a.z), V(x1, b.y, b.z));
    me.tri(V(x0, cy, cz), V(x0, b.y, b.z), V(x0, a.y, a.z));
  }
}

/**
 * The FEED and LED discs' tessellation. ERRATA 2026-12-05 10:40 (K5 printer finish, art7 POLISH
 * #11): at 14 sides the K5 hold at 1440 dpr 2 read them as polygons, a facet ~9 device px long on
 * the FEED's ~60 px rim. 48 sides (≥ the ruling's 32) put a facet under 4 device px, and the rim's
 * outline, drawn from these same faces, rounds with them. Same mesh, same draw: no new calls.
 */
export const PUCK_SEGS = 48;

/** A Z-axis disc standing `proud` off the front face. FEED and LED. */
function puck(me: Mesher, cx: number, cy: number, r: number, proud: number, segs = PUCK_SEGS): void {
  const at = (i: number) => {
    const th = (i / segs) * Math.PI * 2;
    return { x: cx + r * Math.cos(th), y: cy + r * Math.sin(th) };
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (let i = 0; i < segs; i += 1) {
    const a = at(i);
    const b = at(i + 1);
    me.quad(V(a.x, a.y, 0), V(b.x, b.y, 0), V(b.x, b.y, proud), V(a.x, a.y, proud));
    me.tri(V(cx, cy, proud), V(a.x, a.y, proud), V(b.x, b.y, proud));
  }
}

/**
 * scene9 (3c), "the roll end reads on every tier": the spiral is drawn ROLL_LIFT PROUD of the left
 * panel (x −7.26), where cue 2's groove sat ROLL_INSET (5 cm) INSIDE it (x −7.20). An outline
 * with no faces comes toward the lens by `flatPullFor` — 8 half-widths of its own 1.1 DEVICE px —
 * so its pull halves at dpr 2: at V 5.0 (1440 × 900, the panel 61 m off and seen at 66° to its
 * normal) the groove sat 12 cm behind the panel along the view ray, against a pull of 16 cm at
 * dpr 1 and 8 cm at dpr 2, and the whole spiral was MISSING on the high tier at dpr 2. Proud of
 * the panel it is in front of the face it lies on at every dpr, with the outline material's own
 * polygon offset (−1, −1) and pull on top; it still reads as a groove, an ink line cut into the
 * end of the roll. 1 cm is under a tenth of a device px from the side at every key.
 */
export const ROLL_LIFT = 0.01;

/**
 * The turns the spiral keeps as it shrinks on screen (scene9 3c, "never a smudge at M6"). At M6
 * (390 × 844, dpr 3) the roll end is 11 css px across its outer radius, 218 m off and seen at 57°
 * to the panel: 11 turns put a 1.1 device px line every 1.1 device px across the squeezed sides
 * and the roll end printed as a solid ink blot. So the kit draws the turns in this ORDER — the
 * outer turn, then the inner and the middle one, then the rest — and draws a prefix of it:
 * all 11 where one turn's pitch reads, the three rings (0, 5, 10: 1.14 m apart) where those do,
 * and the outer ring alone below that (`rollTurnsFor`). It is one draw at every level
 * (`instanceCount`, the spiral last in the merged outline): no new call, no re-upload.
 */
export const ROLL_TURN_ORDER: readonly number[] = [10, 0, 5, 1, 2, 3, 4, 6, 7, 8, 9];
/** The prefixes of ROLL_TURN_ORDER the spiral draws: the outer ring, three rings, the full spiral. */
export const ROLL_LEVELS = [1, 3, ROLL_TURNS] as const;
/** The least spacing, in device px across the squeezed side of the roll end, a level's rings may sit at. */
export const ROLL_MIN_PITCH_PX = 2.5;

/**
 * How many turns of ROLL_TURN_ORDER to draw when one metre on the panel spans `pxPerM` device px
 * at the roll's centre and the panel's normal is at `facing` = |n·v| to the line of sight (the
 * squeeze of the spiral's sides). The finest level whose ring spacing still reads wins.
 */
export function rollTurnsFor(pxPerM: number, facing: number): number {
  const pitch = (ROLL_R_OUT - ROLL_R_IN) / ROLL_TURNS;
  const side = pxPerM * Math.min(Math.max(Math.abs(facing), 0), 1);
  if (pitch * side >= ROLL_MIN_PITCH_PX) return ROLL_LEVELS[2];
  if (5 * pitch * side >= ROLL_MIN_PITCH_PX) return ROLL_LEVELS[1];
  return ROLL_LEVELS[0];
}

/**
 * Cue 2's spiral, as a polyline on the left panel. `r = r_in + pitch · turn`. Turn by turn in
 * `order` (default: inside out), so any prefix of whole turns is a level (ROLL_TURN_ORDER).
 */
export function rollEndSpiral(perTurn = 24, order: readonly number[] = [...Array(ROLL_TURNS).keys()]): number[] {
  const x = -HALF_W - ROLL_LIFT;
  const out: number[] = [];
  const pitch = (ROLL_R_OUT - ROLL_R_IN) / ROLL_TURNS;
  const at = (i: number) => {
    const turn = i / perTurn;
    const r = ROLL_R_IN + pitch * turn;
    const th = turn * Math.PI * 2;
    return [x, ROLL_AXIS_Y + r * Math.cos(th), ARC_CZ + r * Math.sin(th)] as const;
  };
  for (const k of order) {
    for (let i = k * perTurn; i < (k + 1) * perTurn; i += 1) out.push(...at(i), ...at(i + 1));
  }
  return out;
}

/**
 * Cue 6's 5 × 7 dot glyphs for `RCPT1`. Authored here; §1.3 names the glyph grid and the dot
 * size but no face, and the badge is five characters long.
 *
 * Row 0 is the TOP row. A `1` is a dot.
 */
export const BADGE_GLYPHS: ReadonlyArray<readonly string[]> = [
  ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],   // R
  ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],   // C
  ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],   // P
  ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],   // T
  ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],   // 1
];

/**
 * The badge's dot centres on the left panel, in world space.
 *
 * A viewer outside the left panel (at −X, looking +X) has screen-right = +Z, so the glyphs
 * read left-to-right in +Z and top-to-bottom in −Y. Note 15's 11.200 dot-centre span is
 * 4 × 2.400 advance + 4 × 0.400 columns, and the 2.400 height span is 6 × 0.400 rows.
 */
export function badgeDots(): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  const x = -HALF_W;
  const z0 = BADGE_Z - (4 * GLYPH_ADVANCE + 4 * DOT_PITCH) / 2;
  const yTop = BADGE_Y + (6 * DOT_PITCH) / 2;
  BADGE_GLYPHS.forEach((rows, g) => {
    rows.forEach((row, r) => {
      for (let c = 0; c < 5; c += 1) {
        if (row[c] !== '1') continue;
        out.push(new THREE.Vector3(x, yTop - r * DOT_PITCH, z0 + g * GLYPH_ADVANCE + c * DOT_PITCH));
      }
    });
  });
  return out;
}

function anchorAt(name: string, x: number, y: number, z: number): THREE.Object3D {
  const o = new THREE.Object3D();
  o.name = `printer.${name}`;
  o.position.set(x, y, z);
  return o;
}

// ---------------------------------------------------------------------------
// createPrinter
// ---------------------------------------------------------------------------

export interface PrinterKit extends PrinterProp {
  /** The TOP ARC, extended, at `z`. BUILD-PLAN §5 kitA cue (1). */
  profileAt(z: number): { y: number; z: number };
  /** The arc's fitted radius, so the accept can check 17.8 ± 0.1 without refitting. */
  readonly arcRadius: number;
  /**
   * This prop's own world-space AABB, over its SOLID meshes — body, teeth, controls, badge —
   * and nothing else.
   *
   * It grades the prop against DESIGN §3.4's shadow box, whose y-max is 14 so that the bulge
   * apex at 13.85 casts. `core`'s `ladder.test.ts` grades the BOX; it reads `keys.ts` and
   * would pass with this printer deleted, so the prop has to be measured against it from here.
   *
   * MEASURED, AND THE TOP IS NOT THE BULGE APEX. `max.y` is **14.055301666259766**, not the
   * 13.853328328461815 crown: cue 3's two hinge barrels are r 0.220 with their axes ON the
   * shell line at z −11.400, where the arc reads 13.835301..., so their crowns stand
   * 14.055301... — 0.201973 m over the apex and **0.055302 m outside `keys.ts`'s y-max of 14**
   * for K0, K5 and K6. Every input is DESIGN's own (the arc through (0, 9) and (−19, 12.5),
   * cue 3's z −11.4 and r 0.22), so this is arithmetic, not a modelling choice, and it is
   * logged for `core` rather than fixed here: sinking the axis to the groove floor would read
   * 13.995301 and burying it to flush would delete a P0 cue. BUILD-PLAN §5's "13.85 ± 0.02"
   * clause grades the CROWN, which `profileAt(-12.2).y` reports, not this box.
   *
   * Outlines and anchors are excluded on purpose. The anchors are empty `Object3D`s and the
   * `LineSegments2` outlines are a SCREEN-space expansion of edges the meshes already own, so
   * including either would measure something other than the geometry. Visibility is ignored
   * too: `setLod` hides the controls and the badge, and the box must not move when
   * the tier does.
   */
  worldAABB(): THREE.Box3;
  /** DESIGN §9.3 mechanism 8. L2 drops the FEED, the LED and the badge detail. */
  setLod(level: 0 | 1 | 2): void;
  readonly triangles: number;
  /**
   * Fold another prop's outline into this one's single line draw and empty theirs (kitA4,
   * ERRATA 04:37: "printer ≤ 4, tape 1"). For the tape, which never moves and draws its
   * outline at the same 1.1 px. Returns the segments taken; a second call takes none.
   */
  adoptOutline(other: { outlines: THREE.Object3D | null }): number;
}

export const createPrinter: CreatePrinter = (m: Mats) => createPrinterKit(m);

export interface PrinterOpts {
  /** The ground skirt that closes the 0.3 m underside gap. Default true; false is the control. */
  skirt?: boolean;
}

export function createPrinterKit(m: Mats, opts: PrinterOpts = {}): PrinterKit {
  const root = new THREE.Object3D();
  root.name = 'printer';

  const body = new Mesher();
  const pts = profilePoints();
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  // ---- the shell: the section SWEPT along X (note 3: flat in X, not revolved) ------------
  // Three x-spans, so the slot's 8.600 aperture can be omitted from the middle one without
  // subdividing the rest of the sweep: the surface is cylindrical and needs no x segments.
  const halfSlot = SLOT_W / 2;
  const xs = [-HALF_W, -halfSlot, halfSlot, HALF_W];
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    for (let j = 0; j < xs.length - 1; j += 1) {
      const middle = j === 1;
      if (a.slot && middle) continue;                 // cue 4: the aperture, cut here
      const x0 = xs[j];
      const x1 = xs[j + 1];
      body.quad(V(x0, a.y, a.z), V(x1, a.y, a.z), V(x1, b.y, b.z), V(x0, b.y, b.z));
    }
  }

  // ---- the two side panels, as triangulated end caps -------------------------------------
  const contour = pts.map((p) => new THREE.Vector2(p.z, p.y));
  const faces = THREE.ShapeUtils.triangulateShape(contour, []);
  /**
   * `triangulateShape` hands back triangles in the CONTOUR'S OWN winding, and that winding is
   * whatever order `profilePoints()` happens to walk the section in — not something to assume.
   *
   * The mapping, worked out on a unit triangle rather than guessed: a contour that is CCW in
   * (z, y) gives A(0,0) B(1,0) C(0,1), which this loop emits as (x, 0, 0), (x, 0, 1), (x, 1, 0);
   * (B − A) × (C − A) = (−1, 0, 0). So a CCW contour yields a −X face normal, and the cap at
   * +X needs the REVERSED order. Shipped without this both caps came out inward-facing, and
   * with the material at `FrontSide` the printer's right panel was simply a hole — the
   * background showed through it inside the outline, which is how I caught it in the K0 still.
   */
  const flip = !THREE.ShapeUtils.isClockWise(contour);
  for (const [i0, i1, i2] of faces) {
    const a = pts[flip ? i2 : i0];
    const b = pts[i1];
    const c = pts[flip ? i0 : i2];
    body.tri(V(HALF_W, a.y, a.z), V(HALF_W, b.y, b.z), V(HALF_W, c.y, c.z));
    body.tri(V(-HALF_W, c.y, c.z), V(-HALF_W, b.y, b.z), V(-HALF_W, a.y, a.z));
  }

  // ---- cue 4: the slot throat -------------------------------------------------------------
  // The lips are on the shell; the walls run down to THROAT_Y and a floor closes it, so the
  // silhouette has no hole when the tape is filtered out by `?only=printer`.
  {
    const yF = filletY(SLOT_Z0);
    const yR = topArcY(SLOT_Z1);
    /*
     * WINDING (kitA3). `Mesher.quad` takes its normal from (b − a) × (c − a), and the four
     * walls below were all written inside-out until kitA3: forward +Z, rear −Z, right end +X,
     * left end −X — every one facing OUT of the throat. With the body at FrontSide the rear
     * wall, the one a K0 lens sees between the two lips, was culled, and the slot showed the
     * hollow shell's culled interior and then the SKY: a pale lilac bar along the tear bar
     * that read as flecks between the teeth. Hiding the 36 teeth left the bar in place, which
     * is how it was traced to the throat and not to the teeth. Each wall now faces INTO the
     * throat; the floor was already +Y.
     */
    // Forward wall, inner face toward −Z (into the throat).
    body.quad(V(halfSlot, THROAT_Y, SLOT_Z0), V(-halfSlot, THROAT_Y, SLOT_Z0),
      V(-halfSlot, yF, SLOT_Z0), V(halfSlot, yF, SLOT_Z0));
    // Rear wall, inner face toward +Z. This is the plane that reads as the dark aperture at
    // K0: the sun's azimuth is behind-left all the way to T 34, so a +Z face is a back face
    // and takes §1.7's deepest ink.
    body.quad(V(-halfSlot, THROAT_Y, SLOT_Z1), V(halfSlot, THROAT_Y, SLOT_Z1),
      V(halfSlot, yR, SLOT_Z1), V(-halfSlot, yR, SLOT_Z1));
    // The two ends of the aperture: the +X end faces −X and the −X end faces +X.
    body.quad(V(halfSlot, yR, SLOT_Z1), V(halfSlot, THROAT_Y, SLOT_Z1),
      V(halfSlot, THROAT_Y, SLOT_Z0), V(halfSlot, yF, SLOT_Z0));
    body.quad(V(-halfSlot, THROAT_Y, SLOT_Z1), V(-halfSlot, yR, SLOT_Z1),
      V(-halfSlot, yF, SLOT_Z0), V(-halfSlot, THROAT_Y, SLOT_Z0));
    // Floor.
    body.quad(V(-halfSlot, THROAT_Y, SLOT_Z0), V(halfSlot, THROAT_Y, SLOT_Z0),
      V(halfSlot, THROAT_Y, SLOT_Z1), V(-halfSlot, THROAT_Y, SLOT_Z1));
  }

  // ---- note 10: the four feet ------------------------------------------------------------
  /**
   * §1.3 insets each foot FOOT_INSET (0.6) from the two body faces it is nearest, and the
   * FOOT (1.2) box then runs INWARD from there — on z exactly as on x. The body is
   * z −19 .. 0, so:
   *
   *   front pair  outer edge z −0.600, inward is −Z  →  box z −1.800 .. −0.600
   *   rear  pair  outer edge z −18.400, inward is +Z →  box z −18.400 .. −17.200
   *
   * The rear span is the 12-03 fix. This loop ran BOTH pairs from `zc` to `zc − FOOT`, which
   * is inward only at the front; at the back it put the rear pair at z −19.600 .. −18.400,
   * 0.600 m BEHIND the z −19 back face and outside the body. Hidden at K0/M0 and visible at
   * K5/K6, and it widened the cast-shadow silhouette that `mat`'s §1.7 stipple band grades.
   */
  const xIn = HALF_W - FOOT_INSET;
  const zFront = -FOOT_INSET;
  const zRear = -(DEPTH - FOOT_INSET);
  const zSpans: ReadonlyArray<readonly [number, number]> = [
    [zFront - FOOT, zFront],
    [zRear, zRear + FOOT],
  ];
  for (const sx of [-1, 1]) {
    for (const [z0, z1] of zSpans) {
      const x1 = sx * xIn;
      const x0 = x1 - sx * FOOT;
      body.box(V(Math.min(x0, x1), 0, z0), V(Math.max(x0, x1), UNDERSIDE_Y, z1));
    }
  }

  // ---- kitA4: the skirt, flush with the four outer faces, ground to underside --------------
  if (opts.skirt !== false) {
    const D = DEPTH;
    const Hw = HALF_W;
    const u = UNDERSIDE_Y;
    body.quad(V(Hw, 0, 0), V(Hw, 0, -D), V(Hw, u, -D), V(Hw, u, 0));        // +X
    body.quad(V(-Hw, 0, -D), V(-Hw, 0, 0), V(-Hw, u, 0), V(-Hw, u, -D));    // −X
    body.quad(V(-Hw, 0, 0), V(Hw, 0, 0), V(Hw, u, 0), V(-Hw, u, 0));        // +Z, the front
    body.quad(V(Hw, 0, -D), V(-Hw, 0, -D), V(-Hw, u, -D), V(Hw, u, -D));    // −Z, the back
  }

  // ---- cue 3: the two hinge barrels ------------------------------------------------------
  const seamY = topArcY(LID_SEAM_Z);
  for (const sx of [-1, 1]) barrel(body, sx * BARREL_X, seamY, LID_SEAM_Z, BARREL_R, BARREL_L);

  // ---- cue 7: the panel seam on both side panels, z −0.06 .. −19 --------------------------
  // Note 11 calls for a scribe for the full depth. It is a FLUSH scribe — one outline segment
  // per panel, appended to the merged outline below — and no geometry. Until kitA3 it was a
  // 0.02-proud rib box, and a proud rib breaks the panel's silhouette wherever the panel is
  // the silhouette: at K0 the right panel's rear edge stepped out 1–2 device px over the
  // rib's 0.06 m height (rows 1096–1121 at dpr 2), a notch in the one line §1.7 most wants
  // clean. The front face keeps its real 0.06 V-groove (profile P2–P4), so the seam still
  // turns the corner as geometry where it is seen face-on.

  // ---- cue 4: the 36-tooth tear bar, in the BODY's buffer -----------------------------------
  // Same material as the body, so instancing it bought nothing but a draw call (kitA4: 04:37's
  // printer ≤ 4). 36 × 8 triangles. `setLod` can no longer drop them; they are 288 triangles.
  const toothLip = filletY(SLOT_Z0);
  for (let i = 0; i < TEETH; i += 1) {
    const x = -TEAR_BAR_W / 2 + TOOTH_BASE * (i + 0.5);
    const hb = TOOTH_BASE / 2;
    const z0 = SLOT_Z0 - TOOTH_THICK / 2;
    const z1 = SLOT_Z0 + TOOTH_THICK / 2;
    const A = V(x - hb, toothLip, z1);
    const B = V(x + hb, toothLip, z1);
    const C = V(x, toothLip + TOOTH_H, z1);
    const D = V(x - hb, toothLip, z0);
    const E = V(x + hb, toothLip, z0);
    const F = V(x, toothLip + TOOTH_H, z0);
    body.tri(A, B, C);
    body.tri(E, D, F);
    body.quad(D, E, B, A);                 // base
    body.quad(B, E, F, C);                 // right flank
    body.quad(D, A, C, F);                 // left flank
  }
  const bodyMat = m.make({ lit: PRINTER_LIT, bite: BITE.structure, grain: GRAIN.clean });
  const bodyMesh = new THREE.Mesh(body.geometry('printer.body'), bodyMat);
  bodyMesh.name = 'printer.bodyMesh';
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  root.add(bodyMesh);

  // ---- cue 5: FEED and LED ----------------------------------------------------------------
  const controls = new Mesher();
  puck(controls, CONTROL_X, FEED_Y, FEED_R, CONTROL_PROUD);
  puck(controls, CONTROL_X, LED_Y, LED_R, CONTROL_PROUD);
  // §1.3 asks for "emissive 1.0". InkPaper has no emissive channel; `unlit` renders the lit
  // albedo flat, with no terminator and no shade, which is what an emissive 1.0 surface looks
  // like under this shade law. §1.8's explicit shade is carried anyway so a later change of
  // `unlit` cannot silently fall back to the bite table.
  const hiMat = m.make({ lit: HI_LIT, shade: HI_SHADE, bite: BITE.highlighter, unlit: true, grain: GRAIN.clean });
  const controlMesh = new THREE.Mesh(controls.geometry('printer.controls'), hiMat);
  controlMesh.name = 'printer.controls';
  controlMesh.castShadow = false;
  controlMesh.receiveShadow = false;
  root.add(controlMesh);

  // ---- cue 6: the RCPT1 badge, instanced --------------------------------------------------
  const dots = badgeDots();
  const dotGeo = new THREE.CylinderGeometry(DOT_R, DOT_R, DOT_PROUD, 6, 1, false);
  dotGeo.name = 'printer.badgeDot';
  // The cylinder's axis is +Y by default; the badge stands off the left panel, so −X.
  dotGeo.rotateZ(Math.PI / 2);
  dotGeo.translate(-DOT_PROUD / 2, 0, 0);
  const badgeMat = m.make({ lit: BADGE_LIT, unlit: true, grain: GRAIN.clean });
  const badge = new THREE.InstancedMesh(dotGeo, badgeMat, dots.length);
  badge.name = 'printer.badge';
  badge.castShadow = false;
  badge.receiveShadow = false;
  {
    const mx = new THREE.Matrix4();
    dots.forEach((p, i) => { badge.setMatrixAt(i, mx.makeTranslation(p.x, p.y, p.z)); });
    badge.instanceMatrix.needsUpdate = true;
  }
  root.add(badge);

  // ---- anchors ----------------------------------------------------------------------------
  // `slot` is DESIGN §1.3 cue 4's datum (0, 9.000, −0.600) and the sheet's note 8 records
  // DELIBERATELY that it sits 0.542 below the shell line at that station — inside the throat.
  // `cam`'s K0/K5 checks and `core`'s `printerFace` patch both read it; moving it onto the
  // surface would move the hole anchor by half a metre. Keep it where DESIGN puts it.
  //
  // `baseL` / `baseR` ARE THE BODY'S TWO FRONT BASE CORNERS, (±7.250, 0, 0), and not the feet.
  // §3.1 grades "base L/R (.34 / .66, .78)" at K0 and "printer base L (.43, .66)" at K5, which
  // are SILHOUETTE fractions — and the feet are hidden at K0 (ERRATA 12-03), so they cannot be
  // the points those rows name. Measured on this build at K0 / 1440 × 900: the body corners
  // project to fx 0.34818747028401653 and 0.6514410399559216, inside §3.1's .34 / .66 ± .02,
  // while the foot CENTRES this anchor pair used to carry read 0.37684541 and 0.62698016 —
  // outside by 0.037 and 0.033, with no camera error involved, since every fx at K0 is correct
  // (ERRATA 12-03). The orchestrator's own corroborating ".3482 / .6514 base" is the corners,
  // so now it reproduces from the anchors instead of only from a hand-written projection.
  // NOTE FOR `core`: `stub/kit.ts:65` puts them at (±6.65, 0.15, −0.6), the foot's OUTER
  // corner — a third definition again. Aligning the stub is `core`'s call, not mine.
  const anchors = {
    slot: anchorAt('slot', 0, FRONT_TOP_Y, -0.6),
    top: anchorAt('top', 0, CROWN_Y, ARC_CZ),
    back: anchorAt('back', 0, REAR_TOP_Y, -DEPTH),
    baseL: anchorAt('baseL', -HALF_W, 0, 0),
    baseR: anchorAt('baseR', HALF_W, 0, 0),
    feed: anchorAt('feed', CONTROL_X, FEED_Y, CONTROL_PROUD),
    led: anchorAt('led', CONTROL_X, LED_Y, CONTROL_PROUD),
    badge: anchorAt('badge', -HALF_W, BADGE_Y, BADGE_Z),
    rollEnd: anchorAt('rollEnd', -HALF_W, ROLL_AXIS_Y, ARC_CZ),
    // §1.3's tape hangs at z 0.9 down the front face, y 3..9. The printer carries the anchor
    // because K1 frames "hanging tape face (.36, .13)" whether or not the tape is filtered in.
    hangFace: anchorAt('hangFace', 0, 6.0, 0.9),
  };
  for (const a of Object.values(anchors)) root.add(a);

  // ---- outlines ---------------------------------------------------------------------------
  // ONE merged LineSegments2 at §1.7's 1.1 device px: the body's and controls' edges, cue 7's
  // two scribes, cue 2's spiral, and — once `adoptOutline` has run — the tape's.
  const outlines = new THREE.Object3D();
  outlines.name = 'printer.outlines';
  root.add(outlines);
  root.updateWorldMatrix(false, true);
  // `edgeLinesFor` is typed as an Object3D and returns a LineSegments2 (EdgeLines.ts).
  const merged = edgeLinesFor([bodyMesh, controlMesh], { widthPx: WIDTH.prop }) as LineSegments2;
  const segs = (): number[] => {
    const start = merged.geometry.attributes.instanceStart as THREE.InterleavedBufferAttribute | undefined;
    return start ? Array.from(start.data.array as Float32Array) : [];
  };
  const spiral = rollEndSpiral(ROLL_PER_TURN, ROLL_TURN_ORDER);
  {
    const flat = segs();
    // Cue 7's scribe: from the V-groove's tip on each side panel (z −GROOVE, where the
    // panel's own contour sits at y 7.6) to the back face. The segments lie ON the panel; the
    // outline material's polygon offset is what every other coplanar edge here relies on.
    for (const sx of [-1, 1]) {
      flat.push(sx * HALF_W, PANEL_SEAM_Y, -GROOVE, sx * HALF_W, PANEL_SEAM_Y, -DEPTH);
    }
    // Cue 2's spiral, in the same draw at the prop's 1.1 px (it was a 0.9 px draw of its own),
    // LAST, turn by turn in ROLL_TURN_ORDER, so a level is a prefix of the instanced draw.
    for (const v of spiral) flat.push(v);
    merged.geometry.setPositions(flat);
    merged.userData.segments = flat.length / 6;
  }
  merged.name = 'printer.outline';
  outlines.add(merged);

  // ROLL_LEVELS: on every draw, the turns the roll end's size on screen can carry. The spiral is
  // the tail of the merged outline, so a level is `instanceCount` (total − the turns left out).
  const rollAt = new THREE.Vector3(-HALF_W, ROLL_AXIS_Y, ARC_CZ);
  const rollN = new THREE.Vector3(-1, 0, 0);
  const _c = new THREE.Vector3();
  const _p = new THREE.Vector3();
  const _n = new THREE.Vector3();
  const _db = new THREE.Vector2();
  let rollTurns: number = ROLL_TURNS;
  const fitRoll = (renderer: THREE.WebGLRenderer, camera: THREE.Camera): void => {
    const total = merged.userData.segments as number;
    const persp = (camera as THREE.PerspectiveCamera).isPerspectiveCamera;
    if (persp) {
      merged.updateWorldMatrix(true, false);
      _p.copy(rollAt).applyMatrix4(merged.matrixWorld);
      camera.getWorldPosition(_c);
      const dist = Math.max(_c.distanceTo(_p), 1e-3);
      _n.copy(rollN).transformDirection(merged.matrixWorld);
      const facing = _n.dot(_c.sub(_p).divideScalar(dist));
      renderer.getDrawingBufferSize(_db);
      const pxPerM = (_db.y * camera.projectionMatrix.elements[5]) / (2 * dist);
      rollTurns = facing > 0 ? rollTurnsFor(pxPerM, facing) : ROLL_LEVELS[0];
    } else {
      rollTurns = ROLL_TURNS;
    }
    merged.geometry.instanceCount = total - (ROLL_TURNS - rollTurns) * ROLL_PER_TURN;
  };
  // After the fork's own hook (the drawing-buffer resolution); three calls it, with the camera,
  // just before it reads `instanceCount` for this draw.
  const drawLines = merged.onBeforeRender.bind(merged);
  (merged as THREE.Object3D).onBeforeRender = (renderer, _scene, camera) => {
    drawLines(renderer);
    fitRoll(renderer, camera);
  };

  const triangles = body.triangles + controls.triangles
    + (dotGeo.index ? dotGeo.index.count / 3 : 0) * dots.length;

  const prop: PrinterKit = {
    root,
    anchors,
    outlines,
    arcRadius: ARC_R,
    triangles,
    profileAt(z: number) { return { z, y: topArcY(z) }; },
    worldAABB() {
      root.updateWorldMatrix(true, true);
      const box = new THREE.Box3();
      for (const o of [bodyMesh, controlMesh, badge]) box.expandByObject(o);
      return box;
    },
    setLod(level) {
      const detail = level < 2;
      controlMesh.visible = detail;
      badge.visible = detail;
    },
    adoptOutline(other: { outlines: THREE.Object3D | null }) {
      if (!other.outlines || other.outlines === outlines) return 0;
      root.updateWorldMatrix(true, false);
      const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
      const all = segs();
      const before = all.length / 6;
      // The spiral stays the TAIL (ROLL_LEVELS): the adopted lines go in ahead of it.
      const flat = all.slice(0, all.length - spiral.length);
      const v = new THREE.Vector3();
      const lines: THREE.Object3D[] = [];
      other.outlines.updateWorldMatrix(true, true);
      other.outlines.traverse((o) => {
        const g = (o as LineSegments2).geometry as LineSegmentsGeometry | undefined;
        const start = g?.attributes?.instanceStart as THREE.InterleavedBufferAttribute | undefined;
        if (!(o as LineSegments2).isLineSegments2 || !start) return;
        const m4 = toRoot.clone().multiply(o.matrixWorld);
        const a = start.data.array as Float32Array;
        for (let i = 0; i < a.length; i += 3) {
          v.set(a[i], a[i + 1], a[i + 2]).applyMatrix4(m4);
          flat.push(v.x, v.y, v.z);
        }
        lines.push(o);
      });
      if (!lines.length) return 0;
      for (const o of lines) {
        o.removeFromParent();
        ((o as LineSegments2).geometry as LineSegmentsGeometry).dispose();
      }
      // `setPositions` keeps faces only for an unchanged prefix, and the spiral's tail moved:
      // carry the faces of every segment ahead of it over by hand (the adopted and the spiral's
      // carry none, as before).
      const g = merged.geometry as LineSegmentsGeometry;
      const facesOld = (g.attributes.instanceFaceA as THREE.InterleavedBufferAttribute | undefined)?.data.array as Float32Array | undefined;
      const head = all.length - spiral.length;
      for (const x of spiral) flat.push(x);
      g.setPositions(flat);
      if (facesOld) {
        const faces = new Float32Array(flat.length);
        faces.set(facesOld.subarray(0, head));
        g.setFaces(faces);
      }
      merged.userData.segments = flat.length / 6;
      return flat.length / 6 - before;
    },
    dispose() {
      bodyMesh.geometry.dispose();
      controlMesh.geometry.dispose();
      badge.geometry.dispose();
      badge.dispose();
      merged.geometry.dispose();
      root.clear();
    },
  };
  return prop;
}
