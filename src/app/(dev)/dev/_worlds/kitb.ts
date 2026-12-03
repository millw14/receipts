/**
 * src/app/(dev)/dev/_worlds/kitb.ts — `?world=kitb`. Owner `kitB`.
 *
 * The seven props of BUILD-PLAN §5's kitB row, in DESIGN §1.3's world, driven by DESIGN §4's
 * own T windows, so every one of that row's acceptance frames is shootable before `road`
 * exists. ERRATA item I is the licence for the file: a `_worlds/<name>.ts` default-exporting
 * `(opts: WorldOpts) => World` is picked up by `/dev/stage?world=<name>` with no change to
 * any shared file.
 *
 * WHY NOT `?world=road`. `_worlds/road.ts` is `core`'s and builds the STUB kit, whose spike
 * flicks nothing and whose `slipTop` is a constant — by design, and said so in its own
 * header. An accept run against it passes the first half of the `slipTop` check and fails
 * the second for a reason that has nothing to do with my code.
 *
 * THREE THINGS THIS HARNESS DOES THAT `RoadWorld` WILL OWN.
 *   1. **The camera.** `/dev/stage` only drives `rig.setKey` when `?world=road`, so this file
 *      reads `?key=` itself and parks its own rig. With no `key` the rig follows the ladder.
 *   2. **`world.update`.** Nothing in the harness subscribes it, so `start()` subscribes it
 *      on the ONE rAF's bus at DESIGN §3.6's world priority 3 — not a second ticker, not a
 *      `requestAnimationFrame` (BUILD-PLAN §1 rule 7).
 *   3. **The pointer → flick path.** A `pointerdown` over a slip becomes a ray and goes
 *      through the public `flick`. `$SCR/tools/flick.js` drives exactly this, which is what
 *      makes the flick accept a real gesture rather than a poke at an internal.
 *
 * `window.THREE` is exported here, and ONLY here, because BUILD-PLAN §5's kitB accept writes
 * `new THREE.Ray()` and `new THREE.Vector3()` inside a shotkit `--eval`: no page in this
 * application puts `THREE` in the global namespace, so those commands die with a
 * `ReferenceError` on any build. The `(dev)` group 404s in production unless
 * `NEXT_PUBLIC_DEV_PAGES=1`, so this reaches nothing shipped.
 */
import * as THREE from 'three';
import type { BuildCtx, BusMap, CameraRig, Ladder, Mode, Prop, Tier, World } from '@/stage/types';
import { TIER_SHADOW_RES } from '@/stage/quality';
import { peekStage } from '@/stage/Stage';
import { KEYS } from '@/stage/camera/keys';
import { createLadder } from '@/stage/timeline/ladder';
import {
  BITE, GRAIN, attachInkTextures, createMats, setStippleEnabled, syncSun,
} from '@/stage/materials/InkPaperMaterial';
import { setLineResolution } from '@/stage/materials/EdgeLines';
import { createSkyDome } from '@/stage/materials/SkyDome';
import { CANVAS_FONT_TUPLES, ensureCanvasFonts } from '@/stage/textures/canvasText';
import { createCameraRig, SUN_COLOR, SUN_INTENSITY, SUN_T0, SHADOW_BIAS, SHADOW_NORMAL_BIAS, sunDirection } from '@/stage/stub';
import { createGate } from '@/stage/kit/gate';
import { createStamp, SLAM, slamDrop, slamSquash } from '@/stage/kit/stamp';
import { createBoard } from '@/stage/kit/board';
import { createPlumb } from '@/stage/kit/plumb';
import { createCandles } from '@/stage/kit/candles';
import { createFinishTapes } from '@/stage/kit/finishTapes';
import { createSpike, type KitBSpikeProp } from '@/stage/kit/spike';
import type { WorldOpts } from './test';

