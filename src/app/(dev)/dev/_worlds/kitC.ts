/**
 * src/app/(dev)/dev/_worlds/kitC.ts — `?world=kitC`, the KIT C RIG. Owner `kitC`.
 *
 * WHY THIS FILE EXISTS, when BUILD-PLAN §5's kitC row says `?world=road`.
 *
 * `_worlds/road.ts` (owner `core`) is one line: `createStubRoadWorld(...)`, and that stub
 * builds `createHorizon` from `src/stage/stub/kit.ts` — a `stubProp` BOX. `stub/kit.ts`'s own
 * header says it in terms: "`?world=road` still measures placeholder geometry and no kit
 * accept may be run against it", and that `createHorizon`, `createOldRoads`, `createCrowd`
 * and `createCoins` are "STILL REAL STUBS". On `?world=road` there is no ridge, no cloud, no
 * old road, no doll and no coin to measure, and `parts.horizon.profile` is `undefined`. Rule
 * 2 forbids me `road.ts`, so the kit gets a rig of its own, exactly as `kitA` and `kitB` did
 * (`_worlds/kitA.ts`, `_worlds/kitb.ts`). The substitution is `?world=road` → `?world=kitC`
 * in every command and nothing else changes: `only=horizon,oldRoads,crowd,coins` matches the
 * same root names and the anchors keep their `${prop}.${anchor}` spellings. Logged as a
 * deviation for an ERRATA line through the integrator.
 *
 * THREE HARNESS DEFECTS THIS FILE WORKS AROUND. The first two are `kitA`'s, read out of
 * `dev/stage/page.tsx` and re-confirmed here; the third is in the stub world and is new.
 *
 *   1. `?key=` DOES NOTHING for a world not named `road` (`const rigged = q.world === 'road'`),
 *      and even on `road` the page parks its OWN `createCameraRig` camera, which is a
 *      different `PerspectiveCamera` from the one `world.render` draws through. So this world
 *      reads `?key=` itself and parks its own camera from `KEYS`.
 *   2. `?T=` IS ERASED ON THE FIRST FRAME *by the page*: `dev/stage/page.tsx:176` sets T, then
 *      line 181 subscribes `onScrollFrame` with `lastV = NaN`, whose first call runs
 *      `world.setTime(ladder.at(0).T)`. THE PIN THAT ANSWERS THAT IS THIS FILE'S OWN, not the
 *      page's — `readKitQuery` defaults `pin` to true (`q.get('pin') !== '0'`) and `setTime`
 *      returns early while `pinnedT !== null`. The attribution was filed the wrong way round
 *      at Wave 1b-b verification and is corrected here: core ERASES a `?T=`, kitC PINS it.
 *
 *      WHAT THAT COSTS A MULTI-FRAME COMMAND, stated plainly because an accept in kitC's row
 *      is written without it: with the pin in force every frame of a `--scroll a,b,c` /
 *      `--shots N` run is THE SAME FRAME REPEATED at the URL's `?T=`, so such a command grades
 *      nothing until `&pin=0` is added to it. Any kitC accept that drives T by scrolling MUST
 *      carry `&pin=0`; a single still at a fixed `?T=` must NOT, or the page erases its T to
 *      `ladder.at(0).T`. The default stays `pin=true` because that is the only way a lone
 *      `?T=` still is honoured at all.
 *   3. **THE BACKGROUND PASS IS RENDERED WITH THE MAIN PASS'S NEAR AND FAR.**
 *      `stub/world.ts`'s `render` is `r.render(bgScene, camera); r.clearDepth();
 *      r.render(scene, camera)` — one camera, one frustum. DESIGN §1.7's two depth passes are
 *      explicit that the background pass is "near 10, far 2000" and the main pass is
 *      "near = max(0.05, 0.02 × distance-to-lookAt) and far per key". K0's far is **420**, so
 *      on the stub every horizon object there has ever been — the r 1900 sky dome, the R 700
 *      and R 900 ridges, the clouds at 760–1240 m — is CLIPPED AWAY WHOLE at the hero key.
 *      This world swaps the camera's near/far for the background pass and restores them
 *      after, per §1.7. Filed as `[to-road]`/`[to-core]`; it is not a defect in any kit.
 *
 * WHAT IS REAL HERE AND WHAT IS SCAFFOLDING. Real and mine: `kit/horizon.ts`,
 * `kit/oldRoads.ts`, `kit/crowd.ts`, `kit/coins.ts`, their materials through `Mats.make`,
 * and §1.7's two depth passes. Real and NOT mine, included so the `heroHole` census is a
 * census of a frame and not of an empty sky: `kitA`'s printer, tape, print blocks and desk,
 * and `cam`'s production sun (`camera/light.ts`'s `sunAt`, the one the rig fits the shadow
 * to) — imported, never copied, so the ERRATA 21:26 azimuth reaches this frame and the rig
 * alike. Scaffolding: the ground plane (`road` owns
 * the real one with its dot grid and its 120→250 m far fade) and the absence of `kitB`'s
 * props and both figures.
 *
 * ONE rAF. Nothing here calls `requestAnimationFrame`, `gsap.ticker` or `lenis.raf`.
 */
