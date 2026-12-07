/**
 * src/intro/fx/stageBoot.ts — the WebGL half of the intro, behind ONE dynamic import. Owner `road`.
 *
 * `IntroExperience` imports this module with `import()`, so three.js, the kits and the figures
 * are a separate chunk that the static intro (copy, cards, plies, footer) never waits on.
 */
import { attachInkTextures } from '@/stage/materials/InkPaperMaterial';
import { disposeStage, getStage, type StageImpl } from '@/stage/Stage';
import { sharedGrainTexture } from '@/stage/textures/grain';
import { sharedWorleyTexture } from '@/stage/textures/worley';
import type { IntroData, LoadRegistry, Mode, StoryValues } from '@/stage/types';
import { createRoadWorld, type RoadWorld } from '@/stage/worlds/RoadWorld';

/**
 * Hand the main thread back between two of the boot's long steps (PERF18-F6, r19): input, the
 * loader's print and its CSS clocks get a turn. `scheduler.yield()` where there is one (it keeps
 * the boot's place at the front of the queue), else a message-channel task (not clamped like a
 * nested `setTimeout`).
 */
export function yieldToMain(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (typeof s?.yield === 'function') return s.yield();
  return new Promise((resolve) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => { c.port1.close(); resolve(); };
    c.port2.postMessage(null);
  });
}

export interface BootOpts {
  host: HTMLElement;
  registry: LoadRegistry;
  story: StoryValues;
  data: IntroData;
  mode: Mode;
  shot: boolean;
  /** The full loader dollies the camera in; the short form and shot mode start at the key. */
  dolly: boolean;
  isCancelled: () => boolean;
}

export interface Booted { stage: StageImpl; world: RoadWorld }

/**
 * PERF18-F6 (r19): the boot runs behind the loader as a few separate tasks, not one: the context,
 * the two shared ink textures (each its own task, so `createRoadWorld`'s own `attachInkTextures()`
 * finds them made), the world, its build, and `compileAll` (whose programs compile off the main
 * thread, Stage.ts). Nothing it makes differs: the same textures, world, programs and first frame.
 */
export async function bootStage(o: BootOpts): Promise<Booted | null> {
  const stage = getStage({ mode: o.mode, shot: o.shot });
  await yieldToMain();
  sharedGrainTexture();
  await yieldToMain();
  sharedWorleyTexture();
  await yieldToMain();
  if (o.isCancelled()) return null;
  const world = createRoadWorld({ tier: stage.tier, mobile: o.mode === 'mobile', shot: o.shot });
  // INK: the shared grain/Worley/stipple textures every InkPaper material samples.
  o.registry.add('INK', Promise.resolve().then(() => { attachInkTextures(); return 'ink'; }));
  await yieldToMain();
  await world.build({ registry: o.registry, story: o.story, data: o.data, tier: stage.tier, mode: o.mode, seed: 1 });
  if (o.isCancelled()) { world.dispose(); return null; }
  await yieldToMain();
  if (o.isCancelled()) { world.dispose(); return null; }
  if (o.dolly) world.setIntroDolly(0);
  stage.addWorld(world);
  stage.setActive('road');
  stage.mount(o.host);
  await stage.compileAll();
  if (o.isCancelled()) return null;
  return { stage, world };
}

export { disposeStage };
export { readLeak, installDebug, uninstallDebug, noteCommit } from '@/stage/debug';
