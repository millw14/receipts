/**
 * src/app/(dev)/dev/_worlds/kitA.ts — `?world=kitA`, the KIT A RIG. Owner `kitA`.
 *
 * WHY THIS FILE EXISTS, when BUILD-PLAN §5's kitA row says `?world=road`.
 *
 * `_worlds/road.ts` (owner `core` until RoadWorld lands) is one line: `return
 * createStubRoadWorld(...)`, and that stub builds its props from `src/stage/stub/kit.ts`,
 * whose `createPrinter` is a `stubProp` BOX. So on `?world=road` today
 * `parts.printer.profileAt` is `undefined`, `parts.blocks.uPrintFront` is `undefined`, and
 * five of the kitA accepts cannot run at all — they would report `null` for a build that is
 * either right or wrong, which is worse than not running them. The real RoadWorld is `road`'s
 * Wave 2 deliverable and rule 2 forbids me `road.ts`, so the kit gets a rig of its own. The
 * substitution is `?world=road` → `?world=kitA` in every command, and nothing else changes:
 * `only=printer,tape,blocks,desk` matches the same four root names, and the anchors are
 * registered under the same `${prop}.${anchor}` spellings. It is logged in my result as a
 * deviation, for an ERRATA line through the integrator.
 *
 * TWO HARNESS DEFECTS THIS FILE WORKS AROUND, both read out of `stage/page.tsx` itself.
 *
 *   1. `?key=` DOES NOTHING for a world that is not named `road`. The page has
 *      `const rigged = q.world === 'road'` and then `if (rigged && q.key) rig.setKey(q.key)`.
 *      Worse, `rig` there is the page's OWN `createCameraRig(ladder)` — a different
 *      `PerspectiveCamera` instance from `world.camera`, which is the one `world.render`
 *      draws through. So even on `?world=road` the key parks a camera nothing renders. This
 *      world therefore reads `?key=` itself and parks its own camera from `KEYS`, which is
 *      also the only way `project()` can return the hole fractions the accept asks for.
 *
 *   2. `?T=` IS ERASED ON THE FIRST FRAME. The page does `if (T !== null) { stage.setT(T);
 *      world.setTime(T) }` and only THEN subscribes `onScrollFrame` at bus priority 0. That
 *      subscriber starts with `lastV = NaN`, so its first call always passes the `V === lastV`
 *      early-out and runs `world.setTime(ladder.at(0).T)` — T 0. Every `?T=` acceptance in my
 *      row would measure T 0. So a `T` in the URL PINS this world: `setTime()` from the
 *      harness is ignored while a pin is in force. `&pin=0` disables the pin, which is how I
 *      measure the defect rather than assert it.
 *
 * WHAT IS REAL HERE AND WHAT IS SCAFFOLDING. Real: the four props, from `kit/*.ts`, at their
 * DESIGN §1.3 world positions; the InkPaper materials through `Mats.make`; the outlines; the
 * sun at DESIGN §1.6's drift; the shadow frustum fitted to §3.4's per-key AABB; the camera at
 * §3.1's key. Scaffolding, and NOT a deliverable of mine: the ground plane (a plain
 * `BITE.ground` square — `road` owns the real one with its 1.6 m dot grid and its 120→250 m
 * far fade), and the absence of every other prop and both figures. There is no sky dome, on
 * purpose: `__rcpt.info().triangles` is `renderer.info.render.triangles` for the last frame,
 * so a dome on the bg pass would be counted by the accept's own tri budget and the number
 * would stop being about the four props.
 *
 * ONE rAF. Nothing here calls `requestAnimationFrame`, `gsap.ticker` or `lenis.raf`; the
 * page's `stage.mount()` owns the loop and this world only answers `setTime`/`render`.
 */
