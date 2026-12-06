/**
 * src/stage/kit/printer.test.ts — owner `kitA`.
 *
 * The two numbers in DESIGN §1.3 note 10 that no in-page accept could see, and the top-arc
 * figures BUILD-PLAN §5's kitA row grades.
 *
 * WHY THE FEET NEED A UNIT TEST AT ALL. The rear pair stood 0.6 m BEHIND the z −19 back face
 * from Wave 1b until 12-03. Every acceptance command in the kitA row reads anchors, reveals,
 * tri counts or `profileAt`, and the feet are hidden at K0 and M0 — the two framings the row
 * actually screenshots — so the whole accept set passed with geometry outside the body. The
 * assertion that catches it is `worldAABB().min.z === −DEPTH`: nothing may sit behind the
 * back face, and the box is 0.6 m too deep the moment a foot does.
 *
 * `environment: node`, per `vitest.config.ts`. `createMats` builds `ShaderMaterial`s and needs
 * no GL context, and `printer.ts` touches no canvas — unlike `printBlocks.ts`, whose decal
 * sheets call `document.createElement`, which is why the `uPrintFront` aliasing is graded in
 * page by the row's own `--eval` and not from here.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createMats, sunDirFrom } from '../materials/InkPaperMaterial';
import {
  ARC_CY, ARC_CZ, ARC_R, CROWN_Y, DEPTH, FOOT, FOOT_INSET, FRONT_TOP_Y, HALF_W,
  LID_SEAM_Z, BARREL_R, DOT_PROUD, REAR_TOP_Y, SLOT_W, SLOT_Z0, SLOT_Z1, THROAT_Y,
  UNDERSIDE_Y, createPrinterKit, CONTROL_PROUD, CONTROL_X, FEED_R, FEED_Y, LED_R, LED_Y, PUCK_SEGS,
  ROLL_LIFT, ROLL_MIN_PITCH_PX, ROLL_PER_TURN, ROLL_R_IN, ROLL_R_OUT, ROLL_TURNS, ROLL_TURN_ORDER, rollEndSpiral,
  rollTurnsFor,
} from './printer';
import { createTapeKit } from './tape';

const onPerimeter = (x: number, z: number) =>
  Math.abs(Math.abs(x) - HALF_W) < 1e-4 || Math.abs(z) < 1e-4 || Math.abs(z + DEPTH) < 1e-4;

/**
 * The distinct (x, z) of every body vertex standing on the ground. `inner` keeps the vertices
 * inside the body's plan — the four feet — and drops the kitA4 skirt, which stands exactly on
 * the plan's perimeter; `!inner` keeps only the perimeter ones.
 */
function footprint(root: THREE.Object3D, inner = true): { xs: number[]; zs: number[] } {
  const xs = new Set<number>();
  const zs = new Set<number>();
  root.traverse((o) => {
    if (o.name !== 'printer.bodyMesh') return;
    const a = (o as THREE.Mesh).geometry.getAttribute('position');
    for (let i = 0; i < a.count; i += 1) {
      if (Math.abs(a.getY(i)) > 1e-4) continue;
      if (onPerimeter(a.getX(i), a.getZ(i)) === inner) continue;
      xs.add(Number(a.getX(i).toFixed(3)));
      zs.add(Number(a.getZ(i).toFixed(3)));
    }
  });
  return {
    xs: [...xs].sort((p, q) => p - q),
    zs: [...zs].sort((p, q) => p - q),
  };
}

