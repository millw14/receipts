/**
 * src/stage/prewarm.ts — THE PRE-WARM. ERRATA 2026-12-05 15:40, "Frame pacing": "pre-warm the 3a
 * board and the 4c / 5c / 7c cut materials and textures at load (compile and one hidden draw); on
 * an idle machine the 1440 autoplay run has no frame over 50 ms after the loader".
 *
 * `renderer.compile` walks `traverseVisible`, so a prop the timeline has hidden at load (the 3a
 * board's table, the result block, the finish tapes, every cut's late props) was compiled, and its
 * textures and buffers uploaded, on the frame that first drew it — mid-scroll. Here, inside
 * `Stage.compileAll` (behind the loader): every object of a world is made visible and unculled,
 * its programs are compiled, every texture its materials carry is uploaded, and the world draws
 * once, shadow pass included and every mesh casting, so the depth programs and every geometry's
 * buffers exist too. Then every flag is put back. `compileAll` renders the real frame right after, in the same task, so
 * the warm frame is never presented.
 */
import * as THREE from 'three';
import type { World } from './types';

/** Every texture a material carries: its own slots and its uniforms (one level of arrays). */
export function texturesOf(m: THREE.Material, out: Set<THREE.Texture>): void {
  const take = (v: unknown) => {
    if (v && (v as THREE.Texture).isTexture && !(v as { isRenderTargetTexture?: boolean }).isRenderTargetTexture) out.add(v as THREE.Texture);
  };
  for (const v of Object.values(m)) take(v);
  const u = (m as THREE.ShaderMaterial).uniforms;
  if (u) for (const { value } of Object.values(u)) { if (Array.isArray(value)) value.forEach(take); else take(value); }
}

export interface PrewarmReport { shown: number; textures: number; programs: number; geometries: number; ms: number }

/** Compile, upload and draw everything a world holds, once, then restore every flag. */
export function prewarm(renderer: THREE.WebGLRenderer, world: World): PrewarmReport {
  const t0 = performance.now();
  const hidden: THREE.Object3D[] = [];
  const culled: THREE.Object3D[] = [];
  const casts: THREE.Object3D[] = [];
  const textures = new Set<THREE.Texture>();
  const scenes = [world.scene, world.bgScene].filter((s): s is THREE.Scene => !!s);
  for (const s of scenes) {
    s.traverse((o) => {
      if (!o.visible) { hidden.push(o); o.visible = true; }
      if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
      // a caster switched on later (the gate as it rises) still gets its depth program now
      if ((o as THREE.Mesh).isMesh && !o.castShadow) { casts.push(o); o.castShadow = true; }
      const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (mat) for (const m of Array.isArray(mat) ? mat : [mat]) texturesOf(m, textures);
    });
  }
  try {
    for (const s of scenes) renderer.compile(s, world.camera);
    for (const t of textures) renderer.initTexture(t);
    renderer.shadowMap.needsUpdate = true;
    renderer.clear(true, true, true);
    world.render(renderer);
  } finally {
    for (const o of hidden) o.visible = false;
    for (const o of culled) o.frustumCulled = true;
    for (const o of casts) o.castShadow = false;
  }
  return {
    shown: hidden.length,
    textures: textures.size,
    programs: renderer.info.programs?.length ?? 0,
    geometries: renderer.info.memory.geometries,
    ms: +(performance.now() - t0).toFixed(1),
  };
}
