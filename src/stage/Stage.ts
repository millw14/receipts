/**
 * src/stage/Stage.ts — the renderer, the one canvas, the bus and the loop. Owner `core`.
 *
 * `getStage()` is idempotent and StrictMode-safe (BUILD-PLAN §1 rule 8): one module-level
 * instance, one canvas ever, `mount()`/`unmount()` ref-counted. `__rcpt.info().canvases` is 1
 * under StrictMode and `__rcptLeak()` returns zeros after `dispose()`.
 *
 * Two measured facts are baked in and must not be "improved":
 *   - `THREE.PCFShadowMap`, never `PCFSoftShadowMap`. three r187 REMOVED the latter and
 *     degrades to PCF with only a console warning, so asking for it ships a silent downgrade
 *     (prep/pipeline-probe.md).
 *   - `renderer.shadowMap.autoUpdate = false` (DESIGN §3.4, §9.3 mechanism 2). `needsUpdate`
 *     is set only when |ΔT| > 0.004 path-s or the fitted AABB moved more than one texel, so a
 *     still hold re-renders no shadow map at all. That is most of the idle frame budget.
 */
import * as THREE from 'three';
import { createBus, type StageBus } from './bus';
import { configureLoop, startLoop, stopLoop } from './loop';
import { prewarm, texturesOf, type PrewarmReport } from './prewarm';
import { detectMode, detectTier, markWebglLost, resolveDpr, TIER_SHADOW_RES } from './quality';
import { createLadder } from './timeline/ladder';
import { ANCHOR_ALIASES, type AnchorPoint, type Mode, type Stage, type Tier, type World, type WorldId } from './types';
import { createContextWatch, frameHeight, lossEntry, releaseContext } from './viewport';

/** DESIGN §3.4: the shadow map is re-rendered only past this much path-time movement. */
export const SHADOW_DT = 0.004;

export interface StageImpl extends Stage {
  /** The worlds added so far. `__rcpt.stage.worlds[0]` is RoadWorld. */
  readonly worlds: readonly World[];
  readonly active: World | null;
  /** Mark the shadow map dirty — `cam`'s shadowFit calls this when the AABB moves a texel. */
  requestShadow(): void;
  /** Path time, written by the ladder subscriber each frame; the loop's |ΔT| test reads it. */
  setT(T: number): void;
  hole(): { x: number; y: number; w: number; h: number };
  /** What `compileAll`'s pre-warm (prewarm.ts) did, per world, for the probe. */
  readonly warm: readonly PrewarmReport[];
}

interface StageOpts { mode?: Mode; tier?: Tier; shot?: boolean }

let singleton: StageImpl | null = null;
let teardown: ReturnType<typeof setTimeout> | null = null;