describe('printer: §1.3 note 10, the four feet inset 0.6 from the body’s x and z extremes', () => {
  const printer = createPrinterKit(createMats());

  it('stands on exactly four 1.2 × 1.2 pads, at z −1.8..−0.6 and −18.4..−17.2', () => {
    const { xs, zs } = footprint(printer.root);
    // Two x bands (±5.45 .. ±6.65) and two z bands, so four distinct edges on each axis.
    expect(xs).toEqual([-6.65, -5.45, 5.45, 6.65]);
    expect(zs).toEqual([-18.4, -17.2, -1.8, -0.6]);
    // Said as the inset, not as the literals, so the spec is what is being asserted.
    expect(zs[0]).toBeCloseTo(-(DEPTH - FOOT_INSET), 12);        // rear, inset from z −19
    expect(zs[1]).toBeCloseTo(-(DEPTH - FOOT_INSET) + FOOT, 12); // and FOOT further INWARD
    expect(zs[3]).toBeCloseTo(-FOOT_INSET, 12);                  // front, inset from z 0
    expect(zs[2]).toBeCloseTo(-FOOT_INSET - FOOT, 12);
    expect(xs[3]).toBeCloseTo(HALF_W - FOOT_INSET, 12);
  });

  it('puts no geometry behind the back face — the 12-03 rear-foot regression', () => {
    const box = printer.worldAABB();
    expect(box.min.z).toBeCloseTo(-DEPTH, 6);
    // The pre-fix build read −19.6 here. Stated as a bound as well as an equality, because
    // the failure mode is "something protrudes", not "this number changed".
    expect(box.min.z).toBeGreaterThanOrEqual(-DEPTH - 1e-6);
    expect(box.min.y).toBeCloseTo(0, 6);                         // the feet reach the ground
    // The right panel IS the x extreme: cue 7's seam is a flush scribe since kitA3, not the
    // 0.02-proud rib that stepped the K0 silhouette, so nothing stands off it. Cue 6's badge
    // dots stand DOT_PROUD off the left panel, so the box is −(HALF_W + DOT_PROUD) there.
    expect(box.max.x).toBeCloseTo(HALF_W, 6);
    expect(box.min.x).toBeCloseTo(-(HALF_W + DOT_PROUD), 6);
  });

  it('keeps the 0.3 m underside the feet stand in, and builds the same four feet without the skirt', () => {
    expect(UNDERSIDE_Y).toBe(0.3);
    const bare = createPrinterKit(createMats(), { skirt: false });
    expect(footprint(bare.root)).toEqual(footprint(printer.root));
    expect(footprint(bare.root, false)).toEqual({ xs: [], zs: [] });
    bare.dispose();
  });
});

/**
 * THE SKIRT (kitA4, item 4): at the hero's low sun the 0.3 m gap under the body was a slot
 * the light went straight through, and the printer's long shadow carried a lit streak. The
 * claim graded here is geometric: every sun ray that enters the gap volume — the box
 * x ±7.25, y 0..0.3, z −19..0 — is stopped by the printer. A ray inside that volume can only
 * be stopped on its boundary or by what stands in it (the underside at y 0.3, the feet, the
 * skirt), so the test meshes only the body triangles that reach y ≤ 0.3. Rays start on the
 * ground outside the plan, on a 0.1 m grid out to 2.5 m (a ray at el 8° climbs the 0.3 m in
 * 2.13 m), at kitC's three hero azimuths and two elevations.
 */
