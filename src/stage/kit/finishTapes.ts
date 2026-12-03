/**
 * src/stage/kit/finishTapes.ts — THE FINISH RIBBONS. Owner `kitB`. DESIGN §1.3, §4.8.
 *
 * ```
 * Ribbons  0.12 m TALL. Target at y 14.2 (green), stop at y 3.4 (red)
 * Poles    r 0.12, ONLY at the two ends of each ribbon: z 33.5 and 80.0, x ±4.4.
 *          There are no intermediate poles
 * Rise     T 27.2–28.0
 * Snap     at z 68.1 the TARGET ribbon's two halves fall flat onto the tape — rotate
 *          about X until y 0.05, 0.6 s on `--r-ease-slam`, with a 3° settle — rather than
 *          swinging down through the chart
 * Ink      outcome ink only from beat 4, through `uOutcomeInk`
 * ```
 *
 * ---------------------------------------------------------------------------------------
 * THE LAYOUT, READ OUT IN FULL, BECAUSE §1.3's ROW IS AMBIGUOUS AND THE STUB READ IT THE
 * OTHER WAY.
 *
 * "Poles only at the two ends of each ribbon: z 33.5 and 80.0, x ±4.4" is four pole
 * positions. Two readings fit: a ribbon ACROSS the road between x −4.4 and x +4.4 (so two
 * ribbons per level, at z 33.5 and at z 80.0), or a ribbon ALONG the road from z 33.5 to
 * z 80.0 (so two ribbons per level, at x −4.4 and x +4.4). §4.8 settles it: the snap happens
 * **at z 68.1**, candle 31's z, and breaks "the target ribbon's two halves". A ribbon at
 * z 33.5 or z 80.0 has nothing at z 68.1 to break, so the ribbons run ALONG the road and
 * each one breaks where candle 31 crosses it. Four poles, four ribbons, five ribbon pieces
 * once the target pair is cut at z 68.1.
 *
 * "Rotate about X until y 0.05" is read as the rotation that LAYS THE RIBBON DOWN. A ribbon
 * running along Z is 0.12 m tall in Y and thin in X; a right-handed rotation about +X would
 * stand its long axis upright, which is the opposite of "lying flat on the tape". The axis
 * that lays it flat is its own long axis, Z. DESIGN says "about X" for the gate, the board,
 * the slips and this, so the phrase is read throughout as "about the horizontal axis that
 * lays it down", and the half ALSO translates from y 14.2 to y 0.05 — a rigid rotation about
 * a pole hinge cannot put a 34.6 m span on the ground, it can only dip one end of it.
 *
 * The halves stay at x ±4.4, which is 0.4 m outside the 8.0 m tape, so "onto the tape" is
 * 0.4 m of poetic licence. x ±4.4 and y 0.05 are both stated numbers; the inconsistency
 * between them is DESIGN's and is recorded rather than split.
 * ---------------------------------------------------------------------------------------
 */
import * as THREE from 'three';
import { BITE, GRAIN } from '../materials/InkPaperMaterial';
import { OUTLINE_HEX, THRESHOLD_PROP_DEG, WIDTH, outlineMaterial } from '../materials/EdgeLines';
import { LineSegments2 } from '../materials/lines/LineSegments2';
import { LineSegmentsGeometry } from '../materials/lines/LineSegmentsGeometry';
import { GREEN, RED, STAND_IN, candleZ, type OutcomeInk } from './candles';
import { FIRST_TOUCH } from '../story';
import type { CreateFinishTapes, FinishTapesProp, Mats } from '../types';

/** DESIGN §1.3: the ribbons are 0.12 m tall. */
export const RIBBON_H = 0.12;
/** DESIGN §1.3: the target at y 14.2 (= `candleY(+8 %)`) and the stop at y 3.4 (= −4 %). */
export const TARGET_Y = 14.2;
export const STOP_Y = 3.4;
/** DESIGN §1.3: poles r 0.12, at x ±4.4, z 33.5 and 80.0, and nowhere else. */
export const POLE_R = 0.12;
export const POLE_X = 4.4;
export const Z0 = 33.5;
export const Z1 = 80.0;
/** DESIGN §4.8: candle 31's z — where the target ribbon is cut. */
export const SNAP_Z = candleZ(FIRST_TOUCH);
/** DESIGN §4.8: the snapped halves lie flat on the tape at y 0.05, with a 3° settle. */
export const FLAT_Y = 0.05;
export const SETTLE_DEG = 3;
/** The ribbon's thickness across the road: a 2 cm paper band seen edge-on. */
const RIBBON_T = 0.02;

const POLE_LIT = '#D8D3CC';