function createStage(opts: StageOpts): StageImpl {
  const mode: Mode = opts.mode ?? detectMode();
  const tier: Tier = opts.tier ?? detectTier(mode);
  const bus: StageBus = createBus();

  let w = typeof window === 'undefined' ? 1440 : window.innerWidth;
  let h = typeof window === 'undefined' ? 900 : window.innerHeight;
  /** The height the frame is composed in (viewport.ts `frameHeight`); the canvas is `h`. */
  const measureFrame = () => frameHeight(h, typeof document === 'undefined' ? 0 : document.documentElement.clientHeight);
  let fh = measureFrame();
  let dpr = resolveDpr(tier, w, h);

  const canvas = document.createElement('canvas');
  canvas.dataset.rcptStage = '1';
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: tier === 'high' || tier === 'mid',
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  renderer.shadowMap.enabled = true;
  // three r187: PCFSoftShadowMap is gone. PCF is the real choice, not a fallback.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;

  const worlds: World[] = [];
  const warm: PrewarmReport[] = [];
  let active: World | null = null;
  let refs = 0;
  let host: HTMLElement | null = null;
  let covered = false;
  let disposed = false;

  let holeRect = { x: 0, y: 0, w, h };
  let pointer = { x: 0, y: 0 };
  let T = 0;
  let dirty = true;
  let shadowDirty = true;
  let lastShadowT = Number.NaN;

  /**
   * True while `compileAll` waits for its programs to link off the main thread (PERF18-F6): no
   * frame is drawn then, because a draw would link every program synchronously on the spot.
   */
  let warming = false;

  let resolveFirst: () => void = () => {};
  const firstRender = new Promise<void>((r) => { resolveFirst = r; });
  let firstDone = false;

  const projected = new THREE.Vector3();

  function render(): void {
    if (!active || disposed || warming) return;

    if (shadowDirty || !Number.isFinite(lastShadowT) || Math.abs(T - lastShadowT) > SHADOW_DT) {
      renderer.shadowMap.needsUpdate = true;
      lastShadowT = T;
      shadowDirty = false;
    }

    renderer.clear(true, true, true);
    active.render(renderer);

    if (!firstDone) {
      firstDone = true;
      resolveFirst();
    }
  }

  function applySize(): void {
    dpr = resolveDpr(tier, w, h);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    for (const world of worlds) world.resize(w, h, dpr, mode, fh);
    shadowDirty = true;
    dirty = true;
    bus.emit('resize', { w, h, dpr, mobile: mode === 'mobile' });
  }

  const onResize = () => {
    w = window.innerWidth;
    h = window.innerHeight;
    fh = measureFrame();
    applySize();
  };

  /**
   * WK18-03 (viewport.ts): a lost context is three's to restore — it re-inits its GL state and
   * re-uploads lazily, but the shadow map (autoUpdate off) and the held frame need a redraw. One
   * that stays lost renews the visit onto the stills path. The modules that do that are the
   * intro's, loaded only then: `director` imports this file, so a static import would be a cycle.
   */
  const contextWatch = createContextWatch({
    hidden: () => document.hidden,
    onGone: () => {
      if (disposed) return;
      markWebglLost();
      void Promise.all([import('@/intro/director'), import('@/intro/fx/introBoot')]).then(([d, b]) => {
        const s = d.getDirector().state;
        b.renewIntroBoot(lossEntry({ chapter: s.chapter, p: s.p }, createLadder('desktop')));
      });
    },
  });
  const onContextLost = () => { if (!disposed) contextWatch.lost(); };
  const onContextRestored = () => {
    if (disposed) return;
    contextWatch.restored();
    lastShadowT = Number.NaN;
    shadowDirty = true;
    dirty = true;
  };
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  const onPointer = (e: PointerEvent) => {
    pointer = { x: e.clientX, y: e.clientY };
    const inHole =
      e.clientX >= holeRect.x && e.clientX <= holeRect.x + holeRect.w &&
      e.clientY >= holeRect.y && e.clientY <= holeRect.y + holeRect.h;
    bus.emit('pointer', {
      x: e.clientX,
      y: e.clientY,
      nx: holeRect.w > 0 ? ((e.clientX - holeRect.x) / holeRect.w) * 2 - 1 : 0,
      ny: holeRect.h > 0 ? ((e.clientY - holeRect.y) / holeRect.h) * 2 - 1 : 0,
      coarse: e.pointerType !== 'mouse',
      overHole: inHole,
    });
  };

  const onVisibility = () => { if (!document.hidden) { dirty = true; shadowDirty = true; contextWatch.visible(); } };

  const stage: StageImpl = {
    renderer,
    bus,
    tier,
    get dpr() { return dpr; },
    mode,
    get worlds() { return worlds; },
    get active() { return active; },
    get firstRender() { return firstRender; },
    get warm() { return warm; },

    mount(nextHost: HTMLElement) {
      if (teardown) { clearTimeout(teardown); teardown = null; }
      refs += 1;
      if (host === nextHost && canvas.parentElement === nextHost) return;
      host = nextHost;
      nextHost.appendChild(canvas);
      w = window.innerWidth;
      h = window.innerHeight;
      fh = measureFrame();
      applySize();
      window.addEventListener('resize', onResize, { passive: true });
      window.addEventListener('pointermove', onPointer, { passive: true });
      document.addEventListener('visibilitychange', onVisibility);
      startLoop(bus, {
        getT: () => T,
        getPointer: () => pointer,
        isDirty: () => dirty,
        clearDirty: () => { dirty = false; },
        render,
        enabled: () => !covered && !document.hidden && active !== null && !warming,
      });
      for (const world of worlds) world.start();
      bus.emit('tier', tier);
    },

    unmount() {
      refs = Math.max(0, refs - 1);
      if (refs > 0) return;
      // Deferred, so StrictMode's mount -> unmount -> mount keeps ONE canvas and never
      // builds a second WebGL context. dispose() is the synchronous teardown.
      if (teardown) clearTimeout(teardown);
      teardown = setTimeout(() => { teardown = null; if (refs === 0) stage.dispose(); }, 0);
    },

    addWorld(world: World) {
      if (!worlds.includes(world)) worlds.push(world);
      if (!active) active = world;
      world.resize(w, h, dpr, mode, fh);
      dirty = true;
      shadowDirty = true;
    },

    setActive(id: WorldId) {
      const next = worlds.find((x) => x.id === id) ?? null;
      if (next === active) return;
      active?.stop();
      active = next;
      active?.start();
      dirty = true;
      shadowDirty = true;
    },

    setCovered(next: boolean) {
      if (covered === next) return;
      covered = next;
      dirty = true;
      bus.emit('stage:covered', next);
    },

    setHole(rect) {
      holeRect = rect;
      dirty = true;
    },

    project(anchor: string): AnchorPoint | null {
      if (!active) return null;
      const name = anchor in ANCHOR_ALIASES ? ANCHOR_ALIASES[anchor as keyof typeof ANCHOR_ALIASES] : anchor;
      const obj = active.anchors.get(anchor) ?? active.anchors.get(name);
      if (!obj) return null;
      obj.getWorldPosition(projected);
      projected.project(active.camera);
      const behind = projected.z > 1;
      const x = (projected.x * 0.5 + 0.5) * w;
      const y = (-projected.y * 0.5 + 0.5) * h;
      const inHole =
        x >= holeRect.x && x <= holeRect.x + holeRect.w &&
        y >= holeRect.y && y <= holeRect.y + holeRect.h;
      return { x, y, visible: !behind && inHole };
    },

    async compileAll() {
      // ERRATA 2026-12-05 15:40 "Frame pacing": every prop, hidden or not, compiled, uploaded and
      // drawn once here, behind the loader (prewarm.ts); the frame below overwrites that draw in
      // the same task, so it is never presented.
      // PERF18-F6 (r19): first the programs, through `compileAsync` (KHR_parallel_shader_compile):
      // the driver compiles and links them while the main thread runs the loader, and the warm
      // draw below finds them linked instead of waiting ~105 ms for the link on the spot (three's
      // first-use check). Then the warm draw, in its own task. The same programs, uploads and draw.
      // r19 polish: between the two, every texture the warm draw uploads is uploaded a slice of
      // tasks at a time (`uploadTextures`), so the warm draw's task carries the draw and its shadow
      // pass only (it ran 190–239 ms at 390 with 4x CPU under load); prewarm's own `initTexture`
      // then finds each one current and only binds it.
      warm.length = 0;
      warming = true;
      try {
        for (const world of worlds) {
          await compileOffThread(renderer, world);
          if (disposed) return;
        }
        for (const world of worlds) {
          await uploadTextures(renderer, world, () => disposed);
          if (disposed) return;
        }
        await nextTask();
        if (disposed) return;
        for (const world of worlds) warm.push(prewarm(renderer, world));
      } finally {
        warming = false;
      }
      shadowDirty = true;
      dirty = true;
      render();
    },

    requestFrame() { dirty = true; },
    requestShadow() { shadowDirty = true; dirty = true; },
    setT(next: number) { T = next; },
    hole() { return holeRect; },

    dispose() {
      if (disposed) return;
      disposed = true;
      if (teardown) { clearTimeout(teardown); teardown = null; }
      stopLoop();
      configureLoop({ lenis: null, render: () => {} });
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVisibility);
      // Before `releaseContext` below: that loss is ours, not the device's.
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      contextWatch.dispose();
      for (const world of worlds) world.dispose();
      worlds.length = 0;
      active = null;
      bus.clear();
      renderer.dispose();
      releaseContext(renderer);
      canvas.remove();
      host = null;
      refs = 0;
      if (singleton === stage) singleton = null;
    },
  };

  return stage;
}