describe('printer: the skirt closes the underside gap to the hero sun', () => {
  type Tri = [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const lowTris = (kit: ReturnType<typeof createPrinterKit>): Tri[] => {
    const out: Tri[] = [];
    kit.root.traverse((o) => {
      if (o.name !== 'printer.bodyMesh') return;
      const g = (o as THREE.Mesh).geometry;
      const a = g.getAttribute('position');
      const idx = g.index;
      const n = idx ? idx.count : a.count;
      for (let i = 0; i < n; i += 3) {
        const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(
          a as THREE.BufferAttribute, idx ? idx.getX(i + k) : i + k));
        if (Math.min(v[0].y, v[1].y, v[2].y) <= UNDERSIDE_Y + 1e-6) out.push(v as Tri);
      }
    });
    return out;
  };
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const pv = new THREE.Vector3();
  const tv = new THREE.Vector3();
  const qv = new THREE.Vector3();
  /** Möller–Trumbore, both sides: does the ray o + t d (t > 1e-6) hit the triangle? */
  const hits = (o: THREE.Vector3, d: THREE.Vector3, [a, b, c]: Tri): boolean => {
    e1.subVectors(b, a);
    e2.subVectors(c, a);
    pv.crossVectors(d, e2);
    const det = e1.dot(pv);
    if (Math.abs(det) < 1e-12) return false;
    const inv = 1 / det;
    tv.subVectors(o, a);
    const u = tv.dot(pv) * inv;
    if (u < -1e-9 || u > 1 + 1e-9) return false;
    qv.crossVectors(tv, e1);
    const v = d.dot(qv) * inv;
    if (v < -1e-9 || u + v > 1 + 1e-9) return false;
    return e2.dot(qv) * inv > 1e-6;
  };
  /** Does the ray enter the gap box at all? Slab test. */
  const entersGap = (o: THREE.Vector3, d: THREE.Vector3): boolean => {
    let t0 = 0;
    let t1 = Infinity;
    const lo = [-HALF_W, 0, -DEPTH];
    const hi = [HALF_W, UNDERSIDE_Y, 0];
    const oo = [o.x, o.y, o.z];
    const dd = [d.x, d.y, d.z];
    for (let k = 0; k < 3; k += 1) {
      if (Math.abs(dd[k]) < 1e-12) {
        if (oo[k] < lo[k] || oo[k] > hi[k]) return false;
        continue;
      }
      let a = (lo[k] - oo[k]) / dd[k];
      let b = (hi[k] - oo[k]) / dd[k];
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, b);
    }
    return t1 > t0 + 1e-6;
  };
  /** Gap rays, and how many of them nothing stops. */
  const sweep = (tris: Tri[], az: number, el: number): { rays: number; lit: number } => {
    const d = sunDirFrom(az, el);
    const o = new THREE.Vector3();
    let rays = 0;
    let lit = 0;
    for (let x = -HALF_W - 2.5; x <= HALF_W + 2.5 + 1e-9; x += 0.1) {
      for (let z = -DEPTH - 2.5; z <= 2.5 + 1e-9; z += 0.1) {
        if (Math.abs(x) < HALF_W && z > -DEPTH && z < 0) continue; // under the body
        o.set(x, 0.001, z);
        if (!entersGap(o, d)) continue;
        rays += 1;
        if (!tris.some((t) => hits(o, d, t))) lit += 1;
      }
    }
    return { rays, lit };
  };

  const shipped = lowTris(createPrinterKit(createMats()));
  const bareKit = createPrinterKit(createMats(), { skirt: false });
  const bare = lowTris(bareKit);
  bareKit.dispose();

  for (const az of [-13, -18, -23]) {
    for (const el of [8, 10]) {
      it(`stops every gap ray at az ${az}°, el ${el}°`, () => {
        const r = sweep(shipped, az, el);
        expect(r.rays).toBeGreaterThan(1000);
        expect(r.lit).toBe(0);
      });
    }
  }

  it('POSITIVE CONTROL: without the skirt, light passes under the body at az −13°, el 10°', () => {
    const r = sweep(bare, -13, 10);
    expect(r.rays).toBeGreaterThan(1000);
    // Measured at kitA4: 51 of 3,035 gap rays lit here (84/3,805 at el 8; 85–160 at az −18
    // and −23) against 0 for the shipped build at all six — rays that cut under a corner of
    // the plan and out of a side before climbing to the underside.
    expect(r.lit).toBeGreaterThan(0);
  });
});

