'use client';
/**
 * src/app/(dev)/dev/stage/page.tsx — the stage harness. Owner `core` (scaffold).
 *
 * `/dev/stage` accepts, per BUILD-PLAN §3's `core` row:
 *   world=test|road|<any _worlds file>   which scene to build
 *   key=K0..M7                           park the rig on one key
 *   T=<path seconds>                     set the world's time
 *   chapter=<ChapterId>                  set T to that chapter's start
 *   still=K0..M7                         one frame on that key, then stop the loop
 *   tier=high|mid|low|mobile             override the detected tier
 *   only=<prop,prop>|all                 show only these prop roots
 *   mobile=1                             the mobile artboard and the mobile ladder
 *   dom=<id>                             attach a DOM harness (`director` is core's)
 *   figures=1                            mount both posed figures in ANY world (see below)
 *   dev|shot|stats                       install `__rcpt` / `__rcptLeak` (quality.ts)
 *
 * `__rcpt.probe()`'s V / T / chapter / key / window are LIVE here with or without
 * `?dom=director`: V is this page's `scrollY / innerHeight`, the same value its ladder
 * subscriber feeds `ladder.at()`. They report the LADDER's state at the scroll position. A world
 * that pins its own T from `?T=` (kitA, kitb, kitC do) renders that T whatever the ladder says,
 * so on such a URL `probe().T` is the scroll's T, not the pinned one.
 *
 * A CLIENT component that reads `window.location.search` rather than the `searchParams` prop.
 * Under Cache Components, touching `searchParams` outside a `<Suspense>` boundary raises the
 * blocking-prerender-runtime insight, and every parameter above is only meaningful once there
 * is a WebGL context — so the page has no server-rendered content to lose.
 *
 * ONE rAF. `stage.mount()` starts `loop.ts` and nothing here adds a second driver; the HUD
 * reads the frame state on the bus at a priority after render.
 *
 * THE HUD. Its second line is the LADDER's state at this scroll position, labelled so. A URL
 * `?T=` adds a third line naming the T the kit worlds pin (kitA, kitb and kitC hold it unless
 * `&pin=0`; `road` and `test` are re-timed by the scroll on frame 1), because a still rendered
 * at T 31.30 under a HUD that read only `T 0.00` was misread in review. Under `?shot=1` the HUD
 * is `hidden`: an acceptance frame is the picture and nothing else (it sat inside the textL
 * hole's bottom-right at 1440 × 900). It stays in the DOM, so an `--eval` can still read its
 * text.
 *
 * `?figures=1` (ERRATA 2026-12-03 20:31: K1, K3 and K5 are graded on REAL POSED figures in the
 * world). Both figures are built with `createFigure` from `src/stage/figure` and added to the
 * world's own scene at DESIGN §2.2's stations — the stations are the rest poses' `rootPos`
 * (`cast.ts`: Caller seated at (−8.40, 0, 8.36), Auditor standing at (4.80, 0, 30.20), yaw −90°) —
 * the Caller with `seatedRest` against the pad matrix `/dev/figure` uses, and each with its §2.5
 * moves (`callerMoves`, `auditorMoves`), posed by T every frame:
 *   - the T is the one the world renders: the URL's `?T=` while it is pinned (the kit worlds'
 *     own convention, `&pin=0` releases it), otherwise the ladder's T at the scroll position;
 *   - no head drift: §2.4 rule 7's drift is a wall-clock effect and nothing here ticks one, so a
 *     still is the pose at T and nothing else;
 *   - `only=` treats them as the roots `caller` and `auditor`, like any prop;
 *   - a world that built figures of its own (`parts.caller` / `parts.auditor`: the stub RoadWorld
 *     stands its stub pair on the same stations) has them hidden, so ONE pair stands there;
 *   - they cast into the world's shadow map like any prop, and they are lit by the one shared
 *     `uSunDir`, so they sit in whatever light the world set for T;
 *   - the page sizes the shared line/ink resolution (`setLineResolution`) at mount and on every
 *     stage resize, as the kit worlds do in their own `resize`. A world that never sizes it (the
 *     stub RoadWorld, `test`) leaves it at 1 × 1 device px, and the figures' device-px outlines
 *     and hulls are then drawn whole-screen wide — measured on `?world=test&figures=1`.
 * They are kept OUT OF EVERY CENSUS RECT: `installDebug` is handed a `censusView`, so every
 * `__rcpt.patch()` read hides them (and their shadows) for its render, shows any figure of the
 * world's own that they superseded, and puts everything back — the numbers every owner measured
 * stay the numbers of the world they built. Under a debug flag, `window.__rcptFigures` carries `T`, `heads()` (each `head.eyes`
 * socket in CSS px, flagged like `probe()`'s anchors) and `inCensus`, which a positive control
 * sets to true to let the census see them.
 */
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { installDebug, probeAnchor, uninstallDebug } from '@/stage/debug';
import { auditorMoves, AUDITOR, callerMoves, CALLER, createFigure, padToWorld } from '@/stage/figure';
import type { PaperFigure } from '@/stage/figure';
import { seatedRest } from '@/stage/figure/buildPaper';
import { PAD_C, PAD_L, PAD_TOP_Y, PAD_W, PAD_YAW } from '@/stage/kit/desk';
import { setLineResolution } from '@/stage/materials/EdgeLines';
import { attachInkTextures, createMats } from '@/stage/materials/InkPaperMaterial';
import { ARTBOARD_BREAKPOINT, readFlags } from '@/stage/quality';
import { disposeStage, getStage } from '@/stage/Stage';
import { createCameraRig, getDirector, disposeDirector } from '@/stage/stub';
import { createLoadRegistry } from '@/stage/loadRegistry';
import { exampleStory } from '@/stage/kit/example';
import { createLadder } from '@/stage/timeline/ladder';
import { INTRO_SHOT } from '@/stage/types';
import type { AnchorPoint, CameraRig, KeyId, Ladder, Mats, Mode, Tier, World } from '@/stage/types';
import type { WorldOpts } from '../_worlds/test';

