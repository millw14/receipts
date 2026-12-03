/**
 * src/app/(dev)/dev/_worlds/cam.ts — `?world=cam`. Owner `cam` (added by `cam2`, 2026-12-03).
 *
 * WHY: DESIGN §3.1's aspect adaptation (ERRATA 18:12) lives in `rig.ts`, and no dev world
 * shows it — `kitC` parks its own camera from `KEYS` and `kitb` parks the STUB rig, so both
 * draw every 16:9 still WITHOUT the lens the shipped rig applies. This world is `kitC`'s
 * (or, with `&base=kitb`, kitB's, which has the spike, the props and both figures), parked on
 * the same `?key=` exactly as that world parks it, plus the lens through the rig's own
 * `aspectLensFor` + `applyAspectLens` after every resize. Nothing in either world is copied
 * or changed: this file imports them. `test.ts`: "ANY OWNER MAY ADD A WORLD HERE."
 *
 * `window.__cam` reports what was applied ({ id, zoom, shiftY, aspect, innerWidth }), so a
 * shotkit `--eval` can prove the lens is on in the browser and not only in node.
 */
import type * as THREE from 'three';
import { KEYS } from '@/stage/camera/keys';
import { applyAspectLens, aspectLensFor } from '@/stage/camera/rig';
import type { KeyId, World } from '@/stage/types';
import type { WorldOpts } from './test';

declare global {
  var __cam: { id: KeyId; zoom: number; shiftY: number; aspect: number; innerWidth: number } | undefined;
}

export default async function createWorld(opts: WorldOpts): Promise<World> {
  const q = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
  const mod = q.get('base') === 'kitb' ? await import('./kitb') : await import('./kitC');
  const world: World = await mod.default(opts);
  const k = q.get('key');
  const id = (k && k in KEYS ? k : 'K0') as KeyId;
  const camera: THREE.PerspectiveCamera = world.camera;

  const apply = () => {
    const lens = aspectLensFor(id, camera.aspect);
    applyAspectLens(camera, lens);
    globalThis.__cam = {
      id, zoom: camera.zoom, shiftY: lens.shiftY, aspect: camera.aspect,
      innerWidth: typeof window === 'undefined' ? 0 : window.innerWidth,
    };
  };
  const resize = world.resize.bind(world);
  world.resize = (w, h, dpr, mode) => { resize(w, h, dpr, mode); apply(); };
  apply();
  return world;
}
