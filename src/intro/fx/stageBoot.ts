/**
 * src/intro/fx/stageBoot.ts — the WebGL half of the intro, behind ONE dynamic import. Owner `road`.
 *
 * `IntroExperience` imports this module with `import()`, so three.js, the kits and the figures
 * are a separate chunk that the static intro (copy, cards, plies, footer) never waits on.
 */
import { attachInkTextures } from '@/stage/materials/InkPaperMaterial';
import { disposeStage, getStage, type StageImpl } from '@/stage/Stage';
import type { IntroData, LoadRegistry, Mode, StoryValues } from '@/stage/types';
import { createRoadWorld, type RoadWorld } from '@/stage/worlds/RoadWorld';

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

export async function bootStage(o: BootOpts): Promise<Booted | null> {
  const stage = getStage({ mode: o.mode, shot: o.shot });
  const world = createRoadWorld({ tier: stage.tier, mobile: o.mode === 'mobile', shot: o.shot });
  // INK: the shared grain/Worley/stipple textures every InkPaper material samples.
  o.registry.add('INK', Promise.resolve().then(() => { attachInkTextures(); return 'ink'; }));
  await world.build({ registry: o.registry, story: o.story, data: o.data, tier: stage.tier, mode: o.mode, seed: 1 });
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