/** DESIGN §1.3: the ground is a 600 × 600 plane, `ground` `#BDB5AE` at bite 0.90. */
const GROUND_SIZE = 600;
const GROUND_LIT = '#BDB5AE';
/** DESIGN §1.8: `tape` `#F3F0E8`, bite 0.60. The flat run only — `kitA` owns the real strip. */
const TAPE_LIT = '#F3F0E8';

interface KitBHandle {
  /** The props, by root name. The same bag `World.parts` carries. */
  parts(): Record<string, unknown>;
  /** `[x, y, z]` and the viewport fractions of a named anchor. */
  anchor(name: string): { world: [number, number, number]; px: [number, number] | null; fx: [number, number] | null };
  /** The spike's own readers, so a flick is measurable without touching an internal. */
  spike(): {
    slipTopWorld: [number, number, number];
    state: ReturnType<KitBSpikeProp['slipState']>;
    moving: boolean;
    atlas: ReturnType<KitBSpikeProp['atlasInfo']>;
    budget: ReturnType<KitBSpikeProp['budget']>;
  };
  /** Build a ray through the slip stack and flick it through the PUBLIC `flick(ray)`. */
  flickTop(impulse?: number): { hit: boolean; slip: number };
  /** Step the springs by hand, for a deterministic settle in an `--eval`. */
  step(n: number, dt?: number): boolean;
  /** `fx`/`fy` of a world point in the current viewport, for the framing accepts. */
  projectWorld(x: number, y: number, z: number): [number, number] | null;
  /** The T the world is currently posed at, and every prop's derived state. */
  poseAt(T: number): Record<string, number>;
  /** DESIGN §1.3's no-idle-bob claim, measured IN PAGE rather than from four stills. */
  bobProbe(ms: number): Promise<{ samples: number; maxDeltaM: number; maxYawDeltaDeg: number; moved: boolean }>;
}

declare global {
  var __kitb: KitBHandle | undefined;
  var THREE: typeof import('three') | undefined;
}

