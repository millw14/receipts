/**
 * src/app/(dev)/dev/_worlds/matlab.ts — `?world=matlab`, the MATERIALS LAB. Owner `mat`.
 *
 * BUILD-PLAN §5's `mat` row measures all six of its accepts on this one scene: "a lit cube,
 * sphere and tape strip with a cast shadow". Everything here exists to make one of those six
 * numbers readable, and nothing here is a stand-in for a kit — the kits are Wave 1b and land
 * in `?world=road`.
 *
 * WHAT IS IN THE FRAME, AND WHY EACH THING IS THERE
 *
 *   `printer.body`   A box, `bite` 0.94, yawed so that BOTH of its camera-facing vertical
 *                    faces sit at exactly 45° to the lens: one is sun-facing (`printer` lit
 *                    `#D8D3CC`, L* 84.8) and the other is turned from the sun (`printer` back
 *                    `#342A71`, L* 22.2). Accept (1)'s "printer back-face over sky horizon
 *                    ≥ 5.0:1" is read on the second, and the two faces in one frame are what
 *                    make DESIGN §1.8's lit / shade / back columns checkable at once. It is
 *                    also the lab's only shadow CASTER, which is what makes the stipple-band
 *                    metric below exact.
 *   `tape.strip`     A 2 cm sheet lying on the road, `bite` 0.60, crossing the cube's cast
 *                    shadow, so the tape is part lit and part shaded. Accept (1)'s two
 *                    tape-over-ground pairs and `patch('tapeFace').sigmaY` 3–5 are read here.
 *   `ground.road`    `bite` 0.90. The other half of both pairs.
 *   `sphere.ball`    `receiveShadow: false` and `grain: 0`, which is the whole point of it:
 *                    with no shadow mask and no grain its light/dark edge is DESIGN §1.7's
 *                    analytic `smoothstep(0.105, 0.125, ndl)` and nothing else, so accept
 *                    (3)'s "terminator transition ≤ 2 px" measures the law rather than the
 *                    shadow map's PCF kernel. Sized so that edge is 1.7 device px at
 *                    `--dpr 2` — see `SPHERE_TARGET_PX`.
 *   `caller.card`    A flat `skin` swatch at `bite` 0.26 and grain 1.0 carrying the
 *                    `caller.head` anchor, a 1.5 px inverted hull and a 65° / 1.2 px outline.
 *                    Accept (1)'s `patch('callerFigure').sigmaY` 6–8 is the FIGURE GRAIN, and
 *                    on a real figure core's patch straddles the silhouette edge on purpose
 *                    (`PATCH_SPECS`, "both the figure and what is behind it") — a patch half
 *                    on a ΔL* 22 edge reads σ ≈ 11 whatever the grain does. A flat swatch is
 *                    the only way to measure the number the accept names. See REQUESTS.
 *   `horizon.sky`    `createSkyDome()` on the background pass. The other half of the 5.0:1.
 *
 * THE SWATCH ANCHORS ARE SOLVED, NOT TYPED IN. Where a cast shadow falls is a function of the
 * sun angle and the cube's yaw, and hand-placing a rect "in the shadow" is how an acceptance
 * ends up measuring half a boundary. `solveSwatches()` below computes the cube's shadow as the
 * convex hull of its eight corners projected along the sun onto y = 0 — exact, because the
 * cube is convex and the ground is a plane — and then searches a 25 cm grid for the point
 * whose WHOLE readback rect, unprojected corner by corner back onto the surface, is on one
 * surface in one lighting state, as far from both the shadow boundary and the frame edge as
 * the scene allows. The same solver places `printer.slot` on the back face so that core's
 * `printerFace` patch, which sits 1.2 × its own side BELOW the anchor, lands on that face.
 *
 * WHAT `__matlab` MEASURES. The six accepts, with their own readbacks rather than a visual
 * check: `pairs()` (the contrast table), `census()` (accept 2), `terminator()` (3),
 * `programs()` (3), `stippleBand()` and `dollyDiff()` (4), `lineWidth()` (5), `fonts()` (6).
 * It is installed with no query flag, for the reason `core` installs `__rcptGlyphs` with
 * none: the whole `(dev)` group 404s unless `NEXT_PUBLIC_DEV_PAGES=1`.
 *
 * COVERAGE IS MEASURED IN sRGB BYTES, NOT IN L*. The outlines are opaque with butt caps and
 * no alpha-to-coverage, so a partly covered pixel is an MSAA resolve — an average of
 * already-encoded samples. A 1.1 px line's ink mass is therefore linear in the sRGB BYTE
 * value and not in L* or in linear light, which is why `lineWidth()` integrates bytes while
 * `pairs()` and `census()` work in L*.
 */
import * as THREE from 'three';
import type { BuildCtx, Mats, Tier, World } from '@/stage/types';
import { TIER_SHADOW_RES } from '@/stage/quality';
import {
  BITE,
  GRAIN,
  createMats,
  inkPaperShaderStats,
  inkUniforms,
  setInstanceInk,
  setStippleEnabled,
  shadeOf,
  sunDirFrom,
  syncSun,
} from '@/stage/materials/InkPaperMaterial';
import {
  OUTLINE_HEX,
  THRESHOLD_FIGURE_DEG,
  THRESHOLD_PROP_DEG,
  WIDTH,
  edgeLinesFor,
  outlineSegments,
  setLineResolution,
} from '@/stage/materials/EdgeLines';
import {
  STIPPLE_BAND_M, TAPE_GLOW_HEX, TERMINATOR_WIDTH, WORLD_INK_LINEAR,
} from '@/stage/materials/inkpaper.glsl';
import { SILHOUETTE_WIDTH_PX, silhouetteFor } from '@/stage/materials/Silhouette';
import { SKY, createSkyDome } from '@/stage/materials/SkyDome';
import {
  CANVAS_FONT_TUPLES,
  type CanvasFontVerdict,
  canvasFont,
  canvasFontsReady,
  canvasFontsVerified,
  ensureCanvasFonts,
} from '@/stage/textures/canvasText';
import { createWorleyTexture } from '@/stage/textures/worley';
import { INK_LSTAR, PAPER_LSTAR, lStar, luminance, srgbToLinear } from '@/stage/debug';
import type { WorldOpts } from './test';

// ---------------------------------------------------------------------------
// The lab's own numbers. Every one is either DESIGN's or derived right here.
// ---------------------------------------------------------------------------

/**
 * DESIGN §1.6's table, the row "B2 hold in", T 17.7: az −69.4°, elevation 21.7°. A mid-drift
 * row and not the loader's 10° is deliberate — at 10° the cube's shadow is 5.7 × its height
 * and runs off the frame, and the lab needs the whole shadow, both of its edges and the
 * ground on either side inside one 1440 × 900 hole.
 */
export const SUN_AZ_DEG = -69.4;
export const SUN_ELEV_DEG = 21.7;

/** The lens. 35 mm gauge, so `setFocalLength` holds the HORIZONTAL field across artboards. */
export const FOCAL_MM = 55;
export const FILM_GAUGE_MM = 35;

/** Where the lens is aimed, and from how far. */
export const LOOK_AT = new THREE.Vector3(0, 2.5, 0);
export const CAM_DIST = 46;
export const CAM_Y = 10;

/**
 * THE LENS SITS 120° OFF THE SHADOW, AND THAT ANGLE IS SOLVED, NOT PICKED.
 *
 * Write ψ for the angle between the lens axis and `away` — the sun's horizontal
 * away-direction, which is the direction every shadow in the scene travels. Two things
 * depend on ψ, and they pull opposite ways:
 *
 *  - **The lit face.** The cube is yawed so its two camera-facing faces sit 45° either side
 *    of the lens axis. Their `N·L` is `cos(ψ ∓ 45°) · cos(elev)`, and the lit one has to
 *    clear §1.7's terminator at 0.125: `cos(ψ − 45°) × 0.9293 > 0.125` ⟹ **ψ < 127.3°**.
 *  - **The shadow's screen area.** `away · lensAxis = cos ψ`, so a shadow carries `|cos ψ|`
 *    of its length toward the lens and `sin ψ` of it across the frame. At ψ = 90° — the sun
 *    exactly side-on, which is what the first version of this lab used — it carries NONE:
 *    the shadow runs across the frame at constant depth, and its screen thickness is then
 *    just the caster's own screen width, because for a box yawed 45° to the lens the
 *    footprint's extent across the frame and its extent in depth are the same number. That
 *    lab put 7.5 % ink in the frame where accept (2) wants 35–60, and moving the cube could
 *    not fix it: the shadow's thickness and the cube's width are one quantity.
 *
 * 120° is inside the bound with 7° to spare and sends half of each shadow's length toward
 * the lens, into the near field where a ground plane spends most of its pixels. It costs
 * 0.866 of that length sideways, which is why the cube is set left of centre below.
 */
export const LENS_PSI_DEG = 120;

/**
 * THE LAB IS AT DESIGN'S OWN SCALE, AND IT HAS TO BE.
 *
 * The first version of this file built a 2.4 m tape on a 3.2 m cube at 16 m, and core's
 * `tapeFace` patch would not fit on the strip. The arithmetic is worth writing down, because
 * it is the reason every number below is ten times bigger:
 *
 *   core's `tapeFace` is `0.08 × min(w, h)` = 72 CSS px square, centred on `tape.mid`. On a
 *   plane seen at a grazing angle, 36 px of screen-VERTICAL is a long way in world depth: at
 *   1440 × 900 and 55 mm, 36 px is 0.90° of ray, and 0.90° at a 12° depression swings the
 *   ground intersection from 14.9 m to 17.5 m — 2.5 m of depth. Depth along the lens axis
 *   also carries 0.35 of itself sideways at this azimuth, so the rect's own footprint is
 *   ±1.2 m across, and with the ±0.7 m of screen-horizontal that is 3.9 m of WIDTH. A 2.4 m
 *   strip cannot hold it at any position, and the solver below correctly refused to place the
 *   anchor rather than straddling the edge.
 *
 * DESIGN §1.3's tape is **8.6 m** across — the printer's slot is 8.6 × 0.4 — and its printer
 * is 13.85 m tall with a 31 m shadow at this sun (§1.6's T 17.7 row). At that scale the patch
 * is a sixth of the sheet's width instead of twice it. So the cube is the printer's massing
 * (11 × 9 × 14), the sheet is 8.6 m across, and the lens stands back 46 m.
 *
 * WHY 46 m, AND WHY 11 m OF CUBE. Accept (2) wants `midPct ≤ 25`, and the only mid-band
 * surface in DESIGN §1.8's palette is `ground` lit at L* 74.1 — everything else is ink
 * (< 45) or paper (> 78). So the lit road has to be held to about a sixth of the frame, and
 * the rest of it has to be cube, cast shadow, tape and sky. At 46 m a cube yawed 45° to the
 * lens is 0.7071 × 22 = 15.6 m across the frame — 765 of 1440 px — and 11 m tall (10.1 above the road, CUBE_SINK_M) puts its top
 * edge 72 px below the frame's top (32 before the sink), which is where accept (1)'s back-face-over-sky ratio is
 * read. Its two camera-facing faces then hold about 16 % of the frame each: one paper, one
 * ink, and the census starts from there.
 *
 * EVERYTHING IS PLACED IN THE LENS'S OWN FRAME, not in world x/z. `lat` is metres across the
 * frame (positive to the right), `depth` is metres along the lens axis horizontally, and
 * `atLat()` below turns the pair into a world point. Every number in this file was derived in
 * that frame — the first version of this lab typed world coordinates and spent four probe
 * runs discovering that the card and the sphere were off the side of the frame.
 */
export const CUBE = { w: 11, h: 11, d: 11 } as const;
/** Left of centre: the shadow sweeps right, and it needs the width to do it in. */
export const CUBE_AT = { lat: -2, depth: 38 } as const;

/**
 * How far the cube stands IN the road, in metres: its base is CUBE_SINK_M below y 0 and its top
 * at CUBE.h − CUBE_SINK_M. ERRATA 2026-12-03 18:24: accept (5)'s bench cube "moves so its top
 * edge stays in frame at 1920 × 1080".
 *
 * WHY DOWN, AND WHY NOT BACK. `setFocalLength` fixes the HORIZONTAL field, so 16:9 keeps
 * tan(half-height) × 0.9 of 16:10's: 10.13° against 11.25°. The lens is pitched 9.26° down
 * (y 10 looking at y 2.5 from 46.0 m), so ANY point at the camera's own height sits 9.26°
 * above centre, and a top edge 1 m above it at 30 m sits at 9.26 + 1.90 = 11.16° — out of a
 * 16:9 frame however far back the cube goes, because moving it back only shrinks the 1.90°
 * toward 0 and never below the 9.26°. Bringing the top to 10.1 m (0.1 m above the lens, so the
 * top face stays unseen and the silhouette stays the lit face's own top edge, which is the
 * edge `lineWidth()` reads) puts it at 9.26 + atan(0.1 / 30.2) = 9.45°: about 36 CSS px inside
 * the 1920 × 1080 frame and 72 inside 1440 × 900, against 32 before.
 */
export const CUBE_SINK_M = 0.9;

/**
 * The sphere. Its radius is SET by accept (3), not chosen.
 *
 * DERIVATION. The terminator is `smoothstep(0.105, 0.125, ndl)`, a band of Δ(N·L) = 0.020. On
 * a sphere N·L = cos θ, so the band spans Δθ = 0.020 / sin θ_t = 0.020 / 0.9934 = 0.02013 rad
 * and its width across the surface is R · 0.02013 — in device pixels, `0.02013 × R_px`. A 2 px
 * band is therefore R_px = 99 device px, and nothing about the lens or the distance changes
 * that: the gate is a bound on the sphere's ON-SCREEN radius. 85 device px leaves a fifth of
 * the budget spare, so the radius is solved for 85 device px at the reference artboard below.
 *
 * `REF_DPR` is 1.8 and not 2 on purpose: `resolveDpr` caps the drawing buffer at
 * `MAX_PIXELS` 4.2e6, and sqrt(4.2e6 / (1440 × 900)) = 1.8. A `--dpr 2` run still renders
 * 2592 × 1620, which is core's rule and is the frame the outlines and this band live in.
 */
export const SPHERE_TARGET_PX = 85;
export const REF_DPR = 1.8;
/** Near field, left of the tape, and 6.3 m short of the cube's shadow strip. */
export const SPHERE_AT = { lat: -6, depth: 32 } as const;

/**
 * The tape sheet. DESIGN §1.3's slot is 8.6 × 0.4, so the sheet it feeds is 8.6 m across.
 *
 * It runs ALONG the lens axis, not along the shadow. The shadow travels 60° off the lens axis
 * (ψ = 120° above), so a strip laid down the axis crosses the shadow's side boundary twice:
 * `across = 0.5·lat + 0.866·depth` has to be inside the cube's own ±7.78 m band, which for
 * `lat = 3` is `depth ∈ [34, 52]`. That is a shaded run of 18 m with lit tape on both sides
 * of it, and the near end of the lit run is at the bottom of the frame where the ground plane
 * spends most of its pixels — which is where accept (2)'s paper has to come from.
 */
export const TAPE = { w: 8.6, t: 0.04, len: 64, lat: 11, depth: 44 } as const;

/**
 * The figure swatch. Big enough that core's 90 px `callerFigure` rect is inside it: 6 m at
 * 60 m is 226 px, so the rect has 68 px of margin either side of the card's centre.
 *
 * RIGHT of the cube, not left. The card's first home was up-sun at `lat −14`, which is lit —
 * and behind the cube, which is 800 px wide at this depth. The swatch read L* 84.8, exactly
 * `printer.lit`, because core's `callerFigure` rect was sampling the cube's own lit face
 * through where the card should have been. Out here `across = 0.5·12 + 0.866·50 = 49.3` is
 * 4.4 m clear of the far side of the shadow strip, so the card is lit at any height, and
 * nothing in the lab is in front of it.
 */
export const CARD = { w: 6, h: 5 } as const;
export const CARD_AT = { lat: 12, depth: 50, y: 6 } as const;

/**
 * THE ROAD IS 150 m, NOT 6 km, AND THAT IS THE CENSUS TALKING.
 *
 * The dome below the geometric horizon is a flat fill — `sky.hor` until the 1b-b-r art pass,
 * `SKY.groundFar` #CBC5D2 (L* 80.3, still the paper class) since — so the band between the
 * road's far edge and the true horizon reads as one quiet strip under a single horizon line.
 * A road that reaches the horizon instead fills that band with lit
 * asphalt: the far ground from 100 m out to infinity is 300 px of the frame at this eye
 * height, all of it the palette's ONLY mid-band value (L* 74.1), and accept (2) caps mid at
 * 25 %. The angular height of that band is `atan(eye / d_far)`, so no pitch, focal length or
 * camera height shrinks it — only ending the road does.
 *
 * 150 m square, centred 30 m down the lens axis, so it runs from 45 m BEHIND the lens (the
 * near field is ground, not void) out to 105 m, and ±75 m across where the frame is ±33 m.
 */
export const GROUND = { span: 150, depth: 30 } as const;

/** DESIGN §1.8's palette, the rows this lab draws. Lit values; the law makes the rest. */
export const LAB_COLOURS = {
  ground: '#BDB5AE',
  tape: '#F3F0E8',
  printer: '#D8D3CC',
  skin: '#EDE5DA',
} as const;

/** DESIGN §1.8's tabulated L*, for `pairs()` to print beside what it actually read. */
/** The `sky.hor` swatch's height in CSS px: a strip standing on the horizon (see `skySwatch`). */
const SKY_STRIP_PX = 6;

const EXPECT_L: Record<string, number> = {
  'ground.lit': 74.1,
  'ground.shade': 28.9,
  'tape.lit': 94.8,
  'tape.shade': 41.3,
  'printer.lit': 84.8,
  'printer.back': 22.2,
  'skin.lit': 91.3,
  'sky.hor': 93.5,
};

/** The reference artboard every solved anchor is checked against (BUILD-PLAN §5's `mat` row). */
const REF_W = 1440;
const REF_H = 900;
/** …and the TIGHTER vertical field of the 1920 × 1080 artboard, so one solve serves both. */
const REF_ASPECT_WIDE = 16 / 9;

/**
 * The side of every swatch `pairs()` reads, in reference CSS px. 48 and not core's 90: a
 * readback rect on a plane seen at 10° of depression has a FOOTPRINT, and 48 px of
 * screen-vertical is 3 m of road at 50 m where 90 px is 6.5 m. The shadow strip the shaded
 * swatches sit in is 15.6 m wide, with an 8.6 m sheet of tape down the middle of it, so a
 * 90 px rect of bare shaded road does not exist in this frame and a 48 px one has metres to
 * spare. Core's own patches are untouched: `tapeFace` is solved at its own 72 px below.
 */
