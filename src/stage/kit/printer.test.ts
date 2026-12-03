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
import { createMats } from '../materials/InkPaperMaterial';
import {
  ARC_CY, ARC_CZ, ARC_R, CROWN_Y, DEPTH, FOOT, FOOT_INSET, FRONT_TOP_Y, HALF_W,
  LID_SEAM_Z, BARREL_R, DOT_PROUD, REAR_TOP_Y, SLOT_W, SLOT_Z0, SLOT_Z1, THROAT_Y,
  UNDERSIDE_Y, createPrinterKit,
} from './printer';

/** The distinct (x, z) of every body vertex standing on the ground — i.e. the four feet. */
function footprint(root: THREE.Object3D): { xs: number[]; zs: number[] } {
  const xs = new Set<number>();
  const zs = new Set<number>();
  root.traverse((o) => {
    if (o.name !== 'printer.bodyMesh') return;
    const a = (o as THREE.Mesh).geometry.getAttribute('position');
    for (let i = 0; i < a.count; i += 1) {
      if (Math.abs(a.getY(i)) > 1e-4) continue;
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

  it('leaves the 0.3 m underside gap the feet stand in', () => {
    expect(UNDERSIDE_Y).toBe(0.3);
    const { zs } = footprint(printer.root);
    expect(zs).toHaveLength(4);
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
