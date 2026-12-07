/**
 * src/stage/viewport.ts — what the one canvas must survive on a phone (sceneF r18). Owner `core`.
 *
 * THE FRAME IS THE PAPER WINDOW'S, NOT THE URL BAR'S (WK18-01). On iOS the toolbar collapsing
 * as the reader scrolls grows `innerHeight` (390 × 664 → 390 × 746), and Stage.ts re-sized the
 * whole stage to it: `camera.aspect = w / h`, so the rig's lens (`aspectLensFor`, solved for the
 * hole of a w × h viewport) re-framed every key mid-read — the 3b board 12 % wider at 390, the
 * anchors moved under their DOM tags. The paper window does not move: `paperWindow.ts` measures
 * the hole in `document.documentElement.clientHeight`, which iOS holds at the SMALL viewport
 * through the toolbar's show and hide (and `--r-vh` holds for any change under `RVH_MIN_DH`). So
 * the stage frames in that height too (`frameHeight`) and only the canvas follows `innerHeight`:
 * the frustum is extended below the frame's bottom edge (rig.ts `setFrameExtension`), every
 * pixel above it exactly where it was, the strip the toolbar uncovered drawn as more of the same
 * picture. On desktop `clientHeight` is `innerHeight` and nothing changes.
 *
 * A LOST CONTEXT FALLS BACK TO THE STILLS (WK18-03). A phone under memory pressure can take the
 * WebGL context away. Stage.ts lets three restore it when the browser gives it back (and redraws
 * the shadow map, which the restore left empty); if it is not back within `CONTEXT_GRACE_MS` of
 * visible time the visit is renewed onto the stills path (`lowEndGate` reads the loss), entering
 * at the reader's chapter like a return.
 */
import type { ChapterId, Ladder } from './types';

/**
 * The height the stage frames in: the layout viewport's `clientHeight` (what the paper window is
 * measured in), never more than the canvas's `innerHeight`; `innerHeight` when there is none.
 */
export function frameHeight(innerH: number, clientH: number): number {
  if (!(innerH > 0)) return clientH > 0 ? clientH : 0;
  return clientH > 0 && clientH <= innerH ? clientH : innerH;
}

/** The canvas height over the frame height: how far the frustum runs past the frame's bottom. */
export function frameExtension(canvasH: number, frameH: number): number {
  const e = canvasH / frameH;
  return Number.isFinite(e) && e > 0 ? e : 1;
}

/** How long a lost context may stay lost, visible, before the visit goes to the stills. */
export const CONTEXT_GRACE_MS = 3000;

export type ContextState = 'ok' | 'lost' | 'gone';

export interface ContextWatch {
  /** `webglcontextlost`. */
  lost(): void;
  /** `webglcontextrestored`. */
  restored(): void;
  /** The page became visible again: a loss that came due while hidden starts its grace now. */
  visible(): void;
  dispose(): void;
  readonly state: ContextState;
}

export interface ContextWatchOpts {
  hidden(): boolean;
  /** Called once, when a loss outlives its grace while the page is visible. */
  onGone(): void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
  graceMs?: number;
}

/** The loss → grace → stills state machine, with its clock injected so a test can drive it. */
export function createContextWatch(o: ContextWatchOpts): ContextWatch {
  const setTimer = o.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = o.clearTimer ?? ((id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>));
  const grace = o.graceMs ?? CONTEXT_GRACE_MS;
  let state: ContextState = 'ok';
  let timer: unknown = null;
  /** The grace ran out while the page was hidden: decide when the reader can see it. */
  let dueHidden = false;
  const stop = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };
  const arm = () => {
    stop();
    timer = setTimer(() => {
      timer = null;
      if (state !== 'lost') return;
      if (o.hidden()) { dueHidden = true; return; }
      state = 'gone';
      o.onGone();
    }, grace);
  };
  return {
    get state() { return state; },
    lost() {
      if (state !== 'ok') return;
      state = 'lost';
      dueHidden = false;
      arm();
    },
    restored() {
      if (state !== 'lost') return;
      state = 'ok';
      dueHidden = false;
      stop();
    },
    visible() {
      if (state !== 'lost' || !dueHidden) return;
      dueHidden = false;
      arm();
    },
    dispose() {
      stop();
      dueHidden = false;
      if (state === 'lost') state = 'ok';
    },
  };
}

/**
 * Give the GL context back on teardown, unless the device has already taken it (sceneF polish
 * r1). When a loss outlives its grace the visit renews onto the stills and the stage is disposed
 * on a context that is ALREADY lost; three's `forceContextLoss` then finds no
 * `WEBGL_lose_context` extension on it and logs "WebGLRenderer: WEBGL_lose_context extension not
 * supported." on every such run. Returns whether it asked for the loss.
 */
export function releaseContext(r: { getContext(): { isContextLost(): boolean }; forceContextLoss(): void }): boolean {
  if (r.getContext().isContextLost()) return false;
  r.forceContextLoss();
  return true;
}

/**
 * Where the stills visit enters: the reader's chapter and progress on the ladder the stills path
 * is entered on (IntroRoot's turn uses the desktop ladder for the stills), like a return.
 */
export function lossEntry(s: { chapter: ChapterId | null; p: number }, ladder: Ladder): { kind: 'return'; v: number } {
  const ch = s.chapter;
  if (!ch || ch === 'H') return { kind: 'return', v: 0 };
  const v = ch === '7b' && s.p >= 1 ? ladder.totalV : ladder.vOf(ch, Math.min(Math.max(s.p, 0.02), 0.98));
  return { kind: 'return', v: Math.round(v * 1000) / 1000 };
}
