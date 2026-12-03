/**
 * src/app/(dev)/dev/_worlds/road.ts — `?world=road`. Owner `core` until `road` lands.
 *
 * Delegates to `src/stage/stub/world.ts`'s stub RoadWorld: DESIGN §1.3's prop boxes, all seven
 * `ANCHOR_ALIASES`, the two figures at §2.2's rest poses, one fixed sun. That is enough for
 * `?world=road&only=all` to report a non-empty anchor set and for a kit owner to see their
 * prop in place before `road` exists.
 *
 * `road` replaces this file with one that builds the real RoadWorld. The page needs no change.
 */
import type { World } from '@/stage/types';
import { createStubRoadWorld } from '@/stage/stub';
import type { WorldOpts } from './test';

export default function createWorld(opts: WorldOpts): World {
  return createStubRoadWorld({ tier: opts.tier, mobile: opts.mobile });
}
