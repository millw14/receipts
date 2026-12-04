/**
 * src/stage/kit/finishTapes.ts — THE FINISH RIBBONS. Owner `kitB`. DESIGN §1.3, §4.8.
 *
 * ```
 * Ribbons  0.12 m TALL. Target at y 14.2 (green), stop at y 3.4 (red)
 * Poles    r 0.12, ONLY at the two ends of each ribbon: z 33.5 and 80.0, x ±4.4.
 *          There are no intermediate poles
 * Rise     T 27.2–28.0
 * Snap     at z 68.1 the TARGET ribbon BREAKS (ERRATA 2026-12-03 21:21): it flashes `hiWorld`
 *          for 0.1 s, then each half recoils to its OWN pole on `--r-ease-slam` and hangs
 *          from the pole top with a 3° settle. The whole snap is 0.6 s (SNAP_S, ERRATA
 *          2026-12-04 01:16 (j)). No half ever crosses the candle band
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
 * THE SNAP IS A BROKEN FINISH TAPE, NOT A FALL (ERRATA 2026-12-03 21:21; kitB3). §4.8 asked
 * the halves to "fall flat onto the tape rather than swinging down through the chart". No path
 * from y 14.2 to the tape avoids the chart in projection from a near-side camera, and the
 * 1b-b-r art director watched a dark bar sweep through candles 0–15. So the target ribbon
 * BREAKS where candle 31 touches it, and each half does what a cut finish tape does:
 *
 *   flash   sn 0 → 1/6 (0.1 s): both target ribbons flash `hiWorld` `#E9E64A`, still whole
 *           in shape. The colour falls back to the green over the next 0.05 s.
 *   recoil  the free end kicks 1.5 m up off the line in 0.025 s (an ease-out, so it is
 *           clear before it travels) and flies back to its OWN pole on `--r-ease-slam`,
 *           shortening to a 0.3 m stub, so it leaves the chart's top edge upward and never
 *           passes over a candle.
 *   hang    at the pole the stub drops (also on slam: it is a fall) to a 3 m tail hanging
 *           plumb beside the pole top, the hinge sliding 0.18 m off the pole's axis so the
 *           tail hangs BESIDE the r 0.12 post rather than inside it. It swings through
 *           vertical into the post and bounces 3° back (the 3° settle), then hangs.
 *
 * Inside this file and not in the driver: `setSnap(k)` takes the LINEAR progress of the
 * snap window (SNAP_S 0.6: chapters.ts's CANDLE_31_T → +SNAP_DUR, which cam4 lands at 0.6),
 * and every ease is applied here.
 *
 * ONE COLOURED LINE PER RIBBON. The ribbons are 0.12 m bands seen nearly edge-on; with all
 * twelve box edges outlined each drew as a coloured strip between two ink lines, and the
 * x ±4.4 pair drew a four-line wireframe box around the chart. Only the near (x −4.4)
 * pieces carry outlines now, and only their short END CAPS; the far (x +4.4) pieces draw one
 * renderOrder behind with no outline at all; and a half that has settled hides its caps.
 * ---------------------------------------------------------------------------------------
 */
import * as THREE from 'three';
import { EASE } from '../../design/tokens';
import { BITE, GRAIN, shadeOf } from '../materials/InkPaperMaterial';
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
/** DESIGN §4.8: candle 31's z — where the target ribbon breaks. */
export const SNAP_Z = candleZ(FIRST_TOUCH);
/**
 * ERRATA 2026-12-03 21:21: the whole snap is 0.6 path-s and opens on a 0.1 s `hiWorld` flash.
 * The driver passes LINEAR progress over the snap window; FLASH_K is the flash's share of it.
 * ERRATA 2026-12-04 01:16 (j): back to the ruled 0.6, landing in the same integration as
 * `cam4`'s chapters.ts SNAP_DUR 0.6 (CANDLE_31_T → +0.6). Until that merge the shipped
 * timeline drives this over +0.4, which plays the 0.1 s flash as 0.067 s; the kitb harness
 * already drives the ruled 0.6 window.
 */
export const SNAP_S = 0.6;