/**
 * Compile every program a world can draw with, off the main thread where the driver can
 * (`renderer.compileAsync`, KHR_parallel_shader_compile), with every object shown, unculled and
 * casting exactly as prewarm.ts draws it, so its warm draw reuses these programs. The flags are
 * put back as soon as the (synchronous) compile has read them; only the wait is async.
 */
async function compileOffThread(renderer: THREE.WebGLRenderer, world: World): Promise<void> {
  const scenes = [world.scene, world.bgScene].filter((s): s is THREE.Scene => !!s);
  const hidden: THREE.Object3D[] = [];
  const culled: THREE.Object3D[] = [];
  const casts: THREE.Object3D[] = [];
  const waits: Promise<unknown>[] = [];
  for (const s of scenes) {
    s.traverse((o) => {
      if (!o.visible) { hidden.push(o); o.visible = true; }
      if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
      if ((o as THREE.Mesh).isMesh && !o.castShadow) { casts.push(o); o.castShadow = true; }
    });
  }
  try {
    for (const s of scenes) waits.push(renderer.compileAsync(s, world.camera));
  } finally {
    for (const o of hidden) o.visible = false;
    for (const o of culled) o.frustumCulled = true;
    for (const o of casts) o.castShadow = false;
  }
  // Never hang the boot on it: a context lost mid-compile reports no program ready, ever. Past the
  // cap the warm draw links whatever is left synchronously, as it always did.
  let cap: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(waits),
    new Promise<void>((resolve) => { cap = setTimeout(resolve, COMPILE_CAP_MS); }),
  ]);
  clearTimeout(cap);
}

