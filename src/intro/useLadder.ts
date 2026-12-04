/**
 * src/intro/useLadder.ts — scroll → ladder → world, the one path. Owner `road`.
 *
 *   Lenis on the window (lerp .07, autoRaf false, syncTouch false), fed by the loop's ONE rAF
 *   at priority −1 → ONE ScrollTrigger over the root → a bus `raf` subscriber at priority 0:
 *   V = lenis.scroll / --r-vh → `ladder.at(V)` → `stage.setT(T)`, `world.setTime(T)`, the paper
 *   window's span for that V, and the Director's publish (`progress`). The only other
 *   ScrollTriggers in the document are the plies' three and the footer's one.
 *
 *   `stage:covered` flips when the first ply's top crosses the viewport bottom.
 *
 *   Every anchor and nav jump is a shutter blink (§4.16): 0.175 s close → `lenis.scrollTo(px,
 *   { immediate: true })` on the closed frame → 0.175 s open to the destination's window.
 */
import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';
import ScrollTrigger from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { configureLoop } from '@/stage/loop';
import { BUS_PRIORITY } from '@/stage/types';
import type { Chapter, ChapterId, Ladder } from '@/stage/types';
import type { StageImpl } from '@/stage/Stage';
import type { RoadWorld } from '@/stage/worlds/RoadWorld';
import { configureDirector, getDirector } from '@/intro/director';
import { driveWindow, type PaperWindowEngine } from '@/intro/paperWindow';
import type { Rvh } from '@/intro/fx/scroll';

export interface LadderWiring {
  root: HTMLElement;
  /** The flow after the ladder; its top is the first ply's top. */
  flow: HTMLElement | null;
  ladder: Ladder;
  engine: PaperWindowEngine;
  stage: StageImpl;
  world: RoadWorld;
  rvh: Rvh;
  shot: boolean;
  /** Start with the window on the ladder and Lenis running (shot mode, no loader). */
  live: boolean;
}

export interface LadderControls {
  readonly lenis: Lenis;
  /** The V the ladder last published. */
  V(): number;
  /** The loader's `unlock`: Lenis starts, the ladder takes the window. */
  unlock(): void;
  /** The shutter-blink jump to a document px. */
  jump(px: number, onDone?: () => void): void;
  /** Idempotent. Destroys Lenis, kills the root trigger, unhooks the bus. */
  teardown(): void;
}

/** Set on `<html>` while the ladder is inside a feed-cut chapter (4c, 5c, 7c). */
export const CUT_ATTR = 'data-r-cut';

let registered = false;
function ensurePlugin(): void {
  if (registered) return;
  gsap.registerPlugin(ScrollTrigger);
  registered = true;
}

export function wireLadder(w: LadderWiring): LadderControls {
  ensurePlugin();
  const { ladder, engine, stage, world, rvh } = w;
  const byId = new Map<ChapterId, Chapter>(ladder.chapters.map((c) => [c.id, c]));

  const lenis = new Lenis({
    lerp: w.shot ? 1 : 0.07,
    autoRaf: false,
    syncTouch: false,
    smoothWheel: true,
  });
  lenis.on('scroll', ScrollTrigger.update);
  configureLoop({ lenis });

  let windowLive = w.live;
  if (!w.live) lenis.stop();

  // The ONE root trigger. The ladder reads Lenis on the loop's rAF; the trigger's update is the
  // second door into the same subscriber (a native scroll that Lenis has not seen yet).
  let forced = true;
  const root = ScrollTrigger.create({
    id: 'ladder',
    trigger: w.root,
    start: 'top top',
    end: 'bottom bottom',
    onUpdate: () => { forced = true; },
  });

  const dir = getDirector();
  configureDirector({ bus: stage.bus, window: engine, project: (n) => stage.project(n) });

  const holeToStage = () => {
    const h = engine.hole();
    stage.setHole({ x: h.x, y: h.y, w: h.width, h: h.height });
  };
  holeToStage();
  const offHole = engine.onChange(holeToStage);

  let lastV = Number.NaN;
  let covered = false;
  // §3.5: the HUD tapes stay on the shut paper through a feed cut (IntroExperience's ROOT_CSS).
  const html = document.documentElement;
  let inCut = false;
  const offRaf = stage.bus.on('raf', () => {
    const px = rvh.px();
    const V = Math.max(0, (lenis.scroll || 0) / Math.max(px, 1));
    if (V === lastV && !forced) return;
    forced = false;
    lastV = V;
    const s = ladder.at(V);
    stage.setT(s.T);
    world.setTime(s.T);
    const ch = byId.get(s.chapter);
    if (windowLive && ch) driveWindow(engine, ch.window, V);
    const cut = windowLive && ch?.cut === true;
    if (cut !== inCut) {
      inCut = cut;
      if (cut) html.setAttribute(CUT_ATTR, ''); else html.removeAttribute(CUT_ATTR);
    }
    stage.bus.emit('progress', s);
    if (w.flow) {
      const next = w.flow.getBoundingClientRect().top < window.innerHeight;
      if (next !== covered) {
        covered = next;
        stage.setCovered(next);
      }
    }
    stage.requestFrame();
  }, BUS_PRIORITY.ladder);

  let down = false;
  const controls: LadderControls = {
    lenis,
    V: () => (Number.isFinite(lastV) ? lastV : 0),
    unlock() {
      windowLive = true;
      forced = true;
      lenis.start();
    },
    jump(px: number, onDone?: () => void) {
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const to = Math.min(Math.max(0, px), max);
      windowLive = true;
      const tl = engine.blink(() => {
        lenis.scrollTo(to, { immediate: true, force: true });
        forced = true;
      });
      if (onDone) void tl.then(() => onDone());
    },
    teardown() {
      if (down) return;
      down = true;
      offRaf();
      offHole();
      html.removeAttribute(CUT_ATTR);
      root.kill();
      configureLoop({ lenis: null });
      lenis.destroy();
      void dir;
    },
  };
  return controls;
}

/** React wrapper: wires once the stage, the window and the root exist; tears down on change. */
export function useLadder(w: LadderWiring | null, onReady: (c: LadderControls | null) => void): void {
  const cb = useRef(onReady);
  useEffect(() => { cb.current = onReady; });
  useEffect(() => {
    if (!w) return undefined;
    const c = wireLadder(w);
    cb.current(c);
    return () => {
      cb.current(null);
      c.teardown();
    };
  }, [w]);
}
