/**
 * src/stage/materials/GroundMaterial.ts — the road's ground: InkPaper plus DESIGN §1.3's dot
 * grid and the fade to `groundFar`. Owner `mat` (ERRATA 2026-12-04 04:38 (c)).
 *
 * WHAT IT IS. One InkPaper variant, the `GROUND` define of inkpaper.glsl.ts: the dot grid
 * darkens `lit` before the shade law runs (a dot is shaded as ground, terminator and cast
 * shadows included) and the fade mixes the finished colour toward `groundFar`. `road` built the
 * same two terms with an `onBeforeCompile` string patch on its own instance until this existed;
 * the grid block is that patch verbatim, so a ground-level frame does not move.
 *
 * WHAT CHANGED, AND WHY: THE FADE IS MEASURED ALONG THE GROUND. DESIGN §1.3's fade is
 * "120 → 250 m", and road's patch read it as EYE distance. From a walking camera the two are
 * the same number (K0's lens is 2.7 m up: 0.03 % apart at 120 m). From the aerial they are not:
 * K6 stands 152 m over the road, so every ground pixel in its frame is 152–170 m from the eye,
 * 15–30 % of the way to `groundFar`, and M6 at 250 m is past the fade's END — its whole ground,
 * with every shadow, tape edge and dot on it, drew as flat `groundFar`. A cast shadow that is
 * mixed toward a pale lavender is no longer ink: it lands in the 45–78 L* band that ERRATA
 * 21:24 keeps for the dots' own edges, which is the "violet paint smear" of the road art pass
 * (ERRATA 01:18 (a)). The fade exists to lose the ground's far EDGE in the dome, so it is the
 * distance from the point under the lens that it should read, and now does.
 *
 * THE FAR-PLANE GUARD. ERRATA 01:18 (b): a key's far plane clips the ground (K1 160, K3 240),
 * and a fade that ends past the plane leaves a hard edge. `groundFade(far)` already ends the
 * fade at 94 % of the far plane; that held by itself while the fade was eye distance. Along the
 * ground it holds for any camera under `sqrt(far² − end²)` metres up (89 m at far 260, 456 m at
 * far 520), which covers every key but is not a law, so the shader also completes the fade over
 * 80 → 94 % of the far plane in eye distance. At every key on the ladder that second term reads
 * 0 inside the frame (K6: eye 152–170 m against 416; M6: 250–290 against 496).
 */
import * as THREE from 'three';
import type { ColorRepresentation } from 'three';
import { BITE, GRAIN, createInkPaperVariant } from './InkPaperMaterial';

/** DESIGN §1.3: the ground's lit colour; bite is BITE.ground. */
export const GROUND_LIT = '#BDB5AE';
/** DESIGN §1.3: the dot grid, 1.6 m pitch, r 0.05 m, `#9A92A3`, shaded as ground. */
export const GROUND_GRID = { pitch: 1.6, r: 0.05, tint: '#9A92A3' } as const;
/** DESIGN §1.3 / §1.8 `groundFar`: what the ground reaches and what the dome paints below 0°. */
export const GROUND_FAR = '#CBC5D2';
/** DESIGN §1.3's fade, 120 → 250 m, along the ground from the point under the lens. */
export const GROUND_FADE = { start: 120, end: 250 } as const;
/** The far-plane guard, as fractions of the far plane in eye distance. */
export const GROUND_CLIP = { start: 0.8, end: 0.94 } as const;

/**
 * ERRATA 2026-12-04 01:18 (b): the fade ends at 94 % of the far plane when that is nearer than
 * 250 m, and starts at 45 % of it when that is nearer than 120 m. (road's rule, moved here with
 * the material; RoadWorld re-exports it.)
 */
export function groundFade(far: number): { start: number; end: number } {
  const end = Math.min(GROUND_FADE.end, GROUND_CLIP.end * far);
  const start = Math.min(GROUND_FADE.start, 0.45 * far, end - 1);
  return { start, end };
}

export interface GroundParams {
  lit?: ColorRepresentation;
  far?: ColorRepresentation;
  grid?: { pitch: number; r: number; tint: ColorRepresentation };
}

export type GroundMaterial = THREE.ShaderMaterial & {
  /** Re-fit the fade to the camera's far plane. Call it whenever `camera.far` changes. */
  setFar(far: number): void;
};

export function createGroundMaterial(p: GroundParams = {}): GroundMaterial {
  const grid = p.grid ?? GROUND_GRID;
  const u = {
    uGridTint: { value: new THREE.Color(grid.tint) },
    uGridPitch: { value: grid.pitch },
    uGridR: { value: grid.r },
    uGroundFar: { value: new THREE.Color(p.far ?? GROUND_FAR) },
    uGroundFade: { value: new THREE.Vector2(GROUND_FADE.start, GROUND_FADE.end) },
    // Off until the first setFar(): no far plane is known yet.
    uGroundClip: { value: new THREE.Vector2(1e8, 1e9) },
  };
  const m = createInkPaperVariant(
    { lit: p.lit ?? GROUND_LIT, bite: BITE.ground, grain: GRAIN.paper },
    { defines: { GROUND: '' }, uniforms: u },
  );
  m.name = 'InkPaper.ground';
  return Object.assign(m, {
    setFar(far: number) {
      const f = groundFade(far);
      u.uGroundFade.value.set(f.start, f.end);
      u.uGroundClip.value.set(GROUND_CLIP.start * far, GROUND_CLIP.end * far);
    },
  });
}