// §5.8 rule 4's PINNED `?shot=1` dataset, from the contract. NOT a local literal and
// NOT `INTRO_FALLBACK`: this is the payload every acceptance still is compared on, so a
// second copy here would drift this harness's frames away from every owner's. The
// absent-data state is `INTRO_FALLBACK`; both live in `@/stage/types`.
const SHOT_DATA = INTRO_SHOT;

interface Q {
  world: string;
  key: KeyId | null;
  T: number | null;
  /** `&pin=0` releases a kit world's `?T=` pin (the kit worlds' own convention). */
  pin: boolean;
  chapter: string | null;
  still: KeyId | null;
  tier: Tier | null;
  only: string[] | null;
  mobile: boolean;
  dom: string | null;
  figures: boolean;
}

function readQuery(): Q {
  const q = new URLSearchParams(window.location.search);
  const only = q.get('only');
  const t = q.get('T');
  return {
    world: q.get('world') ?? 'test',
    key: (q.get('key') as KeyId | null) || null,
    T: t === null || t === '' || Number.isNaN(Number(t)) ? null : Number(t),
    pin: q.get('pin') !== '0',
    chapter: q.get('chapter'),
    still: (q.get('still') as KeyId | null) || null,
    tier: readFlags().tier,
    only: only === null ? null : only.split(',').map((s) => s.trim()).filter(Boolean),
    mobile: q.get('mobile') === '1',
    dom: q.get('dom'),
    figures: q.get('figures') === '1',
  };
}

/** `window.__rcptFigures`, under `?figures=1` and a debug flag. */
interface FiguresDebug {
  /** The path T the figures were last posed at. */
  readonly T: number;
  /** Each figure's `head.eyes` socket in CSS px; `visible` is `probe()`'s viewport-clamped flag. */
  heads(): Record<'caller' | 'auditor', AnchorPoint>;
  /** false (the default): every `patch()` read hides the figures. true: the census sees them. */
  inCensus: boolean;
}