import * as THREE from 'three';
import type { BuildCtx, IntroData, Mats, Tier, World } from '@/stage/types';
import { KEYS, FILM_GAUGE, distanceOf, nearFor } from '@/stage/camera/keys';
import type { CameraKey, KeyId } from '@/stage/types';
import { TIER_SHADOW_RES } from '@/stage/quality';
import {
  BITE,
  GRAIN,
  attachInkTextures,
  createMats,
  setStippleEnabled,
  sunDirFrom,
  syncSun,
} from '@/stage/materials/InkPaperMaterial';
import { setLineResolution } from '@/stage/materials/EdgeLines';
import { ensureCanvasFonts } from '@/stage/textures/canvasText';
import { EASE } from '@/design/tokens';
import { createPrinterKit } from '@/stage/kit/printer';
import type { PrinterKit } from '@/stage/kit/printer';
import { createTapeKit, printFrontAt } from '@/stage/kit/tape';
import type { TapeKit } from '@/stage/kit/tape';
import { createPrintBlocksKit, TICK_COUNT } from '@/stage/kit/printBlocks';
import type { PrintBlocksKit } from '@/stage/kit/printBlocks';
import { createDeskKit } from '@/stage/kit/desk';
import type { DeskKit } from '@/stage/kit/desk';
import { tickWindow } from '@/stage/timeline/chapters';
import type { WorldOpts } from './test';

/** DESIGN §1.3: the ground is a 600 × 600 plane at y 0. */
const GROUND_SIZE = 600;
/** DESIGN §1.3's ground row: lit `#BDB5AE`, bite 0.90. The dot grid is `road`'s, not mine. */
const GROUND_LIT = 0xbdb5ae;

/** DESIGN §1.6: sun `#FFFDF6` at intensity 1.0, and there is no ambient term. */
const SUN_COLOR = 0xfffdf6;
const SUN_INTENSITY = 1.0;
const SHADOW_BIAS = -0.0004;
const SHADOW_NORMAL_BIAS = 0.02;
/** §1.6's one drift segment: T 2.4 → 34.0, az −18 → −137, elev 10 → 37, on `--r-ease-drift`. */
const DRIFT = { t0: 2.4, t1: 34.0, az0: -18.0, az1: -137.0, el0: 10.0, el1: 37.0 } as const;

/** DESIGN §1.4's reveal table: the four past-clamp windows, in path-seconds. */
const REVEAL = {
  imprint: [18.9, 19.4],
  entry: [25.6, 26.2],
  result: [31.5, 32.1],
} as const;
/*
 * The ticks' schedule is `tickWindow(i)` from `timeline/chapters.ts`, the same function the
 * production timeline drives: §1.4 "Each tick reveals with its own candle", so tick i (beside
 * candle 5i) fades in over candle 5i's 0.25 path-s pop — tick 0 at T 28.4, tick 7 at T 31.389.
 * Until the Wave 1b-b-r polish this file started tick i at 28.4 + 0.0854 · i, the TICK's index
 * on the candle stagger, so all eight were printed by T 29.08 while candle 35, which tick 7
 * labels, did not pop until T 31.39.
 */

/**
 * `--r-ease-drift` = `cubic-bezier(.17, 0, .95, 1)`, evaluated. The array is imported from
 * `tokens.ts` (owner `found`) rather than retyped, per rule 2's "import them; never copy".
 *
 * Newton on x, then the y polynomial — eight iterations is past convergence for this curve and
 * cheap at one call per `setTime`. A GSAP `CustomEase` would be the production answer, but
 * `src/intro/eases.ts` is `road`'s file and the only one allowed to register one.
 */
function bezierAt(u: number): number {
  const [x1, y1, x2, y2] = EASE.drift;
  const cx = (t: number) => 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
  const cy = (t: number) => 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  const dx = (t: number) =>
    3 * x1 * (1 - 4 * t + 3 * t * t) + 3 * x2 * (2 * t - 3 * t * t) + 3 * t * t;
  let t = u;
  for (let i = 0; i < 8; i += 1) {
    const d = dx(t);
    if (Math.abs(d) < 1e-6) break;
    t -= (cx(t) - u) / d;
    t = Math.min(Math.max(t, 0), 1);
  }
  return cy(t);
}