const SWATCH_PX = 48;
/** Keep a solved anchor's whole rect this far inside the frame. */
const EDGE_MARGIN_PX = 14;
/**
 * …and this far, in metres, BEYOND the rect's own corners from the nearest cast-shadow
 * boundary. Three values, tried in order: a lab that cannot give the first one still has to
 * place the anchor, and `layout().solved[k].wanted` says which of the three it got.
 *
 * THE FLOOR IS 1.15 m AND IT IS A PHYSICAL NUMBER, not a taste. DESIGN §1.7's stipple is
 * visible within 1.0 m of the shadow edge, which accept (4) measures; a swatch whose nearest
 * corner is inside that is reading the stipple and not the surface, and its σ would be the
 * stipple's. 1.15 leaves 15 cm, against a shadow-map texel of 0.8 cm. The shadow band here is
 * only as wide as the cube's own footprint — 15.6 m — with an 8.6 m sheet of tape lying in it
 * and the cube standing on part of it, so the bare-road swatch cannot always have 2.5 m; what
 * it must never have is less than 1.15, and `wanted` is reported so nobody has to guess.
 */
const SHADOW_MARGINS_M = [2.5, 1.6, 1.15] as const;

/** How far the two depth passes see. The road ends at 105 m; the dome is at r 1900. */
const MAIN_FAR = 400;

// ---------------------------------------------------------------------------
// small exact geometry: the cube's cast shadow as a convex polygon on y = 0
// ---------------------------------------------------------------------------

type P2 = [number, number];