declare global {
  var __rcptFigures: FiguresDebug | undefined;
}

interface MountedFigures {
  caller: PaperFigure;
  auditor: PaperFigure;
  /** The census view: the mounted roots hidden, the world's own superseded figures shown. */
  censusView: Array<readonly [THREE.Object3D, boolean]>;
  pose(T: number): void;
  dispose(): void;
}

/**
 * Build both figures into `world.scene` at their §2.2 stations, posed by `pose(T)`. See the
 * header's `?figures=1` paragraph. The pad matrix is `/dev/figure`'s, from `kit/desk.ts`'s
 * constants, so the Caller writes on the pad every world with a desk draws.
 */
function mountFigures(world: World, only: string[] | null): MountedFigures {
  attachInkTextures();
  const base = createMats();
  const made = new Set<THREE.Material>();
  const mats: Mats = { make(p) { const m = base.make(p); made.add(m); return m; } };
  const padMatrix = padToWorld({ ...PAD_C, y: PAD_TOP_Y }, PAD_YAW, PAD_W, PAD_L);

  const caller = createFigure(CALLER, mats) as PaperFigure;
  seatedRest(caller, padMatrix);
  caller.schedule(callerMoves(padMatrix));
  const auditor = createFigure(AUDITOR, mats) as PaperFigure;
  auditor.schedule(auditorMoves());

  // The world's own figures, if it built any, step aside for these — and come back for a census.
  const superseded: THREE.Object3D[] = [];
  for (const id of ['caller', 'auditor'] as const) {
    const own = world.parts[id] as { spec?: unknown; root?: unknown } | undefined;
    if (own?.spec && own.root instanceof THREE.Object3D && own.root.visible) {
      own.root.visible = false;
      superseded.push(own.root);
    }
  }

  const both = [caller, auditor];
  for (const f of both) {
    f.setDrift(false);
    f.root.visible = !only || only.includes('all') || only.includes(f.spec.id) || only.includes(f.root.name);
    world.scene.add(f.root);
  }
  return {
    caller,
    auditor,
    censusView: [
      ...both.map((f) => [f.root, false] as const),
      ...superseded.map((r) => [r, true] as const),
    ],
    pose(T: number) {
      for (const f of both) f.setTime(T);
    },
    dispose() {
      for (const f of both) { f.root.removeFromParent(); f.dispose(); }
      for (const r of superseded) r.visible = true;
      for (const m of made) m.dispose();
      made.clear();
    },
  };
}

/**
 * Resolve `_worlds/<name>.ts` through ONE dynamic import over the directory. `_worlds` is a
 * private folder (leading underscore), so nothing in it is a route, and an owner adding a file
 * there needs no change to this page — which is what keeps one owner per file.
 */
async function loadWorld(name: string, opts: WorldOpts): Promise<{ world: World | null; error: string | null }> {
  try {
    const mod = (await import(`../_worlds/${name}`)) as { default: (o: WorldOpts) => World | Promise<World> };
    return { world: await mod.default(opts), error: null };
  } catch (e) {
    return { world: null, error: `no _worlds/${name}.ts (${e instanceof Error ? e.message : String(e)})` };
  }
}

/** `only=<roots>`: hide every top-level scene child whose name is not named. Lights stay. */
function applyOnly(world: World, only: string[] | null): void {
  if (!only || only.includes('all')) return;
  const keep = new Set(only);
  for (const child of world.scene.children) {
    const isLight = (child as { isLight?: boolean }).isLight === true;
    const root = child.name.split('.')[0];
    if (isLight || child.type === 'Object3D' && child.name === '') continue;
    child.visible = isLight || keep.has(child.name) || keep.has(root);
  }
}

