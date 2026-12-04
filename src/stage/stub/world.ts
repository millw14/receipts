/**
 * src/stage/stub/world.ts — a stub `RoadWorld`. Owner `core`; the real one is `road`'s.
 *
 * This is the stub the dev harness runs on until RoadWorld lands, and the one place where a
 * missing stub would block the most owners: `/dev/stage` needs a world to put a camera in,
 * `domA` needs `project()` to return a point, and the Wave 0 stub acceptance reads
 * `__rcpt.stage.worlds[0].anchors`.
 *
 * It is REAL about three things, because other owners measure them:
 *   1. the anchor set — every `${prop}.${anchor}` the kit stubs expose, plus all seven of
 *      `ANCHOR_ALIASES`, so an owner who projects `spikeTop` or `audHead` gets a point;
 *   2. the prop placement — the kit stubs' boxes are DESIGN §1.3's, so a screen-space
 *      measurement taken against this world is in the right place to within the box;
 *   3. `setTime(T)` drives the stub camera rig, so a T in the URL moves the camera.
 *
 * It is a placeholder about everything else: one fixed sun at the T 0 entry of `camera/light.ts`
 * (`AZ_0` / `ELEV_0`, ERRATA 01:13's az −15.4°, elev 8.2°) with NO drift, no InkPaper, no
 * outlines, no figure motion.
 */
import * as THREE from 'three';
import { ANCHOR_ALIASES } from '../types';
import type { BuildCtx, BusMap, CameraRig, Prop, Tier, World } from '../types';
import { createCameraRig } from './camera';
import { createStubMats } from './prop';
import { AUDITOR, AUDITOR_REST, CALLER, CALLER_REST, createFigure } from './figure';
import {
  createBoard, createCandles, createDeskSet, createFinishTapes, createGate, createHorizon,
  createPlumb, createPrintBlocks, createPrinter, createSpike, createStamp, createTape,
} from './kit';
import { createLadder } from '../timeline/ladder';
import { TIER_SHADOW_RES } from '../quality';
import {
  AZ_0, ELEV_0, SHADOW_BIAS, SHADOW_NORMAL_BIAS, SUN_COLOR, SUN_INTENSITY, sunDirection,
} from '../camera/light';

/**
 * The T 0 sun, READ from `camera/light.ts` (ERRATA 2026-12-04 18:10, kitC4 sun: "every stale sun
 * copy … reads light.ts's sunAt / AZ_0 / ELEV_0"). It was a hand copy of §1.6's first table row,
 * az −18° / elev 10°, which ERRATA 01:13 re-ruled to az −15.4° / elev 8.2°; the stub kept the old
 * numbers. No drift in the stub.
 */
export const SUN_T0 = { azDeg: AZ_0, elevDeg: ELEV_0 } as const;
// The light rig's own constants and its `sunDirection` (§1.6's `atan2(x, −z)` convention), re-
// exported under the names the stub has always published, so `@/stage/stub` consumers keep working.
export { SHADOW_BIAS, SHADOW_NORMAL_BIAS, SUN_COLOR, SUN_INTENSITY, sunDirection };

/** DESIGN §1.3: the ground is a 600 × 600 plane. */
export const GROUND_SIZE = 600;

export interface StubWorldOpts { tier?: Tier; mobile?: boolean }