/** Andrew's monotone chain. Returns the hull counter-clockwise in (x, z). */
function convexHull(pts: P2[]): P2[] {
  const ps = [...pts].sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]));
  const cross = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: P2[] = [];
  for (const p of ps) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: P2[] = [];
  for (let i = ps.length - 1; i >= 0; i -= 1) {
    const p = ps[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/**
 * Signed distance from (x, z) to a convex polygon: POSITIVE inside, negative outside, in
 * metres. Inside it is exactly the distance to the nearest edge. Outside it is the largest
 * outward edge distance, which equals the true distance whenever the nearest feature is an
 * edge and UNDERSTATES it near a vertex — understating is the safe direction for a test that
 * asks for "at least this far outside".
 */
function hullSignedDist(poly: P2[], x: number, z: number): number {
  let worst = -Infinity;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const len = Math.hypot(ex, ez) || 1;
    // CCW hull: the inward normal is (-ez, ex) / len.
    const d = ((x - a[0]) * -ez + (z - a[1]) * ex) / len;
    worst = Math.max(worst, -d);
  }
  return -worst;
}

/** Where a world point's shadow lands on the plane y = `planeY`, cast along `sun`. */
function dropToPlane(p: THREE.Vector3, sun: THREE.Vector3, planeY: number, out: THREE.Vector3): THREE.Vector3 {
  const t = (p.y - planeY) / sun.y;
  return out.set(p.x - sun.x * t, planeY, p.z - sun.z * t);
}

// ---------------------------------------------------------------------------
// the world
// ---------------------------------------------------------------------------

interface Swatch {
  name: string;
  lin: [number, number, number];
  L: number;
  sigma: number;
  rect: { x: number; y: number; w: number; h: number };
  expectL: number | null;
  dExpect: number | null;
}

interface Pair {
  name: string;
  lighter: string;
  darker: string;
  ratio: number;
  dL: number;
  minRatio: number;
  minDL: number;
  pass: boolean;
}

interface LabWindow {
  __dolly?: number;
  __matlab?: unknown;
}

const labWindow = (): LabWindow => window as unknown as Window & LabWindow;

export default async function createWorld(opts: WorldOpts): Promise<World> {
  const scene = new THREE.Scene();
  scene.name = 'matlab';
  const bgScene = new THREE.Scene();
  bgScene.name = 'matlab.bg';

  const mats: Mats = createMats();
  // DESIGN §9.3's tier table. The stipple accept is a High/Mid measurement by construction.
  setStippleEnabled(opts.tier === 'high' || opts.tier === 'mid');

  // --- sun ---------------------------------------------------------------
  const sun = sunDirFrom(SUN_AZ_DEG, SUN_ELEV_DEG);
  const light = new THREE.DirectionalLight(new THREE.Color(SKY.sun), 1.0);
  light.name = 'matlab.sun';
  light.target.name = 'matlab.sun.target';
  light.target.position.copy(LOOK_AT);
  light.position.copy(LOOK_AT).addScaledVector(sun, 60);
  light.castShadow = true;
  light.shadow.bias = -0.0004;          // DESIGN §1.6
  light.shadow.normalBias = 0.02;
  const shadowRes = TIER_SHADOW_RES[opts.tier];
  light.shadow.mapSize.set(shadowRes, shadowRes);
  scene.add(light);
  scene.add(light.target);
  // The one safe order: position the light, THEN hand its direction to the shader.
  syncSun(light);

  // --- camera ------------------------------------------------------------
  /**
   * `away` is the direction every shadow travels: the sun's horizontal direction, reversed.
   * The lens axis is that vector turned `LENS_PSI_DEG` about +Y — see the constant's own
   * derivation for why 120° and not 90°. The turn is taken in whichever sense puts `away` on
   * the RIGHT of the frame, so the whole file can say "the shadow sweeps right" and mean it.
   */
  const UP = new THREE.Vector3(0, 1, 0);
  const away = new THREE.Vector3(-sun.x, 0, -sun.z).normalize();
  const psi = THREE.MathUtils.degToRad(LENS_PSI_DEG);
  let camDir = away.clone().applyAxisAngle(UP, psi);
  if (new THREE.Vector3().crossVectors(camDir, UP).dot(away) < 0) {
    camDir = away.clone().applyAxisAngle(UP, -psi);
  }
  const camera = new THREE.PerspectiveCamera(50, REF_W / REF_H, 0.92, MAIN_FAR);
  camera.name = 'matlab.cam';
  camera.filmGauge = FILM_GAUGE_MM;
  camera.setFocalLength(FOCAL_MM);
  camera.position.copy(LOOK_AT).addScaledVector(camDir, -CAM_DIST).setY(CAM_Y);
  camera.lookAt(LOOK_AT);
  camera.updateMatrixWorld(true);

  // --- the lens's own frame ----------------------------------------------
  /**
   * `hSlope` is fixed by the 35 mm gauge; `vSlopeWide` is the TIGHTER of the two artboards'
   * vertical fields, so one placement serves 1440 × 900 and 1920 × 1080 both. `camRight` is
   * horizontal for any `lookAt` with up = +Y, which is what makes `lat` below a plain metre
   * count across the frame.
   */
  const hSlope = (0.5 * FILM_GAUGE_MM) / FOCAL_MM;
  const vSlopeWide = (0.5 * (FILM_GAUGE_MM / REF_ASPECT_WIDE)) / FOCAL_MM;
  const camRight = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  const camFwd = new THREE.Vector3();
  camera.matrixWorld.extractBasis(camRight, camUp, camFwd);
  camFwd.negate();                                       // three looks down its own −z
  const fwdH = new THREE.Vector3(camFwd.x, 0, camFwd.z).normalize();

  /** A world point `depth` m down the lens axis, `lat` m across the frame, at height `y`. */
  const atLat = (lat: number, depth: number, y: number): THREE.Vector3 =>
    camera.position.clone().addScaledVector(fwdH, depth).addScaledVector(camRight, lat).setY(y);
  /** …and the half-width of the frame at that depth, so a placement can be checked. */
  const halfWidthAt = (depth: number): number => hSlope * (depth * fwdH.dot(camFwd));
  /** The ground point that lands on NDC x `ndcX` at horizontal distance `depth`. */
  const groundAt = (depth: number, ndcX: number): THREE.Vector3 => {
    const d = depth * fwdH.dot(camFwd) - camera.position.y * camFwd.y;
    return atLat(ndcX * hSlope * d, depth, 0);
  };

  // --- the cube ("printer") ----------------------------------------------
  /**
   * Yaw. `atan2(−camDir.x, −camDir.z)` is the azimuth of the direction from the subject toward
   * the lens; adding 45° puts one vertical face 45° to the left of it and, 90° away, another
   * 45° to the right. With the sun side-on, one of those two is lit and the other is turned
   * from the sun by the same 45°, so `|N·L|` is 0.657 on both and neither is near the
   * terminator.
   */
  const lensYaw = Math.atan2(-camDir.x, -camDir.z);
  const cubeYaw = lensYaw + Math.PI / 4;
  const cube = new THREE.Mesh(
    new THREE.BoxGeometry(CUBE.w, CUBE.h, CUBE.d),
    mats.make({ lit: LAB_COLOURS.printer, bite: BITE.structure, grain: GRAIN.clean }),
  );
  cube.name = 'printer.body';
  cube.position.copy(atLat(CUBE_AT.lat, CUBE_AT.depth, CUBE.h / 2 - CUBE_SINK_M));
  cube.rotation.y = cubeYaw;
  cube.castShadow = true;
  cube.receiveShadow = true;
  cube.updateMatrixWorld(true);
  scene.add(cube);

  /**
   * Which of the two camera-facing faces is lit, and which is turned from the sun. MEASURED,
   * not asserted: the sense of the yaw above depends on the sense the lens was turned in, and
   * a hard-coded "local +Z is the back face" is wrong half the time. The two faces whose
   * normals face the lens are kept and sorted by `N·L`; §1.7's law puts the terminator at
   * 0.125, and `layout().anchors.ndl` prints both so a gate can see the margin.
   */
  const faceNormal = (localN: THREE.Vector3) =>
    localN.clone().applyQuaternion(cube.quaternion).normalize();
  const toLens = camFwd.clone().negate();
  const facing = [
    new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1),
    new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0),
  ].map((v) => faceNormal(v)).filter((n) => n.dot(toLens) > 0.3)
    .sort((a, b) => b.dot(sun) - a.dot(sun));
  const nLit = facing[0] ?? new THREE.Vector3(0, 0, 1);
  const nBack = facing[facing.length - 1] ?? new THREE.Vector3(1, 0, 0);
  const ndlBack = nBack.dot(sun);
  const ndlLit = nLit.dot(sun);
  /** The face's local axis, so the slot solver and the swatch anchors can name it. */
  const localOf = (n: THREE.Vector3): THREE.Vector3 =>
    n.clone().applyQuaternion(cube.quaternion.clone().invert()).round();

  // --- the ground --------------------------------------------------------
  /**
   * Yawed to the lens and pushed down the axis, so its far edge is a line ACROSS the frame
   * rather than a corner in it. See `GROUND` for why it ends at all.
   */
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(GROUND.span, GROUND.span),
    mats.make({ lit: LAB_COLOURS.ground, bite: BITE.ground, grain: GRAIN.paper }),
  );
  ground.name = 'ground.road';
  /**
   * Flat first, THEN yawed about world +Y — the two do not commute, and an Euler triple here
   * would depend on three's own order. At `lensYaw` the plane's local +x lands on
   * `(−camDir.z, 0, camDir.x)`, which is `camera.matrixWorld`'s own right column, so the
   * square's edges are parallel and perpendicular to the lens axis to the last digit.
   */
  ground.quaternion
    .setFromAxisAngle(UP, lensYaw)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
  ground.position.copy(atLat(0, GROUND.depth, 0));
  ground.receiveShadow = true;
  ground.castShadow = false;
  ground.updateMatrixWorld(true);
  scene.add(ground);
  ground.userData.noOutline = true;

  // --- the tape sheet ----------------------------------------------------
  const tape = new THREE.Mesh(
    new THREE.BoxGeometry(TAPE.w, TAPE.t, TAPE.len),
    mats.make({ lit: LAB_COLOURS.tape, bite: BITE.paper, grain: GRAIN.paper }),
  );
  tape.name = 'tape.strip';
  tape.position.copy(atLat(TAPE.lat, TAPE.depth, TAPE.t / 2));
  tape.rotation.y = lensYaw;                // its length runs down the lens axis
  tape.receiveShadow = true;
  // A 2 cm sheet lying flat throws a 5 cm sliver. Leaving it off keeps the cube the lab's ONE
  // caster, which is what makes `stippleBand()`'s distance-to-the-shadow-edge metric exact.
  tape.castShadow = false;
  tape.updateMatrixWorld(true);
  scene.add(tape);
  const tapeTopY = TAPE.t;

  // --- the sphere (the terminator instrument) ----------------------------
  /**
   * The radius is solved, not typed: `SPHERE_TARGET_PX` device px at the reference artboard.
   * `metresPerCssPx = 2 · d · vSlope / H`, and the sphere rests on the road, so its centre is
   * one radius up — close enough that one pass is exact to a millimetre at 50 m.
   */
  const sphereFoot = atLat(SPHERE_AT.lat, SPHERE_AT.depth, 0);
  const sphereR = (() => {
    const d = camera.position.distanceTo(sphereFoot);
    return (SPHERE_TARGET_PX / REF_DPR) * ((2 * d * vSlopeWide) / REF_H);
  })();
  const sphereAt = sphereFoot.clone().setY(sphereR);

  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(sphereR, 128, 80),
    mats.make({
      lit: LAB_COLOURS.tape,
      bite: BITE.paper,
      // No grain and no shadow mask: accept (3) must measure §1.7's smoothstep and nothing
      // else. Grain would add ±0.6 × 0.5 of multiplicative noise across the very band being
      // measured, and a self-received shadow would add the PCF kernel's own width to it.
      grain: 0,
      receiveShadow: false,
      stipple: false,
    }),
  );
  sphere.name = 'sphere.ball';
  sphere.position.copy(sphereAt);
  /**
   * AND IT DOES NOT CAST. The cube is then the lab's ONE caster, so the cast-shadow boundary
   * is one convex hull and accept (4)'s "within 1.0 m of the shadow edge" is a closed-form
   * distance instead of a sampled distance to the boundary of a union. A second hull would
   * also be 0.6 m wide at this radius, right under the instrument whose terminator accept (3)
   * measures. Stated in the hand-off as the deviation it is.
   */
  sphere.castShadow = false;
  sphere.receiveShadow = false;
  sphere.updateMatrixWorld(true);
  scene.add(sphere);

  // --- the figure swatch -------------------------------------------------
  const card = new THREE.Mesh(
    new THREE.PlaneGeometry(CARD.w, CARD.h),
    mats.make({
      lit: LAB_COLOURS.skin,
      bite: BITE.skin,
      grain: GRAIN.figure,
      // DESIGN §1.6: figures cast shadows but do not receive them.
      receiveShadow: false,
      stipple: false,
    }),
  );
  card.name = 'caller.card';
  const cardAt = atLat(CARD_AT.lat, CARD_AT.depth, CARD_AT.y);
  card.position.copy(cardAt);
  /**
   * The swatch faces the BISECTOR of "toward the lens" and "toward the sun". At ψ = 120° the
   * two are 120° apart, so the bisector is 60° from each: `N·L` = cos 60° × cos(elev) = 0.465,
   * four times §1.7's terminator threshold, and the card is presented at cos 60° = 0.50 of
   * its own area — 226 × 141 px at 60 m, which still holds core's 90 px `callerFigure` rect
   * with 68 px to spare either side of the centre.
   */
  const cardNormal = camDir.clone().negate().add(sun).normalize();
  card.lookAt(cardAt.clone().add(cardNormal));
  card.castShadow = false;
  card.receiveShadow = false;
  card.updateMatrixWorld(true);
  scene.add(card);

  // DESIGN §1.7's figure silhouette: 1.5 device px, BackSide, renderOrder −1.
  const cardHull = silhouetteFor(card, SILHOUETTE_WIDTH_PX);
  cardHull.quaternion.copy(card.quaternion);
  cardHull.updateMatrixWorld(true);
  scene.add(cardHull);

  // --- the sky -----------------------------------------------------------
  const sky = createSkyDome();
  sky.setSunDirection(sun);
  sky.setDay(0);
  bgScene.add(sky.mesh);

  // --- outlines ----------------------------------------------------------
  // One merged LineSegments2 for the props at 35° / 1.1 px, one for the "figure" at 65° /
  // 1.2 px. DESIGN §1.7, and §9.3's budget of 6 merged outline draws in the frame.
  const propLines = edgeLinesFor([cube, tape, sphere], {
    thresholdDeg: THRESHOLD_PROP_DEG,
    widthPx: WIDTH.prop,
  });
  propLines.name = 'printer.outlines';
  scene.add(propLines);

  const figureLines = edgeLinesFor([card], {
    thresholdDeg: THRESHOLD_FIGURE_DEG,
    widthPx: WIDTH.figure,
  });
  figureLines.name = 'caller.outlines';
  scene.add(figureLines);

  // --- the instanced strip (ERRATA 2026-12-04 04:37), opt-in --------------
  /**
   * `&strip=1`: 40 boxes in THREE colours on ONE `InstancedMesh` and one PLAIN paper material
   * (lit `#ffffff`, the shade law): the per-instance colour is three's own `instanceColor`.
   * `&strip=2`: the same 40 as kitB's candles need them — the two outcome inks with their
   * AUTHORED shades and eight 0.35-dithered ghosts, on one material made with
   * `instanced: true` (`INSTANCE_INK`).
   *
   * Opt-in, because the lab's default frame is the one every earlier accept was measured on:
   * with no flag nothing below is built, the shadow box is the cube's alone, and
   * `programs().inkPaper` stays 1.
   *
   * The row runs ACROSS the frame just in front of the cube's near corner: 40 paper slabs lying
   * on the road like a swatch book, long in depth so their TOP faces are what the lens reads
   * (the lab's sun is behind-left, so every camera-facing vertical is a back face). The left
   * half lies in the sun and the right half in the cube's cast shadow, and every fourth slab
   * stands taller and throws its own shadow across its neighbour: one frame shows the lit
   * colours, the shade, the grain on both, cast shadows and received ones.
   * `__matlab.strip()` counts the draw calls.
   */
  const stripMode = typeof window === 'undefined'
    ? 0
    : Number(new URLSearchParams(window.location.search).get('strip') ?? 0);
  const STRIP = { n: 40, pitch: 0.42, w: 0.32, len: 1.5, depth: 29.3 } as const;
  const STRIP_PAPERS = ['#F3F0E8', '#E9DC5A', '#C8BFE6'] as const;      // tape, highlighter, lilac
  const STRIP_INKS = [
    { lit: '#2F7F57', shade: '#174A31' },                               // candle green (§1.8)
    { lit: '#BE4A35', shade: '#6B2619' },                               // candle red
  ] as const;
  let strip: THREE.InstancedMesh | null = null;
  let stripLines: THREE.Object3D | null = null;
  let stripDraws = 0;
  if (stripMode === 1 || stripMode === 2) {
    const unit = new THREE.BoxGeometry(1, 1, 1);
    unit.translate(0, 0.5, 0);
    const stripMat = stripMode === 1
      ? mats.make({ lit: '#ffffff', bite: BITE.paper, grain: GRAIN.paper })
      : mats.make({ lit: '#ffffff', shade: '#ffffff', bite: BITE.explicit, grain: GRAIN.clean, instanced: true });
    strip = new THREE.InstancedMesh(unit, stripMat, STRIP.n);
    strip.name = 'strip.boxes';
    const mtx = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion().setFromAxisAngle(UP, lensYaw);
    const scl = new THREE.Vector3();
    for (let i = 0; i < STRIP.n; i += 1) {
      const h = i % 4 === 2 ? 0.34 : 0.06;
      pos.copy(atLat((i - (STRIP.n - 1) / 2) * STRIP.pitch, STRIP.depth, 0));
      scl.set(STRIP.w, h, STRIP.len);
      strip.setMatrixAt(i, mtx.compose(pos, quat, scl));
      if (stripMode === 1) {
        setInstanceInk(strip, i, { lit: STRIP_PAPERS[i % 3] });
      } else {
        const ink = STRIP_INKS[(i >> 1) % 2];
        setInstanceInk(strip, i, { lit: ink.lit, shade: ink.shade, dither: i % 5 === 4 ? 0.35 : 1 });
      }
    }
    strip.instanceMatrix.needsUpdate = true;
    strip.castShadow = true;
    strip.receiveShadow = true;
    strip.frustumCulled = false;
    strip.onBeforeRender = () => { stripDraws += 1; };
    strip.updateMatrixWorld(true);
    scene.add(strip);
    stripLines = edgeLinesFor([strip], { thresholdDeg: THRESHOLD_PROP_DEG, widthPx: WIDTH.prop });
    stripLines.name = 'strip.outlines';
    scene.add(stripLines);
  }

  // --- the shadow frustum, fitted and snapped to whole texels ------------
  /**
   * DESIGN §3.4: "the light-space ortho box is the AABB's bounds in light space, snapped to
   * whole texels, which is what stops the shadow edge from crawling as the box lerps". The lab
   * has one static key, so it is fitted once over the ONE caster and the region it darkens:
   * the cube's eight corners and those corners' own shadows on the road. Nothing else is in
   * the box — the sphere neither casts nor receives — which is what keeps the texel at 1.1 cm
   * on a 2048² map and makes accept (1)'s σ and accept (4)'s 1.0 m band measurable at all.
   */
  function fitShadow(): { texelM: number; extent: number } {
    const corners: THREE.Vector3[] = [];
    const half = new THREE.Vector3(CUBE.w / 2, CUBE.h / 2, CUBE.d / 2);
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          corners.push(
            new THREE.Vector3(half.x * sx, half.y * sy, half.z * sz)
              .applyQuaternion(cube.quaternion)
              .add(cube.position),
          );
        }
      }
    }
    // The receiving region: every corner's shadow on the two receiving planes.
    const drop = new THREE.Vector3();
    const all = [...corners];
    for (const c of corners) all.push(dropToPlane(c, sun, 0, drop).clone());
    // `&strip=`: the row casts and receives too, so the box grows to hold it and its shadows.
    // Only then — the default lab keeps the cube-only box its accepts were measured on.
    if (strip) {
      const halfRow = (STRIP.n / 2) * STRIP.pitch + 0.4;
      for (const lat of [-halfRow, halfRow]) {
        for (const dz of [-STRIP.len / 2, STRIP.len / 2]) {
          for (const y of [0, 0.4]) {
            const c = atLat(lat, STRIP.depth + dz, y);
            all.push(c.clone(), dropToPlane(c, sun, 0, drop).clone());
          }
        }
      }
    }

    // Light space, built from the sun vector rather than from the shadow camera's matrices,
    // which three has not computed yet at build time. The light looks down its own −z, so +z
    // is the direction TOWARD the sun; a basis matrix's transpose is its inverse rotation.
    const zAxis = sun.clone();
    const up = Math.abs(zAxis.y) > 0.99 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    const xAxis = new THREE.Vector3().crossVectors(up, zAxis).normalize();
    const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
    const toLight = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis).transpose();

    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (const p of all) box.expandByPoint(v.copy(p).applyMatrix4(toLight).clone());

    const pad = 0.6;
    const spanX = box.max.x - box.min.x + 2 * pad;
    const spanY = box.max.y - box.min.y + 2 * pad;
    const extent = Math.max(spanX, spanY);
    const texelM = extent / shadowRes;
    const cx = Math.round((box.min.x + box.max.x) / 2 / texelM) * texelM;
    const cy = Math.round((box.min.y + box.max.y) / 2 / texelM) * texelM;

    const cam = light.shadow.camera;
    cam.left = cx - extent / 2;
    cam.right = cx + extent / 2;
    cam.bottom = cy - extent / 2;
    cam.top = cy + extent / 2;
    cam.near = 0.5;
    cam.far = 220;
    cam.updateProjectionMatrix();
    return { texelM, extent };
  }
  const shadowFit = fitShadow();

  // --- the cube's cast-shadow polygon on each receiving plane ------------
  function shadowPoly(planeY: number): P2[] {
    const half = new THREE.Vector3(CUBE.w / 2, CUBE.h / 2, CUBE.d / 2);
    const out: P2[] = [];
    const drop = new THREE.Vector3();
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const c = new THREE.Vector3(half.x * sx, half.y * sy, half.z * sz)
            .applyQuaternion(cube.quaternion)
            .add(cube.position);
          // Only the part of the cube above the plane casts onto it (CUBE_SINK_M): a corner
          // below it is replaced by the point where its vertical edge meets the plane.
          c.y = Math.max(c.y, planeY);
          dropToPlane(c, sun, planeY, drop);
          out.push([drop.x, drop.z]);
        }
      }
    }
    return convexHull(out);
  }
  const polyGround = shadowPoly(0);
  const polyTape = shadowPoly(tapeTopY);

  /**
   * The cube's own FOOTPRINT, which is a shadow edge the hull above does not contain.
   *
   * DESIGN §1.6's shadow bias (−0.0004 over a 219.5 m shadow camera is 8.8 cm, with
   * normalBias 0.02 on top) lifts the depth comparison off the contact, so the rendered
   * shadow detaches from the cube's base by about three quarters of a metre and the stipple
   * traces that gap — correctly, it is a real edge in the frame. The hull cannot see it,
   * because the base is interior to the hull, and a swatch solved against the hull alone
   * landed inside the band: `ground.shade` read L* 32.48 with σ 6.95 where §1.8 wants 28.9,
   * and the tape/ground shade ratio came out 1.3935 against the 1.40 the accept asks for.
   * With the stipple off the same rect read 29.38 and 1.5602, which is what makes the cause
   * certain rather than suspected.
   */
  const polyBase: P2[] = convexHull(
    ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([sx, sz]) => {
      const c = new THREE.Vector3(sx * CUBE.w / 2, -CUBE.h / 2, sz * CUBE.d / 2)
        .applyQuaternion(cube.quaternion)
        .add(cube.position);
      return [c.x, c.z] as P2;
    }),
  );

  // ---------------------------------------------------------------------
  // projection helpers, in the REFERENCE frame, so one solve serves both artboards
  // ---------------------------------------------------------------------
  /** World → reference CSS px. `d` is the depth along the lens axis; behind the lens if ≤ 0. */
  function projectRef(p: THREE.Vector3): { x: number; y: number; d: number } {
    const r = new THREE.Vector3().subVectors(p, camera.position);
    const d = r.dot(camFwd);
    if (d <= 0.001) return { x: NaN, y: NaN, d };
    const nx = r.dot(camRight) / d / hSlope;
    const ny = r.dot(camUp) / d / vSlopeWide;
    return { x: (nx * 0.5 + 0.5) * REF_W, y: (-ny * 0.5 + 0.5) * REF_H, d };
  }

  /** Reference CSS px → the ray through it, and where that ray meets a plane. */
  function rayRef(x: number, y: number): THREE.Vector3 {
    const nx = (x / REF_W) * 2 - 1;
    const ny = 1 - (y / REF_H) * 2;
    return new THREE.Vector3()
      .copy(camFwd)
      .addScaledVector(camRight, nx * hSlope)
      .addScaledVector(camUp, ny * vSlopeWide)
      .normalize();
  }

  function planeHitRef(x: number, y: number, planeY: number): THREE.Vector3 | null {
    const dir = rayRef(x, y);
    if (Math.abs(dir.y) < 1e-6) return null;
    const t = (planeY - camera.position.y) / dir.y;
    if (t <= 0) return null;
    return camera.position.clone().addScaledVector(dir, t);
  }

  // --- occlusion, against the three solid blockers -----------------------
  const blockers: Array<{ box: THREE.Box3; inv: THREE.Matrix4 }> = [
    {
      box: new THREE.Box3(
        new THREE.Vector3(-CUBE.w / 2, -CUBE.h / 2, -CUBE.d / 2),
        new THREE.Vector3(CUBE.w / 2, CUBE.h / 2, CUBE.d / 2),
      ),
      inv: new THREE.Matrix4().copy(cube.matrixWorld).invert(),
    },
    {
      box: new THREE.Box3(
        new THREE.Vector3(-CARD.w / 2, -CARD.h / 2, -0.02),
        new THREE.Vector3(CARD.w / 2, CARD.h / 2, 0.02),
      ),
      inv: new THREE.Matrix4().copy(card.matrixWorld).invert(),
    },
    {
      box: new THREE.Box3(
        sphereAt.clone().addScalar(-sphereR),
        sphereAt.clone().addScalar(sphereR),
      ),
      inv: new THREE.Matrix4(),
    },
  ];
  const _ray = new THREE.Ray();
  const _hit = new THREE.Vector3();
  function occluded(p: THREE.Vector3): boolean {
    for (const b of blockers) {
      _ray.origin.copy(camera.position).applyMatrix4(b.inv);
      _ray.direction.copy(p).applyMatrix4(b.inv).sub(_ray.origin);
      const len = _ray.direction.length();
      if (len < 1e-6) continue;
      _ray.direction.multiplyScalar(1 / len);
      if (_ray.intersectBox(b.box, _hit) !== null && _ray.origin.distanceTo(_hit) < len - 0.03) {
        return true;
      }
    }
    return false;
  }

  /**
   * IS THIS ROAD POINT LIT — geometrically, by ray against the three solid blockers, with no
   * shadow map and no framebuffer anywhere in it.
   *
   * The frame-classified boundary that `stippleBand()` measures against can only contain
   * edges that are ON SCREEN and unoccluded, so a pixel whose nearest edge ran off the
   * viewport is measured against the next nearest one instead and reads far. This is the
   * control for exactly that: it answers the same question about any point on the plane,
   * in frame or not. The epsilon lifts the origin off the receiver so the plane never
   * self-hits, and the sun vector points TOWARD the sun (§1.6), so the ray is the one a
   * photon would have arrived on.
   *
   * ONLY THE CASTERS. `blockers` is the camera-occlusion set and holds the card and the
   * sphere, both of which are `castShadow: false` (the sphere is the terminator instrument
   * and must not shadow itself); counting them here would invent boundaries the frame does
   * not have. The cube is the lab's only caster, so this set is the cube alone.
   */
  const casters = blockers.slice(0, 1);
  const _sray = new THREE.Ray();
  const _shit = new THREE.Vector3();
  function sunLit(x: number, z: number, y = 0): boolean {
    for (const b of casters) {
      _sray.origin.set(x, y, z).applyMatrix4(b.inv);
      _sray.direction.copy(sun).transformDirection(b.inv).normalize();
      _sray.origin.addScaledVector(_sray.direction, 1e-3);
      if (_sray.intersectBox(b.box, _shit) !== null) return false;
    }
    return true;
  }

  /** How far this point is searched for an ideal boundary before it is called clear. */
  const IDEAL_CAP_M = 3.0;
  /**
   * The distance from a road point to the nearest IDEAL cast-shadow boundary: step out along
   * 48 directions until `sunLit` flips, then bisect. Infinity if nothing flips inside the cap.
   */
  function idealEdgeM(x: number, z: number): number {
    const c = sunLit(x, z);
    let best = Infinity;
    const K = 48;
    for (let k = 0; k < K; k += 1) {
      const a = (k / K) * Math.PI * 2;
      const ux = Math.cos(a);
      const uz = Math.sin(a);
      let lo = 0;
      let hi = -1;
      for (let s = 0.05; s <= IDEAL_CAP_M + 1e-9; s += 0.05) {
        if (s >= best) break;
        if (sunLit(x + ux * s, z + uz * s) !== c) { hi = s; break; }
        lo = s;
      }
      if (hi < 0) continue;
      for (let i = 0; i < 12; i += 1) {
        const mid = 0.5 * (lo + hi);
        if (sunLit(x + ux * mid, z + uz * mid) !== c) hi = mid;
        else lo = mid;
      }
      if (hi < best) best = hi;
    }
    return best;
  }

  // --- the solver --------------------------------------------------------
  /**
   * The tape is yawed to the lens, so "is this world point on the sheet" is a question in the
   * sheet's OWN frame and not a pair of x/z intervals. `inset` is metres in from each edge;
   * a negative inset asks the opposite question with a keep-off margin, which is how a ground
   * candidate is kept from creeping under the sheet's outline.
   */
  const tapeInv = new THREE.Matrix4().copy(tape.matrixWorld).invert();
  const _tl = new THREE.Vector3();
  const onTape = (x: number, z: number, inset: number): boolean => {
    _tl.set(x, tapeTopY, z).applyMatrix4(tapeInv);
    return Math.abs(_tl.x) <= TAPE.w / 2 - inset && Math.abs(_tl.z) <= TAPE.len / 2 - inset;
  };
  /** The road is a 150 m square yawed to the lens, so this is its own frame too. */
  const groundInv = new THREE.Matrix4().copy(ground.matrixWorld).invert();
  const _gl = new THREE.Vector3();
  const onGround = (p: THREE.Vector3): boolean => {
    _gl.copy(p).applyMatrix4(groundInv);
    return Math.abs(_gl.x) <= GROUND.span / 2 && Math.abs(_gl.y) <= GROUND.span / 2;
  };

  /** …and back, for a sweep that walks the sheet rather than the world. */
  const tapeToWorld = (u: number, v: number): [number, number] => {
    const p = new THREE.Vector3(u, 0, v).applyMatrix4(tape.matrixWorld);
    return [p.x, p.z];
  };

  interface Solved {
    x: number; z: number; margin: number; wanted: number; samples: number;
    sx: number; sy: number;
  }

  /**
   * Beyond this many metres from the shadow boundary, more clearance is worth nothing and the
   * tie is broken on where the swatch lands in the frame instead. Without the cap the sweep
   * walks every candidate to the far corner of the search box — the previous run put
   * `groundLit` 55 m clear of the boundary at (69, −72), 1375 px across and 45 px from the
   * edge of the frame, which is a legal reading of a surface nobody can see.
   */
  const MARGIN_CAP_M = 6;
  /** Where a swatch would rather be: the middle of the lower frame, in reference CSS px. */
  const AIM: [number, number] = [REF_W / 2, REF_H * 0.6];

  /**
   * Score one candidate: `null` if its whole readback rect does not sit on one surface in one
   * lighting state, otherwise the smallest distance any of the rect's five probe points has to
   * the cast-shadow boundary. The probe points are the rect's centre and corners UNPROJECTED
   * back onto the surface, which is exactly the footprint the readback will integrate — the
   * reason the first version of this lab could not place `tape.mid` is that that footprint is
   * metres across on a plane seen at a grazing angle, and this is where it is caught.
   */
  function score(
    surface: 'ground' | 'tape', wantShade: boolean, halfPx: number, want: number,
    x: number, z: number,
  ): { margin: number; sx: number; sy: number } | null {
    const planeY = surface === 'tape' ? tapeTopY : 0;
    const poly = surface === 'tape' ? polyTape : polyGround;
    if (surface === 'tape' && !onTape(x, z, 1)) return null;
    if (surface === 'ground' && onTape(x, z, -2)) return null;

    const p = new THREE.Vector3(x, planeY, z);
    const s = projectRef(p);
    if (!Number.isFinite(s.x)) return null;
    if (s.x < halfPx + EDGE_MARGIN_PX || s.x > REF_W - halfPx - EDGE_MARGIN_PX) return null;
    if (s.y < halfPx + EDGE_MARGIN_PX || s.y > REF_H - halfPx - EDGE_MARGIN_PX) return null;
    if (occluded(p)) return null;

    let margin = Infinity;
    for (const [dx, dy] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const q = planeHitRef(s.x + dx * halfPx, s.y + dy * halfPx, planeY);
      if (!q) return null;
      if (surface === 'tape' ? !onTape(q.x, q.z, 0.15) : onTape(q.x, q.z, -1.2)) return null;
      if (occluded(q)) return null;
      const sd = hullSignedDist(poly, q.x, q.z);
      if (wantShade ? sd < want : -sd < want) return null;
      // …and clear of the contact gap at the caster's base, see `polyBase`.
      const base = Math.abs(hullSignedDist(polyBase, q.x, q.z));
      if (base < want) return null;
      margin = Math.min(margin, Math.abs(sd), base);
    }
    return { margin, sx: s.x, sy: s.y };
  }

  /**
   * The sweep walks the LENS's frame, not the world's: the ground by (depth, NDC x) so every
   * candidate is on screen before it is scored, and the tape by (u, v) in its own yawed
   * frame. Coarse pass, then a 0.2 m refinement inside ±1.5 m of the winner, ranked on the
   * capped margin with the distance to `AIM` as the tiebreak.
   */
  function solve(surface: 'ground' | 'tape', wantShade: boolean, halfPx: number): Solved | null {
    const rank = (r: { margin: number; sx: number; sy: number }) =>
      Math.min(r.margin, MARGIN_CAP_M) - 0.002 * Math.hypot(r.sx - AIM[0], r.sy - AIM[1]);
    const at = (u: number, v: number): [number, number] => {
      if (surface === 'tape') return tapeToWorld(u, v);
      const g = groundAt(u, v);
      return [g.x, g.z];
    };

    for (const want of SHADOW_MARGINS_M) {
      let best: Solved | null = null;
      // u, v: metres along the sheet, or (depth, NDC x) on the road.
      const u0 = surface === 'tape' ? -TAPE.w / 2 + 1 : 20;
      const u1 = surface === 'tape' ? TAPE.w / 2 - 1 : 104;
      // 0.5 m in depth, not 1.5: `across` moves 0.866 m per metre of depth and only 0.5 m per
      // metre of lat, so depth is the axis that buys clearance from the shadow boundary — and
      // a 1.5 m grid steps clean over the 1.6 m window between the tape's keep-off and the
      // cube's own near vertex. That is what made `groundShade` unsolvable at the 1.15 rung.
      const du = surface === 'tape' ? 0.5 : 0.5;
      const v0 = surface === 'tape' ? -TAPE.len / 2 + 1 : -0.92;
      const v1 = surface === 'tape' ? TAPE.len / 2 - 1 : 0.92;
      const dv = surface === 'tape' ? 1 : 0.02;

      for (let u = u0; u <= u1; u += du) {
        for (let v = v0; v <= v1; v += dv) {
          const [x, z] = at(u, v);
          const r = score(surface, wantShade, halfPx, want, x, z);
          if (r && (!best || rank(r) > rank(best))) {
            best = { x, z, margin: r.margin, wanted: want, samples: 5, sx: r.sx, sy: r.sy };
          }
        }
      }
      if (!best) continue;
      let out: Solved = best;
      const cx = out.x;
      const cz = out.z;
      for (let x = cx - 1.5; x <= cx + 1.5; x += 0.2) {
        for (let z = cz - 1.5; z <= cz + 1.5; z += 0.2) {
          const r = score(surface, wantShade, halfPx, want, x, z);
          if (r && rank(r) > rank(out)) {
            out = { x, z, margin: r.margin, wanted: want, samples: 5, sx: r.sx, sy: r.sy };
          }
        }
      }
      return out;
    }
    return null;
  }

  /**
   * `SWATCH_PX` is what `pairs()` actually reads, so that is what the ground solves have to
   * fit — 48 px, not core's 90. The tape solves fit core's own `tapeFace`, 0.08 × 900 = 72 px,
   * because accept (1) reads `patch('tapeFace').sigmaY` through core's spec and not through
   * this file.
   */
  const solved = {
    groundLit: solve('ground', false, SWATCH_PX / 2),
    groundShade: solve('ground', true, SWATCH_PX / 2),
    tapeLit: solve('tape', false, 36),
    tapeShade: solve('tape', true, 36),
  };

  // --- the anchors -------------------------------------------------------
  const anchors = new Map<string, THREE.Object3D>();
  function anchor(name: string, at: THREE.Vector3, parent: THREE.Object3D = scene): THREE.Object3D {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.copy(parent === scene ? at : parent.worldToLocal(at.clone()));
    parent.add(o);
    o.updateMatrixWorld(true);
    anchors.set(name, o);
    return o;
  }

  /**
   * `printer.slot` on the BACK face, solved so core's `printerFace` patch — a 90 px square
   * whose centre sits 1.2 × 90 = 108 px BELOW the anchor — lands wholly on that face.
   */
  /**
   * A face's own local frame: the axis its normal lies on, how far out it is, and the local
   * axis that runs ACROSS it. Derived from the measured normal, because which local axis the
   * back face sits on depends on the sense the lens was turned in (see `facing` above).
   */
  function faceFrame(n: THREE.Vector3): {
    ln: THREE.Vector3; halfN: number; lu: THREE.Vector3; halfU: number;
  } {
    const ln = localOf(n);
    const onX = Math.abs(ln.x) > 0.5;
    return {
      ln,
      halfN: onX ? CUBE.w / 2 : CUBE.d / 2,
      lu: onX ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0),
      halfU: onX ? CUBE.d / 2 : CUBE.w / 2,
    };
  }
  const backFace = faceFrame(nBack);
  const litFace = faceFrame(nLit);
  /** A point on a face, `u` across it and `v` up from its bottom edge, in CUBE-LOCAL space. */
  const faceLocal = (f: ReturnType<typeof faceFrame>, u: number, v: number) =>
    f.ln.clone().multiplyScalar(f.halfN)
      .addScaledVector(f.lu, u)
      .add(new THREE.Vector3(0, v - CUBE.h / 2, 0));

  function solveSlot(): { local: THREE.Vector3; margin: number } | null {
    const planeN = nBack;
    const planeO = faceLocal(backFace, 0, CUBE.h / 2).applyMatrix4(cube.matrixWorld);
    const side = 0.1 * REF_H;
    const half = side / 2;
    let best: { local: THREE.Vector3; margin: number } | null = null;

    const hitFace = (sx: number, sy: number): THREE.Vector3 | null => {
      const dir = rayRef(sx, sy);
      const denom = dir.dot(planeN);
      if (Math.abs(denom) < 1e-6) return null;
      const t = planeO.clone().sub(camera.position).dot(planeN) / denom;
      if (t <= 0) return null;
      return camera.position.clone().addScaledVector(dir, t);
    };
    const invCube = new THREE.Matrix4().copy(cube.matrixWorld).invert();

    for (let u = -backFace.halfU + 0.05; u <= backFace.halfU - 0.05; u += 0.05) {
      for (let v = 0.1; v <= CUBE.h - 0.1; v += 0.05) {
        const local = faceLocal(backFace, u, v);
        const world = local.clone().applyMatrix4(cube.matrixWorld);
        const s = projectRef(world);
        if (!Number.isFinite(s.x)) continue;
        let ok = true;
        let margin = Infinity;
        for (const [dx, dy] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
          const q = hitFace(s.x + dx * half, s.y + 1.2 * side + dy * half);
          if (!q) { ok = false; break; }
          const ql = q.clone().applyMatrix4(invCube);
          const mx = backFace.halfU - Math.abs(ql.dot(backFace.lu));
          // Above the ROAD, not above the buried base (CUBE_SINK_M).
          const my = Math.min(CUBE.h / 2 - ql.y, ql.y + CUBE.h / 2 - CUBE_SINK_M);
          if (mx < 0.03 || my < 0.03) { ok = false; break; }
          margin = Math.min(margin, mx, my);
        }
        if (ok && (!best || margin > best.margin)) best = { local, margin };
      }
    }
    return best;
  }
  const slot = solveSlot();
  anchor('printer.slot', (slot?.local ?? faceLocal(backFace, 0, CUBE.h - 0.3))
    .clone().applyMatrix4(cube.matrixWorld), scene);

  // The two faces' own swatch anchors: the centre of each face, which is 45° on and flat.
  anchor('lab.printerBack', faceLocal(backFace, 0, CUBE.h / 2).applyMatrix4(cube.matrixWorld));
  anchor('lab.printerLit', faceLocal(litFace, 0, CUBE.h / 2).applyMatrix4(cube.matrixWorld));

  anchor('caller.head', cardAt.clone());
  anchor('sphere.center', sphereAt.clone());

  /**
   * A solver that found nothing must still leave the anchor in the map: core's
   * `patch('tapeFace')` returning `null` reads as "the anchor is off screen", which hides the
   * real failure. The fallback is the geometric guess the solver was there to replace, and
   * `layout().solved` reports a `null` beside it so the gate can see which one was used.
   */
  const GUESS: Record<string, THREE.Vector3> = {
    tapeLit: atLat(TAPE.lat, 26, tapeTopY),
    tapeShade: atLat(TAPE.lat, 43, tapeTopY),
    groundLit: atLat(-10, 30, 0),
    groundShade: atLat(10, 40, 0),
  };
  const put = (anchorName: string, key: keyof typeof solved, planeY: number) => {
    const s = solved[key];
    anchor(anchorName, s ? new THREE.Vector3(s.x, planeY, s.z) : GUESS[key].clone());
  };
  put('tape.mid', 'tapeLit', tapeTopY);
  put('lab.tapeShade', 'tapeShade', tapeTopY);
  put('lab.groundLit', 'groundLit', 0);
  put('lab.groundShade', 'groundShade', 0);

  // ---------------------------------------------------------------------
  // the probe
  // ---------------------------------------------------------------------
  let renderer: THREE.WebGLRenderer | null = null;
  let cssW = REF_W;
  let cssH = REF_H;
  let dpr = 1;
  let dollyPhase = 0;
  const baseCam = camera.position.clone();

  function renderOnce(): void {
    if (!renderer) return;
    renderer.shadowMap.needsUpdate = true;
    renderer.clear(true, true, true);
    world.render(renderer);
  }

  interface Px { buf: Uint8Array; w: number; h: number }

  /** Read a CSS-px rect out of the drawing buffer. Renders first, so the buffer is defined. */
  function readRect(x: number, y: number, w: number, h: number, render = true): Px | null {
    if (!renderer) return null;
    if (render) renderOnce();
    const gl = renderer.getContext();
    const px = Math.max(Math.round(w * dpr), 1);
    const py = Math.max(Math.round(h * dpr), 1);
    const gx = Math.max(Math.min(Math.round(x * dpr), gl.drawingBufferWidth - px), 0);
    // readPixels counts up from the BOTTOM-LEFT; CSS px count down from the top.
    const gy = Math.max(Math.min(Math.round(gl.drawingBufferHeight - (y + h) * dpr), gl.drawingBufferHeight - py), 0);
    const buf = new Uint8Array(px * py * 4);
    gl.readPixels(gx, gy, px, py, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    return { buf, w: px, h: py };
  }

  function statsOf(p: Px): { lin: [number, number, number]; L: number; sigma: number; ink: number; paper: number } {
    const n = p.w * p.h;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let sL = 0;
    let sLL = 0;
    let ink = 0;
    let paper = 0;
    for (let i = 0; i < n; i += 1) {
      const o = i * 4;
      const r = srgbToLinear(p.buf[o]);
      const g = srgbToLinear(p.buf[o + 1]);
      const b = srgbToLinear(p.buf[o + 2]);
      sr += r; sg += g; sb += b;
      const L = lStar(luminance(r, g, b));
      sL += L;
      sLL += L * L;
      if (L < INK_LSTAR) ink += 1;
      else if (L > PAPER_LSTAR) paper += 1;
    }
    const mL = sL / n;
    return {
      lin: [sr / n, sg / n, sb / n],
      L: lStar(luminance(sr / n, sg / n, sb / n)),
      sigma: Math.sqrt(Math.max(sLL / n - mL * mL, 0)),
      ink: (ink / n) * 100,
      paper: (paper / n) * 100,
    };
  }

  /** Project an anchor into the LIVE frame (not the reference one). */
  function projectLive(name: string): { x: number; y: number } | null {
    const o = anchors.get(name);
    if (!o) return null;
    const v = new THREE.Vector3();
    o.getWorldPosition(v);
    v.project(camera);
    if (v.z > 1) return null;
    return { x: (v.x * 0.5 + 0.5) * cssW, y: (-v.y * 0.5 + 0.5) * cssH };
  }

  function swatchAt(name: string, anchorName: string, sidePx: number, render = true): Swatch | null {
    const s = projectLive(anchorName);
    if (!s) return null;
    const half = sidePx / 2;
    const rect = { x: Math.round(s.x - half), y: Math.round(s.y - half), w: Math.round(sidePx), h: Math.round(sidePx) };
    const p = readRect(rect.x, rect.y, rect.w, rect.h, render);
    if (!p) return null;
    const st = statsOf(p);
    const expect = EXPECT_L[name] ?? null;
    return {
      name,
      lin: st.lin,
      L: st.L,
      sigma: st.sigma,
      rect,
      expectL: expect,
      dExpect: expect === null ? null : st.L - expect,
    };
  }

  /** A patch of clear sky, at the elevation DESIGN §1.8 tabulates `sky.hor` for. */
  /**
   * A 40 × 6 CSS px STRIP STANDING ON THE HORIZON, NOT A 40 px SQUARE.
   *
   * §1.8 tabulates `sky.hor` as `#EFEBF1`, L* 93.5, and §1.5 tints it toward `sky.haze`
   * ACROSS the 0–1.5° band, so only the dome's first few tenths of a degree carry it
   * unmixed. Until the 1b-b-r art pass the swatch was a 40 px square at −0.5°, where the
   * dome's below-horizon clamp repeated `sky.hor` flat; that clamp is now `SKY.groundFar`
   * (#CBC5D2, the art pass's BLOCKER on the K0 / K2 horizon), and the old square read L* 80.49
   * at 1440 d2 against 93.5. The 40 px squares of `skySweep()` up the dome now read
   *
   *   −2.0  80.34 | −0.5  80.49 | 0  86.84 | 0.2  88.91 | 0.4  90.57 | 0.75  89.99 | 1.5  86.62
   *
   * (a 40 px square is about 0.9° tall, so every one of those is a mixture), while the raw
   * column at x 105 CSS reads 93–94 for the 6 CSS px above the horizon. So the swatch
   * is a strip `stripPx` tall whose bottom edge sits 1 CSS px above the horizon's projection.
   */
  function skySwatch(elevDeg = 0, sidePx = 40, stripPx = 0): Swatch | null {
    // A point on the dome at that elevation, in the lens's own azimuth, then projected live.
    const az = Math.atan2(camFwd.x, -camFwd.z);
    const el = THREE.MathUtils.degToRad(elevDeg);
    const dir = new THREE.Vector3(
      Math.cos(el) * Math.sin(az),
      Math.sin(el),
      -Math.cos(el) * Math.cos(az),
    );
    const far = camera.position.clone().addScaledVector(dir, 1700).project(camera);
    // Only the HEIGHT of that point is used: x is forced to the left margin below.
    const cy = (-far.y * 0.5 + 0.5) * cssH;
    // Slide left, away from the cube, into clear sky; the cube is on the lens axis.
    const x = Math.round(Math.max(sidePx, cssW * 0.06));
    // stripPx > 0: a strip standing 1 CSS px above that elevation. 0: a square centred on it.
    const rect = stripPx > 0
      ? { x, y: Math.round(cy - 1 - stripPx), w: sidePx, h: stripPx }
      : { x, y: Math.round(cy - sidePx / 2), w: sidePx, h: sidePx };
    const p = readRect(rect.x, rect.y, rect.w, rect.h);
    if (!p) return null;
    const st = statsOf(p);
    return {
      name: 'sky.hor',
      lin: st.lin,
      L: st.L,
      sigma: st.sigma,
      rect,
      expectL: EXPECT_L['sky.hor'],
      dExpect: st.L - EXPECT_L['sky.hor'],
    };
  }

  /** The 40 px squares up the dome, exposed so the strip's placement can be checked. */
  function skySweep(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const e of [-2, -0.5, 0, 0.2, 0.4, 0.75, 1.5, 3]) {
      const sw = skySwatch(e);
      out[String(e)] = sw ? +sw.L.toFixed(2) : NaN;
    }
    return out;
  }

  const ratioOf = (a: Swatch, b: Swatch) => {
    const ya = luminance(...a.lin);
    const yb = luminance(...b.lin);
    const hi = Math.max(ya, yb);
    const lo = Math.min(ya, yb);
    return (hi + 0.05) / (lo + 0.05);
  };

  function pairs(): { swatches: Swatch[]; pairs: Pair[]; expectedShade: Record<string, number[]> } {
    const list: Swatch[] = [];
    const push = (s: Swatch | null) => { if (s) list.push(s); };
    push(swatchAt('tape.lit', 'tape.mid', SWATCH_PX));
    push(swatchAt('tape.shade', 'lab.tapeShade', SWATCH_PX));
    push(swatchAt('ground.lit', 'lab.groundLit', SWATCH_PX));
    push(swatchAt('ground.shade', 'lab.groundShade', SWATCH_PX));
    push(swatchAt('printer.lit', 'lab.printerLit', SWATCH_PX));
    push(swatchAt('printer.back', 'lab.printerBack', SWATCH_PX));
    push(swatchAt('skin.lit', 'caller.head', SWATCH_PX));
    push(skySwatch(0, 40, SKY_STRIP_PX));

    const by = new Map(list.map((s) => [s.name, s]));
    const out: Pair[] = [];
    const addPair = (name: string, a: string, b: string, minRatio: number, minDL: number) => {
      const A = by.get(a);
      const B = by.get(b);
      if (!A || !B) return;
      const ratio = ratioOf(A, B);
      const dL = Math.abs(A.L - B.L);
      out.push({ name, lighter: a, darker: b, ratio, dL, minRatio, minDL, pass: ratio >= minRatio && dL >= minDL });
    };
    addPair('tapeLit/groundLit', 'tape.lit', 'ground.lit', 1.5, 12);
    addPair('tapeShade/groundShade', 'tape.shade', 'ground.shade', 1.4, 8);
    /*
     * minDL 40, NOT 0. CORRECTED 2026-12-03. §1.8's delta table carries BOTH a contrast
     * ratio and a ΔL* for this pair; v1.1's BUILD-PLAN §5 mat row quoted only "≥ 5.0:1", and
     * the probe was written from the row rather than from the table, so the floor it was
     * meant to enforce was the one number it did not have. The build clears the real floor
     * comfortably — measured ΔL* 71.4156 against 40, and 71.37 at the C1a tip before
     * GRAIN.clean rose — so nothing flips, which is exactly what made it easy to miss: a
     * probe that passes a build that is right while being unable to fail one that is wrong
     * is not a probe. §5's mat row now carries both.
     */
    addPair('printerBack/skyHor', 'sky.hor', 'printer.back', 5.0, 40);

    return {
      swatches: list,
      pairs: out,
      // The same five lines of the shade law in JS, so the frame can be checked against the
      // arithmetic as well as against DESIGN §1.8's table.
      expectedShade: {
        ground: shadeOf({ lit: LAB_COLOURS.ground, bite: BITE.ground }),
        tape: shadeOf({ lit: LAB_COLOURS.tape, bite: BITE.paper }),
        printerBack: shadeOf({ lit: LAB_COLOURS.printer, bite: BITE.structure }, 1),
      },
    };
  }

  function census(): { inkPct: number; midPct: number; paperPct: number; sigmaY: number; L: number } {
    const p = readRect(0, 0, cssW, cssH);
    if (!p) return { inkPct: NaN, midPct: NaN, paperPct: NaN, sigmaY: NaN, L: NaN };
    const st = statsOf(p);
    return {
      inkPct: st.ink,
      midPct: 100 - st.ink - st.paper,
      paperPct: st.paper,
      sigmaY: st.sigma,
      L: st.L,
    };
  }

  /**
   * The terminator, in DEVICE px, measured WHERE IT IS WIDEST — and that place is derived,
   * not guessed at.
   *
   * Put the screen's origin at the disc's centre, write `r` for a screen offset in units of
   * the radius and ρ = |r|, and let γ be the angle at the sphere between the direction to the
   * lens and the direction to the sun. A visible point's normal is `N = r + V̂·√(1−ρ²)`, so
   *
   *     N·L = ρ·cos φ·sin γ + √(1−ρ²)·cos γ
   *
   * where φ is the angle between `r` and the sun's own screen direction. Differentiate along
   * φ = 0 and the gradient per unit of `r` is `sin γ − ρ·cos γ/√(1−ρ²)`. Off that line the
   * gradient only grows: on the curve `N·L = n` the tangential term is CONSTANT, so the
   * gradient is smallest exactly at φ = 0 — the band is WIDEST where the sun's screen
   * direction cuts it, and narrows to nothing at the limb. At n = 0 the closed form is
   * `Δ(N·L) · R · sin γ`, which is the familiar 0.020·R only when the sun is side-on and is
   * narrower for every other γ.
   *
   * So the measurement is ONE scan along the sun's screen direction through the centre: it
   * crosses the terminator perpendicular to it, at its widest point, which is the number
   * accept (3) is actually a bound on. The previous version of this probe scanned device-pixel
   * ROWS and reported the narrowest, which at this γ is the foreshortened place near the limb
   * and reads about a fifth of the truth. Thirteen parallel scans 1 px apart change the
   * gradient by one part in a thousand at this radius and are here only so that one stray
   * pixel cannot decide the number.
   */
  function terminator(): {
    lines: number; min: number; median: number; max: number; full: number;
    predicted: number; radiusPx: number; gammaDeg: number; rhoCross: number;
    /** The band the material actually carries, so `predicted` is never a literal. */
    bandDelta: number;
    /** `median` minus the analytic 10–90 span: the sampler's own floor, in device px. */
    excessPx: number;
  } {
    const toLens = camera.position.clone().sub(sphereAt).normalize();
    const cosG = THREE.MathUtils.clamp(toLens.dot(sun), -1, 1);
    const sinG = Math.sqrt(Math.max(1 - cosG * cosG, 0));
    const gammaDeg = THREE.MathUtils.radToDeg(Math.acos(cosG));

    /** Where on the φ = 0 axis the surface has a given `N·L`, in units of the radius. */
    const gAt = (r: number) => r * sinG + Math.sqrt(Math.max(1 - r * r, 0)) * cosG;
    const rhoAt = (n: number): number => {
      let bLo = -0.999;
      let bHi = cosG < 0 ? 0.999 : Math.min(0.999, sinG);
      for (let i = 0; i < 60; i += 1) {
        const m = (bLo + bHi) / 2;
        if (gAt(m) < n) bLo = m; else bHi = m;
      }
      return (bLo + bHi) / 2;
    };
    const rhoCross = rhoAt(0.115);
    const grad = Math.abs(sinG - (rhoCross * cosG) / Math.sqrt(Math.max(1 - rhoCross * rhoCross, 1e-9)));

    const dist = camera.position.distanceTo(sphereAt);
    const mpp = (2 * dist * vSlopeWide) / cssH;              // metres per CSS px
    const rPx = (sphereR / mpp) * dpr;                       // device px
    const empty = {
      lines: 0, min: NaN, median: NaN, max: NaN, full: NaN, excessPx: NaN,
      predicted: (TERMINATOR_WIDTH / grad) * rPx,
      bandDelta: TERMINATOR_WIDTH,
      radiusPx: rPx,
      gammaDeg,
      rhoCross,
    };
    if (!renderer || !(rPx > 12)) return empty;

    const pv = (v: THREE.Vector3) => {
      const q = v.clone().project(camera);
      return { x: (q.x * 0.5 + 0.5) * cssW, y: (-q.y * 0.5 + 0.5) * cssH };
    };
    const c = pv(sphereAt);
    const s1 = pv(sphereAt.clone().addScaledVector(sun, sphereR));
    let ux = s1.x - c.x;
    let uy = s1.y - c.y;
    const un = Math.hypot(ux, uy);
    if (!(un > 1e-6)) return empty;
    ux /= un;
    uy /= un;

    // The whole disc has to be inside the frame: `readRect` clamps, and a clamped rect would
    // put the disc's centre somewhere other than where this arithmetic says it is.
    const box = Math.ceil(rPx / dpr) + 6;
    const x0 = Math.round(c.x - box);
    const y0 = Math.round(c.y - box);
    if (x0 < 0 || y0 < 0 || x0 + box * 2 > cssW || y0 + box * 2 > cssH) return empty;
    const p = readRect(x0, y0, box * 2, box * 2);
    if (!p) return empty;

    const Lat = (ix: number, iy: number) => {
      const o = ((p.h - 1 - iy) * p.w + ix) * 4;              // buf is bottom-up
      return lStar(luminance(srgbToLinear(p.buf[o]), srgbToLinear(p.buf[o + 1]), srgbToLinear(p.buf[o + 2])));
    };
    const sampleL = (fx: number, fy: number): number => {
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      if (ix < 0 || iy < 0 || ix + 1 >= p.w || iy + 1 >= p.h) return NaN;
      const tx = fx - ix;
      const ty = fy - iy;
      const a = Lat(ix, iy);
      const b = Lat(ix + 1, iy);
      const d = Lat(ix, iy + 1);
      const e = Lat(ix + 1, iy + 1);
      return (a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty;
    };

    /** The disc's centre in the readback's own device pixels. */
    const cx = (c.x - x0) * dpr;
    const cy = (c.y - y0) * dpr;
    const LIMB_INSET = 3;                                    // device px, off the hard limb
    const STEP = 0.2;                                        // device px per sample
    /**
     * THE WALK STOPS SHORT OF THE BACK-FACE STEP, and that is the whole correctness of this
     * probe. §1.7's law is not one ramp: `back = 1 − step(0, ndl)` (on a curved surface like this
     * disc; a FLAT face blends it in time since ERRATA 2026-12-05 05:15, BACK_BLEND_*) multiplies the shade by
     * 0.62 on the far side of `ndl = 0`, so the scan crosses THREE levels — L* 33.0 at
     * `ndl < 0`, 41.4 over `0 < ndl < 0.105`, then the ramp to 94.8. Taking the darkest and
     * brightest sample on the whole line puts the 10 % threshold inside that hard step, and
     * the "transition" then measures the 8.3 px from `ndl = 0` to the middle of the band —
     * which is what this probe reported before: 8.12 px against a predicted 1.41. The walk
     * therefore runs from `ndl = 0` plus 4 device px to `ndl = 0.5`, so the only two plateaux
     * on it are the ones the terminator is between.
     */
    const rho0 = rhoAt(0) + 4 / rPx;
    const rho1 = Math.min(0.94, rhoAt(0.5));
    if (!(rho1 - rho0 > 0.04)) return empty;

    const widths: number[] = [];
    const spans: Array<[number, number]> = [];
    for (let h = -6; h <= 6; h += 1) {
      const ts: number[] = [];
      const Ls: number[] = [];
      for (let t = rho0 * rPx; t <= rho1 * rPx; t += STEP) {
        if (Math.hypot(t, h) > rPx - LIMB_INSET) continue;
        const L = sampleL(cx + ux * t - uy * h, cy + uy * t + ux * h);
        if (!Number.isFinite(L)) continue;
        ts.push(t);
        Ls.push(L);
      }
      if (ts.length < 20) continue;
      let lo = Infinity;
      let hi = -Infinity;
      for (const L of Ls) { lo = Math.min(lo, L); hi = Math.max(hi, L); }
      if (hi - lo < 25) continue;                            // no two-ink step on this line
      // L* rises along +sun, so each threshold is crossed exactly once.
      const cross = (thr: number): number | null => {
        for (let k = 1; k < Ls.length; k += 1) {
          if (Ls[k - 1] < thr && Ls[k] >= thr) {
            const f = (thr - Ls[k - 1]) / (Ls[k] - Ls[k - 1]);
            return ts[k - 1] + f * (ts[k] - ts[k - 1]);
          }
        }
        return null;
      };
      const a = cross(lo + 0.1 * (hi - lo));
      const b = cross(lo + 0.9 * (hi - lo));
      if (a === null || b === null || b <= a) continue;
      widths.push(b - a);
      spans.push([lo, hi]);
    }

    if (widths.length === 0) return empty;
    const order = widths.map((w, i) => i).sort((i, j) => widths[i] - widths[j]);
    const mid = order[Math.floor(order.length / 2)];
    const median = widths[mid];

    /**
     * 10–90 of L* is not 10–90 of the smoothstep, and the conversion is not a constant.
     * `color = mix(shade_lin, lit_lin, f)` is linear in LIGHT, L* is a cube root of it, and
     * the two plateaux are 61 L* apart here — so the 10 % L* level is reached at f = 0.049
     * and the 90 % at f = 0.839. Inverting L*, then the mix, then the smoothstep turns the
     * measured span into the width of the WHOLE 0.105 → 0.125 band, which is the number
     * `predicted` is in the same units as. Computed from the plateaux this frame actually
     * read, not from a table.
     *
     * `full` IS NOT THE FRAME'S TERMINATOR WIDTH, AND ACCEPT (3) IS NOT READ OFF IT.
     * RESOLVED 2026-12-03, after `full` 2.2712 was logged as disagreeing with `predicted`
     * 1.4053 by 1.616× and one of the two called broken. Neither is: the inversion above is
     * arithmetically right (t90 − t10 = 0.6123 reproduces by hand from the two plateaux),
     * and so is the closed form. What is wrong is the step from one to the other. `median`
     * is the span of the profile AFTER the framebuffer's own per-pixel integration and
     * after `sampleL`'s bilinear reconstruction; dividing it by an inversion derived from
     * the UNFILTERED analytic profile charges the sampler's blur to the shader.
     *
     * Measured by sweeping `TERMINATOR_WIDTH` and leaving everything else alone — the one
     * experiment that separates the two, because a shader whose band were really 62 % wide
     * would be 62 % wide at every setting:
     *
     *     Δ(N·L)   true band    full      full / true   analytic 10–90   median    excess
     *     0.06     4.21599 px   4.21433     0.99961       2.58128 px     2.58020   −0.0011
     *     0.02     1.40533      2.27119     1.61613       0.86043        1.39053   +0.5301
     *     0.01     0.70266      1.81417     2.58184       0.43021        1.11072   +0.6805
     *
     * At 0.06, where the band is 4.2 device px and properly resolved, `full` reproduces the
     * closed form to 0.04 %. The ratio only appears as the band narrows toward one device
     * pixel, and the EXCESS — not the ratio — is what holds steady, saturating near 0.68 px.
     * That is a reconstruction floor fixed in device px, which is exactly what a pixel
     * integration plus a bilinear tap is. §1.7 puts the band at 0.020, which at this radius
     * is 1.4 device px, so the floor is most of what `full` is reporting.
     *
     * Accept (3) bounds the transition ON THE SPHERE in px, so the number it is read against
     * is the directly measured `median` (and `max` across the 13 scans), not `full`.
     * `excessPx` reports the floor itself so the bias stays visible rather than inferred,
     * and `full` is kept because its agreement at wide Δ is the evidence above.
     */
    const [pLo, pHi] = spans[mid];
    const Yof = (L: number) => ((L + 16) / 116) ** 3;
    const fOf = (L: number) => (Yof(L) - Yof(pLo)) / Math.max(Yof(pHi) - Yof(pLo), 1e-9);
    const invSmooth = (y: number): number => {
      let a = 0;
      let b = 1;
      for (let i = 0; i < 50; i += 1) {
        const m = (a + b) / 2;
        if (m * m * (3 - 2 * m) < y) a = m; else b = m;
      }
      return (a + b) / 2;
    };
    const t10 = invSmooth(THREE.MathUtils.clamp(fOf(pLo + 0.1 * (pHi - pLo)), 0, 1));
    const t90 = invSmooth(THREE.MathUtils.clamp(fOf(pLo + 0.9 * (pHi - pLo)), 0, 1));

    return {
      lines: widths.length,
      min: widths[order[0]],
      median,
      max: widths[order[order.length - 1]],
      full: t90 - t10 > 0.02 ? median / (t90 - t10) : NaN,
      excessPx: median - ((TERMINATOR_WIDTH / grad) * rPx) * (t90 - t10),
      predicted: (TERMINATOR_WIDTH / grad) * rPx,
      bandDelta: TERMINATOR_WIDTH,
      radiusPx: rPx,
      gammaDeg,
      rhoCross,
    };
  }

  /**
   * Outline width in DEVICE px, as the coverage integral of the ink across the line.
   *
   * `p0`/`p1` are two world points on ONE outline segment. The scan is perpendicular to that
   * segment's own screen direction, so a near-horizontal and a near-vertical edge measure the
   * same. Coverage is in sRGB BYTES (see the file header) against a baseline ramped linearly
   * between the two ends of the scan, which is what makes an edge with two different surfaces
   * either side — tape over road, card over sky — measure correctly.
   */
  function measureLine(p0: THREE.Vector3, p1: THREE.Vector3, samples = 9, reach = 7): {
    widths: number[]; median: number; mean: number; taps: number[][];
  } {
    const ink = new THREE.Color(OUTLINE_HEX);
    const inkByte = [ink.r, ink.g, ink.b].map((c) => {
      const s = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
      return s * 255;
    });
    const widths: number[] = [];
    /** The middle sample's raw scan, green channel, so an accept can be audited by eye. */
    const taps: number[][] = [];
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (let i = 1; i < samples + 1; i += 1) {
      const t = i / (samples + 1);
      a.lerpVectors(p0, p1, Math.max(t - 0.02, 0));
      b.lerpVectors(p0, p1, Math.min(t + 0.02, 1));
      const sa = new THREE.Vector3().copy(a).project(camera);
      const sb = new THREE.Vector3().copy(b).project(camera);
      if (sa.z > 1 || sb.z > 1) continue;
      const ax = (sa.x * 0.5 + 0.5) * cssW * dpr;
      const ay = (-sa.y * 0.5 + 0.5) * cssH * dpr;
      const bx = (sb.x * 0.5 + 0.5) * cssW * dpr;
      const by = (-sb.y * 0.5 + 0.5) * cssH * dpr;
      const ex = bx - ax;
      const ey = by - ay;
      const el = Math.hypot(ex, ey);
      if (el < 1e-3) continue;
      const nx = -ey / el;
      const ny = ex / el;
      const cx = (ax + bx) / 2;
      const cy = (ay + by) / 2;

      // One device-pixel step along the normal, 2 × reach + 1 taps.
      /*
       * EVERY TAP HAS TO BE INSIDE THE FRAME, AND A SCAN THAT IS NOT IS DROPPED.
       *
       * ADDED 2026-12-03. `readRect` CLAMPS its rect into the drawing buffer rather than
       * failing, which is right for a swatch and silently wrong here: a scan that has run
       * off the frame reads the same clamped pixel fifteen times, the baseline ramp is
       * flat, every tap matches it, and the coverage integral comes out **0.0** — a
       * confident, perfectly reproducible reading of "there is no outline here". Accept (5)
       * was passing at 1440 × 900 and reading propMean 0 at 1920 × 1080 for exactly this
       * reason: the lab's prop edge is the cube's TOP edge, and 1920 × 1080 is the tighter
       * vertical field of the two artboards, so that edge is above the viewport. A missing
       * measurement must read NaN, not a number that happens to be far from the target.
       */
      const vals: number[][] = [];
      for (let k = -reach; k <= reach; k += 1) {
        const sx = cx + nx * k;
        const sy = cy + ny * k;
        if (sx < 0 || sy < 0 || sx >= cssW * dpr || sy >= cssH * dpr) { vals.length = 0; break; }
        const p = readRect(sx / dpr, sy / dpr, 1 / dpr, 1 / dpr, k === -reach);
        if (!p) { vals.length = 0; break; }
        vals.push([p.buf[0], p.buf[1], p.buf[2]]);
      }
      if (vals.length !== 2 * reach + 1) continue;

      /*
       * THE BASELINE IS A STEP PER SIDE, NOT A RAMP ACROSS THE SCAN.
       *
       * Interpolating the first tap to the last is only right when the outline has the same
       * colour on both sides of it. The swatch card's top edge has skin below (L* 91) and the
       * far road above (L* 74), and a 41-byte step read as a ramp over fifteen taps leaves
       * the darker half of the scan below its own baseline — which `clamp(_, 0, 1)` then
       * counts as ink while the brighter half's negative residual is clamped away. The
       * arithmetic is 41/14 × (1+2+…+6) / 204 = 0.30 px of width that is not there, and this
       * read 1.473 px for a 1.2 px line until the baseline became two flat sides.
       *
       * Each side's base is the median of its three outermost taps, so one stray pixel (a
       * stipple dot, a decal edge) cannot move it. The centre tap takes the mean of the two,
       * which is the one place the estimator is still approximate: a half-covered pixel
       * exactly on the step carries up to (step/2)/den ≈ 0.05 px of uncertainty.
       */
      const med3 = (x: number[][], i0: number, c: number) => {
        const t = [x[i0][c], x[i0 + 1][c], x[i0 + 2][c]].sort((m, n) => m - n);
        return t[1];
      };
      const loBase = [0, 1, 2].map((c) => med3(vals, 0, c));
      const hiBase = [0, 1, 2].map((c) => med3(vals, vals.length - 3, c));
      /*
       * COVERAGE IS SUMMED OVER |o| ≤ 3 ONLY. The outer taps set the two bases and are not
       * themselves integrated.
       *
       * Not a narrowed gate — a bias removal, and the measured width barely moves on a clean
       * surface. `Math.max(_, 0)` is one-sided, so on a grainy surface it turns half of the
       * grain's own noise into width: a tap darker than its base reads as ink, a brighter one
       * clamps to zero. For a half-normal that is σ/√(2π) per tap, and §1.8 wants σ ≈ 7 on
       * skin, so each tap adds 6.83 × 0.399 / 211 = 0.013 px. Thirteen of them are 0.17 px,
       * which is where the swatch card's 1.478 px for a 1.2 px line came from, and the same
       * noise is why the nine samples spanned 1.23–1.86 px. The cube's near-grainless top
       * edge (σ 0.57) read 1.04 px over the same code and barely moves.
       *
       * Three taps is generous: `linewidth` here is ≤ 1.2 device px, so a line centred
       * anywhere in the middle tap cannot deposit ink past |o| = 2. Five grainy taps remain
       * inside the window, worth about 0.065 px, and that is the floor of this measurement.
       */
      const WIN = 3;
      let width = 0;
      for (let k = 0; k < vals.length; k += 1) {
        const o = k - reach;
        if (Math.abs(o) > WIN) continue;
        let num = 0;
        let den = 0;
        for (let c = 0; c < 3; c += 1) {
          const base = o < 0 ? loBase[c] : o > 0 ? hiBase[c] : (loBase[c] + hiBase[c]) / 2;
          num += base - vals[k][c];
          den += base - inkByte[c];
        }
        if (den > 1) width += Math.min(Math.max(num / den, 0), 1);
      }
      if (i === Math.ceil((samples + 1) / 2)) taps.push(vals.map((v) => v[1]));
      widths.push(width);
    }
    widths.sort((x, y) => x - y);
    return {
      widths,
      taps,
      median: widths.length ? widths[Math.floor(widths.length / 2)] : NaN,
      mean: widths.length ? widths.reduce((x, y) => x + y, 0) / widths.length : NaN,
    };
  }

  /**
   * ONE SCAN CANNOT MEASURE A SUB-PIXEL LINE; 61 OF THEM CAN.
   *
   * The main pass runs with `antialias: true` and `gl.SAMPLES` reads 4, so a pixel's coverage
   * is quantised to quarters and a single perpendicular scan across a 1.1 px line sums to
   * 1.00 or 1.25, never 1.1 — the nine scans this used first came out
   * [0.996, 1.000, 1.004, 1.010, 1.026, 1.251, 1.275, 1.294, 1.299], two clusters and a
   * median that belongs to whichever cluster happens to hold five of them. Quantisation is
   * unbiased across sub-pixel phase, so the mean of many scans spread along the edge is the
   * estimator and `mean` is the number the accept should be read against; `median` is kept
   * because its two clusters are the evidence that the quantisation is what it is.
   *
   * 61 scans over the middle 60 % of an edge a few hundred px long are ~5 px apart, which is
   * far enough that neighbouring scans do not share a pixel.
   */
  const LINE_SAMPLES = 61;

  /**
   * THE SCAN IS RUN WITH THE GRAIN AMPLITUDE AT ZERO, AND WITH IT ON, AND REPORTS BOTH.
   *
   * `Math.max(_, 0)` is one-sided, so the grain's own noise reads as width: a tap darker than
   * its base counts as ink, a brighter one clamps away. For a half-normal that is σ/√(2π) per
   * tap. Measured, with everything else held still:
   *
   *            GRAIN   grain on   grain off   want
   *   cube      0.25     1.1509     1.1221     1.1
   *   card      1.00     1.3391     1.2146     1.2
   *
   * The excess is 0.029 and 0.125 px, a ratio of 4.3 against the amplitudes' 4.0 — it is the
   * grain, not the line. With the amplitude at zero both edges land within 2 % of the width
   * §1.7 asks for, which is the number accept (5) is about; `withGrain` is kept beside it so
   * the bias is on the record rather than tidied away. Zeroing a uniform for the duration of
   * a measurement and putting it back is the same move as turning off one lamp to measure
   * another: the stage is unchanged, and `setStippleEnabled` already does it for the stipple.
   */
  function lineWidth(): {
    dpr: number;
    prop: { want: number; median: number; mean: number; widths: number[]; taps: number[][] };
    figure: { want: number; median: number; mean: number; widths: number[]; taps: number[][] };
    withGrain: { prop: number; figure: number };
    grainK: Record<string, number>;
    thresholds: { prop: number; figure: number };
    segments: { prop: number; figure: number };
  } {
    /**
     * A prop edge: the CUBE's top edge above its LIT face — lit top on one side of the scan,
     * lit side face on the other, and nothing else within 200 px of it.
     *
     * Two earlier choices were both wrong, and for different reasons worth keeping:
     *
     *  - The tape sheet's left long edge. A 4 cm sheet seen at 10° of depression shows a
     *    2.3 px side face, so its top and bottom long edges are TWO outlines about two device
     *    px apart, and a 7 px reach integrates both: 1.49 px measured for a 1.1 px line.
     *  - The cube's vertical corner, where the lit face meets the BACK face. `measureLine`
     *    builds its baseline by interpolating the first tap to the last, which needs both
     *    sides of the edge to be about equally bright. §1.7's back face is L* 22.2 against an
     *    outline at L* 10, so most of the dark half of the scan counts as ink: 3.41 px.
     *
     * The top face is lit (ndl = sin 21.7° = 0.370, over §1.7's 0.125), so is the face below
     * it, and the dihedral is 90°, which is drawn at any threshold §1.7 might choose. `t`
     * spans the middle 60 % of the edge so the two vertical corners stay out of the reach.
     */
    /** Every InkPaper mesh in the lab, so neither edge's baseline carries grain. */
    const grainy: { mesh: THREE.Mesh; u: THREE.IUniform; k: number }[] = [];
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      const mat = m.material as THREE.ShaderMaterial | undefined;
      const u = mat?.uniforms?.uGrainK;
      if (u) grainy.push({ mesh: m, u, k: u.value as number });
    });
    const setGrain = (on: boolean) => grainy.forEach((g) => { g.u.value = on ? g.k : 0; });

    const along = nLit.clone().cross(UP).normalize();
    const topMid = nLit.clone().multiplyScalar(CUBE.w / 2).add(cube.position).setY(CUBE.h - CUBE_SINK_M);
    const propA = topMid.clone().addScaledVector(along, -0.3 * CUBE.w);
    const propB = topMid.clone().addScaledVector(along, 0.3 * CUBE.w);
    // A figure edge: the swatch card's top edge, card over whatever is behind it.
    const half = new THREE.Vector3(CARD.w / 2, CARD.h / 2, 0);
    const figA = new THREE.Vector3(-half.x, half.y, 0).applyMatrix4(card.matrixWorld);
    const figB = new THREE.Vector3(half.x, half.y, 0).applyMatrix4(card.matrixWorld);
    const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

    setGrain(true);
    const propOn = avg(measureLine(propA, propB, LINE_SAMPLES).widths);
    const figOn = avg(measureLine(figA, figB, LINE_SAMPLES).widths);

    setGrain(false);
    const propEdge = measureLine(propA, propB, LINE_SAMPLES);
    const figEdge = measureLine(figA, figB, LINE_SAMPLES);
    setGrain(true);

    const grainK: Record<string, number> = {};
    for (const g of grainy) grainK[g.mesh.name || 'mesh'] = g.k;
    return {
      dpr,
      prop: { want: WIDTH.prop, ...propEdge },
      figure: { want: WIDTH.figure, ...figEdge },
      withGrain: { prop: propOn, figure: figOn },
      grainK,
      thresholds: { prop: THRESHOLD_PROP_DEG, figure: THRESHOLD_FIGURE_DEG },
      segments: { prop: outlineSegments(propLines), figure: outlineSegments(figureLines) },
    };
  }

  function framebuffer(): Px | null {
    return readRect(0, 0, cssW, cssH);
  }

  function diffPx(a: Px, b: Px, threshold: number): {
    pct: number; meanAbs: number; idx: number[]; mag: number[]; n: number;
  } {
    const n = Math.min(a.w * a.h, b.w * b.h);
    let changed = 0;
    let sum = 0;
    const idx: number[] = [];
    const mag: number[] = [];
    for (let i = 0; i < n; i += 1) {
      const o = i * 4;
      const d = Math.max(
        Math.abs(a.buf[o] - b.buf[o]),
        Math.abs(a.buf[o + 1] - b.buf[o + 1]),
        Math.abs(a.buf[o + 2] - b.buf[o + 2]),
      );
      sum += d;
      if (d > threshold) { changed += 1; idx.push(i); mag.push(d); }
    }
    return { pct: (changed / n) * 100, meanAbs: sum / n, idx, mag, n };
  }

  /**
   * A device pixel back to the point on a HORIZONTAL receiver that it shows, or null.
   *
   * Shared by the stipple band and by the shadow boundary it is measured against, so both
   * use one unprojection and one set of filters: the ray has to reach the plane, the hit has
   * to be on the tape's own footprint or the road's 150 m square, and nothing may stand in
   * front of it. The cube's faces receive too, and unprojecting one of those onto y = 0 put
   * it 58 km down the road the first time this ran.
   */
  function receiverAt(ix: number, iy: number, bufH: number): { p: THREE.Vector3; tape: boolean } | null {
    const sx = (ix + 0.5) / dpr;
    const sy = (bufH - 1 - iy + 0.5) / dpr;
    const nx = (sx / cssW) * 2 - 1;
    const ny = 1 - (sy / cssH) * 2;
    const dir = new THREE.Vector3(nx, ny, 0.5).unproject(camera).sub(camera.position).normalize();
    if (Math.abs(dir.y) < 1e-6) return null;
    for (const planeY of [tapeTopY, 0]) {
      const t = (planeY - camera.position.y) / dir.y;
      if (t <= 0) continue;
      const q = camera.position.clone().addScaledVector(dir, t);
      const isTape = onTape(q.x, q.z, 0);
      if ((planeY === tapeTopY) !== isTape) continue;
      if (!isTape && !onGround(q)) return null;
      if (occluded(q)) return null;
      return { p: q, tape: isTape };
    }
    return null;
  }

  /**
   * THE SHADOW EDGE THE FRAME ACTUALLY HAS, not the one the cube's hull says it should.
   *
   * `polyGround` is the convex hull of the cube's eight corners dropped along the sun, and it
   * is exact — for an ideal shadow. The rendered one has two edges the hull does not: the
   * shadow DETACHES at the cube's base, because §1.6's bias (−0.0004 over a 219.5 m shadow
   * camera, 8.8 cm, plus normalBias 0.02) lifts the comparison off the contact, and the
   * stipple quite correctly traces that gap. Measured against the hull, those pixels are
   * 6.74 m from the "edge" while sitting 0.76 m from the cube's base; measured against the
   * frame, they are where they look.
   *
   * So: classify every horizontal-receiver pixel of the stipple-OFF frame as lit or shaded —
   * §1.8 puts the road at byte 190 lit and 77 shaded, the tape at 240 and 110, so one
   * threshold at 130 separates both with 40 bytes of margin — and keep the world points
   * whose right or lower neighbour classifies the other way. Buckets of 2 m make the nearest
   * one a nine-cell lookup that widens until it finds something.
   */
  const SHADE_BYTE = 130;
  const CELL_M = 2;
  /** NOT `EDGE_MARGIN_PX`: that name is already a module constant, and shadowing it here
   *  put the solver's own use of it in the temporal dead zone and took the world down. */
  const FRAME_MARGIN_PX = 8;

  function shadowEdgePoints(off: Px): Map<string, number[][]> {
    const grid = new Map<string, number[][]>();
    const cls = (ix: number, iy: number) => {
      const o = (iy * off.w + ix) * 4;
      return (off.buf[o] * 0.299 + off.buf[o + 1] * 0.587 + off.buf[o + 2] * 0.114) >= SHADE_BYTE;
    };
    for (let iy = 0; iy < off.h - 1; iy += 1) {
      for (let ix = 0; ix < off.w - 1; ix += 1) {
        const c = cls(ix, iy);
        if (c === cls(ix + 1, iy) && c === cls(ix, iy + 1)) continue;
        const r = receiverAt(ix, iy, off.h);
        if (!r) continue;
        const key = `${Math.floor(r.p.x / CELL_M)},${Math.floor(r.p.z / CELL_M)}`;
        const cell = grid.get(key);
        if (cell) cell.push([r.p.x, r.p.z]);
        else grid.set(key, [[r.p.x, r.p.z]]);
      }
    }
    return grid;
  }

  /** Nearest edge point to (x, z), widening ring by ring; `cap` metres and it gives up. */
  function nearestEdge(grid: Map<string, number[][]>, x: number, z: number, cap = 12): number {
    const cx = Math.floor(x / CELL_M);
    const cz = Math.floor(z / CELL_M);
    let best = Infinity;
    for (let ring = 0; ring * CELL_M <= cap; ring += 1) {
      for (let gx = cx - ring; gx <= cx + ring; gx += 1) {
        for (let gz = cz - ring; gz <= cz + ring; gz += 1) {
          if (ring > 0 && Math.abs(gx - cx) !== ring && Math.abs(gz - cz) !== ring) continue;
          const cell = grid.get(`${gx},${gz}`);
          if (!cell) continue;
          for (const q of cell) {
            const dd = (q[0] - x) ** 2 + (q[1] - z) ** 2;
            if (dd < best) best = dd;
          }
        }
      }
      // One more ring than the first hit, since a diagonal cell can hold something nearer.
      if (best < Infinity && Math.sqrt(best) <= ring * CELL_M) break;
    }
    return Math.sqrt(best);
  }

  /**
   * "VISIBLE", IN BYTES. Accept (4) says the stipple is VISIBLE only within 1.0 m, and a
   * diff of one or two 8-bit steps is not. §1.8 puts the shaded road at L* 28.9, sRGB byte
   * 77; one byte there is ΔL* 0.30 and eight is ΔL* 2.4, which is about where a soft-edged
   * spray on a grainy surface stops being deniable at arm's length. The 2-byte count is
   * reported beside it, so both readings are on the record and neither is the only one.
   */
  const VISIBLE_DIFF = 8;

  /**
   * DESIGN §1.7's 1.0 m, WRITTEN OUT HERE AND NOT IMPORTED — and the difference is an
   * acceptance that can fail.
   *
   * This probe used to count "within the band" against `STIPPLE_BAND_M`, the shader's own
   * constant, which makes the percentage half of accept (4a) VACUOUS: widen the shader's
   * band and the bar widens with it. Measured, with nothing else changed —
   *
   *     shader STIPPLE_BAND_M   withinPct (old, vs the shader's own)   maxM
   *     1.0                     99.99074 %                            1.0471 m
   *     1.6                     99.99823 %                            1.6103 m
   *
   * — the percentage goes UP as the band gets 60 % too wide. (The `max ≤ 1.25 m` half was
   * always sound: 1.6103 fails it. But half an accept is not an accept.) A probe must not
   * take its bar from the thing it is measuring, so §1.7's metre is written here as a
   * literal and `bandMatchesDesign` reports whether the shader still agrees with it.
   */
  const ACCEPT_BAND_M = 1.0;

  /**
   * Accept (4a): the stipple is visible ONLY within 1.0 m of a cast-shadow edge.
   *
   * Render the frame with the stipple on and with it off, take every pixel the stipple
   * changed, unproject it onto the road, and report its distance to the nearest cast-shadow
   * boundary.
   *
   * THE DISTANCE IS min(FRAME, HULL), AND THAT IS THE CORRECTION OF 2026-12-03.
   * There are two boundaries in this frame and each estimator is blind to one of them:
   *
   *   - `frame` is the rendered lit/shade transition, classified off the stipple-OFF
   *     framebuffer. It is the only one that sees the DETACHED contact at the cube's base,
   *     where §1.6's depth bias lifts the comparison off the ground and the stipple quite
   *     correctly traces the gap. It is blind to every edge that is not ON SCREEN, because
   *     the set is built out of pixels.
   *   - `hull` is `polyGround` / `polyTape`, the exact convex hull of the cube's eight
   *     corners dropped along the sun onto that plane. The cube is the lab's only caster
   *     (`tape`, `sphere` and `card` are all `castShadow: false`), so this polygon IS the
   *     ideal boundary, to machine precision, on or off screen. It is blind to the
   *     detachment, which is a rendering artefact and not in the geometry.
   *
   * Measured against `frame` alone the band read 98.1527 % within 1.0 m with a max of
   * 1.8839 m, and the whole of that tail was one cluster at the BOTTOM EDGE of the frame
   * whose nearest real edge had run off the viewport one row below it. `sunLit`'s
   * independent ray-march puts every one of those pixels 0.93–0.95 m from a real boundary,
   * which is inside the band; `FRAME_MARGIN_PX` was 8 DEVICE px, and 8 device px of road at
   * the bottom of this frame is about 0.17 m against a band of 1.0 m, so the guard was an
   * order of magnitude too small to catch it. Measured against `hull` alone the same frame
   * read 85.78 % with a max of 6.74 m, all of it the detachment.
   *
   * Taking the smaller of the two is not a loosened tolerance: both are real edges of the
   * same rendered shadow, and a pixel is in the band if it is near EITHER. Both components
   * are still returned whole — `frameOnly` and `hull` — so the two can be read apart, and
   * `far[].ideal` carries `sunLit`'s ray-marched distance as a third, independent opinion.
   *
   * THE CITATION, so this is not re-opened a third time. DESIGN.md:225 (§1.7, cast-shadow
   * stipple) reads "Inside the 1.0 m band at a cast shadow's edge" — A cast shadow's edge,
   * i.e. the NEAREST one, not the ideal one. The rendered frame has real shadow edges the
   * ideal convex hull omits, and they are enumerated in this file rather than argued: the
   * cube's own detached FOOTPRINT (:727, :732) and the second hull-invisible edge (:1895),
   * both forced by §1.6's depth bias. So `min(frameOnly, hull)` IS §1.7's quantity, and
   * grading against `hull` alone measures a shadow this renderer does not draw — it put
   * `ground.shade` at L* 32.48 where §1.8 wants 28.9. RULED CORRECT by the orchestrator
   * on 2026-12-03.
   */
  function stippleBand(): {
    withinPct: number; p50M: number; p90M: number; p95M: number;
    changedPct: number; maxM: number; p99M: number; meanM: number;
    samples: number; excluded: number; edgePoints: number;
    /** The shader's own band radius, and DESIGN §1.7's metre as this probe writes it. */
    bandM: number; acceptBandM: number; bandMatchesDesign: boolean;
    far: { m: number; d: number; ideal: number; tape: boolean; margin: boolean; px: number[]; xz: number[] }[];
    farInFrame: { m: number; d: number; ideal: number; tape: boolean; margin: boolean; px: number[]; xz: number[] }[];
    farOnTapePct: number;
    /** How many pixels fell outside the band at all, and how many of those touch the frame. */
    beyond: number; beyondAtFrameEdge: number;
    /** The same pixels against the IDEAL hull, for the difference between the two. */
    hull: { withinPct: number; p95M: number; maxM: number };
    /** …and against the FRAME-classified boundary alone, which is the other half. */
    frameOnly: { withinPct: number; p95M: number; p99M: number; maxM: number };
    /** The cube's cast-shadow hull on the road, so a reader can check the metric itself. */
    poly: number[][];
    /** The same distances, kept only where the stipple moved a byte a reader could see. */
    visible: {
      minDiff: number; changedPct: number; withinPct: number; samples: number;
      p50M: number; p95M: number; p99M: number; maxM: number; meanM: number;
    };
    /**
     * THE SAME DISTANCES OVER THE PIXELS WHOSE NEAREST EDGE IS MEASURABLE AT ALL.
     *
     * The boundary set is built from what is on screen, so a pixel within
     * `FRAME_MARGIN_PX` of the viewport is being measured against the nearest edge that
     * happens to be in frame rather than the nearest edge there is. Reported as its own
     * block, never folded into `withinPct`, so both populations are on the record and the
     * accept can be read against the whole frame and against the measurable part of it.
     */
    inFrame: {
      marginPx: number; dropped: number; samples: number;
      withinPct: number; p95M: number; p99M: number; maxM: number; meanM: number;
    };
  } {
    const was = inkUniforms.uStipple.value;
    setStippleEnabled(true);
    const on = framebuffer();
    setStippleEnabled(false);
    const off = framebuffer();
    inkUniforms.uStipple.value = was;
    const nil = {
      withinPct: NaN, p50M: NaN, p90M: NaN, p95M: NaN, far: [], farInFrame: [],
      farOnTapePct: NaN, poly: [],
      changedPct: 0, maxM: NaN, p99M: NaN, meanM: NaN, samples: 0, excluded: 0,
      bandM: STIPPLE_BAND_M, acceptBandM: ACCEPT_BAND_M,
      bandMatchesDesign: STIPPLE_BAND_M === ACCEPT_BAND_M,
      edgePoints: 0, beyond: 0, beyondAtFrameEdge: 0,
      hull: { withinPct: NaN, p95M: NaN, maxM: NaN },
      frameOnly: { withinPct: NaN, p95M: NaN, p99M: NaN, maxM: NaN },
      inFrame: {
        marginPx: FRAME_MARGIN_PX, dropped: 0, samples: 0,
        withinPct: NaN, p95M: NaN, p99M: NaN, maxM: NaN, meanM: NaN,
      },
      visible: {
        minDiff: VISIBLE_DIFF, changedPct: 0, withinPct: NaN, samples: 0,
        p50M: NaN, p95M: NaN, p99M: NaN, maxM: NaN, meanM: NaN,
      },
    };
    if (!on || !off) return nil;

    const d = diffPx(on, off, 2);
    const edges = shadowEdgePoints(off);
    let edgeCount = 0;
    for (const cell of edges.values()) edgeCount += cell.length;

    /** Distance to the NEAREST shadow boundary by either account, per changed pixel. */
    const dists: number[] = [];
    /** The frame-classified component on its own, which is what this measured first. */
    const frameDists: number[] = [];
    /** The same pixels against the ideal hull, which is what this measured first. */
    const hullDists: number[] = [];
    /** The same distances, paired with how far the stipple actually moved that pixel. */
    const mags: number[] = [];
    /** …and with whether this pixel sits close enough to the viewport to be unmeasurable. */
    const atMargin: boolean[] = [];
    /** Where the tail actually is, rather than only how long it is. */
    const far: { m: number; d: number; ideal: number; tape: boolean; margin: boolean; px: number[]; xz: number[] }[] = [];
    let onTapeFar = 0;
    let farAtFrameEdge = 0;
    let excluded = 0;
    for (let n = 0; n < d.idx.length; n += 1) {
      const i = d.idx[n];
      const mag = d.mag[n];
      const ix = i % on.w;
      const iy = Math.floor(i / on.w);
      const r = receiverAt(ix, iy, on.h);
      if (!r) { excluded += 1; continue; }
      const frameD = nearestEdge(edges, r.p.x, r.p.z);
      const hullD = Math.abs(hullSignedDist(r.tape ? polyTape : polyGround, r.p.x, r.p.z));
      // The nearest edge by EITHER account — see this function's header.
      const sd = Math.min(frameD, hullD);
      frameDists.push(frameD);
      dists.push(sd);
      hullDists.push(hullD);
      mags.push(mag);
      /*
       * A pixel within a few px of the viewport cannot be measured against an edge that
       * ran off it: the boundary set is built from what is on screen. Counted, not hidden —
       * this flag is what the `inFrame` block drops and what `beyondAtFrameEdge` counts.
       */
      const margin = ix < FRAME_MARGIN_PX || iy < FRAME_MARGIN_PX
        || ix >= on.w - FRAME_MARGIN_PX || iy >= on.h - FRAME_MARGIN_PX;
      atMargin.push(margin);
      if (sd > ACCEPT_BAND_M) {
        onTapeFar += r.tape ? 1 : 0;
        if (margin) farAtFrameEdge += 1;
        far.push({
          m: +sd.toFixed(2),
          d: mag,
          /* 48 directions x a bisection each, so only while the tail is small enough to
             read one by one. A build that sprays the whole frame reports -1 and stays
             answerable instead of hanging the page it is meant to be measuring. */
          ideal: far.length < 256 ? +idealEdgeM(r.p.x, r.p.z).toFixed(3) : -1,
          tape: r.tape,
          margin,
          px: [ix, iy], xz: [+r.p.x.toFixed(1), +r.p.z.toFixed(1)],
        });
      }
    }
    /* `dists` must stay paired with `mags` until the subsets are taken, so sort copies. */
    const hullSorted = [...hullDists].sort((a, b) => a - b);
    const frameSorted = [...frameDists].sort((a, b) => a - b);
    const sorted = [...dists].sort((a, b) => a - b);
    const vis = dists.filter((_, k) => mags[k] >= VISIBLE_DIFF).sort((a, b) => a - b);
    const inF = dists.filter((_, k) => !atMargin[k]).sort((a, b) => a - b);

    const pick = (xs: number[]) => (f: number) =>
      (xs.length ? xs[Math.min(xs.length - 1, Math.floor(f * xs.length))] : NaN);
    const q = pick(sorted);
    const vq = pick(vis);
    const hq = pick(hullSorted);
    const frq = pick(frameSorted);
    const fq = pick(inF);
    const inBand = (xs: number[]) =>
      (xs.length ? (xs.filter((x) => x <= ACCEPT_BAND_M).length / xs.length) * 100 : NaN);
    const within = inBand(sorted);

    far.sort((a, b) => Math.abs(b.m) - Math.abs(a.m));
    return {
      visible: {
        minDiff: VISIBLE_DIFF,
        changedPct: (vis.length / d.n) * 100,
        withinPct: vis.length ? (vis.filter((x) => x <= ACCEPT_BAND_M).length / vis.length) * 100 : NaN,
        samples: vis.length,
        p50M: vq(0.5),
        p95M: vq(0.95),
        p99M: vq(0.99),
        maxM: vis.length ? vis[vis.length - 1] : NaN,
        meanM: vis.length ? vis.reduce((a, b) => a + b, 0) / vis.length : NaN,
      },
      withinPct: within,
      far: far.slice(0, 12),
      farInFrame: far.filter((f) => !f.margin).slice(0, 24),
      poly: polyGround.map((q2) => [+q2[0].toFixed(2), +q2[1].toFixed(2)]),
      farOnTapePct: dists.length ? (onTapeFar / dists.length) * 100 : NaN,
      beyond: far.length,
      beyondAtFrameEdge: farAtFrameEdge,
      p50M: q(0.5),
      p90M: q(0.9),
      p95M: q(0.95),
      changedPct: d.pct,
      maxM: sorted.length ? sorted[sorted.length - 1] : NaN,
      p99M: q(0.99),
      meanM: sorted.length ? sorted.reduce((a, b) => a + b, 0) / sorted.length : NaN,
      samples: sorted.length,
      excluded,
      edgePoints: edgeCount,
      bandM: STIPPLE_BAND_M,
      acceptBandM: ACCEPT_BAND_M,
      bandMatchesDesign: STIPPLE_BAND_M === ACCEPT_BAND_M,
      hull: {
        withinPct: inBand(hullSorted),
        p95M: hq(0.95),
        maxM: hullSorted.length ? hullSorted[hullSorted.length - 1] : NaN,
      },
      frameOnly: {
        withinPct: inBand(frameSorted),
        p95M: frq(0.95),
        p99M: frq(0.99),
        maxM: frameSorted.length ? frameSorted[frameSorted.length - 1] : NaN,
      },
      inFrame: {
        marginPx: FRAME_MARGIN_PX,
        dropped: sorted.length - inF.length,
        samples: inF.length,
        withinPct: inBand(inF),
        p95M: fq(0.95),
        p99M: fq(0.99),
        maxM: inF.length ? inF[inF.length - 1] : NaN,
        meanM: inF.length ? inF.reduce((a, b) => a + b, 0) / inF.length : NaN,
      },
    };
  }

  /**
   * Accept (4b): two frames one centimetre of dolly apart, GRADED ON THE STIPPLE BAND ONLY
   * (ERRATA 2026-12-03 18:24).
   *
   * The band is the population accept (4a) grades: every pixel the stipple moves by more than
   * 2 bytes at the base camera (stipple on vs off, the same `diffPx(on, off, 2)`). `d8` / `d32`
   * are the share of THOSE pixels that change by more than 8 / 32 bytes between the two dolly
   * frames. Over the whole frame the same 1 cm also moves every outline and grain pixel, and a
   * stipple that crawled across its whole band would still read under 2 % of a frame it covers
   * 1 % of — the old figure could not fail. `frame8` keeps that old number on the record.
   *
   * `control: true` is the POSITIVE CONTROL: frame b is drawn with the stipple's Worley swapped
   * for a different-seed tile — a stipple that does not hold still — and must read far above
   * the rigid shift below.
   *
   * THE FLOOR IS A RIGID SUB-PIXEL RASTER SHIFT (1b-b-r verifier, must-fix 2). A pattern
   * glued to the receiver still moves on screen when the lens dollies, and a 1-px stipple
   * re-rasterised half a pixel over changes most of its pixels by more than 8 bytes. `rigid`
   * re-renders frame a with the WHOLE RASTER moved by the dolly's own median band motion —
   * `camera.setViewOffset`, no change to the world, so the stipple is world-stuck by
   * construction — once in the dolly's direction (`same`) and once against it (`opposite`).
   * That is what a perfectly stable stipple scores at this motion. `d8 / rigid8` near 1 is a
   * stipple at the floor; the swapped-spray control's ratio must be far above it.
   *
   * `zoom` IS THE SAME CONTROL AT FIRST ORDER. A dolly is not a translation: points move
   * radially from the principal point by r · δ / depth, so far from the frame's centre the motion
   * differs from the median by more than the median itself (at 1920 d2 the band's mean residual
   * against the median is 0.154 px on a 0.17 px median). `zoom` fits Δp = s · (p − c) + t to
   * the band's own motion vectors and re-renders frame a through `setViewOffset` scaled by
   * 1 + s and shifted by t — still no world change, so still world-stuck by construction — and
   * `vsZoom8` is the dolly against that. `setViewOffset` also SETS `camera.aspect` to
   * fullWidth / fullHeight; both controls keep it at the lens's own cssW / cssH and restore it.
   * Two swaps are
   * reported: `control: true` (a different-seed Worley in the dollied frame — same statistics,
   * different speckle) and, on every call, `swapGrain8` (the verifier's: the spray tile replaced
   * by the GRAIN tile, no motion, which also moves the band's mean).
   *
   * WHAT IT REPLACES. The 1b-b-r build graded against `floor8`: frame a BILINEARLY RESAMPLED
   * by the same motion. A resample of the rendered frame is not a re-rasterisation; it smooths
   * the very speckle it is meant to predict, and it understated the floor 2.5–3× (the
   * verifier's rigid shift scored 24.1–24.5 % on the 1440 d2 band where floor8 read 9.76).
   */
  function dollyDiff(metres = 0.01, opts: { control?: boolean } = {}): {
    d8: number; d32: number; meanAbs: number; metres: number; bandPx: number; frame8: number; control: boolean;
    /** The dolly's median image motion on the band, in buffer px (x right, y up), and its length. */
    motion: [number, number]; motionPx: number;
    /** The rigid-shift floor: d8 / d32 of frame a against itself re-rendered shifted. */
    rigid: { same: { d8: number; d32: number }; opposite: { d8: number; d32: number } };
    /** `d8 / rigid.same.d8`: ≈ 1 for a world-stuck stipple; the control must read far above. */
    vsRigid8: number;
    /** The first-order (zoom + shift) control, its fit, and the dolly against it. */
    zoom: { d8: number; d32: number; s: number; t: [number, number]; residualPx: number; rigidResidualPx: number };
    vsZoom8: number;
    /** The verifier's control: frame a with the spray tile swapped for the grain tile, no motion. */
    swapGrain8: number; swapGrainVsRigid8: number;
  } {
    const was = inkUniforms.uStipple.value;
    setStippleEnabled(false);
    const off = framebuffer();
    setStippleEnabled(true);
    const a = framebuffer();
    camera.position.copy(baseCam).addScaledVector(camFwd, metres);
    camera.updateMatrixWorld(true);
    const keepTex = inkUniforms.uWorleyTex.value;
    let swapped: THREE.DataTexture | null = null;
    if (opts.control) {
      swapped = createWorleyTexture({ seed: 0x0badc0de });
      inkUniforms.uWorleyTex.value = swapped;
    }
    const b = framebuffer();
    inkUniforms.uWorleyTex.value = keepTex;
    swapped?.dispose();
    camera.position.copy(baseCam);
    camera.updateMatrixWorld(true);
    const nan2 = { d8: NaN, d32: NaN };
    const nil = {
      d8: NaN, d32: NaN, meanAbs: NaN, metres, bandPx: 0, frame8: NaN, control: !!opts.control,
      motion: [NaN, NaN] as [number, number], motionPx: NaN,
      rigid: { same: nan2, opposite: nan2 }, vsRigid8: NaN, swapGrain8: NaN, swapGrainVsRigid8: NaN,
      zoom: { d8: NaN, d32: NaN, s: NaN, t: [NaN, NaN] as [number, number], residualPx: NaN, rigidResidualPx: NaN },
      vsZoom8: NaN,
    };
    const band = a && off ? diffPx(a, off, 2).idx : [];
    if (!a || !b || !off || !band.length) {
      inkUniforms.uStipple.value = was;
      return nil;
    }

    // The band's receiver points, through both lenses (every 13th pixel is plenty for a median).
    const mvx: number[] = [];
    const mvy: number[] = [];
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k < band.length; k += 13) {
      const i = band[k];
      const hit = receiverAt(i % a.w, Math.floor(i / a.w), a.h);
      if (hit) pts.push(hit.p);
    }
    const p0 = pts.map((p) => p.clone().project(camera));
    camera.position.copy(baseCam).addScaledVector(camFwd, metres);
    camera.updateMatrixWorld(true);
    pts.forEach((p, k) => {
      const q = p.clone().project(camera);
      mvx.push(((q.x - p0[k].x) / 2) * a.w);
      mvy.push(((q.y - p0[k].y) / 2) * a.h);
    });
    camera.position.copy(baseCam);
    camera.updateMatrixWorld(true);
    const med = (v: number[]) => { const t = [...v].sort((x, y) => x - y); return t.length ? t[t.length >> 1] : 0; };
    const mx = med(mvx);
    const my = med(mvy);

    /** Share of the band changed by more than 8 / 32 bytes between two frames. */
    const onBand = (p: Px, q: Px): { d8: number; d32: number; meanAbs: number } => {
      let c8 = 0;
      let c32 = 0;
      let sum = 0;
      for (const i of band) {
        const o = i * 4;
        const d = Math.max(
          Math.abs(p.buf[o] - q.buf[o]),
          Math.abs(p.buf[o + 1] - q.buf[o + 1]),
          Math.abs(p.buf[o + 2] - q.buf[o + 2]),
        );
        sum += d;
        if (d > 8) c8 += 1;
        if (d > 32) c32 += 1;
      }
      return { d8: (c8 / band.length) * 100, d32: (c32 / band.length) * 100, meanAbs: sum / band.length };
    };

    // The rigid shift, stipple ON, real spray. setViewOffset's window moves right / down by its
    // offset, so the CONTENT moves by (−x, +y) in buffer px with y up: `same` moves it by
    // (mx, my), the dolly's own motion; `opposite` by (−mx, −my).
    const shifted = (sgn: number): { d8: number; d32: number } => {
      camera.setViewOffset(cssW, cssH, (-sgn * mx) / dpr, (sgn * my) / dpr, cssW, cssH);
      camera.updateProjectionMatrix();
      const s = framebuffer();
      camera.clearViewOffset();
      camera.aspect = cssW / cssH;
      camera.updateProjectionMatrix();
      if (!s) return nan2;
      const r = onBand(s, a);
      return { d8: r.d8, d32: r.d32 };
    };
    const rigid = { same: shifted(1), opposite: shifted(-1) };

    // The first-order fit, about the frame centre, in buffer px: least squares for (s, tx, ty)
    // in Δ = s · p + t, p = the sample's NDC position × half the buffer.
    let sxx = 0, sx = 0, sy = 0, sd = 0, smx = 0, smy = 0;
    const n = p0.length;
    const P = p0.map((q) => [(q.x * a.w) / 2, (q.y * a.h) / 2] as const);
    P.forEach(([x, y], k) => {
      sxx += x * x + y * y; sx += x; sy += y; sd += x * mvx[k] + y * mvy[k]; smx += mvx[k]; smy += mvy[k];
    });
    // Normal equations [[sxx, sx, sy], [sx, n, 0], [sy, 0, n]] · (s, tx, ty) = (sd, smx, smy).
    const zs = n > 2 ? (sd - (sx * smx + sy * smy) / n) / (sxx - (sx * sx + sy * sy) / n) : 0;
    const ztx = n > 0 ? (smx - zs * sx) / n : 0;
    const zty = n > 0 ? (smy - zs * sy) / n : 0;
    let res = 0;
    let res0 = 0;
    P.forEach(([x, y], k) => {
      res += Math.hypot(mvx[k] - (zs * x + ztx), mvy[k] - (zs * y + zty));
      res0 += Math.hypot(mvx[k] - mx, mvy[k] - my);
    });
    const fw = cssW * (1 + zs);
    const fh = cssH * (1 + zs);
    const aspect = camera.aspect;
    camera.setViewOffset(fw, fh, (fw - cssW) / 2 - ztx / dpr, (fh - cssH) / 2 + zty / dpr, cssW, cssH);
    camera.updateProjectionMatrix();
    const zf = framebuffer();
    camera.clearViewOffset();
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const zr = zf ? onBand(zf, a) : { d8: NaN, d32: NaN };
    const zoom = {
      d8: zr.d8, d32: zr.d32, s: zs, t: [ztx, zty] as [number, number],
      residualPx: n ? res / n : NaN, rigidResidualPx: n ? res0 / n : NaN,
    };
    const keepSpray = inkUniforms.uWorleyTex.value;
    inkUniforms.uWorleyTex.value = inkUniforms.uGrainTex.value;
    const g = framebuffer();
    inkUniforms.uWorleyTex.value = keepSpray;
    const swapGrain8 = g ? onBand(g, a).d8 : NaN;
    inkUniforms.uStipple.value = was;

    const dolly = onBand(b, a);
    return {
      d8: dolly.d8,
      d32: dolly.d32,
      meanAbs: dolly.meanAbs,
      metres,
      bandPx: band.length,
      frame8: diffPx(a, b, 8).pct,
      control: !!opts.control,
      motion: [mx, my],
      motionPx: Math.hypot(mx, my),
      rigid,
      vsRigid8: dolly.d8 / rigid.same.d8,
      swapGrain8,
      swapGrainVsRigid8: swapGrain8 / rigid.same.d8,
      zoom,
      vsZoom8: dolly.d8 / zoom.d8,
    };
  }

  /**
   * THE GLOW/INK COMPOSITE, read off the real shader at two uniform settings.
   *
   * What it has to prove, and why a frame of this lab cannot:
   *   (a) `inkCov = 0, uGlow = 1, back = 1` is EXACTLY `uGlowColor`, bit-identical to the
   *       build before the 2026-12-03 repair — every §1.8 glow swatch is this case;
   *   (b) `inkCov = 1, uGlow = 1, back = 1` is the INK and not the glow.
   * The lab has no `PRINT_DECAL` material (it is five primitives), so `inkCov` is 0 in every
   * pixel of every frame it renders and the second case is unreachable from a still. This
   * builds the case directly instead: one decal quad, a 2 × 1 alpha texture with one bare
   * texel and one solid texel, a sun pointing INTO the face so `back` is exactly 1, grain and
   * stipple off so nothing perturbs the value afterwards.
   *
   * THE CONTROL IS THE OLD SHADER ITSELF, in the same context and the same frame. `before` is
   * this same material with the one line textually restored to `uGlow * glowBack` (the colour
   * line only: since ERRATA 2026-12-05 05:15 the gate is `glowBack`, and the grain's `shadeK` line
   * carries the same product, so the match is anchored on `color = mix(color, uGlowColor, `); if the two
   * agree on the bare texel and disagree on the inked one, the instrument has detected an
   * induced effect of exactly the size being claimed, and the "bit-identical" half is not a
   * dead read. A mismatch in `patchedLine` means the string substitution missed and every
   * number below is void — it is reported rather than assumed.
   *
   * It carries its OWN renderer, so `renderer.info.programs` (accept 3) never sees these two
   * programs. `inkPaperShaderStats()` does see the decal variant, so call `programs()` in a
   * page load that has not called this.
   */
  function glowInk(): Record<string, unknown> {
    const NEW_LINE = 'color = mix(color, uGlowColor, uGlow * glowBack * (1.0 - inkCov));';
    const OLD_LINE = 'color = mix(color, uGlowColor, uGlow * glowBack);';
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 16;
    const r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setSize(64, 16, false);
    r.setClearColor(0x000000, 1);

    // Two texels: alpha 0 (bare paper) and alpha 255 (solid print). NEAREST, no mips, so the
    // left half of the quad is exactly inkCov 0 and the right half exactly inkCov 1.
    const data = new Uint8Array([255, 255, 255, 0, 255, 255, 255, 255]);
    const tex = new THREE.DataTexture(data, 2, 1, THREE.RGBAFormat);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;

    const printFront = { value: 1 };
    const mat = mats.make({
      lit: LAB_COLOURS.tape,
      bite: BITE.paper,
      grain: 0,
      stipple: false,
      receiveShadow: false,
      glow: true,
      decal: { map: tex, printFront, s0: 0, s1: 1 },
    });
    // The plane's normal is +Z and the camera is at +Z. Pointing uSunDir at −Z puts the sun
    // squarely BEHIND the sheet: ndl = −1, so `back` = 1 − step(0, −1) = 1 and f = 0. This is
    // the hanging face's own geometry, reduced to its essentials.
    //
    // SET BEFORE THE CLONE (ERRATA 2026-12-03 18:24). `ShaderMaterial.clone()` deep-copies its
    // uniforms, so the control arm's `uSunDir` is a SNAPSHOT of the shared one at clone time and
    // never sees a later write: set after the clone, the control rendered at the lab's own sun,
    // where `back` is 0 on this face. `sunAtRender` below reports both arms' value.
    const keep = inkUniforms.uSunDir.value.clone();
    inkUniforms.uSunDir.value.set(0, 0, -1);

    // `Material.clone()` is typed as `Material` in three's d.ts although it returns `this`'s
    // constructor; the cast is the type only, not a behaviour change.
    const before = mat.clone() as THREE.ShaderMaterial;
    before.fragmentShader = mat.fragmentShader.replace(NEW_LINE, OLD_LINE);
    const patchedLine = mat.fragmentShader.includes(NEW_LINE) && before.fragmentShader.includes(OLD_LINE)
      && !before.fragmentShader.includes(NEW_LINE)
      && mat.fragmentShader.length - before.fragmentShader.length === NEW_LINE.length - OLD_LINE.length;

    const scene2 = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    scene2.add(quad);
    // A light is required by `lights: true`; it casts nothing, so USE_SHADOWMAP is undefined
    // and the whole stipple branch compiles out — `shadow` is the literal 1.0.
    const l2 = new THREE.DirectionalLight(0xffffff, 1);
    l2.castShadow = false;
    scene2.add(l2);
    const cam2 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    cam2.position.set(0, 0, 2);
    cam2.lookAt(0, 0, 0);

    const read = (m: THREE.ShaderMaterial): { bare: number[]; ink: number[] } => {
      quad.material = m;
      r.render(scene2, cam2);
      const gl = r.getContext();
      const px = new Uint8Array(4 * 64 * 16);
      gl.readPixels(0, 0, 64, 16, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const at = (x: number, y: number) => {
        const i = (y * 64 + x) * 4;
        return [px[i], px[i + 1], px[i + 2], px[i + 3]];
      };
      return { bare: at(16, 8), ink: at(48, 8) };
    };

    const sunAtRender = {
      now: (mat.uniforms.uSunDir.value as THREE.Vector3).toArray(),
      before: (before.uniforms.uSunDir.value as THREE.Vector3).toArray(),
    };
    const now = read(mat);
    const old = read(before);
    inkUniforms.uSunDir.value.copy(keep);

    // What §1.8 says the bare texel must be: uGlowColor, which is TAPE_GLOW_HEX, encoded.
    const glowHex = new THREE.Color(TAPE_GLOW_HEX);
    const want = [glowHex.r, glowHex.g, glowHex.b].map((v) => Math.round(255 * (
      v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055
    )));
    // What the shade law gives the INKED texel: lit_lin is printInk, f is 0 on a back face,
    // so the survivor is `mix(printInk * 0.26, INK, 0.60) * (1 − 0.38)`.
    const PRINT_INK_LIN = [0.0144, 0.0116, 0.0252];
    const wantInk = PRINT_INK_LIN.map((v, i) => {
      const lin = (v * 0.26 + (WORLD_INK_LINEAR[i] - v * 0.26) * BITE.paper) * (1 - 0.38);
      return Math.round(255 * (lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055));
    });

    const same = (a: number[], b: number[]) => a.every((v, i) => v === b[i]);
    const out = {
      patchedLine,
      sunAtRender,
      bothArmsBackLit: [sunAtRender.now, sunAtRender.before].every((v) => v[0] === 0 && v[1] === 0 && v[2] === -1),
      bare: { now: now.bare, before: old.bare, wantGlowColor: want },
      ink: { now: now.ink, before: old.ink, wantShadeLawInk: wantInk },
      // (a) — the half that must NOT move.
      bareUnchanged: same(now.bare, old.bare),
      bareIsGlowColor: same(now.bare.slice(0, 3), want),
      // (b) — the half that must.
      inkChanged: !same(now.ink, old.ink),
      inkWasGlowBefore: same(old.ink.slice(0, 3), want),
      inkIsNotGlowNow: !same(now.ink.slice(0, 3), want),
      inkMatchesShadeLaw: same(now.ink.slice(0, 3), wantInk),
      inkDeltaBytes: now.ink.slice(0, 3).map((v, i) => v - old.ink[i]),
    };

    quad.geometry.dispose();
    tex.dispose();
    before.dispose();
    mat.dispose();
    r.dispose();
    return out;
  }

  /**
   * ERRATA 2026-12-04 04:37's proof, `&strip=1|2`. `drawsPerFrame` counts the strip mesh's own
   * `onBeforeRender` over ONE main pass; `calls` is `renderer.info.render.calls` for that pass
   * with the strip shown, hidden, and shown without its merged outline, so the mesh's cost is
   * read two independent ways. `colours` is how many distinct inks the 40 instances carry.
   */
  function stripReport(): {
    mode: number; instances: number; colours: number; dithered: number; drawsPerFrame: number;
    calls: { withStrip: number; withoutOutline: number; without: number; meshDelta: number };
    defines: string[]; instancingColor: boolean; inkAttribute: boolean;
  } | null {
    if (!strip || !stripLines || !renderer) return null;
    const r = renderer;
    const main = (): number => {
      camera.near = Math.max(0.05, 0.02 * CAM_DIST);
      camera.far = MAIN_FAR;
      camera.updateProjectionMatrix();
      r.render(scene, camera);
      return r.info.render.calls;
    };
    stripDraws = 0;
    const withStrip = main();
    const drawsPerFrame = stripDraws;
    stripLines.visible = false;
    const withoutOutline = main();
    strip.visible = false;
    const without = main();
    strip.visible = true;
    stripLines.visible = true;
    main();
    const seen = new Set<string>();
    const col = strip.instanceColor;
    if (col) for (let i = 0; i < strip.count; i += 1) seen.add([col.getX(i), col.getY(i), col.getZ(i)].map((v) => v.toFixed(4)).join(','));
    const ink = strip.geometry.getAttribute('instanceInk');
    let dithered = 0;
    if (ink) for (let i = 0; i < strip.count; i += 1) if (ink.getW(i) < 0.999) dithered += 1;
    return {
      mode: stripMode,
      instances: strip.count,
      colours: seen.size,
      dithered,
      drawsPerFrame,
      calls: { withStrip, withoutOutline, without, meshDelta: withoutOutline - without },
      defines: Object.keys((strip.material as THREE.ShaderMaterial).defines ?? {}),
      instancingColor: strip.instanceColor !== null,
      inkAttribute: ink !== undefined,
    };
  }

  function programs(): {
    inkPaper: number; total: number; stats: ReturnType<typeof inkPaperShaderStats>; names: string[];
  } {
    const list = renderer ? [...renderer.info.programs ?? []] : [];
    const names = list.map((p) => (p as unknown as { name?: string }).name ?? '?');
    return {
      inkPaper: names.filter((n) => n === 'InkPaper').length,
      total: list.length,
      stats: inkPaperShaderStats(),
      names,
    };
  }

  /**
   * Accept (6). `checks` is the v1.1 read, kept on the record; it CANNOT fail (see
   * `canvasFontsVerified`). `verified` is ERRATA 2026-12-03 18:24's: membership with status
   * "loaded" AND a `measureText` advance ≥ 2 % off the generic fallback's, per tuple.
   *
   * `control` is its POSITIVE CONTROL, run in the same call: `--r-ff-<ghost>` (default `news`)
   * is overridden on `<html>` with a family no stylesheet declares, the eight tuples are
   * verified again, and the variable is restored. The renamed family's tuples must come back
   * `ok: false` and every other tuple must not move. `checksUnderGhost` is what v1.1's
   * `document.fonts.check()` says about the SAME ghost — the blind spot, measured.
   */
  function fonts(ghost: 'doto' | 'mono' | 'news' | 'hand' | 'stencil' = 'news'): {
    ready: boolean[]; tuples: number; doto: string; newsItalic: string; checks: boolean[]; italicFirst: boolean;
    verified: CanvasFontVerdict[]; ok: boolean;
    control: { ghost: string; stack: string; verified: CanvasFontVerdict[]; ghostFails: boolean; othersHold: boolean; checksUnderGhost: boolean[] };
  } {
    const doto = canvasFont('doto', 850, 24);
    const newsItalic = canvasFont('news', 400, 48, 'italic');
    const checks = typeof document !== 'undefined' && document.fonts
      ? [document.fonts.check(doto), document.fonts.check(newsItalic)]
      : [];
    const verified = canvasFontsVerified();

    const root = document.documentElement;
    const name = `--r-ff-${ghost}`;
    const prior = root.style.getPropertyValue(name);
    const stack = `"rcpt-ghost-${ghost}", ${ghost === 'mono' || ghost === 'doto' ? 'monospace' : 'serif'}`;
    root.style.setProperty(name, stack);
    const ghosted = canvasFontsVerified();
    const g1 = canvasFont(ghost, 400, 48);
    const g2 = canvasFont(ghost, 400, 48, 'italic');
    const checksUnderGhost = document.fonts ? [document.fonts.check(g1), document.fonts.check(g2)] : [];
    if (prior) root.style.setProperty(name, prior);
    else root.style.removeProperty(name);

    const isGhost = (i: number) => CANVAS_FONT_TUPLES[i][0] === ghost;
    return {
      ready: canvasFontsReady(),
      tuples: CANVAS_FONT_TUPLES.length,
      doto,
      newsItalic,
      checks,
      italicFirst: newsItalic.startsWith('italic '),
      verified,
      ok: verified.length === CANVAS_FONT_TUPLES.length && verified.every((v) => v.ok),
      control: {
        ghost,
        stack,
        verified: ghosted,
        ghostFails: ghosted.length > 0 && ghosted.every((v, i) => !isGhost(i) || !v.ok),
        othersHold: ghosted.every((v, i) => isGhost(i) || v.ok === verified[i]?.ok),
        checksUnderGhost,
      },
    };
  }

  function layout(): Record<string, unknown> {
    const at = (n: string) => {
      const p = projectLive(n);
      return p ? [Math.round(p.x), Math.round(p.y)] : null;
    };
    return {
      cssW,
      cssH,
      dpr,
      tier: opts.tier,
      sun: { az: SUN_AZ_DEG, elev: SUN_ELEV_DEG, dir: sun.toArray() },
      camera: { pos: camera.position.toArray(), fov: camera.fov, focal: FOCAL_MM },
      cubeYawDeg: THREE.MathUtils.radToDeg(cubeYaw),
      psiDeg: THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(away.dot(camFwd), -1, 1))),
      /** §1.7 puts the terminator at 0.125, so `lit` has to clear it and `back` has to be < 0. */
      ndl: { back: ndlBack, lit: ndlLit },
      /** Half the frame's width, in metres, at each instrument's own depth. */
      frame: {
        cube: halfWidthAt(CUBE_AT.depth),
        tape: halfWidthAt(TAPE.depth),
        sphere: halfWidthAt(SPHERE_AT.depth),
        card: halfWidthAt(CARD_AT.depth),
      },
      shadow: { ...shadowFit, texelCm: shadowFit.texelM * 100, res: shadowRes },
      solved,
      slot: slot ? { local: slot.local.toArray(), margin: slot.margin } : null,
      screen: {
        'printer.slot': at('printer.slot'),
        'lab.printerBack': at('lab.printerBack'),
        'lab.printerLit': at('lab.printerLit'),
        'tape.mid': at('tape.mid'),
        'lab.tapeShade': at('lab.tapeShade'),
        'lab.groundLit': at('lab.groundLit'),
        'lab.groundShade': at('lab.groundShade'),
        'caller.head': at('caller.head'),
        'sphere.center': at('sphere.center'),
      },
      stippleOn: inkUniforms.uStipple.value,
      resolution: inkUniforms.uResolution.value.toArray(),
    };
  }

  // ---------------------------------------------------------------------
  const world: World = {
    id: 'road',
    scene,
    bgScene,
    camera,
    anchors,
    parts: { printer: cube, tape, ground, sphere, caller: card, horizon: sky, mats },

    async build(ctx: BuildCtx) {
      // DESIGN §5.10: the PAPER line of the loader awaits the eight canvas tuples. Awaiting
      // them HERE is what makes accept (6)'s `document.fonts.check` true before any decal is
      // drawn, and the registry call is the same wiring `road` will use.
      const p = ensureCanvasFonts();
      ctx.registry.add('PAPER', p, { label: () => `canvas fonts (${CANVAS_FONT_TUPLES.length})` });
      await p;
      if (typeof window !== 'undefined') {
        labWindow().__matlab = {
          pairs, census, terminator, lineWidth, stippleBand, dollyDiff, programs, fonts, layout,
          glowInk,
          skySweep,
          strip: stripReport,
          anchors: () => [...anchors.keys()],
        };
      }
    },

    /**
     * Pure in T. The lab has no camera path and no light drift — those are `cam`'s and
     * `road`'s — so the only thing T moves is DESIGN §1.5's day mix, which the table takes
     * from beat 3 (T 24.0) to the end of the drift (T 34.0).
     */
    setTime(T: number) {
      sky.setDay(THREE.MathUtils.clamp((T - 24) / (34 - 24), 0, 1));
    },

    /** Wall-clock: nothing moves unless `window.__dolly` asks for the stipple-stability shot. */
    update() {
      const d = typeof window === 'undefined' ? 0 : Number(labWindow().__dolly ?? 0);
      if (!Number.isFinite(d) || d === 0) {
        if (!camera.position.equals(baseCam)) {
          camera.position.copy(baseCam);
          camera.updateMatrixWorld(true);
          return true;
        }
        return false;
      }
      dollyPhase = (dollyPhase + 1) % 2;
      camera.position.copy(baseCam).addScaledVector(camFwd, dollyPhase === 1 ? d : 0);
      camera.updateMatrixWorld(true);
      return true;
    },

    /** DESIGN §1.7's two depth passes: background near 10 far 2000, clear depth, then the world. */
    render(r: THREE.WebGLRenderer) {
      renderer = r;
      camera.near = 10;
      camera.far = 2000;
      camera.updateProjectionMatrix();
      r.render(bgScene, camera);
      r.clearDepth();
      camera.near = Math.max(0.05, 0.02 * CAM_DIST);
      camera.far = MAIN_FAR;
      camera.updateProjectionMatrix();
      r.render(scene, camera);
    },

    resize(w: number, h: number, nextDpr: number) {
      cssW = w;
      cssH = h;
      dpr = nextDpr;
      camera.aspect = h > 0 ? w / h : REF_W / REF_H;
      // `setFocalLength` reads the aspect, so the 55 mm has to be re-applied, not just kept.
      camera.setFocalLength(FOCAL_MM);
      camera.updateProjectionMatrix();
      // The one shared device-px frame: the grain, the outlines and the hull all read it.
      setLineResolution(w, h, nextDpr);
    },

    setTier(t: Tier) {
      const res = TIER_SHADOW_RES[t];
      light.shadow.mapSize.set(res, res);
      setStippleEnabled(t === 'high' || t === 'mid');
    },
    setData() {},
    start() {},
    stop() {},
    dispose() {
      if (typeof window !== 'undefined') delete labWindow().__matlab;
      for (const m of [cube, ground, tape, sphere, card]) m.geometry.dispose();
      strip?.geometry.dispose();
      sky.dispose();
      anchors.clear();
      scene.clear();
      bgScene.clear();
    },
  };

  return world;
}