/**
 * The target and stop ribbons cast NO shadow (and since polish 1 nor do the poles). kitB4, ERRATA 2026-12-04
 * 01:18 (d), the "violet chart-shaped cast shadow" at M4. Measured on `/?shot=1` at M4
 * (390 × 844, T 31.9) by toggling and diffing the rendered frame (`scr/out/kitB4/tools/
 * shadowdiff.js`): the six ribbons' shadows were 1179 changed px, laid on the road as a second,
 * violet set of target and stop lines under the chart — the shape of the chart, in the wrong
 * ink; the poles' were 217 px. None of it lands on a candle (0 px on the candles' own
 * coverage; the candles' self-shadow is 85 px either way); the positive control, hiding the
 * candles, changes 10 924 px. A ribbon is a 0.1 m tape: its shadow says nothing the ribbon does
 * not, and it doubles the chart's two key lines.
 */
export const RIBBONS_CAST_SHADOW = false;

/**
 * The four poles cast NO shadow either (kitB4 polish 1). From T 40 on the sun stands 33–37° up at
 * az −126 → −137 and each 14.2 m pole throws a 20 m violet line across the road: four thin
 * violet strokes through the crane (scroll 12060) and the aerial (13230), the verifier's "long
 * thin violet lines". A pole is a 0.24 m stick that holds a tape; its shadow carries nothing.
 * Measured with the candles' change below in `scr/out/kitB4/tools/violet.mjs` (deep-violet
 * share of the frame, before → after).
 */
export const POLES_CAST_SHADOW = false;
export const FLASH_S = 0.1;
export const FLASH_K = FLASH_S / SNAP_S;
/** How long the flash takes to fall back to the outcome green, path-s. */
const FLASH_FADE_S = 0.05;
/** DESIGN §5.1 `hiWorld`, sRGB. THREE.Color takes it to linear .8148 .7913 .0685. */
export const HI_WORLD = '#E9E64A';
/** The post-flash time (SNAP_S − FLASH_S), as fractions: recoil to the pole, drop to hang, settle. */
export const RECOIL_END = 0.6;
export const DROP_END = 0.8;
/** The recoiled stub and the hanging tail, metres. */
export const STUB_L = 0.3;
export const HANG_L = 3.0;
/**
 * THE KICK. The instant the flash ends each free end lifts LIFT_H metres off the target line
 * (over LIFT_IN of the post-flash time, easing out), and it flies back to the post at that
 * height, the half's pitch capped at LIFT_MAX_DEG as it shortens. A HEIGHT, not an angle:
 * the 11.9 m far half needs about 5° to clear candle 32's wick (high 14.48, 0.28 m over the
 * line) from a raised K4, where the 34.6 m near half needs under 2°, and one angle for both
 * would either leave the short half on the wick or fling the long one up like a boom.
 */
export const LIFT_H = 1.5;
export const LIFT_IN = 0.05;
export const LIFT_MAX_DEG = 30;
/** The 3° settle: the tail swings through plumb into the post and bounces this far back. */
export const SETTLE_DEG = 3;
/** The hinge slides this far off the pole axis as the tail drops, so it hangs BESIDE the post. */
export const HANG_OFFSET = POLE_R + RIBBON_H / 2;
/** The ribbon's thickness across the road: a 2 cm paper band seen edge-on. */
const RIBBON_T = 0.02;

const POLE_LIT = '#D8D3CC';

/** A cubic-bezier ease, by bisection on x (candles.ts's, at 20 steps). */
function bezier(p: readonly number[], t: number): number {
  const [x1, y1, x2, y2] = p;
  const cx = (u: number) => 3 * u * (1 - u) * (1 - u) * x1 + 3 * u * u * (1 - u) * x2 + u * u * u;
  const cy = (u: number) => 3 * u * (1 - u) * (1 - u) * y1 + 3 * u * u * (1 - u) * y2 + u * u * u;
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20; i += 1) {
    const mid = (lo + hi) / 2;
    if (cx(mid) < t) lo = mid; else hi = mid;
  }
  return cy((lo + hi) / 2);
}
const lerp = THREE.MathUtils.lerp;
const clamp01 = (v: number) => THREE.MathUtils.clamp(v, 0, 1);