/** The sun's azimuth and elevation at path-time `T`, from §1.6's segment. */
export function sunAt(T: number): { azDeg: number; elevDeg: number } {
  const u = Math.min(Math.max((T - DRIFT.t0) / (DRIFT.t1 - DRIFT.t0), 0), 1);
  const k = bezierAt(u);
  return {
    azDeg: DRIFT.az0 + (DRIFT.az1 - DRIFT.az0) * k,
    elevDeg: DRIFT.el0 + (DRIFT.el1 - DRIFT.el0) * k,
  };
}

const ramp = (T: number, win: readonly [number, number]): number =>
  Math.min(Math.max((T - win[0]) / (win[1] - win[0]), 0), 1);

interface KitQuery {
  key: KeyId;
  T: number | null;
  pin: boolean;
  glow: boolean;
}

function readKitQuery(): KitQuery {
  if (typeof window === 'undefined') return { key: 'K0', T: null, pin: true, glow: true };
  const q = new URLSearchParams(window.location.search);
  const raw = q.get('T');
  const T = raw === null || raw === '' || !Number.isFinite(Number(raw)) ? null : Number(raw);
  const k = q.get('key');
  return {
    key: k && k in KEYS ? (k as KeyId) : 'K0',
    T,
    pin: q.get('pin') !== '0',
    glow: q.get('glow') !== '0',
  };
}

/**
 * `&glow=0` — zero `uGlow` on every material in this world, for ONE measurement. Kept as the
 * regression lever for the glow composite in `inkpaper.glsl.ts`.
 *
 * DESIGN §1.8's `tape.glow` fires on a backlit sheet face. The hanging face at z 0.900 faces
 * +Z and the sun is behind-left from the loader to T 34, so `back` is 1 there for the whole
 * hero. Until the Wave 1b-b merge the composite was `mix(color, uGlowColor, uGlow * back)`, a
 * REPLACEMENT that ran after the header decal's ink and wiped it, and this knob is how that
 * was proved rather than argued: with the glow zeroed the header read, without it the face
 * was blank.
 *
 * THE COMPARISON HAS INVERTED, AND THAT IS THE FIX WORKING. `mat`'s composite now spares the
 * ink — `uGlow * back * (1.0 - inkCov)` — so the shipped path is the legible one. Measured at
 * `?world=kitA&key=K0&T=0&shot=1`, 1440 × 900, renderer dpr 1.8, as a two-class Otsu split of
 * the header quad's projected rect: 9.44 : 1 without the knob (ink L* 22.6 on paper L* 96.2),
 * 1.70 : 1 with `&glow=0`, because zeroing the glow drops the whole sheet to the world ink
 * (paper L* 32.7). If those two readings ever swap back, the fix has been lost.
 *
 * It changes nothing in any shipped path — no production route reads `?glow=`, and
 * `createWorld` only applies it when the flag is present.
 */
function killGlow(scene: THREE.Object3D): void {
  scene.traverse((o) => {
    const mats = (o as THREE.Mesh).material;
    if (!mats) return;
    for (const mm of Array.isArray(mats) ? mats : [mats]) {
      const u = (mm as THREE.ShaderMaterial).uniforms;
      if (u && u.uGlow) u.uGlow.value = 0;
    }
  });
}

/**
 * Fit the directional light's ortho frustum to DESIGN §3.4's AABB for this key, by projecting
 * the box's eight corners into the light's own view matrix. Hand-written half-extents would be
 * wrong the moment the sun moves, and the sun moves 119° across the piece.
 */
