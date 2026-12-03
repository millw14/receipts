/**
 * src/app/(dev)/dev/_worlds/test.ts — `?world=test`. Owner `core`.
 *
 * BUILD-PLAN §3: "`world=test` is one InkPaper-free box under a sun." It is the scene the
 * three Wave 0 accepts shoot, and it is deliberately the cheapest thing that still exercises
 * the whole pipeline: one canvas, one shadow-casting directional light, one shadow map, four
 * draw calls. `fps(120)`'s median ≥ 58 is measured here, so nothing in this file may grow:
 * a slow test world turns the loop's gate into a test of the test.
 *
 * MeshLambertMaterial, not InkPaper, on purpose — `mat` has its own `?world=matlab`, and a
 * pipeline shot should fail for pipeline reasons only.
 *
 * ANY OWNER MAY ADD A WORLD HERE. `_worlds/<name>.ts` default-exports `createWorld` and
 * `/dev/stage?world=<name>` picks it up with no change to the page: `_worlds` is a private
 * folder, so nothing in it is a route, and the page resolves it through one dynamic import
 * over the directory. `mat`'s `matlab` and `road`'s real `road` land as files here.
 */
import * as THREE from 'three';
import type { BuildCtx, Tier, World } from '@/stage/types';
import { TIER_SHADOW_RES } from '@/stage/quality';

export interface WorldOpts { tier: Tier; mobile: boolean }

export default function createWorld(opts: WorldOpts): World {
  const scene = new THREE.Scene();
  scene.name = 'test';

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(4.2, 3.4, 6.4);
  camera.lookAt(0, 0.9, 0);

  const anchors = new Map<string, THREE.Object3D>();

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.MeshLambertMaterial({ color: 0xbdb5ae }),   // DESIGN §1.8 `ground` lit
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = 'test.ground';
  scene.add(ground);

  const box = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 1.8, 1.8),
    new THREE.MeshLambertMaterial({ color: 0xf3f0e8 }),   // DESIGN §1.8 `tape` lit
  );
  box.position.set(0, 0.9, 0);
  box.castShadow = true;
  box.receiveShadow = true;
  box.name = 'test.box';
  scene.add(box);

  const top = new THREE.Object3D();
  top.name = 'box.top';
  top.position.set(0, 1.8, 0);
  scene.add(top);
  anchors.set('box.top', top);

  const centre = new THREE.Object3D();
  centre.name = 'box.center';
  centre.position.set(0, 0.9, 0);
  scene.add(centre);
  anchors.set('box.center', centre);

  // One sun, no ambient — DESIGN §1.6's rule, kept even in the test scene.
  const res = TIER_SHADOW_RES[opts.tier];
  const sun = new THREE.DirectionalLight(0xfffdf6, 1.0);
  sun.position.set(5, 7, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(res, res);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  const cam = sun.shadow.camera;
  cam.left = -8; cam.right = 8; cam.top = 8; cam.bottom = -8; cam.near = 0.5; cam.far = 30;
  cam.updateProjectionMatrix();
  sun.name = 'test.sun';
  scene.add(sun);
  scene.add(sun.target);

  let spin = 0;

  const world: World = {
    id: 'road',          // `WorldId` is the single literal 'road' in the frozen contract
    scene,
    bgScene: null,
    camera,
    anchors,
    // The test scene has no §4 props, so its `parts` bag holds only the box. An owner who
    // reaches for `parts.printer` here gets `undefined`, not a fake printer: `?world=road`
    // is where the stub kit lives.
    parts: { box },
    async build(_ctx: BuildCtx) {
      void _ctx;
      await Promise.resolve();
    },
    /** Pure in T: one revolution per 12 path-seconds, so a `?T=` shot is reproducible. */
    setTime(T: number) {
      spin = (T / 12) * Math.PI * 2;
      box.rotation.y = spin;
    },
    /** Nothing moves on wall-clock: a still page must render a still frame. */
    update() { return false; },
    render(r) { r.render(scene, camera); },
    resize(w, h) {
      camera.aspect = h > 0 ? w / h : 1;
      camera.updateProjectionMatrix();
    },
    setTier(t) { sun.shadow.mapSize.set(TIER_SHADOW_RES[t], TIER_SHADOW_RES[t]); },
    setData() {},
    start() {},
    stop() {},
    dispose() {
      ground.geometry.dispose();
      (ground.material as THREE.Material).dispose();
      box.geometry.dispose();
      (box.material as THREE.Material).dispose();
      anchors.clear();
      scene.clear();
    },
  };
  return world;
}