/**
 * The pose of one target half at linear snap progress `sn`, for a half of full length `L`.
 * Pure, so a harness can sample it densely without rendering.
 *
 * `pitchDeg` turns the half's long axis DOWN from horizontal (negative lifts it), about the
 * horizontal axis across the road at its pole; `offset` is how far the hinge has slid off the
 * pole axis toward the break; `flash` is the hiWorld weight on the colour.
 */
/** The kick's pitch, degrees up, at post-flash progress `e` for a half now `len` long. */
function liftDeg(e: number, len: number): number {
  const a = 1 - (1 - clamp01(e / LIFT_IN)) ** 3;
  const h = LIFT_H * a;
  return Math.min(LIFT_MAX_DEG, THREE.MathUtils.radToDeg(Math.asin(Math.min(1, h / Math.max(len, 1e-3)))));
}

export function halfPose(sn: number, L: number): { len: number; pitchDeg: number; offset: number; flash: number } {
  const k = clamp01(sn);
  const fade = FLASH_FADE_S / SNAP_S;
  const flash = k <= 0 ? 0 : k <= FLASH_K ? 1 : 1 - THREE.MathUtils.smoothstep(k, FLASH_K, FLASH_K + fade);
  const e = clamp01((k - FLASH_K) / (1 - FLASH_K));
  if (e <= 0) return { len: L, pitchDeg: 0, offset: 0, flash };
  if (e < RECOIL_END) {
    // The recoil: slam, so it gathers and then cracks back into the post, while the kick
    // (an ease-out, so it is up before the half has travelled) holds the free end above
    // the line.
    const m = bezier(EASE.slam, e / RECOIL_END);
    const len = lerp(L, STUB_L, m);
    return { len, pitchDeg: -liftDeg(e, len), offset: 0, flash };
  }
  if (e < DROP_END) {
    // The drop: also slam, because it is a fall. The stub turns plumb while it is still
    // short (by a quarter of the drop's eased progress), THEN the tail pays out, so the swing
    // that passes the chart side of the post has a radius under a metre.
    const d = bezier(EASE.slam, (e - RECOIL_END) / (DROP_END - RECOIL_END));
    const turn = clamp01(d * 4);
    return {
      len: lerp(STUB_L, HANG_L, d),
      pitchDeg: lerp(-liftDeg(RECOIL_END, STUB_L), 90, turn),
      offset: HANG_OFFSET * turn,
      flash,
    };
  }
  // The settle: through plumb into the post, a 3° bounce back toward the chart side, and rest.
  const s = (e - DROP_END) / (1 - DROP_END);
  return { len: HANG_L, pitchDeg: 90 - SETTLE_DEG * Math.sin(Math.PI * s), offset: HANG_OFFSET, flash };
}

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
    flash: number;
    halves: Array<{
      side: number; which: 'near' | 'far'; y: number; pitchDeg: number; length: number;
      fullLength: number; offset: number; capsVisible: boolean;
    }>;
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
  // `outcome` materials are never cached by `m.make`, so the flash below repaints the four
  // target halves and nothing else in the world.
  const greenMat = ribbonMat(GREEN);
  const redMat = ribbonMat(RED);
  const poleMat = m.make({ lit: POLE_LIT, bite: BITE.structure, grain: GRAIN.clean });

  // The flash's two colours, linear. Its shade is what the shade law gives a highlighter
  // surface (BITE.highlighter), so a sun-turned face of the flashing tape stays yellow.
  const greenLit = (greenMat.uniforms.uLit.value as THREE.Color).clone();
  const greenShade = (greenMat.uniforms.uShade.value as THREE.Color).clone();
  const hiLit = new THREE.Color(HI_WORLD);
  const hiShade = new THREE.Color().setRGB(...shadeOf({ lit: HI_WORLD, bite: BITE.highlighter }));

  // ---- the four poles, one instanced draw ------------------------------------------------
  // Authored as a unit cylinder from y 0..1 so one geometry carries the rise.
  const poleGeo = new THREE.CylinderGeometry(POLE_R, POLE_R, 1, 8, 1, true);
  poleGeo.translate(0, 0.5, 0);
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, 4);
  poles.name = 'finishTapes.poles';
  poles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  poles.castShadow = POLES_CAST_SHADOW;
  poles.receiveShadow = true;
  poles.frustumCulled = false;
  root.add(poles);
  const POLE_AT: Array<[number, number]> = [[-POLE_X, Z0], [POLE_X, Z0], [-POLE_X, Z1], [POLE_X, Z1]];

  // ---- the ribbons ------------------------------------------------------------------------
  /**
   * Six pieces: the two stop ribbons run the whole span, and each of the two target ribbons
   * is cut at z 68.1 into a NEAR half (z 33.5 → 68.1) and a FAR half (z 68.1 → 80.0). Each
   * half is authored as a unit box in z, parented to a hinge at its own pole's top, so the
   * recoil is the mesh's z scale and the hang is the hinge's pitch.
   */
  interface Half {
    side: number; which: 'near' | 'far';
    hinge: THREE.Object3D; mesh: THREE.Mesh; length: number;
    /** Near (x −4.4) halves only: the cap at the pole end and the cap at the free end. */
    caps: { hinge: LineSegments2; free: LineSegments2 } | null;
  }
  const halves: Half[] = [];
  const stops: THREE.Mesh[] = [];
  const stopHinges: THREE.Object3D[] = [];

  const unit = new THREE.BoxGeometry(RIBBON_T, RIBBON_H, 1);
  unit.translate(0, 0, 0.5);        // origin at the piece's hinge end

  /**
   * The END CAPS of a unit ribbon box: the eight edges that lie in its z = 0 and z = 1 faces,
   * i.e. the short 0.12 m ticks at each end. The four long edges are dropped (kitB3), so the
   * ribbon reads as one coloured line with a crisp end, not as a strip between two ink lines.
   * Built in the UNIT box's frame and parented to the mesh, so the caps ride the mesh's
   * z scale wherever the recoil takes the free end.
   *
   * A target half's two caps are SEPARATE objects: its free-end cap sits at z 68.1, in the
   * middle of the unbroken ribbon, and drawn before the break it was a dark tick on the
   * target line exactly where candle 31 lands. It shows only while the half is moving.
   */
  const capPositions = (face: 0 | 1 | 'both') => {
    const edges = new THREE.EdgesGeometry(unit, THRESHOLD_PROP_DEG);
    const a = edges.attributes.position;
    const pts: number[] = [];
    for (let i = 0; i < a.count; i += 2) {
      const z0 = a.getZ(i);
      const z1 = a.getZ(i + 1);
      if (Math.abs(z0 - z1) > 1e-6) continue;          // a long edge: dropped
      if (face !== 'both' && Math.abs(z0 - face) > 1e-6) continue;
      pts.push(a.getX(i), a.getY(i), z0, a.getX(i + 1), a.getY(i + 1), z1);
    }
    edges.dispose();
    return pts;
  };
  const capGeos: LineSegmentsGeometry[] = [];
  function capsOn(mesh: THREE.Mesh, name: string, face: 0 | 1 | 'both'): LineSegments2 {
    const geo = new LineSegmentsGeometry().setPositions(capPositions(face));
    capGeos.push(geo);
    const lines = new LineSegments2(geo, outlineMaterial(WIDTH.prop, OUTLINE_HEX));
    lines.name = name;
    lines.renderOrder = 1;
    lines.frustumCulled = false;
    mesh.add(lines);
    return lines;
  }

  for (const side of [-1, 1]) {
    // The FAR ribbon (x +4.4, behind the chart from every K4 station) draws one renderOrder
    // behind the near one and carries no outline: from x −175 the pair projects a few px
    // apart, and two outlined strips read as a wireframe box rather than one tape.
    const far = side > 0;
    for (const which of ['near', 'far'] as const) {
      const hinge = new THREE.Object3D();
      hinge.name = `finishTapes.hinge.${side < 0 ? 'L' : 'R'}.${which}`;
      // The near half hinges at z 33.5 and runs toward +Z; the far half hinges at z 80.0 and
      // runs toward −Z, so both pivot at a pole and both free ends meet at z 68.1. `rotation.x`
      // is applied first (order 'ZYX'), so a positive pitch turns either half's free end DOWN.
      hinge.position.set(side * POLE_X, TARGET_Y, which === 'near' ? Z0 : Z1);
      hinge.rotation.order = 'ZYX';
      if (which === 'far') hinge.rotation.y = Math.PI;
      root.add(hinge);
      const length = which === 'near' ? SNAP_Z - Z0 : Z1 - SNAP_Z;
      const mesh = new THREE.Mesh(unit, greenMat);
      mesh.name = `finishTapes.target.${side < 0 ? 'L' : 'R'}.${which}`;
      mesh.scale.set(1, 1, length);
      // NO CAST SHADOW (kitB4, ERRATA 2026-12-04 01:18 (d)): see `RIBBONS_CAST_SHADOW`.
      mesh.castShadow = RIBBONS_CAST_SHADOW;
      mesh.receiveShadow = true;
      mesh.renderOrder = far ? -1 : 0;
      hinge.add(mesh);
      const caps = far ? null : {
        hinge: capsOn(mesh, `${mesh.name}.capHinge`, 0),
        free: capsOn(mesh, `${mesh.name}.capFree`, 1),
      };
      halves.push({ side, which, hinge, mesh, length, caps });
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
    stop.castShadow = RIBBONS_CAST_SHADOW;
    stop.receiveShadow = true;
    stop.renderOrder = far ? -1 : 0;
    stopHinge.add(stop);
    if (!far) capsOn(stop, `${stop.name}.caps`, 'both');
    stops.push(stop);
    stopHinges.push(stopHinge);
  }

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
  let flashNow = 0;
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

    // The stop ribbons just rise to y 3.4, mesh and caps together on one hinge.
    for (const h of stopHinges) {
      h.position.y = STOP_Y * k;
      h.updateMatrix();
      h.visible = k > 0;
    }

    // The target halves rise to y 14.2 with the poles; after the break each one recoils to its
    // own pole top and hangs there (`halfPose`). The hinge never leaves the pole top.
    for (const h of halves) {
      const pose = halfPose(sn, h.length);
      const dir = h.which === 'near' ? 1 : -1;           // toward the break, in world z
      h.hinge.position.set(
        h.side * POLE_X,
        TARGET_Y * k,
        (h.which === 'near' ? Z0 : Z1) + dir * pose.offset,
      );
      h.hinge.rotation.x = THREE.MathUtils.degToRad(pose.pitchDeg);
      h.hinge.updateMatrix();
      h.hinge.visible = k > 0;
      h.mesh.scale.z = Math.max(pose.len, 1e-3);
      h.mesh.updateMatrix();
      // The free cap exists only between the break and the settle; a settled half hides
      // both, so the hanging tail is one green line.
      if (h.caps) {
        h.caps.hinge.visible = sn < 1;
        h.caps.free.visible = sn > 0 && sn < 1;
      }
    }

    // The flash repaints the target ribbon's own material (never cached: see `greenMat`).
    const w = halfPose(sn, 1).flash;
    if (w !== flashNow) {
      flashNow = w;
      (greenMat.uniforms.uLit.value as THREE.Color).copy(greenLit).lerp(hiLit, w);
      (greenMat.uniforms.uShade.value as THREE.Color).copy(greenShade).lerp(hiShade, w);
      greenMat.uniformsNeedUpdate = true;
    }
  }

  const prop: KitBFinishTapesProp = {
    root,
    anchors: { tpStart, tpEnd, slStart },
    // The contract's one `outlines` object: the near target half's pole-end cap.
    outlines: (halves[0].caps as { hinge: LineSegments2 }).hinge,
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
        // The stop ribbon rides its hinge, so the height is read there and not off the mesh,
        // which sits at the hinge origin.
        stopY: stopHinges[0].position.y,
        flash: flashNow,
        halves: halves.map((h) => ({
          side: h.side,
          which: h.which,
          y: h.hinge.position.y,
          pitchDeg: THREE.MathUtils.radToDeg(h.hinge.rotation.x),
          length: h.mesh.scale.z,
          fullLength: h.length,
          offset: Math.abs(h.hinge.position.z - (h.which === 'near' ? Z0 : Z1)),
          capsVisible: (h.caps?.hinge.visible || h.caps?.free.visible) ?? false,
        })),
        // poles 1, target halves 4, stops 2, caps on the near pieces 2 + 2 + 1.
        draws: 1 + 4 + 2 + 5,
      };
    },
    dispose() {
      poleGeo.dispose();
      poles.dispose();
      unit.dispose();
      for (const g of capGeos) g.dispose();
      root.clear();
    },
  };

  apply();
  return prop;
}) satisfies CreateFinishTapes;
