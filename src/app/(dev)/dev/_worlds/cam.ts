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
 *
 * `&base=both` (cam3, 2026-12-03): kitC's world (printer, tape, blocks, desk, horizon, crowd,
 * coins) WITH kitB's seven props (gate, stamp, board, plumb, candles, finish tapes, spike)
 * under kitC's ONE camera, sun and passes, so a re-solved key is judged against everything it
 * frames rather than half of it. Both worlds are built and timed as they are; after the build
 * kitB's prop roots are re-parented into kitC's scene (kitB's own ground, flat tape and sun
 * stay behind). Neither world builds the figures; heads are checked on `/dev/figure`.
 */
import type * as THREE from 'three';
import { KEYS } from '@/stage/camera/keys';
import { applyAspectLens, aspectLensFor } from '@/stage/camera/rig';
import type { KeyId, World } from '@/stage/types';
import type { WorldOpts } from './test';

declare global {
  var __cam: { id: KeyId; zoom: number; shiftY: number; aspect: number; innerWidth: number } | undefined;
}

/** `&base=both`: kitC's world with kitB's props re-parented into its scene (see the header). */
async function createBoth(opts: WorldOpts): Promise<World> {
  const c: World = await (await import('./kitC')).default(opts);
  const b: World = await (await import('./kitb')).default(opts);
  const KEEP = new Set(['ground', 'tape', 'sun']);
  const both: World = {
    ...c,
    get anchors() { return new Map([...c.anchors, ...b.anchors]); },
    get parts() { return { ...c.parts, ...b.parts }; },
    async build(ctx) {
      await c.build(ctx);
      await b.build(ctx);
      for (const o of [...b.scene.children]) {
        if (KEEP.has(o.name) || (o as THREE.Light).isLight || o === (b.scene.getObjectByName('sun') as THREE.DirectionalLight | undefined)?.target) continue;
        c.scene.add(o);
      }
    },
    setTime(T) { c.setTime(T); b.setTime(T); },
    update(dt, norm, pointer) { const x = c.update(dt, norm, pointer); const y = b.update(dt, norm, pointer); return x || y; },
    render(r) { c.render(r); },
    resize(w, h, dpr, mode) { c.resize(w, h, dpr, mode); b.resize(w, h, dpr, mode); },
    setTier(t) { c.setTier(t); b.setTier(t); },
    setData(d) { c.setData(d); b.setData(d); },
    start() { c.start(); b.start(); },
    stop() { c.stop(); b.stop(); },
    dispose() { c.dispose(); b.dispose(); },
  };
  return both;
}

export default async function createWorld(opts: WorldOpts): Promise<World> {
  const q = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
  const base = q.get('base');
  const world: World = base === 'both'
    ? await createBoth(opts)
    : await (base === 'kitb' ? await import('./kitb') : await import('./kitC')).default(opts);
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