describe('printer: the top arc, §1.3’s r 17.8 about (0, −3.91, −12.2)', () => {
  const printer = createPrinterKit(createMats());

  it('passes through both quoted top edges and apexes at 13.85', () => {
    expect(printer.profileAt(0).y).toBeCloseTo(FRONT_TOP_Y, 12);
    expect(printer.profileAt(-DEPTH).y).toBeCloseTo(REAR_TOP_Y, 12);
    expect(printer.profileAt(ARC_CZ).y).toBeCloseTo(13.85, 2);
    expect(printer.profileAt(ARC_CZ).y).toBe(CROWN_Y);
    expect(printer.arcRadius).toBeCloseTo(17.8, 1);
    expect(printer.arcRadius).toBe(ARC_R);
    expect(CROWN_Y).toBe(ARC_CY + ARC_R);
  });

  /**
   * The prop's own box is NOT the crown: cue 3's hinge barrels are r 0.22 with their axes on
   * the shell line, so they stand 0.202 m over the apex. Pinned here because it is the one
   * figure that puts this prop outside `keys.ts`'s frozen K0/K5/K6 shadow box (y-max 14), and
   * a silent change to it would hide that.
   */
  it('tops out at the hinge barrels, 0.055 m above the frozen shadow box’s y-max of 14', () => {
    const top = printer.worldAABB().max.y;
    const barrelCrown = printer.profileAt(LID_SEAM_Z).y + BARREL_R;
    expect(top).toBeCloseTo(barrelCrown, 4);
    expect(top).toBeGreaterThan(CROWN_Y);
    expect(top - CROWN_Y).toBeCloseTo(0.201973, 5);
    expect(top - 14).toBeCloseTo(0.055302, 5);
  });

  /**
   * §3.1's "base L/R" are SILHOUETTE fractions and the feet are hidden at K0, so these two
   * anchors carry the body's front base corners. Pinned because they moved on 12-03, off the
   * foot centres, and because `core`'s stub carries a third point again (±6.65, 0.15, −0.6).
   */
  it('puts baseL/baseR on the body’s front base corners, not on the feet', () => {
    const a = printer.anchors;
    expect(a.baseL.position.toArray()).toEqual([-HALF_W, 0, 0]);
    expect(a.baseR.position.toArray()).toEqual([HALF_W, 0, 0]);
    expect(a.slot.position.toArray()).toEqual([0, FRONT_TOP_Y, -0.6]);
    expect(a.top.position.toArray()).toEqual([0, CROWN_Y, ARC_CZ]);
    expect(a.back.position.toArray()).toEqual([0, REAR_TOP_Y, -DEPTH]);
    // Cue 5's two controls, and cues 2 and 6 on the LEFT panel at x −7.25.
    expect(a.feed.position.toArray()).toEqual([5.2, 2.6, 0.05]);
    expect(a.led.position.toArray()).toEqual([5.2, 4.0, 0.05]);
    expect(a.badge.position.x).toBe(-HALF_W);
    expect(a.rollEnd.position.x).toBe(-HALF_W);
    expect(a.rollEnd.position.z).toBe(ARC_CZ);
  });

  it('reports the same box whatever the LOD, because setLod only hides', () => {
    const before = printer.worldAABB().clone();
    printer.setLod(2);
    const after = printer.worldAABB();
    expect(after.min.toArray()).toEqual(before.min.toArray());
    expect(after.max.toArray()).toEqual(before.max.toArray());
    printer.setLod(0);
  });
});

/**
 * The slot throat's four walls face INTO the throat. kitA3: all four were wound outward, so at
 * FrontSide the rear wall a K0 lens sees between the lips was culled and the slot showed sky.
 */
describe('printer: cue 4’s slot throat is wound inward', () => {
  const printer = createPrinterKit(createMats());
  let body: THREE.Mesh | null = null;
  printer.root.traverse((o) => { if (o.name === 'printer.bodyMesh') body = o as THREE.Mesh; });

  /** Summed geometric normal of every body triangle whose three vertices satisfy `on`. */
  const faceNormal = (on: (v: THREE.Vector3) => boolean): THREE.Vector3 => {
    const g = (body as unknown as THREE.Mesh).geometry;
    const pos = g.getAttribute('position');
    const idx = g.index;
    const n = new THREE.Vector3();
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const tris = idx ? idx.count / 3 : pos.count / 3;
    for (let t = 0; t < tris; t += 1) {
      const i = idx ? [idx.getX(3 * t), idx.getX(3 * t + 1), idx.getX(3 * t + 2)] : [3 * t, 3 * t + 1, 3 * t + 2];
      a.fromBufferAttribute(pos, i[0]); b.fromBufferAttribute(pos, i[1]); c.fromBufferAttribute(pos, i[2]);
      if (![a, b, c].every(on)) continue;
      n.add(new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)));
    }
    return n;
  };
  const hs = SLOT_W / 2;
  const inThroat = (v: THREE.Vector3) => Math.abs(v.x) <= hs + 1e-6 && v.y >= THROAT_Y - 1e-6 && v.y < FRONT_TOP_Y + 1;
  const eps = 1e-6;

  it('rear wall +Z, forward wall −Z', () => {
    expect(faceNormal((v) => inThroat(v) && Math.abs(v.z - SLOT_Z1) < eps).z).toBeGreaterThan(0);
    expect(faceNormal((v) => inThroat(v) && Math.abs(v.z - SLOT_Z0) < eps).z).toBeLessThan(0);
  });

  it('the +X end faces −X and the −X end faces +X; the floor faces +Y', () => {
    const between = (v: THREE.Vector3) => v.z <= SLOT_Z0 + eps && v.z >= SLOT_Z1 - eps;
    expect(faceNormal((v) => inThroat(v) && between(v) && Math.abs(v.x - hs) < eps).x).toBeLessThan(0);
    expect(faceNormal((v) => inThroat(v) && between(v) && Math.abs(v.x + hs) < eps).x).toBeGreaterThan(0);
    expect(faceNormal((v) => between(v) && Math.abs(v.y - THROAT_Y) < eps).y).toBeGreaterThan(0);
  });
});