/**
 * Upload every texture a world's materials carry (prewarm.ts `texturesOf`, every object, hidden or
 * not: the set the warm draw uploads), each in a task of its own once the slice is spent, so no
 * upload task runs past UPLOAD_SLICE_MS by more than one texture. The same textures, the same
 * `initTexture`, only earlier and split.
 */
async function uploadTextures(renderer: THREE.WebGLRenderer, world: World, gone: () => boolean): Promise<void> {
  const textures = new Set<THREE.Texture>();
  for (const s of [world.scene, world.bgScene]) {
    s?.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (mat) for (const m of Array.isArray(mat) ? mat : [mat]) texturesOf(m, textures);
    });
  }
  await nextTask();
  let t0 = performance.now();
  for (const t of textures) {
    if (gone()) return;
    if (performance.now() - t0 > UPLOAD_SLICE_MS) {
      await nextTask();
      if (gone()) return;
      t0 = performance.now();
    }
    renderer.initTexture(t);
  }
}

/** A texture-upload task yields once it has run this long (`uploadTextures`). */
export const UPLOAD_SLICE_MS = 24;

/** The longest `compileOffThread` waits for the driver before the warm draw takes over. */
export const COMPILE_CAP_MS = 4000;

/** A fresh task, so the warm draw does not run in the task that finished the compile. */
function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => { c.port1.close(); resolve(); };
    c.port2.postMessage(null);
  });
}

/** BUILD-PLAN §4. Idempotent; a second call returns the same stage and ignores `opts`. */
export const getStage: (opts?: StageOpts) => StageImpl = (opts = {}) => {
  if (typeof window === 'undefined') {
    throw new Error('getStage() is client-only. Load the stage with next/dynamic(..., { ssr: false }).');
  }
  if (!singleton) singleton = createStage(opts);
  return singleton;
};

/** For tests and HMR. Does nothing when no stage exists. */
export function disposeStage(): void {
  singleton?.dispose();
  singleton = null;
}

export function peekStage(): StageImpl | null {
  return singleton;
}

export { TIER_SHADOW_RES };

interface HotModule { dispose(cb: () => void): void }
const hot = (import.meta as ImportMeta & { hot?: HotModule }).hot;
hot?.dispose(() => { disposeStage(); });