export default function DevStagePage() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const hudRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState('booting');
  const [hud, setHud] = useState<{ V: number; T: number; chapter: string; totalV: number } | null>(null);
  const [totalV, setTotalV] = useState(17);
  const [urlT, setUrlT] = useState<string>('');

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const q = readQuery();
    const flags = readFlags();
    // A DOM property, not React state: the HUD is never painted into a `?shot=1` frame, and
    // the first paint before this effect is long gone by the time any shot is taken.
    if (hudRef.current) hudRef.current.hidden = flags.shot;
    const mode: Mode = q.mobile || window.innerWidth < ARTBOARD_BREAKPOINT ? 'mobile' : 'desktop';

    const stage = getStage({ mode, tier: q.tier ?? undefined, shot: flags.shot });
    const ladder: Ladder = createLadder(mode);
    const rig: CameraRig = createCameraRig(ladder);
    setTotalV(ladder.totalV);

    let cancelled = false;
    let offProgress: (() => void) | null = null;
    let world: World | null = null;
    let figures: MountedFigures | null = null;
    let offFigureResize: (() => void) | null = null;
    let figuresInCensus = false;
    let figuresT = Number.NaN;
    /** The T the world renders: the URL's while a kit world's pin holds it, else the ladder's. */
    const figureT = (ladderT: number) => (q.pin && q.T !== null ? q.T : ladderT);
    const poseFigures = (ladderT: number) => {
      if (!figures) return;
      figuresT = figureT(ladderT);
      figures.pose(figuresT);
    };

    /**
     * The ladder subscriber: V from window scroll, then T into the world. This is the
     * harness's stand-in for `road`'s wiring, at DESIGN §3.6's ladder priority (0).
     *
     * It returns EARLY when V has not moved, and it must. The first version marked the frame
     * dirty unconditionally, and `__rcpt.fps(120)` on the still test scene reported
     * `skippedPct: 0` with 60 rendered frames a second — the harness was defeating the very
     * render-on-demand gate it exists to measure. A still page now draws at the loop's forced
     * floor (one frame every 11th skip) and `skippedPct` reads ~91.
     */
    let lastV = Number.NaN;
    /** The page's V. ONE definition: the ladder subscriber reads it and so does `probe()`. */
    const scrollV = () => window.scrollY / Math.max(window.innerHeight, 1);
    const onScrollFrame = () => {
      if (!world) return;
      const V = scrollV();
      if (V === lastV) return;
      lastV = V;
      const s = ladder.at(V);
      stage.setT(s.T);
      world.setTime(s.T);
      poseFigures(s.T);
      stage.bus.emit('progress', s);
      stage.requestFrame();
    };

    void (async () => {
      const res = await loadWorld(q.world, { tier: stage.tier, mobile: mode === 'mobile' });
      if (cancelled) return;
      if (!res.world) { setStatus(res.error ?? 'world failed'); return; }
      world = res.world;

      await world.build({
        registry: createLoadRegistry(),
        story: exampleStory(), // the example call's real candles (src/stage/exampleCall.ts), as `/` boots
        data: SHOT_DATA,
        tier: stage.tier,
        mode,
        seed: 1,
      });
      if (cancelled) return;

      applyOnly(world, q.only);
      // After `applyOnly`, which would otherwise show a world's own figure again; `only=` is
      // applied to the mounted pair inside.
      if (q.figures) {
        figures = mountFigures(world, q.only);
        setLineResolution(window.innerWidth, window.innerHeight, stage.dpr);
        offFigureResize = stage.bus.on('resize', (r) => setLineResolution(r.w, r.h, r.dpr));
        poseFigures(ladder.at(0).T);
      }
      stage.addWorld(world);
      stage.setActive(world.id);
      stage.mount(host);
      await stage.compileAll();
      if (cancelled) return;

      // The rig only drives a world that has a ladder-shaped camera. `?world=test` keeps its
      // own camera, so a key/T request there moves the world, not the rig.
      const rigged = q.world === 'road';

      if (q.chapter) {
        const V = ladder.vOf(q.chapter as Parameters<Ladder['vOf']>[0]);
        window.scrollTo(0, V * window.innerHeight);
      }
      const T = q.T ?? (q.chapter ? ladder.at(ladder.vOf(q.chapter as Parameters<Ladder['vOf']>[0])).T : null);
      if (T !== null) { stage.setT(T); world.setTime(T); poseFigures(T); }
      if (rigged && q.key) rig.setKey(q.key);

      // `scrollV` keeps `probe()` live without `?dom=director` (ERRATA 2026-12-03 18:24); a
      // wired Director still takes precedence inside `probe()`, so that path is unchanged.
      const dbg = installDebug({
        ladder, rig, director: q.dom === 'director' ? getDirector() : null, scrollV,
        // ERRATA 2026-12-03 20:31: the mounted figures stay out of every census rect.
        censusView: () => (figures && !figuresInCensus ? figures.censusView : []),
      });
      if (dbg && figures) {
        const mounted = figures;
        const eyes = new THREE.Vector3();
        const cam = world.camera;
        const headOf = (f: PaperFigure): AnchorPoint => {
          f.root.updateMatrixWorld(true);
          f.sockets['head.eyes'].getWorldPosition(eyes);
          eyes.project(cam);
          const x = (eyes.x * 0.5 + 0.5) * window.innerWidth;
          const y = (-eyes.y * 0.5 + 0.5) * window.innerHeight;
          return probeAnchor({ x, y, visible: eyes.z <= 1 }, window.innerWidth, window.innerHeight)!;
        };
        window.__rcptFigures = {
          get T() { return figuresT; },
          heads: () => ({ caller: headOf(mounted.caller), auditor: headOf(mounted.auditor) }),
          get inCensus() { return figuresInCensus; },
          set inCensus(on: boolean) { figuresInCensus = on; },
        };
      }

      offProgress = stage.bus.on('raf', onScrollFrame, 0);
      stage.requestFrame();
      await stage.firstRender;
      if (cancelled) return;

      if (q.still) {
        rig.setKey(q.still);
        // `await stage.firstRender` resumes in a microtask of the SAME rAF task that drew the
        // first frame, before it is composited, and `autoClear` is false — so without this
        // clear the still is drawn over that frame's depth (the defect `renderNow` fixes).
        stage.renderer.clear(true, true, true);
        world.render(stage.renderer);
      }
      setStatus(`${q.world} · ${mode} · ${stage.tier} · dpr ${stage.dpr}`);
      if (q.T !== null) {
        setUrlT(q.pin
          ? `\npinned  T ${q.T.toFixed(2)}  (?T=; kit worlds hold it, &pin=0 releases)`
          : `\n?T=${q.T.toFixed(2)} released by &pin=0: the ladder T drives`);
      }
    })();

    const offHud = stage.bus.on('progress', (s) => {
      setHud({ V: s.V, T: s.T, chapter: s.chapter, totalV: ladder.totalV });
    }, 101);

    return () => {
      cancelled = true;
      offHud();
      offFigureResize?.();
      offProgress?.();
      uninstallDebug();
      delete window.__rcptFigures;
      figures?.dispose();
      figures = null;
      disposeDirector();
      stage.unmount();
    };
  }, []);

  // Dispose for real when the harness page is left, so `__rcptLeak()` can reach zero.
  useEffect(() => () => { disposeStage(); }, []);

  return (
    <>
      <div ref={hostRef} data-rcpt-host="" />

      {/* The scroll runway: one viewport of height per V, so `--scroll` has somewhere to go. */}
      <div style={{ height: `${totalV * 100}vh`, pointerEvents: 'none' }} />

      <div
        ref={hudRef}
        data-rcpt-hud=""
        style={{
          position: 'fixed', right: 8, bottom: 8, zIndex: 60,
          padding: '4px 7px', background: 'rgba(236,234,228,.86)',
          border: '1px solid #16112B', whiteSpace: 'pre',
        }}
      >
        {status}
        {hud ? `\nladder  V ${hud.V.toFixed(3)} / ${hud.totalV}  T ${hud.T.toFixed(2)}  ${hud.chapter}` : ''}
        {urlT}
      </div>
    </>
  );
}
