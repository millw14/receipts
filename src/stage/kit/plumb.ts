/**
 * src/stage/kit/plumb.ts — THE PLUMB LINE AND BOB. Owner `kitB`. DESIGN §1.3, §4.7.
 *
 * ```
 * Line    from (2.4, 4.1, 28.8) — the board's lower edge — to the bob's tip at y 0.03
 * Bob     cone r 0.25 × 0.6, tip DOWN
 * Line    fat line, 1.5 device px (DESIGN §1.7's third width, `WIDTH.plumb`)
 * Drop    T 24.8–25.6 on `--r-ease-slam`, then a damped ±2° swing that decays by T 26.6
 * ```
 *
 * `setDrop(k, swingDeg)` is pure in its two arguments: `k` is the drop, already eased by
 * `cam`'s timeline, and `swingDeg` is the swing's CURRENT angle, not its envelope — the decay
 * and the 7.4 rad/s of the swing are authored next to the ease that drives them.
 *
 * THE SWING IS ABOUT Z, so the bob moves in X. DESIGN says "a damped swing of ±2°" without an
 * axis. K3 looks down the road from (10.06, 1.42, 43.25) toward (2.46, 4.58, 26.45), so a
 * swing in X crosses the frame and a swing in Z moves almost straight toward the lens and
 * reads as nothing at all. The visible axis is the one chosen.
 *
 * 0.1 k tris: a 12-segment cone is 24 triangles and the line is not geometry.
 */
import * as THREE from 'three';
import { BITE, GRAIN } from '../materials/InkPaperMaterial';
import { OUTLINE_HEX, WIDTH, outlineMaterial } from '../materials/EdgeLines';
import { LineSegments2 } from '../materials/lines/LineSegments2';
import { LineSegmentsGeometry } from '../materials/lines/LineSegmentsGeometry';
import type { CreatePlumb, Mats, PlumbProp } from '../types';

/** DESIGN §1.3: "From (2.4, 4.1, 28.8) to the bob tip at y 0.03". */
export const PLUMB_AT: readonly [number, number, number] = [2.4, 4.1, 28.8];
export const BOB_R = 0.25;
export const BOB_H = 0.6;
export const TIP_Y = 0.03;
/** The swing's angular frequency, chosen so the ±2° decays over the ~1.0 s §4.7 allows. */
export const SWING_HZ = 7.4 / (2 * Math.PI);

const SOLID_LIT = '#D8D3CC';

export interface KitBPlumbProp extends PlumbProp {
  state(): { drop: number; swingDeg: number; tipY: number; lineLength: number };
}

/**
 * `satisfies CreatePlumb` rather than `: CreatePlumb`: the frozen contract type is checked in
 * full, and the richer return type survives for the dev harness and the acceptance
 * read-outs. Annotating the const would widen every caller back to the contract.
 */
export const createPlumb = ((m: Mats): KitBPlumbProp => {
  const root = new THREE.Object3D();
  root.name = 'plumb';
  root.position.set(PLUMB_AT[0], PLUMB_AT[1], PLUMB_AT[2]);

  // The pivot: the whole line-and-bob swings about the suspension point, which is the root.
  const pivot = new THREE.Object3D();
  pivot.name = 'plumb.pivot';
  root.add(pivot);

  const mat = m.make({ lit: SOLID_LIT, bite: BITE.structure, grain: GRAIN.clean });

  // The cone, tip DOWN: three's cone has its apex at +h/2, so it is flipped and then its
  // apex placed at the local origin, which makes the bob's own origin its TIP.
  const bobGeo = new THREE.ConeGeometry(BOB_R, BOB_H, 12, 1);
  bobGeo.rotateX(Math.PI);
  bobGeo.translate(0, BOB_H / 2, 0);
  const bob = new THREE.Mesh(bobGeo, mat);
  bob.name = 'plumb.bob';
  bob.castShadow = true;
  bob.receiveShadow = true;
  pivot.add(bob);

  /**
   * The line. One segment from the pivot down to the bob's top, rewritten in place: two
   * endpoints is 12 floats, so there is nothing to gain from a cleverer scheme and nothing
   * to allocate per frame.
   */
  const lineGeo = new LineSegmentsGeometry();
  lineGeo.setPositions(new Float32Array([0, 0, 0, 0, -1, 0]));
  const line = new LineSegments2(lineGeo, outlineMaterial(WIDTH.plumb, OUTLINE_HEX));
  line.name = 'plumb.line';
  line.renderOrder = 1;
  line.frustumCulled = false;
  pivot.add(line);
  const lineBuf = (lineGeo.attributes.instanceStart as THREE.InterleavedBufferAttribute).data;

  const anchorAt = (name: string, parent: THREE.Object3D, at: [number, number, number]) => {
    const o = new THREE.Object3D();
    o.name = `plumb.${name}`;
    o.position.set(at[0], at[1], at[2]);
    parent.add(o);
    return o;
  };
  const top = anchorAt('top', root, [0, 0, 0]);
  /** The bob's centre of mass, 0.3 above the tip. Rides the pivot, so it swings. */
  const bobA = anchorAt('bob', pivot, [0, 0, 0]);

  let drop = 0;
  let swingDeg = 0;

  function apply(): void {
    // At k = 0 the bob is tucked under the board's edge; at k = 1 its tip is at y 0.03.
    const tucked = -(BOB_H + 0.1);
    const landed = TIP_Y - PLUMB_AT[1];
    const tipLocalY = THREE.MathUtils.lerp(tucked, landed, THREE.MathUtils.clamp(drop, 0, 1));
    bob.position.y = tipLocalY;
    bobA.position.y = tipLocalY + BOB_H / 2;
    pivot.rotation.z = THREE.MathUtils.degToRad(swingDeg);
    pivot.updateMatrix();
    const a = lineBuf.array as Float32Array;
    a[0] = 0; a[1] = 0; a[2] = 0;
    a[3] = 0; a[4] = tipLocalY + BOB_H; a[5] = 0;
    lineBuf.needsUpdate = true;
  }

  const prop: KitBPlumbProp = {
    root,
    anchors: { top, bob: bobA },
    outlines: line,
    setDrop(k: number, deg: number) {
      drop = THREE.MathUtils.clamp(k, 0, 1);
      swingDeg = Number.isFinite(deg) ? deg : 0;
      apply();
    },
    state() {
      return {
        drop,
        swingDeg,
        // The world tip height, which is what §1.3's "bob tip at y 0.03" is measured on.
        tipY: PLUMB_AT[1] + bob.position.y * Math.cos(THREE.MathUtils.degToRad(swingDeg)),
        lineLength: Math.abs(bob.position.y + BOB_H),
      };
    },
    dispose() {
      bobGeo.dispose();
      lineGeo.dispose();
      root.clear();
    },
  };

  apply();
  return prop;
}) satisfies CreatePlumb;