import * as THREE from 'three';
import { KEYS, FILM_GAUGE, distanceOf, nearFor } from '@/stage/camera/keys';
import { sunAt } from '@/stage/camera/light';
import { TIER_SHADOW_RES } from '@/stage/quality';
import {
  BITE, GRAIN, attachInkTextures, createMats, setStippleEnabled, sunDirFrom, syncSun,
} from '@/stage/materials/InkPaperMaterial';
import { setLineResolution } from '@/stage/materials/EdgeLines';
import { ensureCanvasFonts } from '@/stage/textures/canvasText';
import { createPrinterKit } from '@/stage/kit/printer';
import { createTapeKit, printFrontAt } from '@/stage/kit/tape';
import { createPrintBlocksKit } from '@/stage/kit/printBlocks';
import { createDeskKit } from '@/stage/kit/desk';
import { isExampleData } from '@/stage/kit/example';
import { createHorizon, type KitCHorizonProp } from '@/stage/kit/horizon';
import { createOldRoads, type KitCOldRoadsProp } from '@/stage/kit/oldRoads';
import { createCrowd, type KitCCrowdProp } from '@/stage/kit/crowd';
import { createCoins, type KitCCoinsProp } from '@/stage/kit/coins';
import type { BuildCtx, CameraKey, IntroData, KeyId, Mats, Tier, World } from '@/stage/types';
import type { WorldOpts } from './test';

/** DESIGN §1.3: the ground is a 600 × 600 plane at y 0; lit `#BDB5AE`, bite 0.90. */
const GROUND_SIZE = 600;
const GROUND_LIT = 0xbdb5ae;

/** DESIGN §1.6: sun `#FFFDF6` at intensity 1.0; no ambient term. */
const SUN_COLOR = 0xfffdf6;
const SUN_INTENSITY = 1.0;
const SHADOW_BIAS = -0.0004;
const SHADOW_NORMAL_BIAS = 0.02;

/** DESIGN §1.7's two depth passes: the background pass is near 10, far 2000. */
export const BG_NEAR = 10;
export const BG_FAR = 2000;

/** DESIGN §4.8: `uOutcomeInk` ramps 0 → 1 over T 28.4–29.4. */
const OUTCOME = [28.4, 29.4] as const;
/** DESIGN §4.9's P1 line: the coins roll T 35.8–37.2. */
const COINS = [35.8, 37.2] as const;
/**
 * DESIGN §4.9: "Paper dolls stand up, one per 0.12 s, from p 0.6". Beat 5's hold is
 * T 33.6–37.2 (§3.0's row 5b), so p 0.6 is T 33.6 + 0.6 × 3.6 = 35.76 and the ten dolls are
 * all up 1.2 path-s later.
 */
const DOLLS_T0 = 35.76;
const DOLLS_PER_S = 1 / 0.12;

const ramp = (T: number, win: readonly [number, number]): number =>
  Math.min(Math.max((T - win[0]) / (win[1] - win[0]), 0), 1);

interface KitQuery { key: KeyId; T: number | null; pin: boolean }

function readKitQuery(): KitQuery {
  if (typeof window === 'undefined') return { key: 'K0', T: null, pin: true };
  const q = new URLSearchParams(window.location.search);
  const raw = q.get('T');
  const T = raw === null || raw === '' || !Number.isFinite(Number(raw)) ? null : Number(raw);
  const k = q.get('key');
  return { key: k && k in KEYS ? (k as KeyId) : 'K0', T, pin: q.get('pin') !== '0' };
}