export function createStubRoadWorld(opts: StubWorldOpts = {}): World & { readonly rig: CameraRig } {
  const scene = new THREE.Scene();
  scene.name = 'road.stub';
  const bgScene = new THREE.Scene();
  bgScene.name = 'road.stub.bg';

  const ladder = createLadder(opts.mobile ? 'mobile' : 'desktop');
  const rig = createCameraRig(ladder);
  const camera = rig.camera;

  const m = createStubMats();
  const anchors = new Map<string, THREE.Object3D>();
  const props: Array<Prop<string>> = [];

  /**
   * `World.parts`, keyed by root name. Derived from the props themselves rather than written
   * out by hand, so the key an owner's accept reads (`parts.blocks`) is by construction the
   * same string as the root name their `only=blocks` filter matches — two lists that can
   * drift apart are two chances to be wrong.
   */
  const parts: Record<string, unknown> = {};

  // Generic so the prop's own type survives: `add(createTape(m))` is a `TapeProp`, not a
  // widened `Prop<string>`, and `createPrintBlocks` can still take it.
  function add<P extends Prop<string>>(p: P, into: THREE.Scene = scene): P {
    into.add(p.root);
    props.push(p);
    parts[p.root.name] = p;
    for (const [name, obj] of Object.entries(p.anchors)) {
      anchors.set(obj.name || `${p.root.name}.${name}`, obj);
    }
    return p;
  }

  add(createPrinter(m));
  const tape = add(createTape(m));
  add(createDeskSet(m));
  add(createGate(m));
  add(createStamp(m));
  add(createBoard(m));
  add(createPlumb(m));
  add(createFinishTapes(m));
  add(createSpike(m, [], 0));
  add(createHorizon(m, null, 0), bgScene);

  // Ground. DESIGN §1.3's 600 × 600 plane, receiving only.
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE),
    m.make({ lit: 0xeceae4, bite: 0.5 }),
  );
  ground.name = 'ground.stub';
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // The sun, fixed. One directional light, one shadow map, no ambient.
  const res = TIER_SHADOW_RES[opts.tier ?? 'high'];
  const sun = new THREE.DirectionalLight(SUN_COLOR, SUN_INTENSITY);
  sun.name = 'sun';
  sun.position.copy(sunDirection(SUN_T0.azDeg, SUN_T0.elevDeg).multiplyScalar(220));
  sun.castShadow = true;
  sun.shadow.mapSize.set(res, res);
  sun.shadow.bias = SHADOW_BIAS;
  sun.shadow.normalBias = SHADOW_NORMAL_BIAS;
  scene.add(sun);
  scene.add(sun.target);

  // The two figures, at DESIGN §2.2's rest poses, so `caller.head` / `auditor.head` /
  // `auditor.handR.phone` project to the right place.
  const caller = createFigure(CALLER, m);
  caller.setRest(CALLER_REST);
  scene.add(caller.root);
  const auditor = createFigure(AUDITOR, m);
  auditor.setRest(AUDITOR_REST);
  scene.add(auditor.root);
  for (const f of [caller, auditor]) {
    parts[f.spec.id] = f;
    for (const [name, o] of Object.entries(f.bones)) anchors.set(`${f.spec.id}.${name}`, o);
    for (const [name, o] of Object.entries(f.sockets)) anchors.set(`${f.spec.id}.${name}`, o);
  }

  // `candles` and `printBlocks` both need the story, so both are built in `build(ctx)` —
  // `story.ts` is the one place candle heights come from and the stub does not invent them.
  // The ALIAS `c31top` therefore only exists after `build`, exactly as in RoadWorld.
  let built = false;

  // The seven DESIGN short names RoadWorld registers (types.ts ANCHOR_ALIASES). A missing
  // alias here is a silent null from `project()` for whoever asked, so the loop is total and
  // throws on a name the prop stubs did not supply.
  const registerAliases = () => {
    for (const [alias, full] of Object.entries(ANCHOR_ALIASES)) {
      const target = anchors.get(full);
      if (!target) throw new Error(`road.stub: alias '${alias}' has no anchor '${full}'`);
      anchors.set(alias, target);
    }
  };

  let started = false;

  const world: World & { readonly rig: CameraRig } = {
    id: 'road',
    scene,
    bgScene,
    camera,
    anchors,
    parts,
    rig,
    async build(ctx: BuildCtx) {
      if (!built) {
        add(createCandles(m, ctx.story));
        add(createPrintBlocks(m, tape, ctx.story, ctx.data));
        built = true;
      }
      registerAliases();
      // One line per load registry channel so /dev/stage's loader has something to settle.
      ctx.registry.add('PRINTER', Promise.resolve('printer.stub'));
      ctx.registry.add('PAPER', Promise.resolve('tape.stub'));
      ctx.registry.add('PEOPLE', Promise.resolve('figures.stub'));
      await Promise.resolve();
    },
    setTime(T) {
      rig.setTime(T, ladder.at(0).mode);
      caller.setTime(T);
      auditor.setTime(T);
      sun.target.position.set(0, 0, 40);
      sun.target.updateMatrixWorld();
    },
    /** Nothing moves on wall-clock in the stub: no drift, no springs, no parallax. */
    update() { return false; },
    render(r) {
      if (bgScene.children.length > 0) {
        r.render(bgScene, camera);
        r.clearDepth();
      }
      r.render(scene, camera);
    },
    resize(w, h) {
      camera.aspect = h > 0 ? w / h : 1;
      camera.updateProjectionMatrix();
    },
    setTier(t) { sun.shadow.mapSize.set(TIER_SHADOW_RES[t], TIER_SHADOW_RES[t]); },
    setData() {},
    start() { started = true; },
    stop() { started = false; },
    dispose() {
      void started;
      for (const p of props) p.dispose();
      props.length = 0;
      caller.dispose();
      auditor.dispose();
      ground.geometry.dispose();
      anchors.clear();
      scene.clear();
      bgScene.clear();
    },
  };

  world.setTime(0);
  return world;
}

/** The pointer payload shape a caller needs to drive `update` by hand in a dev page. */
export const IDLE_POINTER: BusMap['pointer'] = {
  x: 0, y: 0, nx: 0, ny: 0, coarse: false, overHole: false,
};
