/**
 * src/stage/camera/keys.ts — the sixteen camera keys. Owner `core`.
 *
 * DESIGN §3.1 (lens model, positions, lookAts, holes, verified anchors) and §3.4 (far planes,
 * shadow AABBs, shadow texel sizes). Every number here is DESIGN v1.1's, EXCEPT the `pos` and
 * `look` of K0 and K7, which DESIGN §3.1:704 opened to a bounded re-solve on 2026-12-03 and
 * which `cam` re-derived and wrote back (see each row's note). `cam`'s `tools/solve.mjs`
 * re-verifies the anchor fractions before the 12-04 12:00 framing lock and may nudge `look`
 * only — never `f`, and never `pos.y` below 1.35.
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
  // K0 RE-SOLVED 2026-12-03 under DESIGN §3.1:704's bounded exception (orchestrator ruling
  // 16:05). `f` 75 and `pos.y` 2.70 are unchanged; `pos` and `look` move. Against the HERO
  // hole at 1440×900 the printed key missed `base L/R` fy by 0.0339 — 1.69 × DESIGN's ±0.02 —
  // with every fx already inside 0.0125 (the ruling: "K0's fx are now CORRECT and the
  // remaining miss is in fy"). This station reads slot (.4992, .3177), apex (.5213, .1227),
  // baseL (.3385, .7908), baseR (.6594, .7928): worst |err| 0.01771822, inside ±0.02.
  // The distance lands at 103.14905040765038 m and the `1a` dive audits 3.5998125345484513
  // doublings/V and 27.79975973263639 deg/V, so `ladder.test.ts:260`'s 3.60 ± 0.01 /
  // 27.8 ± 0.1 stay green. CORRECTED at the Wave 1b-b merge: this comment said "held at
  // 103.1491" and "still audits 3.599943 / 27.799760". The row is not UNCHANGED and the
  // distance was not HELD — before the re-solve they were 103.29284437946319 m,
  // 3.601496338963919 dbl/V and 27.82843621352234 deg/V (measured by replaying d4680ef's own
  // K0/K7 rows through `auditLadder`). The move is 0.14379 m, 0.00168 dbl/V and 0.0287 deg/V:
  // well inside the test's tolerance, which is the true claim, and 3.599943 was never a value
  // this ladder produced. DESIGN §3.1:719-720 still prints the old pair and its 51.4296°
  // quaternion figure; both are filed for the orchestrator.
  K0: { id: 'K0', pos: [10.10, 2.70, 103.26], look: [0.18, 10.29, 0.87], f: 75, hole: 'hero',  far: 420, shadowBox: [[-14, 0, -20], [22, 14, 104]] },
  K1: { id: 'K1', pos: [-11.82, 1.40, 12.90], look: [-8.07, 1.28, 9.23],  f: 55, hole: 'textR', far: 160, shadowBox: [[-14, 0, -2],  [6, 10, 15]] },
  K2: { id: 'K2', pos: [-16.06, 9.19, 74.18], look: [-4.42, 4.66, 24.08], f: 38, hole: 'textL', far: 300, shadowBox: [[-11, 0, 14],  [13, 16.5, 44]] },
  K3: { id: 'K3', pos: [10.06, 1.42, 43.25],  look: [2.46, 4.58, 26.45],  f: 42, hole: 'textR', far: 240, shadowBox: [[-7, 0, 21],   [11, 10, 45]] },
  K4: { id: 'K4', pos: [-175.00, 9.40, 55.00], look: [0.07, 9.60, 43.47], f: 85, hole: 'textL', far: 420, shadowBox: [[-6, 0, 30],   [8, 16, 86]] },
  K5: { id: 'K5', pos: [11.26, 1.40, 41.97],  look: [4.82, 2.56, 30.16],  f: 55, hole: 'textL', far: 260, shadowBox: [[-9, 0, -20],  [13, 14, 44]] },
  K6: { id: 'K6', pos: [0, 152, 33], look: [7.18, -0.98, 41.19], f: 35, up: [1, 0, 0], hole: 'nav', far: 520, shadowBox: [[-60, 0, -30], [70, 14, 110]] },
  // K7 RE-SOLVED 2026-12-03 under the same exception. `f` 70, up (0,1,0), roll 0, hole textL,
  // `pos.y` kept at the authored 7.20 (>= the 1.35 floor). The throw goes 21.0278 -> 60.6802 m,
  // which is what the amended row's 0.89-of-the-hole span costs at f 70, and `look` LEAVES THE
  // SPIKE'S AXIS: a vertical world line projects to a vertical image line through the principal
  // point, so a lookAt on the axis pins the band at hole fx 240/912 = .2632 — the frame-centred
  // branch the ruling refused. The lookAt therefore sits 4.55 m to the side at the spike's own
  // depth (z 92), and the band's midpoint lands at fx .500047.
  //
  // THE fy QUARTET IS STILL NOT REACHABLE AND THIS KEY DOES NOT CLAIM IT IS. Measured minimax
  // over (axis depth, pitch, pos.y) at 1440×900: 0.0038448770 — the ruling's own figure — but
  // ONLY at pos.y −5.0304 m (5 m underground, pitch +78.85°, AXIS DEPTH 1.7724968476885683 m —
  // its throw, the distance to its lookAt, is 9.164610523900567 m; this comment and DESIGN
  // §3.1:726 both called the axis depth the throw, corrected at the Wave 1b-b merge. The two
  // are the adjacent side and the hypotenuse of one triangle at DESIGN's own printed pitch:
  // acos(1.7724968476885683 / 9.164610523900567) = 78.84833901703904°, against §3.1:726's
  // +78.848°, which is how the mislabel is checkable without re-running the minimax. The
  // 5.03 m-underground conclusion is untouched). For EVERY camera at
  // or above the ground plane the minimax is 0.0813 … 0.0891, flat in height, pitch and throw
  // (0.08128 at y 0, 0.08180 at y 1.35, 0.08400 here, 0.08906 at y 20) = 4.1 × DESIGN's ±0.02
  // and 2.8 × BUILD-PLAN's ±0.03. Achieved here: base .876105, slip0 .858136, slip24 .254149,
  // pinTop −.013839 — the SPAN is 0.8899 as authored; the quartet's internal spacing is not,
  // and no station fixes that. Filed back to the orchestrator.
  K7: { id: 'K7', pos: [-4.55, 7.20, 152.68], look: [-4.55, 7.06, 92.00], f: 70, hole: 'textL', far: 260, shadowBox: [[-4, 0, 86],   [6, 16, 98]] },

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

/**
 * DESIGN §3.1's **Aspect adaptation**, as a vertical aim offset in fractions of the hole:
 *
 *   taller than 16:10  `Δfy = −0.06 × (h/w − 0.625) / 0.175`   (subjects rise into the shorter hole)
 *   wider than 16:9    `Δfy = +0.04 × (0.5625 − h/w) / 0.0715`
 *   between the two    0 — "the keys hold as verified"
 *
 * MEASURED: this is identically 0 at three of §3.1's four graded artboards (1440 × 900 and
 * 1280 × 800 are h/w 0.625, the 16:10 edge; 1920 × 1080 is 0.5625, the 16:9 edge) and
 * +0.00015 at 1366 × 768 (h/w 0.562226), so it moves **no** number in this hand-off's anchor
 * matrix. It is here because §3.1 declares it and nothing implemented it, and because the
 * matrix shows the keys do NOT in fact hold across 16:10 → 16:9: every `fy` spread scales by
 * 1.0947 between 1440 × 900 and 1920 × 1080 while every `fx` is identical to 4 dp. Closing
 * THAT needs an offset INSIDE the band, which is a DESIGN change and is filed, not invented
 * here.
 */