function fitShadow(light: THREE.DirectionalLight, box: readonly [readonly number[], readonly number[]]): void {
  const [lo, hi] = box;
  const centre = new THREE.Vector3(
    (lo[0] + hi[0]) / 2,
    (lo[1] + hi[1]) / 2,
    (lo[2] + hi[2]) / 2,
  );
  const radius = new THREE.Vector3(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]).length() / 2;
  const dir = light.position.clone().sub(light.target.position).normalize();
  light.target.position.copy(centre);
  light.position.copy(centre).addScaledVector(dir, radius + 40);
  light.target.updateMatrixWorld(true);
  light.updateMatrixWorld(true);

  const cam = light.shadow.camera;
  cam.position.copy(light.position);
  cam.up.set(0, 1, 0);
  cam.lookAt(centre);
  cam.updateMatrixWorld(true);
  const toLight = new THREE.Matrix4().copy(cam.matrixWorld).invert();

  let minX = Infinity; let minY = Infinity; let minZ = Infinity;
  let maxX = -Infinity; let maxY = -Infinity; let maxZ = -Infinity;
  const p = new THREE.Vector3();
  for (let i = 0; i < 8; i += 1) {
    p.set(i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]).applyMatrix4(toLight);
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    minZ = Math.min(minZ, -p.z); maxZ = Math.max(maxZ, -p.z);
  }
  cam.left = minX; cam.right = maxX;
  cam.bottom = minY; cam.top = maxY;
  cam.near = Math.max(0.5, minZ - 1);
  cam.far = maxZ + 1;
  cam.updateProjectionMatrix();
}

