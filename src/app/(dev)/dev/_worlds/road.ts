/**
 * src/app/(dev)/dev/_worlds/road.ts — `?world=road`. Owner `road`.
 *
 * The real RoadWorld (src/stage/worlds/RoadWorld.ts): every kit except the cut crowd and coins,
 * both figures on their §2.5 scripts, the drifting sun with the texel-snapped shadow fit, the
 * print front, the paused world timeline, the two-pass render and all seven anchor aliases.
 * The stub (`src/stage/stub/world.ts`) stays in the tree for the harnesses that import it.
 */
import type { World } from '@/stage/types';
import { createRoadWorld } from '@/stage/worlds/RoadWorld';
import type { WorldOpts } from './test';

export default function createWorld(opts: WorldOpts): World {
  const shot = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('shot');
  return createRoadWorld({ tier: opts.tier, mobile: opts.mobile, shot });
}