/** The draws a prop root makes: every visible Mesh, InstancedMesh, Line and LineSegments2. */
function draws(root: THREE.Object3D): string[] {
  const out: string[] = [];
  root.traverseVisible((o) => {
    if ((o as THREE.Mesh).isMesh || (o as THREE.Line).isLine) out.push(o.name || o.type);
  });
  return out.sort();
}

/** ERRATA 04:37: printer ≤ 4 draws, tape 1 — the tape's outline rides in the printer's. */
describe('printer: the 04:37 draw budget', () => {
  it('is four draws: body (with the teeth and skirt), controls, badge, one outline', () => {
    const printer = createPrinterKit(createMats());
    expect(draws(printer.root)).toEqual(
      ['printer.badge', 'printer.bodyMesh', 'printer.controls', 'printer.outline'].sort());
    printer.dispose();
  });

  it('adopts the tape outline: the tape then draws only its sheet, and no segment is lost', () => {
    const printer = createPrinterKit(createMats());
    const tape = createTapeKit(createMats());
    const segsOf = (root: THREE.Object3D) => {
      let n = 0;
      root.traverse((o) => {
        const st = ((o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined)?.attributes?.instanceStart;
        if (st) n += st.count;
      });
      return n;
    };
    const tapeLines = draws(tape.root).length;
    const pBefore = segsOf(printer.root);
    const tBefore = segsOf(tape.root);
    expect(tBefore).toBeGreaterThan(0);
    const added = printer.adoptOutline(tape);
    expect(added).toBe(tBefore);
    expect(segsOf(printer.root)).toBe(pBefore + tBefore);
    expect(segsOf(tape.root)).toBe(0);
    expect(draws(tape.root).length).toBe(tapeLines - 1);
    expect(draws(printer.root).length).toBe(4);
    // Idempotent: a second call finds nothing left to adopt.
    expect(printer.adoptOutline(tape)).toBe(0);
    printer.dispose();
    tape.dispose();
  });
});

/**
 * ERRATA 2026-12-05 10:40, K5 printer finish (art7 POLISH #11): "at dpr 2 the printer's buttons
 * read round (>= 32 segments, no new draw calls)". Counted on the shipped mesh: the distinct rim
 * vertices on each disc's front face, and the rim edges the outline draws from those faces.
 */
describe('printer: the FEED and LED discs read round (10:40)', () => {
  const printer = createPrinterKit(createMats());
  const controls = printer.root.getObjectByName('printer.controls') as THREE.Mesh;
  /** Distinct rim vertices of the disc at (CONTROL_X, cy) radius r on its front face (z = proud). */
  const rimSides = (pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, cy: number, r: number) => {
    const angles = new Set<number>();
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i) - CONTROL_X, y = pos.getY(i) - cy;
      if (Math.abs(pos.getZ(i) - CONTROL_PROUD) > 1e-6 || Math.abs(Math.hypot(x, y) - r) > 1e-5) continue;
      angles.add(Math.round(((Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI)) * 1e4) % 62832);
    }
    return angles.size;
  };

  it('tessellates each disc in >= 32 sides (48 shipped)', () => {
    const pos = controls.geometry.getAttribute('position');
    expect(PUCK_SEGS).toBeGreaterThanOrEqual(32);
    expect(rimSides(pos, FEED_Y, FEED_R)).toBe(PUCK_SEGS);
    expect(rimSides(pos, LED_Y, LED_R)).toBe(PUCK_SEGS);
  });

  it('POSITIVE CONTROL: the same count reads a 14-gon (the shipped r8 disc) as 14', () => {
    const g: number[] = [];
    for (let i = 0; i < 14; i += 1) {
      const a = (i / 14) * Math.PI * 2;
      g.push(CONTROL_X + FEED_R * Math.cos(a), FEED_Y + FEED_R * Math.sin(a), CONTROL_PROUD);
    }
    expect(rimSides(new THREE.Float32BufferAttribute(g, 3), FEED_Y, FEED_R)).toBe(14);
  });

  it('adds no draw: still the four printer draws, and the rim outline rounds with the faces', () => {
    expect(draws(printer.root)).toEqual(
      ['printer.badge', 'printer.bodyMesh', 'printer.controls', 'printer.outline'].sort());
    // The rim's 90° fold is an outline edge, one per side per disc: >= 2 × 32 segments lie on
    // the two front rims.
    const line = printer.root.getObjectByName('printer.outline') as THREE.Mesh;
    const st = line.geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute;
    const en = line.geometry.getAttribute('instanceEnd') as THREE.InterleavedBufferAttribute;
    const onRim = (i: number, cy: number, r: number) => [st, en].every((a) =>
      Math.abs(a.getZ(i) - CONTROL_PROUD) < 1e-4 && Math.abs(Math.hypot(a.getX(i) - CONTROL_X, a.getY(i) - cy) - r) < 1e-4);
    let feed = 0, led = 0;
    for (let i = 0; i < st.count; i += 1) {
      if (onRim(i, FEED_Y, FEED_R)) feed += 1;
      if (onRim(i, LED_Y, LED_R)) led += 1;
    }
    expect(feed).toBeGreaterThanOrEqual(32);
    expect(led).toBeGreaterThanOrEqual(32);
  });
});