/**
 * The directional light's ortho frustum, sized to DESIGN §3.4's AABB for this key.
 *
 * A bounding SPHERE of the box rather than the box's own light-space extents: it is
 * rotation-invariant, so the frustum never has to be refitted as the sun swings 119°, and it
 * costs shadow resolution rather than correctness. The fitted version belongs in `road`'s
 * RoadWorld, where the texel sizes of §3.4 are graded; nothing in kitC's row grades them.
 */
function fitShadow(light: THREE.DirectionalLight, key: CameraKey): void {
  const [lo, hi] = key.shadowBox;
  const centre = new THREE.Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
  const radius = new THREE.Vector3(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]).length() / 2;
  const dir = light.position.clone().normalize();
  light.target.position.copy(centre);
  light.position.copy(centre).addScaledVector(dir, radius + 40);
  light.target.updateMatrixWorld(true);
  light.updateMatrixWorld(true);
  const cam = light.shadow.camera;
  cam.left = -radius; cam.right = radius;
  cam.bottom = -radius; cam.top = radius;
  cam.near = 0.5;
  cam.far = 2 * radius + 80;
  cam.updateProjectionMatrix();
}

export default async function createWorld(opts: WorldOpts): Promise<World> {
  const q = readKitQuery();
  const key: CameraKey = KEYS[q.key];

  const scene = new THREE.Scene();
  scene.name = 'kitC';
  const bgScene = new THREE.Scene();
  bgScene.name = 'kitC.bg';

  const mats: Mats = createMats();
  attachInkTextures();
  setStippleEnabled(opts.tier === 'high' || opts.tier === 'mid');

  // --- camera: DESIGN §3.1's key, parked ---------------------------------
  const camera = new THREE.PerspectiveCamera(50, 1440 / 900, 0.05, key.far);
  camera.name = `kitC.cam.${key.id}`;
  camera.filmGauge = FILM_GAUGE;
  if (key.up) camera.up.set(key.up[0], key.up[1], key.up[2]);
  camera.position.set(key.pos[0], key.pos[1], key.pos[2]);
  const mainNear = nearFor(distanceOf(key));
  camera.near = mainNear;
  camera.setFocalLength(key.f);
  camera.lookAt(key.look[0], key.look[1], key.look[2]);
  camera.updateMatrixWorld(true);

  // --- the sun -----------------------------------------------------------
  const light = new THREE.DirectionalLight(SUN_COLOR, SUN_INTENSITY);
  light.name = 'kitC.sun';
  light.castShadow = true;
  light.shadow.bias = SHADOW_BIAS;
  light.shadow.normalBias = SHADOW_NORMAL_BIAS;
  const res = TIER_SHADOW_RES[opts.tier];
  light.shadow.mapSize.set(res, res);
  scene.add(light);
  scene.add(light.target);

  // --- the ground (scaffolding) -------------------------------------------
  const groundGeo = new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE);
  const ground = new THREE.Mesh(
    groundGeo,
    mats.make({ lit: GROUND_LIT, bite: BITE.ground, grain: GRAIN.paper }),
  );
  ground.name = 'ground.kitC';
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.castShadow = false;
  scene.add(ground);

  // --- my four props -------------------------------------------------------
  const anchors = new Map<string, THREE.Object3D>();
  const parts: Record<string, unknown> = {};

  const register = (p: { root: THREE.Object3D; anchors: Record<string, THREE.Object3D> }, into = scene) => {
    into.add(p.root);
    parts[p.root.name] = p;
    for (const [name, obj] of Object.entries(p.anchors)) {
      anchors.set(obj.name || `${p.root.name}.${name}`, obj);
    }
  };

  const horizon: KitCHorizonProp = createHorizon(mats, null, 1);
  const oldRoads: KitCOldRoadsProp = createOldRoads(mats, 1, { mobile: opts.mobile });
  const crowd: KitCCrowdProp = createCrowd(mats, 1);
  const coins: KitCCoinsProp = createCoins(mats);
  register(horizon, bgScene);
  register(oldRoads);
  register(crowd);
  register(coins);

  // --- kitA's four, so the census has a frame to be a census of ----------
  const printer = createPrinterKit(mats);
  const tape = createTapeKit(mats);
  const desk = createDeskKit(mats);
  register(printer);
  register(tape);
  register(desk);
  let blocks: ReturnType<typeof createPrintBlocksKit> | null = null;

  // --- T -----------------------------------------------------------------
  const pinnedT: number | null = q.pin ? q.T : null;
  let currentT = q.T ?? 0;

  const placeSun = (T: number) => {
    const { azDeg, elevDeg } = sunAt(T);
    const dir = sunDirFrom(azDeg, elevDeg);
    light.position.copy(dir).multiplyScalar(220);
    fitShadow(light, key);
    // Position first, THEN the shader's copy, so the terminator and the shadow map can never
    // disagree about where the sun is. The dome's own disc rides the same vector.
    syncSun(light);
    horizon.setSunDirection(dir);
  };

  const apply = (T: number) => {
    currentT = T;
    placeSun(T);
    horizon.setTime(T);
    oldRoads.setOutcomeInk(ramp(T, OUTCOME));
    crowd.setStanding((T - DOLLS_T0) * DOLLS_PER_S);
    coins.setRoll(ramp(T, COINS));
    if (blocks) blocks.uPrintFront.value = printFrontAt(T);
  };

  const world: World = {
    id: 'road',
    scene,
    bgScene,
    camera,
    anchors,
    parts,

    async build(ctx: BuildCtx) {
      // The canvas families MUST resolve before any decal is drawn: a `fillText` with an
      // unloaded family silently falls back and the fallback is baked into the texture.
      const p = ensureCanvasFonts();
      ctx.registry.add('PAPER', p, { label: () => 'canvas fonts' });
      await p;
      if (!blocks) {
        blocks = createPrintBlocksKit(mats, tape, ctx.story, ctx.data);
        register(blocks);
      }
      desk.setStory(ctx.story.tp, ctx.story.sl, ctx.data.solMark, isExampleData(ctx.data));
      ctx.registry.add('PRINTER', Promise.resolve('kitC'));
      apply(currentT);
    },

    /** Pure in T. Ignored while a `?T=` pin is in force — see defect 2 in the header. */
    setTime(T: number) {
      if (pinnedT !== null) { apply(pinnedT); return; }
      apply(T);
    },

    update() { return false; },

    /**
     * DESIGN §1.7's two depth passes, with the background pass on ITS OWN near and far.
     * The camera is shared, so near/far are swapped and restored around the first pass; a
     * second `PerspectiveCamera` would have to be kept in sync with the key and with every
     * resize, and `Stage.project` reads `world.camera`, so there must be exactly one.
     */
    render(r: THREE.WebGLRenderer) {
      const near = camera.near;
      const far = camera.far;
      camera.near = BG_NEAR;
      camera.far = BG_FAR;
      camera.updateProjectionMatrix();
      r.render(bgScene, camera);
      camera.near = near;
      camera.far = far;
      camera.updateProjectionMatrix();
      r.clearDepth();
      r.render(scene, camera);
    },

    resize(w: number, h: number, dpr: number) {
      camera.aspect = h > 0 ? w / h : 1440 / 900;
      // `setFocalLength` reads the film height, which reads the aspect, so the key's f has to
      // be re-applied on every resize and not merely kept.
      camera.setFocalLength(key.f);
      camera.near = mainNear;
      camera.far = key.far;
      camera.updateProjectionMatrix();
      setLineResolution(w, h, dpr);
    },

    setTier(t: Tier) {
      const n = TIER_SHADOW_RES[t];
      light.shadow.mapSize.set(n, n);
      setStippleEnabled(t === 'high' || t === 'mid');
      // §9.3's Low and Mobile tiers: "crowd and old roads off".
      const lean = t === 'low' || t === 'mobile';
      oldRoads.root.visible = !lean;
      crowd.root.visible = !lean;
    },

    setData(d: IntroData) { blocks?.setData(d); },

    start() {},
    stop() {},

    dispose() {
      horizon.dispose();
      oldRoads.dispose();
      crowd.dispose();
      coins.dispose();
      printer.dispose();
      tape.dispose();
      desk.dispose();
      blocks?.dispose();
      blocks = null;
      groundGeo.dispose();
      anchors.clear();
      scene.clear();
      bgScene.clear();
    },
  };

  apply(currentT);
  return world;
}
