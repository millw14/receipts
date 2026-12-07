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
import { prewarm, type PrewarmReport } from './prewarm';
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

  let resolveFirst: () => void = () => {};
  const firstRender = new Promise<void>((r) => { resolveFirst = r; });
  let firstDone = false;

  const projected = new THREE.Vector3();

  function render(): void {
    if (!active || disposed) return;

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
        enabled: () => !covered && !document.hidden && active !== null,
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
      warm.length = 0;
      for (const world of worlds) warm.push(prewarm(renderer, world));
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