export function aspectAimFy(aspect: number): number {
  const r = 1 / aspect;                     // h / w
  if (r > 0.625) return -0.06 * (r - 0.625) / 0.175;
  if (r < 0.5625) return 0.04 * (0.5625 - r) / 0.0715;
  return 0;
}

/**
 * HOW MANY HOLE CELLS FIT ACROSS THE VIEWPORT — 120, or 150 from 1920 px up.
 *
 * `tokens.css:155` declares exactly this as `@media (min-width: 1920px) { --r-hole-cell:
 * calc(100vw / 150) }`, and a media query's `min-width` is measured on the same viewport width
 * passed here, so this is not a proxy for the CSS: it is the CSS's own predicate. Fixed at the
 * Wave 1b-b merge, where `aspectTiltDeg` had `120` hardwired — which is wrong over the whole
 * band in which its "wider than 16:9" branch is non-zero. At 3440 × 1440 the `textL`/`textR`
 * hole (7 cells top, 2 bottom) is 0.8566666666666667 of frame height on the shipped cell and
 * 0.8208333333333333 on the hardwired one, a 4.18 % error in the tilt.
 *
 * WITHOUT A WIDTH it answers 120, because that is the branch below the breakpoint and a caller
 * that cannot see the viewport is, by construction, not on an ultrawide artboard it could have
 * measured. `camera/rig.ts` passes `window.innerWidth` when there is a window.
 *
 * ESCALATED, NOT DECIDED HERE: DESIGN contradicts itself about the boundary AT exactly 1920.
 * §3.1:674 ("at 1920 it is 16 px"), §9.1:1097's table (1920 → hole cell 16.00) and §9.1:2073
 * ("a hole cell (100vw/120) is the same at these widths", 1280–1920) all put 1920 on the /120
 * branch, while §9.1:1951 and §9.1:2912 rule the opposite in terms — "1920 itself takes the
 * /150 branch … at exactly 1920 the two branches give 16.0 px and 12.8 px" — which is what
 * `tokens.css` ships. This function follows the shipped CSS, because the hole on screen is
 * built from that variable; 1920 × 1080 is a GRADED artboard, so the two readings disagree
 * about every anchor fraction on it and the orchestrator has to rule.
 */