export default async function createWorld(opts: WorldOpts): Promise<World> {
  const q = readKitQuery();
  const key: CameraKey = KEYS[q.key];

  const scene = new THREE.Scene();
  scene.name = 'kitA';

  const mats: Mats = createMats();
  attachInkTextures();
  setStippleEnabled(opts.tier === 'high' || opts.tier === 'mid');

  // --- camera: DESIGN §3.1's key, parked ---------------------------------
  const camera = new THREE.PerspectiveCamera(50, 1440 / 900, 0.05, key.far);
  camera.name = `kitA.cam.${key.id}`;
  camera.filmGauge = FILM_GAUGE;
  if (key.up) camera.up.set(key.up[0], key.up[1], key.up[2]);
  camera.position.set(key.pos[0], key.pos[1], key.pos[2]);
  camera.near = nearFor(distanceOf(key));
  camera.setFocalLength(key.f);
  camera.lookAt(key.look[0], key.look[1], key.look[2]);
  camera.updateMatrixWorld(true);

  // --- the sun ------------------------------------------------------------
  const light = new THREE.DirectionalLight(SUN_COLOR, SUN_INTENSITY);
  light.name = 'kitA.sun';
  light.castShadow = true;
  light.shadow.bias = SHADOW_BIAS;
  light.shadow.normalBias = SHADOW_NORMAL_BIAS;
  const res = TIER_SHADOW_RES[opts.tier];
  light.shadow.mapSize.set(res, res);
  scene.add(light);
  scene.add(light.target);

  const placeSun = (T: number) => {
    const { azDeg, elevDeg } = sunAt(T);
    const dir = sunDirFrom(azDeg, elevDeg);
    light.target.position.set(0, 0, 0);
    light.position.copy(dir).multiplyScalar(220);
    light.target.updateMatrixWorld(true);
    light.updateMatrixWorld(true);
    fitShadow(light, key.shadowBox);
    // Position first, THEN hand the direction to the shader, so the terminator and the
    // shadow map can never disagree about where the sun is.
    syncSun(light);
  };

  // --- the ground (harness scaffolding; `road` owns the real one) ---------
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE),
    mats.make({ lit: GROUND_LIT, bite: BITE.ground, grain: GRAIN.paper }),
  );
  ground.name = 'ground.kitA';
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.castShadow = false;
  scene.add(ground);

  // --- the four props -----------------------------------------------------
  const anchors = new Map<string, THREE.Object3D>();
  const parts: Record<string, unknown> = {};

  const printer: PrinterKit = createPrinterKit(mats);
  const tape: TapeKit = createTapeKit(mats);
  const desk: DeskKit = createDeskKit(mats);
  let blocks: PrintBlocksKit | null = null;

  const register = (p: { root: THREE.Object3D; anchors: Record<string, THREE.Object3D> }) => {
    scene.add(p.root);
    parts[p.root.name] = p;
    for (const [name, obj] of Object.entries(p.anchors)) {
      anchors.set(obj.name || `${p.root.name}.${name}`, obj);
    }
  };
  register(printer);
  register(tape);
  register(desk);
  // ERRATA 04:37: the tape's outline rides in the printer's one line draw (tape target 1).
  printer.adoptOutline(tape);

  /**
   * The two of `ANCHOR_ALIASES`' seven that this world can supply. The other five name props
   * owned by `kitB`, `kitC` and `fig` and simply are not here; `Stage.project` returns `null`
   * for a name it cannot find, so a missing alias is a null and not a throw. The stub
   * RoadWorld's total loop would be wrong here — it exists to prove the FULL set, which is
   * `road`'s job, not a kit rig's.
   */
  const registerAliases = () => {
    const slot = anchors.get('printer.slot');
    if (slot) anchors.set('printerSlot', slot);
    const pad = anchors.get('desk.pad');
    if (pad) anchors.set('pad', pad);
  };

  // --- T -----------------------------------------------------------------
  const pinnedT: number | null = q.pin ? q.T : null;
  let currentT = q.T ?? 0;

  const apply = (T: number) => {
    currentT = T;
    placeSun(T);
    if (blocks) {
      blocks.uPrintFront.value = printFrontAt(T);
      // ONE writer for the imprint (ERRATA 04:38 (b)): `setImprint` is now a shim onto it.
      blocks.setReveal('imprint', ramp(T, REVEAL.imprint));
      blocks.setReveal('entry', ramp(T, REVEAL.entry));
      blocks.setReveal('result', ramp(T, REVEAL.result));
      for (let i = 0; i < TICK_COUNT; i += 1) {
        blocks.setReveal('ticks', ramp(T, tickWindow(i)), i);
      }
    }
  };

  const world: World = {
    id: 'road',
    scene,
    bgScene: null,
    camera,
    anchors,
    parts,

    async build(ctx: BuildCtx) {
      // The eight canvas-font tuples MUST resolve before `createPrintBlocksKit` draws a
      // single decal: a canvas `fillText` with an unloaded family silently falls back, and
      // the fallback is baked into the texture for the life of the page.
      const p = ensureCanvasFonts();
      ctx.registry.add('PAPER', p, { label: () => 'canvas fonts' });
      await p;
      if (!blocks) {
        blocks = createPrintBlocksKit(mats, tape, ctx.story, ctx.data);
        register(blocks);
      }
      desk.setStory(ctx.story.tp, ctx.story.sl, ctx.data.solMark);
      registerAliases();
      if (!q.glow) killGlow(scene);
      ctx.registry.add('PRINTER', Promise.resolve('printer'));
      apply(currentT);
    },

    /**
     * Pure in T. Ignored while a `?T=` pin is in force — see this file's header, defect 2:
     * the page's own ladder subscriber calls this with `ladder.at(0).T` on the first frame and
     * would otherwise erase the T the acceptance asked for.
     */
    setTime(T: number) {
      if (pinnedT !== null) { apply(pinnedT); return; }
      apply(T);
    },

    update() { return false; },

    render(r: THREE.WebGLRenderer) { r.render(scene, camera); },

    resize(w: number, h: number, dpr: number) {
      camera.aspect = h > 0 ? w / h : 1440 / 900;
      // `setFocalLength` reads the film height, which reads the aspect, so the key's f has to
      // be re-applied on every resize and not merely kept.
      camera.setFocalLength(key.f);
      camera.updateProjectionMatrix();
      setLineResolution(w, h, dpr);
    },

    setTier(t: Tier) {
      const n = TIER_SHADOW_RES[t];
      light.shadow.mapSize.set(n, n);
      setStippleEnabled(t === 'high' || t === 'mid');
      printer.setLod(t === 'low' || t === 'mobile' ? 1 : 0);
      blocks?.setLod(t === 'low' || t === 'mobile' ? 1 : 0);
    },

    setData(d: IntroData) { blocks?.setData(d); },

    start() {},
    stop() {},

    dispose() {
      printer.dispose();
      tape.dispose();
      desk.dispose();
      blocks?.dispose();
      blocks = null;
      ground.geometry.dispose();
      anchors.clear();
      scene.clear();
    },
  };

  apply(currentT);
  return world;
}