/**
 * scene9 (3c): the roll-end spiral reads on every tier. It lies ROLL_LIFT PROUD of the left panel
 * (cue 2's 5 cm groove inset sat behind the panel by more than a faceless outline's pull at dpr 2,
 * and drew nothing at V 5.0 at 1440 dpr 2), and it is the TAIL of the merged outline, drawn as a
 * prefix of ROLL_TURN_ORDER sized to the roll end on screen (`rollTurnsFor`), so at M6 it is three
 * rings, not a blot. One draw at every level.
 */
describe('printer: the roll end reads on every tier (scene9 3c)', () => {
  const merged = (root: THREE.Object3D): THREE.Mesh => {
    let m: THREE.Mesh | null = null;
    root.traverse((o) => { if (o.name === 'printer.outline') m = o as THREE.Mesh; });
    if (!m) throw new Error('no merged outline');
    return m;
  };
  const tail = (g: THREE.BufferGeometry, n: number): number[] => {
    const a = (g.attributes.instanceStart as THREE.InterleavedBufferAttribute).data.array as Float32Array;
    return Array.from(a.subarray(a.length - n));
  };

  it('lies proud of the left panel, every vertex', () => {
    const s = rollEndSpiral(ROLL_PER_TURN, ROLL_TURN_ORDER);
    expect(s.length).toBe(ROLL_TURNS * ROLL_PER_TURN * 6);
    // round at dpr 2 (r11 checker POLISH): the outer turn's sagitta under a centimetre
    expect(ROLL_PER_TURN).toBeGreaterThanOrEqual(36);
    expect(ROLL_R_OUT * (1 - Math.cos(Math.PI / ROLL_PER_TURN))).toBeLessThan(0.01);
    // POSITIVE CONTROL: the 24 it had left a 3 cm point on the outer ring
    expect(ROLL_R_OUT * (1 - Math.cos(Math.PI / 24))).toBeGreaterThan(0.03);
    for (let i = 0; i < s.length; i += 3) expect(s[i]).toBeCloseTo(-HALF_W - ROLL_LIFT, 9);
    expect(-HALF_W - ROLL_LIFT).toBeLessThan(-HALF_W);
  });

  it('turns in ROLL_TURN_ORDER: the outer ring, then the inner and middle, then the rest', () => {
    expect([...ROLL_TURN_ORDER].sort((a, b) => a - b)).toEqual([...Array(ROLL_TURNS).keys()]);
    expect(ROLL_TURN_ORDER.slice(0, 3)).toEqual([10, 0, 5]);
    // The natural order is the same spiral (same segment set), only reordered.
    const key = (a: number[]) => {
      const out: string[] = [];
      for (let i = 0; i < a.length; i += 6) out.push(a.slice(i, i + 6).map((v) => v.toFixed(5)).join(','));
      return out.sort();
    };
    expect(key(rollEndSpiral(ROLL_PER_TURN, ROLL_TURN_ORDER))).toEqual(key(rollEndSpiral(ROLL_PER_TURN)));
  });

  it('rollTurnsFor: full at V 5.0 dpr 2, three rings at M6 dpr 3, the outer ring further out', () => {
    // V 5.0, 1440 x 900 dpr 2: 61 m, |n·v| 0.41, 63 device px per metre (measured on the page).
    expect(rollTurnsFor(63, 0.41)).toBe(ROLL_TURNS);
    // M6, 390 x 844 dpr 3: 218.6 m, |n·v| 0.54, 9.2 device px per metre.
    expect(rollTurnsFor(9.2, 0.54)).toBe(3);
    expect(rollTurnsFor(2, 0.54)).toBe(1);
    // Positive control: the full spiral at M6 would put a line every ~1.1 device px.
    expect(((ROLL_R_OUT - ROLL_R_IN) / ROLL_TURNS) * 9.2 * 0.54).toBeLessThan(ROLL_MIN_PITCH_PX);
  });

  it('is the merged outline\'s tail before and after adopting the tape, faces kept ahead of it', () => {
    const printer = createPrinterKit(createMats());
    const tape = createTapeKit(createMats());
    const m = merged(printer.root);
    const s = rollEndSpiral(ROLL_PER_TURN, ROLL_TURN_ORDER);
    expect(tail(m.geometry, s.length)).toEqual(Array.from(new Float32Array(s)));
    const faced = () => {
      const f = (m.geometry.attributes.instanceFaceA as THREE.InterleavedBufferAttribute).data.array as Float32Array;
      let n = 0;
      for (let i = 0; i < f.length; i += 6) if (f[i] || f[i + 1] || f[i + 2] || f[i + 3] || f[i + 4] || f[i + 5]) n += 1;
      return n;
    };
    const facedBefore = faced();
    expect(facedBefore).toBeGreaterThan(100);
    expect(printer.adoptOutline(tape)).toBeGreaterThan(0);
    expect(tail(m.geometry, s.length)).toEqual(Array.from(new Float32Array(s)));
    expect(faced()).toBe(facedBefore);
    printer.dispose();
    tape.dispose();
  });

  it('draws a prefix sized on screen, in the same one draw', () => {
    const printer = createPrinterKit(createMats());
    const m = merged(printer.root);
    printer.root.updateMatrixWorld(true);
    const total = (m.geometry.attributes.instanceStart as THREE.InterleavedBufferAttribute).count;
    const renderer = { getDrawingBufferSize: (v: THREE.Vector2) => v.set(1170, 2532) } as unknown as THREE.WebGLRenderer;
    // M6's lens: 11 css px for the 3.6 m outer radius at 218.6 m on an 844 px tall hole (P11 1.585).
    const cam = new THREE.PerspectiveCamera(64, 390 / 844, 1, 2000);
    const draw = (x: number, y: number, z: number): number => {
      cam.position.set(x, y, z);
      cam.lookAt(-HALF_W, 9.7, -12.2);
      cam.updateMatrixWorld(true);
      m.onBeforeRender(renderer, new THREE.Scene(), cam, m.geometry, m.material as THREE.Material, null as unknown as THREE.Group);
      return (m.geometry as THREE.InstancedBufferGeometry).instanceCount;
    };
    expect(draw(-40, 10, -12)).toBe(total);                                          // near, square on
    expect(draw(-124.3, 193.8, 2.2)).toBe(total - (ROLL_TURNS - 3) * ROLL_PER_TURN);  // M6's eye
    expect(draw(-1200, 900, 0)).toBe(total - (ROLL_TURNS - 1) * ROLL_PER_TURN);      // far
    expect(draw(40, 10, -12)).toBe(total - (ROLL_TURNS - 1) * ROLL_PER_TURN);        // behind the panel
    expect(draws(printer.root).length).toBe(4);
    printer.dispose();
  });
});
