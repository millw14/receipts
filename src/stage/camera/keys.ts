/**
 * src/stage/camera/keys.ts — the sixteen camera keys. Owner `core`.
 *
 * DESIGN §3.1 (lens model, positions, lookAts, holes, verified anchors) and §3.4 (far planes,
 * shadow AABBs, shadow texel sizes). Every number here is DESIGN v1.1's. `cam`'s
 * `tools/solve.mjs` re-verifies the anchor fractions before the 12-04 12:00 framing lock and
 * may nudge `look` only — never `f`, and never `pos.y` below 1.35.
 *
 * THE EYE-LINE RULE (DESIGN §3.0). Every key that frames a human keeps `pos.y >= 1.35 m`. K1
 * is the one key the rule moved: its derived position had `pos.y 1.23` / `look.y 1.11` at
 * d = 5.25, so holding its −1.31° pitch at `pos.y 1.40` gives `look.y 1.28`. K1 is therefore
 * exactly (−11.82, 1.40, 12.90) → (−8.07, 1.28, 9.23). `ladder.test.ts` asserts the floor.
 *
 * `camera.filmGauge = 35`; `setFocalLength(f)` fixes the HORIZONTAL fov on a landscape
 * viewport and the VERTICAL fov in portrait, which is why the mobile keys carry their own f.
 */
import type { CameraKey, HoleName, KeyId, Keys, Vec3 } from '../types';

export const FILM_GAUGE = 35;

/** DESIGN §3.1: near = max(0.05, 0.02 × distance-to-lookAt), on every key. */
export function nearFor(distance: number): number {
  return Math.max(0.05, 0.02 * distance);
}

export function distanceOf(k: CameraKey): number {
  const dx = k.pos[0] - k.look[0];
  const dy = k.pos[1] - k.look[1];
  const dz = k.pos[2] - k.look[2];
  return Math.hypot(dx, dy, dz);
}

export const KEYS: Keys = {
  // ---- Desktop: DESIGN §3.1's "Desktop keys" table, §3.4's far and AABB columns ----
  K0: { id: 'K0', pos: [10.00, 2.70, 102.00], look: [0.01, 10.66, -0.50], f: 75, hole: 'hero',  far: 420, shadowBox: [[-14, 0, -20], [22, 14, 104]] },
  K1: { id: 'K1', pos: [-11.82, 1.40, 12.90], look: [-8.07, 1.28, 9.23],  f: 55, hole: 'textR', far: 160, shadowBox: [[-14, 0, -2],  [6, 10, 15]] },
  K2: { id: 'K2', pos: [-16.06, 9.19, 74.18], look: [-4.42, 4.66, 24.08], f: 38, hole: 'textL', far: 300, shadowBox: [[-11, 0, 14],  [13, 16.5, 44]] },
  K3: { id: 'K3', pos: [10.06, 1.42, 43.25],  look: [2.46, 4.58, 26.45],  f: 42, hole: 'textR', far: 240, shadowBox: [[-7, 0, 21],   [11, 10, 45]] },
  K4: { id: 'K4', pos: [-175.00, 9.40, 55.00], look: [0.07, 9.60, 43.47], f: 85, hole: 'textL', far: 420, shadowBox: [[-6, 0, 30],   [8, 16, 86]] },
  K5: { id: 'K5', pos: [11.26, 1.40, 41.97],  look: [4.82, 2.56, 30.16],  f: 55, hole: 'textL', far: 260, shadowBox: [[-9, 0, -20],  [13, 14, 44]] },
  K6: { id: 'K6', pos: [0, 152, 33], look: [7.18, -0.98, 41.19], f: 35, up: [1, 0, 0], hole: 'nav', far: 520, shadowBox: [[-60, 0, -30], [70, 14, 110]] },
  K7: { id: 'K7', pos: [6.40, 7.20, 112.00],  look: [0.00, 6.10, 92.00],  f: 70, hole: 'textL', far: 260, shadowBox: [[-4, 0, 86],   [6, 16, 98]] },

  // ---- Mobile: DESIGN §3.1's "Mobile keys" table (390 × 844) ----
  // DESIGN tabulates no `far` or shadow AABB for the mobile keys, because each M-key frames
  // the SAME subject and the same shadow casters as its desktop twin from a portrait station
  // point. Each therefore inherits its twin's box and far plane. The one exception is M6:
  // K6's 520 m far leaves 366 m of depth beyond its 153.4 m lookAt distance, and M6 stands at
  // 253.0 m, so 253 + 366 = 619 -> 620.
  M0: { id: 'M0', pos: [0, 3.7, 66],          look: [0, 11.80, -0.19],    f: 40, hole: 'mobileHero', far: 420, shadowBox: [[-14, 0, -20], [22, 14, 104]] },
  M1: { id: 'M1', pos: [-10.42, 1.38, 11.52], look: [-8.52, 0.58, 8.99],  f: 30, hole: 'mobile',     far: 160, shadowBox: [[-14, 0, -2],  [6, 10, 15]] },
  M2: { id: 'M2', pos: [-4, 9, 56],           look: [-0.17, -3.54, 27.29], f: 24, hole: 'mobile',    far: 300, shadowBox: [[-11, 0, 14],  [13, 16.5, 44]] },
  M3: { id: 'M3', pos: [10.52, 2.52, 36.42],  look: [-1.07, -0.60, 27.90], f: 22, hole: 'mobile',    far: 240, shadowBox: [[-7, 0, 21],   [11, 10, 45]] },
  M4: { id: 'M4', pos: [-10, 9.5, 30.5],      look: [1.19, -1.79, 70.2],  f: 24, hole: 'mobile',     far: 420, shadowBox: [[-6, 0, 30],   [8, 16, 86]] },
  M5: { id: 'M5', pos: [6.42, 1.54, 35.12],   look: [5.11, 1.03, 30.14],  f: 30, hole: 'mobile',     far: 260, shadowBox: [[-9, 0, -20],  [13, 14, 44]] },
  M6: { id: 'M6', pos: [0, 250, 33], look: [0, 2.37, 84.90], f: 30, up: [0, 0, -1], hole: 'mobile',  far: 620, shadowBox: [[-60, 0, -30], [70, 14, 110]] },
  M7: { id: 'M7', pos: [4.80, 6.60, 108.00],  look: [0.00, 6.00, 92.00],  f: 34, hole: 'mobile',     far: 260, shadowBox: [[-4, 0, 86],   [6, 16, 98]] },
};