export default function createWorld(opts: WorldOpts): World {
  const scene = new THREE.Scene();
  scene.name = 'kitb';
  const bgScene = new THREE.Scene();
  bgScene.name = 'kitb.bg';

  const mode: Mode = opts.mobile ? 'mobile' : 'desktop';
  const ladder: Ladder = createLadder(mode);
  const rig: CameraRig = createCameraRig(ladder);
  const camera = rig.camera;

  const q = typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search);
  const parkedKey = q.get('key');
  const parked = parkedKey && parkedKey in KEYS ? (parkedKey as keyof typeof KEYS) : null;

  /**
   * `?T=` IS PINNED HERE, for the same reason `?key=` is read here: the page does not make it
   * stick. `/dev/stage` applies the query T once, at build time, and then subscribes its
   * ladder stand-in to `raf` at priority 0. That subscriber's `lastV` starts as `NaN`, so its
   * FIRST tick always passes the `V === lastV` early-out, reads `window.scrollY` (0 on a
   * freshly loaded shot page), and calls `world.setTime(ladder.at(0).T)` — which is T 0. The
   * one-shot `?T=` is therefore overwritten before the first rendered frame, for every world,
   * not only this one. Measured: `?world=kitb&key=K7&T=48.6` posed the props at T 0 (gate
   * flat, candles unpopped, ribbons down) while the HUD read `T 0.00`.
   *
   * Every acceptance shot in BUILD-PLAN §5's kitB row is a `&key=…&T=…` pair, so without this
   * pin they would all photograph T 0. `page.tsx` is `core`'s file and this one is mine, so
   * the pin lives here and the finding goes to REQUESTS rather than into an edit across the
   * line. With no `T` in the query `setTime` behaves normally and the scroll drives the world.
   */
  const pinnedT = ((): number | null => {
    const raw = q.get('T');
    if (raw === null) return null;
    const v = Number(raw);
    return Number.isFinite(v) ? v : null;
  })();

  const m = createMats();
  attachInkTextures();

  const anchors = new Map<string, THREE.Object3D>();
  const parts: Record<string, unknown> = {};
  const props: Array<Prop<string>> = [];

  function add<P extends Prop<string>>(p: P): P {
    scene.add(p.root);
    props.push(p);
    parts[p.root.name] = p;
    for (const [name, obj] of Object.entries(p.anchors)) {
      anchors.set(obj.name || `${p.root.name}.${name}`, obj);
    }
    return p;
  }

  // ---- context: the ground and the flat tape run -------------------------------------
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE),
    m.make({ lit: GROUND_LIT, bite: BITE.ground, grain: GRAIN.paper }),
  );
  ground.name = 'ground';
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // DESIGN §1.3: the tape lies flat at y 0.02 from z 2.1 to z 84. The curl, the hang and the
  // serrated tear are `kitA`'s; this harness needs only the road the props stand on and the
  // surface the snapped ribbons fall onto.
  const tape = new THREE.Mesh(
    new THREE.BoxGeometry(8.0, 0.02, 84 - 2.1),
    m.make({ lit: TAPE_LIT, bite: BITE.paper, grain: GRAIN.paper }),
  );
  tape.name = 'tape';
  tape.position.set(0, 0.01, (2.1 + 84) / 2);
  tape.receiveShadow = true;
  tape.castShadow = false;
  scene.add(tape);

  const sky = createSkyDome();
  sky.mesh.name = 'horizon';
  sky.setSunDirection(sunDirection(SUN_T0.azDeg, SUN_T0.elevDeg));
  bgScene.add(sky.mesh);

  // ---- the seven props ---------------------------------------------------------------
  const gate = add(createGate(m));
  const stamp = add(createStamp(m));
  const board = add(createBoard(m));
  const plumb = add(createPlumb(m));
  const finishTapes = add(createFinishTapes(m));
  let spike = add(createSpike(m, [], 1));
  let candles: ReturnType<typeof createCandles> | null = null;

  // ---- one sun, no ambient ------------------------------------------------------------
  const res = TIER_SHADOW_RES[opts.tier];
  const sun = new THREE.DirectionalLight(SUN_COLOR, SUN_INTENSITY);
  sun.name = 'sun';
  sun.castShadow = true;
  sun.shadow.mapSize.set(res, res);
  sun.shadow.bias = SHADOW_BIAS;
  sun.shadow.normalBias = SHADOW_NORMAL_BIAS;
  const sunDir = sunDirection(SUN_T0.azDeg, SUN_T0.elevDeg);
  scene.add(sun);
  scene.add(sun.target);

  /**
   * Fit the shadow camera to the parked key's AABB (DESIGN §3.1's table, via `keys.ts`), or
   * to the props when the rig is following the ladder. NOT snapped to whole texels: §3.4's
   * snap is `cam`'s `shadowFit.ts` and a crawling shadow edge in this harness is expected.
   */
  function fitShadow(): void {
    const box = parked
      ? new THREE.Box3(
        new THREE.Vector3(...KEYS[parked].shadowBox[0]),
        new THREE.Vector3(...KEYS[parked].shadowBox[1]),
      )
      : new THREE.Box3(new THREE.Vector3(-12, 0, 20), new THREE.Vector3(12, 17, 96));
    const centre = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() / 2;
    sun.target.position.copy(centre);
    sun.position.copy(centre).addScaledVector(sunDir, Math.max(radius * 3, 200));
    const cam = sun.shadow.camera;
    cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius;
    cam.near = 1; cam.far = Math.max(radius * 6, 500);
    cam.updateProjectionMatrix();
    sun.target.updateMatrixWorld(true);
    sun.updateMatrixWorld(true);
    syncSun(sun);
  }

  // ---- the T schedule, DESIGN §4.6 / §4.7 / §4.8 / §1.3 -------------------------------
  const span = (T: number, t0: number, t1: number): number =>
    THREE.MathUtils.clamp((T - t0) / (t1 - t0), 0, 1);

  /** Every derived number the props are posed from, so an `--eval` can read the pose. */
  function pose(T: number): Record<string, number> {
    // §1.3: the gate rises T 13.6–15.4 and folds flat again T 27.0–27.6 (§4.8).
    const gateRaise = span(T, 13.6, 15.4) * (1 - span(T, 27.0, 27.6));
    // §1.3 / §4.7: the board rises T 21.0–22.2 and folds flat with the gate.
    const boardRaise = span(T, 21.0, 22.2) * (1 - span(T, 27.0, 27.6));
    /**
     * §4.6 / DESIGN:1289, RULED 2026-12-03: **T 18.9 IS CONTACT.** The 0.30 path-s fall
     * therefore runs 18.60 → 18.90, the 0.94 squash follows it at contact over
     * 18.90 → 18.96, and the 0.4 path-s hold ends at 19.36 — 0.14 path-s clear of the
     * 19.5–20.4 lift. This driver previously ran `span(T, 18.9, 19.2)`, which started the
     * FALL where DESIGN pins CONTACT: measured at T 18.90 on that build, drop 0 and
     * dieBottomY 5.5, with contact at 19.20. The schedule is `kit/stamp.ts`'s `SLAM`, so
     * this harness and the prop's own docblock cannot drift apart.
     */
    const drop = slamDrop(T);
    const squash = slamSquash(T);
    /** The hold's own progress, so an `--eval` can grade the 18.96 → 19.36 window directly. */
    const hold = span(T, SLAM.holdT0, SLAM.holdT1);
    // §4.7: the price locks at T 24.6 over 0.4 path-s.
    const lock = span(T, 24.6, 25.0);
    // §4.7: the plumb drops T 24.8–25.6 with a ±2° swing that decays by T 26.6.
    const plumbK = span(T, 24.8, 25.6);
    const swing = plumbK >= 1 ? 2 * (1 - span(T, 25.6, 26.6)) * Math.cos((T - 25.6) * 7.4) : 0;
    // §4.8: the ribbons rise T 27.2–28.0 and candle 31's snap is at T 31.3, 0.6 s on `slam`.
    const ribbonRaise = span(T, 27.2, 28.0);
    const snap = span(T, 31.3, 31.9);
    // §4.8: `uOutcomeInk` ramps 0 → 1 over T 28.4–29.4 on every outcome-coloured object.
    const outcome = span(T, 28.4, 29.4);
    return {
      T, gateRaise, boardRaise, drop, squash, hold, lock, plumbK, swing, ribbonRaise, snap, outcome,
    };
  }

  let poseT = 0;

  function applyPose(T: number): void {
    const p = pose(T);
    poseT = T;
    gate.setRaise(p.gateRaise);
    board.setRaise(p.boardRaise);
    board.setLock(p.lock);
    /**
     * CLEARING THE FRAME MEANS CLEARING IT. §4.8 asserts that folding the gate and the board
     * flat at T 27.0–27.6 leaves "no gate and no board pixels anywhere in the K4 or M4 hole".
     * Folding alone does not do that: §1.3 says the flat state renders as 4 cm die-cut card,
     * and K4 looks down the road from x −175, so a card lying at z 26 (gate) or z 28.8
     * (board) lands at fx .26 and fx .29 — inside the hole, where its 1.1 px outline and a
     * sliver of its face are visible. Measured in this harness's own K4 shot before this line
     * existed. The two sentences only agree if the props are HIDDEN after the second fold, so
     * that is what this world does, from T 27.0 on and only while the raise is back at 0.
     * Before beat 2 the same props are flat and must stay VISIBLE — that card is §1.3's hero
     * reading — so the rule is gated on T, not on the raise alone.
     */
    const cleared = T >= 27.0;
    gate.root.visible = !(cleared && p.gateRaise <= 0);
    board.root.visible = !(cleared && p.boardRaise <= 0);
    /**
     * The plumb hangs off the board's lower edge at (2.4, 4.1, 28.8), so it belongs to the
     * board the way the stamp belongs to the beam. Shot at K2/T 18.9 before this line: with
     * the board still flat, the bob sat tucked at world y 3.4 on a 0.1 m line, reading as a
     * loose dark triangle in the sky at fx .67. It is shown only while the board is up.
     */
    plumb.root.visible = p.boardRaise > 0;
    stamp.setDrop(p.drop);
    stamp.setSquash(p.squash);
    /**
     * THE STAMP GOES WHERE THE BEAM GOES. §1.3: the stamp "hangs from the beam on a
     * telescoping rod"; §4.8 folds the gate flat at T 27.0–27.6 so "no gate pixels appear at
     * K4 or M4". Nothing in §1.3 or §4.8 says what becomes of the thing hanging off the beam,
     * and the frozen `StampProp` is `setDrop`/`setSquash` only — it has no raise and no
     * visibility channel. Shot and looked at: with the gate flat at T 31.8 the stamp was still
     * in the K4 hole at fx .26, its die at y 5.5 and its rod climbing to a beam 15 m up that
     * was no longer there. A prop's composition is the WORLD's call, so this world hides it
     * with the gate; the contract gap goes to REQUESTS rather than into another owner's file.
     */
    stamp.root.visible = p.gateRaise > 0;
    plumb.setDrop(p.plumbK, p.swing);
    finishTapes.setRaise(p.ribbonRaise);
    finishTapes.setSnap(p.snap);
    // DESIGN §4.8: the ramp reaches EVERY outcome-coloured object, the ribbons included.
    finishTapes.setOutcomeInk(p.outcome);
    candles?.setPopped(T);
    candles?.setOutcomeInk(p.outcome);
  }

  // ---- the pointer → flick path -------------------------------------------------------
  let cssW = 1440;
  let cssH = 900;
  let offRaf: (() => void) | null = null;
  let onDown: ((e: PointerEvent) => void) | null = null;

  const world: World = {
    id: 'road',
    scene,
    bgScene,
    camera,
    anchors,
    parts,

    async build(ctx: BuildCtx) {
      // DESIGN §5.10: the decal atlas cannot draw before the hashed `next/font` families
      // resolve, so the PAPER line awaits the eight tuples and the spike is rebuilt after.
      const fonts = ensureCanvasFonts();
      ctx.registry.add('PAPER', fonts, { label: () => `canvas fonts (${CANVAS_FONT_TUPLES.length})` });
      await fonts;

      // The spike is rebuilt once the faces are in so its FIRST atlas paint is the real one.
      const names: string[] = [];
      scene.remove(spike.root);
      spike.dispose();
      spike = createSpike(m, names, 1);
      scene.add(spike.root);
      parts.spike = spike;
      for (const [name, obj] of Object.entries(spike.anchors)) {
        anchors.set(obj.name || `spike.${name}`, obj);
      }

      // §1.3's candle heights come from the STORY and nowhere else.
      candles = add(createCandles(m, ctx.story));
      anchors.set('c31top', candles.anchors.c31top);
      anchors.set('spikeTop', spike.slipTop);

      /**
       * The board and the counter carry REAL data, not placeholder dashes. §1.3's board
       * prints `SOL-PERP {mark}` over `PHOENIX MARK · SLOT {slot}`, and the two values come
       * from the world's `IntroData` — `?shot=1` pins `INTRO_SHOT`, so a still is
       * byte-comparable between owners. `setText` takes two STRINGS, so the grouping of the
       * nine-digit slot is decided here rather than inside the prop.
       */
      // The slot goes in UNGROUPED. §1.3 fixes the board's 5 × 7 dot table and names its two
      // special glyphs, `.` and `:`; there is no comma in it, and `board.metrics()` reported
      // `,` as unknown when the grouped form was passed. Comma grouping is §4.1's DOM
      // treatment (`SLOT {312,447,901}`), not the dot-matrix board's.
      board.setText(ctx.data.solMark.toFixed(2), String(ctx.data.slot));
      gate.setCounter(ctx.data.slot, 1);

      ctx.registry.add('PRINTER', Promise.resolve('kitb.props'));

      fitShadow();
      if (parked) rig.setKey(parked);
      applyPose(pinnedT ?? poseT);

      if (typeof window !== 'undefined') {
        globalThis.THREE = THREE;
        globalThis.__kitb = handle;
      }
    },

    /** Pure in T. With `?key=` the rig stays parked and only the props move. */
    setTime(T: number) {
      const t = pinnedT ?? T;
      applyPose(t);
      if (parked) rig.setKey(parked);
      else rig.setTime(t, mode);
      fitShadow();
    },

    /** Wall-clock: the spike's springs, and nothing else. There is no idle bob anywhere. */
    update(dt: number) {
      return spike.step(dt);
    },

    render(r: THREE.WebGLRenderer) {
      const near = camera.near;
      const far = camera.far;
      camera.near = 10;
      camera.far = 2000;
      camera.updateProjectionMatrix();
      r.render(bgScene, camera);
      r.clearDepth();
      camera.near = near;
      camera.far = far;
      camera.updateProjectionMatrix();
      r.render(scene, camera);
    },

    resize(w: number, h: number, dpr: number) {
      cssW = w;
      cssH = h;
      camera.aspect = h > 0 ? w / h : 1;
      camera.updateProjectionMatrix();
      setLineResolution(w, h, dpr);
    },

    setTier(t: Tier) {
      sun.shadow.mapSize.set(TIER_SHADOW_RES[t], TIER_SHADOW_RES[t]);
      setStippleEnabled(t === 'high' || t === 'mid');
      spike.setSprings(t !== 'low');
    },
    setData() {},

    start() {
      const stage = peekStage();
      if (stage && !offRaf) {
        // DESIGN §3.6's world priority. ONE rAF: this is a subscriber on the loop's bus.
        offRaf = stage.bus.on('raf', ({ dt }) => {
          if (world.update(dt, dt * 60, IDLE)) stage.requestFrame();
        }, 3);
      }
      if (typeof window !== 'undefined' && !onDown) {
        onDown = (e: PointerEvent) => {
          const i = spike.flickAt(e.clientX, e.clientY, cssW, cssH, camera);
          if (i >= 0) peekStage()?.requestFrame();
        };
        window.addEventListener('pointerdown', onDown, { passive: true });
      }
    },
    stop() {
      offRaf?.();
      offRaf = null;
      if (onDown && typeof window !== 'undefined') window.removeEventListener('pointerdown', onDown);
      onDown = null;
    },
    dispose() {
      world.stop();
      if (typeof window !== 'undefined') {
        delete globalThis.__kitb;
        delete globalThis.THREE;
      }
      for (const p of props) p.dispose();
      props.length = 0;
      spike.dispose();
      ground.geometry.dispose();
      tape.geometry.dispose();
      sky.dispose();
      anchors.clear();
      scene.clear();
      bgScene.clear();
    },
  };

  const IDLE: BusMap['pointer'] = { x: 0, y: 0, nx: 0, ny: 0, coarse: false, overHole: false };

  // ---- the measurement handle ---------------------------------------------------------
  const _v = new THREE.Vector3();

  function projectWorld(x: number, y: number, z: number): [number, number] | null {
    _v.set(x, y, z).project(camera);
    if (_v.z > 1) return null;
    return [(_v.x * 0.5 + 0.5), (-_v.y * 0.5 + 0.5)];
  }

  const handle: KitBHandle = {
    parts: () => parts,
    anchor(name: string) {
      const o = anchors.get(name);
      if (!o) return { world: [NaN, NaN, NaN], px: null, fx: null };
      o.getWorldPosition(_v);
      const w: [number, number, number] = [_v.x, _v.y, _v.z];
      const fx = projectWorld(w[0], w[1], w[2]);
      return { world: w, px: fx ? [fx[0] * cssW, fx[1] * cssH] : null, fx };
    },
    spike() {
      const t = spike.slipTop.getWorldPosition(new THREE.Vector3());
      return {
        slipTopWorld: [t.x, t.y, t.z],
        state: spike.slipState(),
        moving: spike.moving(),
        atlas: spike.atlasInfo(),
        budget: spike.budget(),
      };
    },
    flickTop(impulse?: number) {
      // A ray from the camera through the topmost slip's own anchor: the same public
      // `flick(ray)` the pointer path uses, aimed at something that is actually there.
      const target = spike.anchors.slip24.getWorldPosition(new THREE.Vector3());
      const origin = camera.getWorldPosition(new THREE.Vector3());
      const ray = new THREE.Ray(origin, target.clone().sub(origin).normalize());
      const before = spike.slipState();
      const hit = spike.flick(ray, impulse);
      const after = spike.slipState();
      const slip = after.findIndex((s, i) => s.deltaDeg !== before[i].deltaDeg);
      return { hit, slip };
    },
    step(n: number, dt = 1 / 60) {
      let moved = false;
      for (let i = 0; i < n; i += 1) moved = spike.step(dt) || moved;
      return moved;
    },
    projectWorld,
    poseAt: (T: number) => pose(T),
    /**
     * The no-idle-bob measurement, IN PAGE.
     *
     * BUILD-PLAN §5's kitB row asks for it as `--shots 4 --interval 250` — four identical
     * frames. `/dev/stage` renders a STILL and never ticks, so those four files are
     * byte-identical whatever the scene does and the check cannot fail. This samples
     * `slipTop` over real wall-clock through the loop's own bus instead, which is the only
     * form in which "nothing moves on its own" is falsifiable.
     */
    /**
     * IT WATCHES THE YAWS AS WELL AS `slipTop`, AND THE REASON IS A FAILED CONTROL.
     *
     * The first version sampled only `spike.slipTop` over wall clock. Run as a positive
     * control — flick a slip, then probe — it reported `maxDeltaM 0, moved false` while the
     * slip was visibly swinging, so it could not have failed and proved nothing. The cause
     * was §4.11's old anchor triple, (0, 10.95, 92.0): that point is ON the pin's yaw axis,
     * and §1.3 applies the flick impulse ABOUT that axis, so no yaw could ever move it. A
     * probe aimed at it measured the axis, not the prop.
     *
     * DESIGN §4.11 was amended on 2026-12-03 and `slipTop` now rests at
     * (0.760519, 10.695197, 92.185529), 0.782822 m off the axis, so the `maxDeltaM` half of
     * this probe is live on its own: the same control moves it 0.5039 m at a 37.549° flick.
     * The yaw half is kept anyway, because it is the quantity the springs actually drive and
     * it stays falsifiable if the anchor is ever re-pointed again. `moved` is true if either
     * changes: both read 0 while the spike is idle and both read non-zero after a flick.
     */
    bobProbe(ms: number) {
      return new Promise((resolve) => {
        const stage = peekStage();
        const start = performance.now();
        const first = spike.slipTop.getWorldPosition(new THREE.Vector3());
        const firstYaw = spike.slipState().map((s) => s.yawDeg);
        let maxDelta = 0;
        let maxYaw = 0;
        let samples = 0;
        const off = stage?.bus.on('raf', () => {
          samples += 1;
          const p = spike.slipTop.getWorldPosition(new THREE.Vector3());
          maxDelta = Math.max(maxDelta, p.distanceTo(first));
          const now = spike.slipState();
          for (let i = 0; i < now.length; i += 1) {
            maxYaw = Math.max(maxYaw, Math.abs(now[i].yawDeg - firstYaw[i]));
          }
          if (performance.now() - start >= ms) {
            off?.();
            resolve({
              samples,
              maxDeltaM: maxDelta,
              maxYawDeltaDeg: maxYaw,
              moved: maxDelta > 1e-6 || maxYaw > 1e-6,
            });
          }
        }, 99);
        if (!off) resolve({ samples: 0, maxDeltaM: 0, maxYawDeltaDeg: 0, moved: false });
      });
    },
  };

  applyPose(0);
  return world;
}