export interface KitBFinishTapesProp extends FinishTapesProp {
  /**
   * DESIGN §4.8: "Ribbons show outcome ink only from beat 4 (`uOutcomeInk`)."
   *
   * An EXTRA member: BUILD-PLAN §4's `FinishTapesProp` is `setRaise` and `setSnap` only, so
   * the frozen contract gives the ribbons no way to be told that beat 4 has started even
   * though §1.3 and §4.8 both say they are gated on `uOutcomeInk`. Rather than reach into
   * `createCandles` for a shared uniform object — which would make the ribbons' ink depend on
   * a prop they have no reference to — the setter is added here and `road` calls it beside
   * `candles.setOutcomeInk`. Flagged in REQUESTS as a one-line contract addition.
   */
  setOutcomeInk(k: number): void;
  state(): {
    raise: number; snap: number;
    targetY: number; stopY: number;
    halves: Array<{ side: number; which: 'near' | 'far'; y: number; rollDeg: number; length: number }>;
    draws: number;
  };
}

/**
 * `satisfies CreateFinishTapes` rather than `: CreateFinishTapes`: the frozen contract type is checked in
 * full, and the richer return type survives for the dev harness and the acceptance
 * read-outs. Annotating the const would widen every caller back to the contract.
 */
export const createFinishTapes = ((m: Mats): KitBFinishTapesProp => {
  const root = new THREE.Object3D();
  root.name = 'finishTapes';

  const uOutcomeInk = { value: 0 };

  const ribbonMat = (ink: OutcomeInk) => m.make({
    lit: ink.lit,
    shade: ink.shade,
    bite: BITE.explicit,          // §1.8: the candle/outcome inks carry an explicit shade
    grain: GRAIN.clean,
    outcome: { standIn: STAND_IN, uOutcomeInk },
  });
  const greenMat = ribbonMat(GREEN);
  const redMat = ribbonMat(RED);
  const poleMat = m.make({ lit: POLE_LIT, bite: BITE.structure, grain: GRAIN.clean });

  // ---- the four poles, one instanced draw ------------------------------------------------
  // Authored as a unit cylinder from y 0..1 so one geometry carries the rise.
  const poleGeo = new THREE.CylinderGeometry(POLE_R, POLE_R, 1, 8, 1, true);
  poleGeo.translate(0, 0.5, 0);
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, 4);
  poles.name = 'finishTapes.poles';
  poles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  poles.castShadow = true;
  poles.receiveShadow = true;
  poles.frustumCulled = false;
  root.add(poles);
  const POLE_AT: Array<[number, number]> = [[-POLE_X, Z0], [POLE_X, Z0], [-POLE_X, Z1], [POLE_X, Z1]];

  // ---- the ribbons ------------------------------------------------------------------------
  /**
   * Five pieces: the two stop ribbons run the whole span, and each of the two target ribbons
   * is cut at z 68.1 into a NEAR half (z 33.5 → 68.1) and a FAR half (z 68.1 → 80.0). Each
   * half is authored as a unit box in z, parented to a hinge at its own OUTER pole, so the
   * roll and the drop are two numbers on that hinge and nothing else.
   */
  interface Half {
    side: number; which: 'near' | 'far';
    hinge: THREE.Object3D; mesh: THREE.Mesh; length: number;
  }
  const halves: Half[] = [];
  const stops: THREE.Mesh[] = [];
  const stopHinges: THREE.Object3D[] = [];

  const unit = new THREE.BoxGeometry(RIBBON_T, RIBBON_H, 1);
  unit.translate(0, 0, 0.5);        // origin at the piece's hinge end

  for (const side of [-1, 1]) {
    for (const which of ['near', 'far'] as const) {
      const hinge = new THREE.Object3D();
      hinge.name = `finishTapes.hinge.${side < 0 ? 'L' : 'R'}.${which}`;
      // The near half hinges at z 33.5 and runs toward +Z; the far half hinges at z 80.0 and
      // runs toward −Z, so both pivot at a pole and both free ends meet at z 68.1.
      hinge.position.set(side * POLE_X, TARGET_Y, which === 'near' ? Z0 : Z1);
      hinge.rotation.order = 'ZYX';
      if (which === 'far') hinge.rotation.y = Math.PI;
      root.add(hinge);
      const length = which === 'near' ? SNAP_Z - Z0 : Z1 - SNAP_Z;
      const mesh = new THREE.Mesh(unit, greenMat);
      mesh.name = `finishTapes.target.${side < 0 ? 'L' : 'R'}.${which}`;
      mesh.scale.set(1, 1, length);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      hinge.add(mesh);
      halves.push({ side, which, hinge, mesh, length });
    }

    /**
     * THE STOP RIBBON GETS A HINGE TOO, AND IT HAS TO. The first version hung the stop mesh
     * straight off `root` at y 3.4 and baked its outline into root space beside it; `apply`
     * then moved the MESH and left the OUTLINE at full height. Shot at K3/T 26.4, with the
     * ribbons still down: a 46 m outlined bar hung in mid-air at y 3.4 and cut diagonally
     * across the Mark board. Mesh and outline now share one node, so one `position.y` and one
     * `visible` move both.
     */
    const stopHinge = new THREE.Object3D();
    stopHinge.name = `finishTapes.hinge.stop.${side < 0 ? 'L' : 'R'}`;
    stopHinge.position.set(side * POLE_X, 0, Z0);
    root.add(stopHinge);

    const stop = new THREE.Mesh(unit, redMat);
    stop.name = `finishTapes.stop.${side < 0 ? 'L' : 'R'}`;
    stop.scale.set(1, 1, Z1 - Z0);
    stop.castShadow = true;
    stop.receiveShadow = true;
    stopHinge.add(stop);
    stops.push(stop);
    stopHinges.push(stopHinge);
  }

  // ---- outlines: one merged object, static in each piece's own frame ----------------------
  function outlineOf(mesh: THREE.Mesh, parent: THREE.Object3D, name: string): LineSegments2 {
    const edges = new THREE.EdgesGeometry(mesh.geometry, THRESHOLD_PROP_DEG);
    const a = edges.attributes.position;
    const pts: number[] = [];
    const v = new THREE.Vector3();
    for (let i = 0; i < a.count; i += 1) {
      v.fromBufferAttribute(a, i).multiply(mesh.scale).add(mesh.position);
      pts.push(v.x, v.y, v.z);
    }
    edges.dispose();
    const geo = new LineSegmentsGeometry().setPositions(pts);
    const lines = new LineSegments2(geo, outlineMaterial(WIDTH.prop, OUTLINE_HEX));
    lines.name = name;
    lines.renderOrder = 1;
    parent.add(lines);
    return lines;
  }
  const lineObjs: LineSegments2[] = [];
  for (const h of halves) lineObjs.push(outlineOf(h.mesh, h.hinge, `${h.mesh.name}.outline`));
  stops.forEach((stop, i) => lineObjs.push(outlineOf(stop, stopHinges[i], `${stop.name}.outline`)));

  // ---- anchors -----------------------------------------------------------------------------
  const anchorAt = (name: string, at: [number, number, number]) => {
    const o = new THREE.Object3D();
    o.name = `finishTapes.${name}`;
    o.position.set(at[0], at[1], at[2]);
    root.add(o);
    return o;
  };
  const tpStart = anchorAt('tpStart', [0, TARGET_Y, Z0]);
  const tpEnd = anchorAt('tpEnd', [0, TARGET_Y, Z1]);
  const slStart = anchorAt('slStart', [0, STOP_Y, Z0]);

  // ---- state --------------------------------------------------------------------------------
  let raise = 0;
  let snap = 0;
  const _mat4 = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();

  function apply(): void {
    const k = THREE.MathUtils.clamp(raise, 0, 1);
    const sn = THREE.MathUtils.clamp(snap, 0, 1);

    // The poles rise with the ribbons, to the TARGET height: one pole carries both levels.
    _q.identity();
    POLE_AT.forEach(([x, z], i) => {
      _p.set(x, 0, z);
      _s.set(1, Math.max(TARGET_Y * k, 1e-4), 1);
      poles.setMatrixAt(i, _mat4.compose(_p, _q, _s));
    });
    poles.instanceMatrix.needsUpdate = true;
    poles.visible = k > 0;

    // The stop ribbons just rise to y 3.4, mesh and outline together on one hinge.
    for (const h of stopHinges) {
      h.position.y = STOP_Y * k;
      h.updateMatrix();
      h.visible = k > 0;
    }

    // The target halves rise to y 14.2, then fall: a roll of 90° about their own long axis
    // plus a drop to y 0.05, with a 3° settle over the last fifth of the snap.
    const settle = sn > 0.8 ? SETTLE_DEG * (1 - (sn - 0.8) / 0.2) : 0;
    for (const h of halves) {
      const y = THREE.MathUtils.lerp(TARGET_Y * k, FLAT_Y, sn);
      h.hinge.position.y = y;
      // The roll is about the piece's own +Z (its long axis), which after the far half's
      // 180° yaw is still its own long axis — hence `rotation.z` on both.
      h.hinge.rotation.z = THREE.MathUtils.degToRad(90 * sn + settle);
      h.hinge.updateMatrix();
      h.hinge.visible = k > 0;
    }
  }

  const prop: KitBFinishTapesProp = {
    root,
    anchors: { tpStart, tpEnd, slStart },
    outlines: lineObjs[0],
    setRaise(k: number) {
      raise = THREE.MathUtils.clamp(k, 0, 1);
      apply();
    },
    setSnap(k: number) {
      snap = THREE.MathUtils.clamp(k, 0, 1);
      apply();
    },
    /** DESIGN §4.8: "Ribbons show outcome ink only from beat 4". */
    setOutcomeInk(k: number) {
      uOutcomeInk.value = THREE.MathUtils.clamp(k, 0, 1);
    },
    state() {
      return {
        raise,
        snap,
        targetY: halves[0].hinge.position.y,
        // The stop ribbon rides its hinge now, so the height is read there and not off the
        // mesh, which sits at the hinge origin.
        stopY: stopHinges[0].position.y,
        halves: halves.map((h) => ({
          side: h.side,
          which: h.which,
          y: h.hinge.position.y,
          rollDeg: THREE.MathUtils.radToDeg(h.hinge.rotation.z),
          length: h.length,
        })),
        draws: 1 + 4 + 2,
      };
    },
    dispose() {
      poleGeo.dispose();
      poles.dispose();
      unit.dispose();
      for (const lines of lineObjs) lines.geometry.dispose();
      root.clear();
    },
  };

  apply();
  return prop;
}) satisfies CreateFinishTapes;