export const KEY_IDS: readonly KeyId[] = Object.keys(KEYS) as KeyId[];
export const DESKTOP_KEY_IDS = ['K0', 'K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7'] as const;
export const MOBILE_KEY_IDS = ['M0', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7'] as const;

/** The default `up` when a key does not state one. K6 carries (1,0,0) and M6 (0,0,−1). */
export const UP_DEFAULT: Vec3 = [0, 1, 0];
export function upOf(k: CameraKey): Vec3 {
  return k.up ?? UP_DEFAULT;
}

/**
 * The keys that frame a human, and therefore carry the §3.0 eye-line floor.
 * K2 is included: it is not a human HOLD, but the Auditor is in frame as a >= 58 px scale
 * figure, so the floor applies.
 */
export const HUMAN_KEYS: readonly KeyId[] = ['K0', 'K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'M0', 'M1', 'M2', 'M3', 'M4', 'M5'];

/** DESIGN §3.0's floor, in metres. */
export const EYE_LINE_MIN_Y = 1.35;

/** DESIGN §3.1's lens table, for the dev panel and for `cam`'s solve check. hFOV = 2·atan(17.5/f). */
export function hFovDeg(f: number): number {
  return (2 * Math.atan(FILM_GAUGE / 2 / f) * 180) / Math.PI;
}

/** DESIGN §3.4's measured shadow texel sizes at 2048², in centimetres. */
export const TEXEL_2048_CM: Record<string, number> = {
  K0: 6.1, K1: 0.9, K2: 1.5, K3: 1.2, K4: 2.7, K5: 3.0, K6: 6.8, K7: 0.8,
};

/** The AABB's largest world extent, in metres. */
export function boxExtent(k: CameraKey): number {
  const [lo, hi] = k.shadowBox;
  return Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
}

/**
 * Shadow texel size in centimetres at `res`, which is the AABB's largest extent over the map
 * resolution. The light-space ortho box is this box's bounds in light space snapped to whole
 * texels (DESIGN §3.4), which is what stops the shadow edge crawling as the box lerps.
 */
export function texelCm(k: CameraKey, res = 2048): number {
  return (boxExtent(k) / res) * 100;
}

/**
 * DESIGN §3.1's hole table, in CELLS. A cell is `100vw / 120`, or `100vw / 150` above 1920 px
 * wide. `right`/`left` of 4 is DESIGN's "2 + 2": two cells of paper plus the two-cell tractor
 * strip that carries the feed holes (§4.0).
 *
 * `null` means the edge is NOT a cell count, and the note says what it is instead. `domA`'s
 * `PaperWindow` resolves them; this table is the one source of the numbers.
 */
export const HOLE_CELLS: Record<HoleName, { top: number | null; right: number; bottom: number | null; left: number; note?: string }> = {
  hero: { top: 26, right: 4, bottom: 2, left: 4 },
  nav: { top: 7, right: 4, bottom: 2, left: 4 },
  textL: { top: 7, right: 4, bottom: 2, left: 40 },
  textR: { top: 7, right: 40, bottom: 2, left: 4 },
  slot: { top: null, right: 4, bottom: null, left: 4, note: 'both horizontal edges converge on 50 % of the height — the shut window of a feed cut and of the shutter blink' },
  full: { top: 0, right: 0, bottom: 0, left: 0 },
  mobile: { top: null, right: 1, bottom: null, left: 1, note: 'top = 48 (nav) + 16 = 64 px; bottom = the live MobileBand height read each frame; 1 cell is one MOBILE cell, 16u_m (§9.1), not the desktop hole cell' },
  mobileHero: { top: null, right: 1, bottom: 1, left: 1, note: 'top = 42 % of the viewport height' },
};