export function holeCellsPerWidth(viewportW?: number): number {
  return viewportW !== undefined && viewportW >= 1920 ? 150 : 120;
}

/**
 * `aspectAimFy` converted to the camera tilt that produces it, in degrees, for one key.
 *
 * `fy` counts DOWN from the hole's top, and pitching the camera up by δ moves content down the
 * image, so for a point near the axis `dfy = 0.5 · (h/holeH) · δ / k_v` and therefore
 * `δ = Δfy · 2 · k_v · holeH/h`, where `k_v = 0.5 · (35/aspect) / f` is the vertical half-tan
 * `setFocalLength` leaves after fixing the HORIZONTAL fov in landscape.
 *
 * `holeH/h` is aspect-only for a cell-proportional hole: `1 − (top + bottom) / (120 · h/w)`.
 * Holes whose edges are not cell counts (`slot`, `mobile`, `mobileHero`) return 0 — `slot` is
 * the shut window of a feed cut, and §3.1's mobile branch is "the same keys; hFOV follows
 * aspect", with no offset.
 */
export function aspectTiltDeg(k: CameraKey, aspect: number, viewportW?: number): number {
  const dfy = aspectAimFy(aspect);
  if (dfy === 0) return 0;
  const cells = HOLE_CELLS[k.hole];
  if (cells.top === null || cells.bottom === null) return 0;
  const r = 1 / aspect;
  const holeFrac = 1 - (cells.top + cells.bottom) / (holeCellsPerWidth(viewportW) * r);
  if (holeFrac <= 0) return 0;
  const kv = 0.5 * (FILM_GAUGE / aspect) / k.f;
  return ((dfy * 2 * kv * holeFrac) * 180) / Math.PI;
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
