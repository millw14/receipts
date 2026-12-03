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
 *                    `--dpr 2` — see `SPHERE_R`.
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
import { SILHOUETTE_WIDTH_PX, silhouetteFor } from '@/stage/materials/Silhouette';
import { SKY, createSkyDome } from '@/stage/materials/SkyDome';
import {
  CANVAS_FONT_TUPLES,
  canvasFont,
  canvasFontsReady,
  ensureCanvasFonts,
} from '@/stage/textures/canvasText';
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
export const LOOK_AT = new THREE.Vector3(0, 0.9, 0);
export const CAM_DIST = 16;
export const CAM_Y = 3.4;

/**
 * The cube. 2.4 × 3.2 × 4.0 at the origin.
 *
 * DERIVATION OF THE SIZE, which is a census number and not a taste one. Accept (2) wants
 * `midPct ≤ 25` on the whole hole, and the only mid-band surface in DESIGN §1.8's palette is
 * `ground` lit at L* 74.1 — everything else is ink (< 45) or paper (> 78). So the frame has to
 * be mostly cast shadow, cube and sky, with lit road held to about a fifth of it. At 45° to
 * the lens and ~15 m out, the lit face covers 4.0 × 3.2 × 0.707 ≈ 16 % of a 1440 × 900 frame
 * and the back face 2.4 × 3.2 × 0.707 ≈ 9 %; a 3.2 m height throws 3.2 / tan(21.7°) = 8.0 m of
 * shadow, which is what fills the near road. A 7 m-long cube put the lit face over 35 % and
 * the paper census over 50 %.
 */
export const CUBE = { w: 2.4, h: 3.2, d: 4.0 } as const;

/**
 * The sphere's radius, which is set by accept (3) and not chosen.
 *
 * DERIVATION. The terminator is `smoothstep(0.105, 0.125, ndl)`, a band of Δ(N·L) = 0.020. On
 * a sphere, N·L = cos θ, so the band spans Δθ = 0.020 / sin θ_t = 0.020 / 0.9934 = 0.02013 rad
 * at the terminator, and its width across the surface is R · 0.02013. In device pixels that is
 * `0.02013 × R_px`, so a 2 px band is R_px = 99 device px. At DPR 2 and the lens above, the
 * sphere sits 10.8 m out, where one CSS px is 4.77 mm, so R = 0.20 m gives R_px = 84 and a
 * band of 1.69 device px — inside the gate with a fifth to spare, at DPR 2 AND at DPR 1.
 */
export const SPHERE_R = 0.2;
export const SPHERE_AT = new THREE.Vector3(-3.0, SPHERE_R, 5.0);

/** The tape sheet: 2.4 m across the road, 2 cm thick, long enough to cross the whole shadow. */
export const TAPE = { w: 2.4, t: 0.02, len: 22, cx: 3.2, cz: 1.0 } as const;

/** The figure swatch. Big enough that core's 90 px `callerFigure` rect is inside it. */
export const CARD = { w: 2.0, h: 1.6 } as const;
export const CARD_AT = new THREE.Vector3(-3.0, 1.6, -5.0);

/** DESIGN §1.8's palette, the rows this lab draws. Lit values; the law makes the rest. */
export const LAB_COLOURS = {
  ground: '#BDB5AE',
  tape: '#F3F0E8',
  printer: '#D8D3CC',
  skin: '#EDE5DA',
} as const;

/** DESIGN §1.8's tabulated L*, for `pairs()` to print beside what it actually read. */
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

/** Half of core's largest patch side at 1440 × 900: `0.10 × min(w, h) / 2`. */
const PATCH_HALF_PX = 45;
/** Keep a solved anchor's whole rect this far inside the frame. */
const EDGE_MARGIN_PX = 14;
/** …and this far, in metres, from the nearest cast-shadow boundary. */
const SHADOW_MARGIN_M = 0.9;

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
   * The lens azimuth is PERPENDICULAR to the sun's. Rotating the sun's horizontal direction a
   * quarter turn about +Y gives `(−sun.z, 0, sun.x)`, so `dot(viewDir, sun) ≈ 0`: the sun is
   * exactly side-on to the lens. That is what lets ONE frame hold a readable terminator (a
   * backlit sphere puts its terminator on the limb, where it is foreshortened to nothing) and
   * still show a backlit face on the cube, once the cube is yawed below.
   */
  const camDir = new THREE.Vector3(-sun.z, 0, sun.x).normalize();
  const camera = new THREE.PerspectiveCamera(50, REF_W / REF_H, 0.32, 600);
  camera.name = 'matlab.cam';
  camera.filmGauge = FILM_GAUGE_MM;
  camera.setFocalLength(FOCAL_MM);
  camera.position.copy(LOOK_AT).addScaledVector(camDir, -CAM_DIST).setY(CAM_Y);
  camera.lookAt(LOOK_AT);
  camera.updateMatrixWorld(true);

  // --- the cube ("printer") ----------------------------------------------
  /**
   * Yaw. `atan2(−camDir.x, −camDir.z)` is the azimuth of the direction from the subject toward
   * the lens; adding 45° puts one vertical face 45° to the left of it and, 90° away, another
   * 45° to the right. With the sun side-on, one of those two is lit and the other is turned
   * from the sun by the same 45°, so `|N·L|` is 0.657 on both and neither is near the
   * terminator.
   */
  const cubeYaw = Math.atan2(-camDir.x, -camDir.z) + Math.PI / 4;
  const cube = new THREE.Mesh(
    new THREE.BoxGeometry(CUBE.w, CUBE.h, CUBE.d),
    mats.make({ lit: LAB_COLOURS.printer, bite: BITE.structure, grain: GRAIN.clean }),
  );
  cube.name = 'printer.body';
  cube.position.set(0, CUBE.h / 2, 0);
  cube.rotation.y = cubeYaw;
  cube.castShadow = true;
  cube.receiveShadow = true;
  cube.updateMatrixWorld(true);
  scene.add(cube);

  // Which of the two camera-facing faces is lit, and which is turned from the sun. Measured
  // from the matrices rather than asserted, so the probe can print it.
  const faceNormal = (localN: THREE.Vector3) =>
    localN.clone().applyQuaternion(cube.quaternion).normalize();
  const nBack = faceNormal(new THREE.Vector3(0, 0, 1));    // local +Z
  const nLit = faceNormal(new THREE.Vector3(-1, 0, 0));    // local −X
  const ndlBack = nBack.dot(sun);
  const ndlLit = nLit.dot(sun);

  // --- the ground --------------------------------------------------------
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    mats.make({ lit: LAB_COLOURS.ground, bite: BITE.ground, grain: GRAIN.paper }),
  );
  ground.name = 'ground.road';
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.castShadow = false;
  ground.updateMatrixWorld(true);
  scene.add(ground);

  // --- the tape sheet ----------------------------------------------------
  const tape = new THREE.Mesh(
    new THREE.BoxGeometry(TAPE.w, TAPE.t, TAPE.len),
    mats.make({ lit: LAB_COLOURS.tape, bite: BITE.paper, grain: GRAIN.paper }),
  );
  tape.name = 'tape.strip';
  tape.position.set(TAPE.cx, TAPE.t / 2, TAPE.cz);
  tape.receiveShadow = true;
  // A 2 cm sheet lying flat throws a 5 cm sliver. Leaving it off keeps the cube the lab's ONE
  // caster, which is what makes `stippleBand()`'s distance-to-the-shadow-edge metric exact.
  tape.castShadow = false;
  tape.updateMatrixWorld(true);
  scene.add(tape);
  const tapeTopY = TAPE.t;

  // --- the sphere (the terminator instrument) ----------------------------
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(SPHERE_R, 96, 64),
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
  sphere.position.copy(SPHERE_AT);
  sphere.castShadow = true;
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
  card.position.copy(CARD_AT);
  /**
   * The swatch faces the BISECTOR of "toward the lens" and "toward the sun", so `N·L` and
   * `N·V` are both cos 45° = 0.707: well inside the lit side of the terminator and presented
   * at 71 % of its own area, which is what holds core's 90 px `callerFigure` rect inside a
   * 2.0 × 1.6 m card at 20 m.
   */
  const cardNormal = camDir.clone().negate().add(sun).normalize();
  card.lookAt(CARD_AT.clone().add(cardNormal));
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

  // --- the shadow frustum, fitted and snapped to whole texels ------------
  /**
   * DESIGN §3.4: "the light-space ortho box is the AABB's bounds in light space, snapped to
   * whole texels, which is what stops the shadow edge from crawling as the box lerps". The lab
   * has one static key, so it is fitted once over the casters AND the receiving region — the
   * cube, the sphere, and the ground out to the far edge of the cube's own shadow.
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
    corners.push(SPHERE_AT.clone().addScalar(SPHERE_R), SPHERE_AT.clone().addScalar(-SPHERE_R));
    // The receiving region: every corner's shadow on the two receiving planes.
    const drop = new THREE.Vector3();
    const all = [...corners];
    for (const c of corners) all.push(dropToPlane(c, sun, 0, drop).clone());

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
    cam.far = 140;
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
          dropToPlane(c, sun, planeY, drop);
          out.push([drop.x, drop.z]);
        }
      }
    }
    return convexHull(out);
  }
  const polyGround = shadowPoly(0);
  const polyTape = shadowPoly(tapeTopY);

  // ---------------------------------------------------------------------
  // projection helpers, in the REFERENCE frame, so one solve serves both artboards
  // ---------------------------------------------------------------------
  const hSlope = (0.5 * FILM_GAUGE_MM) / FOCAL_MM;                       // fixed by the gauge
  const vSlopeWide = (0.5 * (FILM_GAUGE_MM / REF_ASPECT_WIDE)) / FOCAL_MM; // the TIGHTER field
  const camRight = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  const camFwd = new THREE.Vector3();
  camera.matrixWorld.extractBasis(camRight, camUp, camFwd);
  camFwd.negate();                                                        // three looks down −z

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
        SPHERE_AT.clone().addScalar(-SPHERE_R),
        SPHERE_AT.clone().addScalar(SPHERE_R),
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

  // --- the solver --------------------------------------------------------
  const tapeX0 = TAPE.cx - TAPE.w / 2;
  const tapeX1 = TAPE.cx + TAPE.w / 2;
  const tapeZ0 = TAPE.cz - TAPE.len / 2;
  const tapeZ1 = TAPE.cz + TAPE.len / 2;
  const onTape = (x: number, z: number, inset: number) =>
    x >= tapeX0 + inset && x <= tapeX1 - inset && z >= tapeZ0 + inset && z <= tapeZ1 - inset;

  /** The sphere's own contact shadow, excluded from every ground solve and reported as such. */
  const sphereShadowAt = dropToPlane(SPHERE_AT, sun, 0, new THREE.Vector3());
  const SPHERE_SHADOW_KEEPOUT_M = 2.5;

  interface Solved { x: number; z: number; margin: number; samples: number }

  /**
   * Find the point on `surface` in lighting state `wantShade` whose whole readback rect lies
   * on that one surface in that one state, as far from the shadow boundary and the frame edge
   * as the scene allows. The rect's five probe points (centre and corners) are UNPROJECTED
   * back onto the surface, which is exactly what the readback will integrate.
   */
  function solve(surface: 'ground' | 'tape', wantShade: boolean, halfPx = PATCH_HALF_PX): Solved | null {
    const planeY = surface === 'tape' ? tapeTopY : 0;
    const poly = surface === 'tape' ? polyTape : polyGround;
    let best: Solved | null = null;

    const xs = surface === 'tape' ? [tapeX0 + 0.4, tapeX1 - 0.4] : [-13, 15];
    const zs = surface === 'tape' ? [tapeZ0 + 0.4, tapeZ1 - 0.4] : [-15, 15];

    for (let x = xs[0]; x <= xs[1]; x += 0.25) {
      for (let z = zs[0]; z <= zs[1]; z += 0.25) {
        if (surface === 'tape' && !onTape(x, z, 0.35)) continue;
        if (surface === 'ground' && onTape(x, z, -0.6)) continue;
        const p = new THREE.Vector3(x, planeY, z);
        const s = projectRef(p);
        if (!Number.isFinite(s.x)) continue;
        if (s.x < halfPx + EDGE_MARGIN_PX || s.x > REF_W - halfPx - EDGE_MARGIN_PX) continue;
        if (s.y < halfPx + EDGE_MARGIN_PX || s.y > REF_H - halfPx - EDGE_MARGIN_PX) continue;
        if (occluded(p)) continue;

        // The rect's five probe points, unprojected back onto this surface.
        let ok = true;
        let margin = Infinity;
        let samples = 0;
        for (const [dx, dy] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
          const q = planeHitRef(s.x + dx * halfPx, s.y + dy * halfPx, planeY);
          if (!q) { ok = false; break; }
          if (surface === 'tape' ? !onTape(q.x, q.z, 0.08) : onTape(q.x, q.z, -0.45)) { ok = false; break; }
          if (occluded(q)) { ok = false; break; }
          const sd = hullSignedDist(poly, q.x, q.z);
          if (wantShade ? sd < SHADOW_MARGIN_M : -sd < SHADOW_MARGIN_M) { ok = false; break; }
          if (surface === 'ground' && !wantShade) {
            const dSph = Math.hypot(q.x - sphereShadowAt.x, q.z - sphereShadowAt.z);
            if (dSph < SPHERE_SHADOW_KEEPOUT_M) { ok = false; break; }
          }
          margin = Math.min(margin, Math.abs(sd));
          samples += 1;
        }
        if (!ok || samples < 5) continue;
        if (!best || margin > best.margin) best = { x, z, margin, samples };
      }
    }
    return best;
  }

  const solved = {
    groundLit: solve('ground', false),
    groundShade: solve('ground', true),
    tapeLit: solve('tape', false, 36),      // core's `tapeFace` is 0.08 × 900 / 2 = 36 px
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
  function solveSlot(): { local: THREE.Vector3; margin: number } | null {
    const hz = CUBE.d / 2;
    const planeN = nBack;
    const planeO = new THREE.Vector3(0, 0, hz).applyMatrix4(cube.matrixWorld);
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

    for (let u = -CUBE.w / 2 + 0.05; u <= CUBE.w / 2 - 0.05; u += 0.05) {
      for (let v = 0.1; v <= CUBE.h - 0.1; v += 0.05) {
        const local = new THREE.Vector3(u, v - CUBE.h / 2, hz);
        const world = local.clone().applyMatrix4(cube.matrixWorld);
        const s = projectRef(world);
        if (!Number.isFinite(s.x)) continue;
        let ok = true;
        let margin = Infinity;
        for (const [dx, dy] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
          const q = hitFace(s.x + dx * half, s.y + 1.2 * side + dy * half);
          if (!q) { ok = false; break; }
          const ql = q.clone().applyMatrix4(invCube);
          const mx = CUBE.w / 2 - Math.abs(ql.x);
          const my = CUBE.h / 2 - Math.abs(ql.y);
          if (mx < 0.03 || my < 0.03) { ok = false; break; }
          margin = Math.min(margin, mx, my);
        }
        if (ok && (!best || margin > best.margin)) best = { local, margin };
      }
    }
    return best;
  }
  const slot = solveSlot();
  anchor('printer.slot', (slot?.local ?? new THREE.Vector3(0, CUBE.h / 2 - 0.3, CUBE.d / 2))
    .clone().applyMatrix4(cube.matrixWorld), scene);

  // The two faces' own swatch anchors: the centre of each face, which is 45° on and flat.
  anchor('lab.printerBack', new THREE.Vector3(0, 0, CUBE.d / 2).applyMatrix4(cube.matrixWorld));
  anchor('lab.printerLit', new THREE.Vector3(-CUBE.w / 2, 0, 0).applyMatrix4(cube.matrixWorld));

  anchor('caller.head', CARD_AT.clone());
  anchor('sphere.center', SPHERE_AT.clone());

  /**
   * A solver that found nothing must still leave the anchor in the map: core's
   * `patch('tapeFace')` returning `null` reads as "the anchor is off screen", which hides the
   * real failure. The fallback is the geometric guess the solver was there to replace, and
   * `layout().solved` reports a `null` beside it so the gate can see which one was used.
   */
  const GUESS: Record<string, THREE.Vector3> = {
    tapeLit: new THREE.Vector3(TAPE.cx, tapeTopY, TAPE.cz + 8),
    tapeShade: new THREE.Vector3(TAPE.cx, tapeTopY, TAPE.cz),
    groundLit: new THREE.Vector3(6.5, 0, 9),
    groundShade: new THREE.Vector3(6.5, 0, 0),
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
  function skySwatch(elevDeg = 0.75, sidePx = 40): Swatch | null {
    // A point on the dome at that elevation, in the lens's own azimuth, then projected live.
    const az = Math.atan2(camFwd.x, -camFwd.z);
    const el = THREE.MathUtils.degToRad(elevDeg);
    const dir = new THREE.Vector3(
      Math.cos(el) * Math.sin(az),
      Math.sin(el),
      -Math.cos(el) * Math.cos(az),
    );
    const far = camera.position.clone().addScaledVector(dir, 1700).project(camera);
    const cx = (far.x * 0.5 + 0.5) * cssW;
    const cy = (-far.y * 0.5 + 0.5) * cssH;
    // Slide left, away from the cube, into clear sky; the cube is on the lens axis.
    const x = Math.round(Math.max(sidePx, cssW * 0.06));
    const rect = { x, y: Math.round(cy - sidePx / 2), w: sidePx, h: sidePx };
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
    push(swatchAt('tape.lit', 'tape.mid', 48));
    push(swatchAt('tape.shade', 'lab.tapeShade', 48));
    push(swatchAt('ground.lit', 'lab.groundLit', 48));
    push(swatchAt('ground.shade', 'lab.groundShade', 48));
    push(swatchAt('printer.lit', 'lab.printerLit', 48));
    push(swatchAt('printer.back', 'lab.printerBack', 48));
    push(swatchAt('skin.lit', 'caller.head', 48));
    push(skySwatch());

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
    addPair('printerBack/skyHor', 'sky.hor', 'printer.back', 5.0, 0);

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
   * The terminator, in DEVICE px.
   *
   * One device-pixel row at a time across the sphere's upper disc: find the row's darkest and
   * brightest plateau, then the span over which L* crosses from 10 % to 90 % of that step. A
   * row cuts the terminator obliquely wherever the curve is not vertical, so the SMALLEST
   * widths are the ones measured perpendicular to it; `p10` is the headline and `full` is the
   * 10–90 span divided by 0.7746, which is the fraction of a `smoothstep` that lies between
   * its own 10 % and 90 % points — i.e. the width of the whole 0.105 → 0.125 band.
   */
  function terminator(): {
    rows: number; min: number; p10: number; median: number; full: number; predicted: number; radiusPx: number;
  } {
    const c = projectLive('sphere.center');
    const empty = { rows: 0, min: NaN, p10: NaN, median: NaN, full: NaN, predicted: NaN, radiusPx: NaN };
    if (!c || !renderer) return empty;
    const dist = camera.position.distanceTo(SPHERE_AT);
    const mpp = (2 * dist * vSlopeWide) / cssH;                 // metres per CSS px
    const rPx = (SPHERE_R / mpp) * dpr;                          // device px
    const box = Math.ceil(rPx / dpr) + 6;
    const p = readRect(Math.round(c.x - box), Math.round(c.y - box), box * 2, box * 2);
    if (!p) return empty;

    const Lat = (ix: number, iy: number) => {
      const o = ((p.h - 1 - iy) * p.w + ix) * 4;                 // buf is bottom-up
      return lStar(luminance(srgbToLinear(p.buf[o]), srgbToLinear(p.buf[o + 1]), srgbToLinear(p.buf[o + 2])));
    };

    const widths: number[] = [];
    const cxPx = p.w / 2;
    const cyPx = p.h / 2;
    /**
     * Rows are scanned STRICTLY INSIDE the disc, inset `LIMB_INSET` device px. The sphere's
     * limb is a hard step against the road (a 96 × 64 sphere's facet angle is 3.75°, so
     * DESIGN §1.7's 35° threshold draws no outline on it) and that step is ~1 px wide — it
     * would otherwise be the narrowest "transition" in every row and the measurement would
     * report the aliasing of the silhouette instead of the terminator.
     *
     * Only the upper 80 % of the disc is used: a sphere resting on the road carries its own
     * contact shadow at the bottom, which is the shadow map and not the analytic law.
     */
    const LIMB_INSET = 3;
    for (let iy = 1; iy < p.h - 1; iy += 1) {
      const dy = iy - cyPx;
      if (dy > rPx * 0.1) continue;                     // upper part of the disc only
      const halfSpan = Math.sqrt(Math.max(rPx * rPx - dy * dy, 0)) - LIMB_INSET;
      if (halfSpan < 6) continue;
      const x0 = Math.max(Math.ceil(cxPx - halfSpan), 0);
      const x1 = Math.min(Math.floor(cxPx + halfSpan), p.w - 1);
      if (x1 - x0 < 8) continue;

      const row: number[] = [];
      for (let ix = x0; ix <= x1; ix += 1) row.push(Lat(ix, iy));
      let lo = Infinity;
      let hi = -Infinity;
      for (const L of row) { lo = Math.min(lo, L); hi = Math.max(hi, L); }
      if (hi - lo < 25) continue;                       // no two-ink step inside this row
      const t10 = lo + 0.1 * (hi - lo);
      const t90 = lo + 0.9 * (hi - lo);
      // The narrowest contiguous run that lies strictly between the two thresholds.
      let bestRun = Infinity;
      let run = 0;
      for (let k = 0; k < row.length; k += 1) {
        if (row[k] > t10 && row[k] < t90) run += 1;
        else { if (run > 0) bestRun = Math.min(bestRun, run); run = 0; }
      }
      if (run > 0) bestRun = Math.min(bestRun, run);
      if (Number.isFinite(bestRun)) widths.push(bestRun);
    }
    if (widths.length === 0) return { ...empty, radiusPx: rPx };
    widths.sort((a, b) => a - b);
    const pick = (q: number) => widths[Math.min(widths.length - 1, Math.floor(q * widths.length))];
    const p10 = pick(0.1);
    return {
      rows: widths.length,
      min: widths[0],
      p10,
      median: pick(0.5),
      full: p10 / 0.7746,
      // 0.020 of N·L across the band, over sin(theta_t) = 0.9934 — see SPHERE_R.
      predicted: (0.02 / 0.9934) * rPx,
      radiusPx: rPx,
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
    widths: number[]; median: number; mean: number;
  } {
    const ink = new THREE.Color(OUTLINE_HEX);
    const inkByte = [ink.r, ink.g, ink.b].map((c) => {
      const s = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
      return s * 255;
    });
    const widths: number[] = [];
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
      const vals: number[][] = [];
      for (let k = -reach; k <= reach; k += 1) {
        const sx = cx + nx * k;
        const sy = cy + ny * k;
        const p = readRect(sx / dpr, sy / dpr, 1 / dpr, 1 / dpr, k === -reach);
        if (!p) { vals.length = 0; break; }
        vals.push([p.buf[0], p.buf[1], p.buf[2]]);
      }
      if (vals.length !== 2 * reach + 1) continue;

      const first = vals[0];
      const last = vals[vals.length - 1];
      let width = 0;
      for (let k = 0; k < vals.length; k += 1) {
        const f = k / (vals.length - 1);
        let num = 0;
        let den = 0;
        for (let c = 0; c < 3; c += 1) {
          const base = first[c] + (last[c] - first[c]) * f;
          num += base - vals[k][c];
          den += base - inkByte[c];
        }
        if (den > 1) width += Math.min(Math.max(num / den, 0), 1);
      }
      widths.push(width);
    }
    widths.sort((x, y) => x - y);
    return {
      widths,
      median: widths.length ? widths[Math.floor(widths.length / 2)] : NaN,
      mean: widths.length ? widths.reduce((x, y) => x + y, 0) / widths.length : NaN,
    };
  }

  function lineWidth(): {
    dpr: number;
    prop: { want: number; median: number; mean: number; widths: number[] };
    figure: { want: number; median: number; mean: number; widths: number[] };
    thresholds: { prop: number; figure: number };
    segments: { prop: number; figure: number };
  } {
    // A prop edge: the tape sheet's far long edge, tape over road, running down the lab.
    const tz0 = Math.max(tapeZ0, -8);
    const tz1 = Math.min(tapeZ1, 10);
    const propEdge = measureLine(
      new THREE.Vector3(tapeX1, tapeTopY, tz0),
      new THREE.Vector3(tapeX1, tapeTopY, tz1),
    );
    // A figure edge: the swatch card's top edge, card over whatever is behind it.
    const half = new THREE.Vector3(CARD.w / 2, CARD.h / 2, 0);
    const figEdge = measureLine(
      new THREE.Vector3(-half.x, half.y, 0).applyMatrix4(card.matrixWorld),
      new THREE.Vector3(half.x, half.y, 0).applyMatrix4(card.matrixWorld),
    );
    return {
      dpr,
      prop: { want: WIDTH.prop, ...propEdge },
      figure: { want: WIDTH.figure, ...figEdge },
      thresholds: { prop: THRESHOLD_PROP_DEG, figure: THRESHOLD_FIGURE_DEG },
      segments: { prop: outlineSegments(propLines), figure: outlineSegments(figureLines) },
    };
  }

  function framebuffer(): Px | null {
    return readRect(0, 0, cssW, cssH);
  }

  function diffPx(a: Px, b: Px, threshold: number): { pct: number; meanAbs: number; idx: number[] } {
    const n = Math.min(a.w * a.h, b.w * b.h);
    let changed = 0;
    let sum = 0;
    const idx: number[] = [];
    for (let i = 0; i < n; i += 1) {
      const o = i * 4;
      const d = Math.max(
        Math.abs(a.buf[o] - b.buf[o]),
        Math.abs(a.buf[o + 1] - b.buf[o + 1]),
        Math.abs(a.buf[o + 2] - b.buf[o + 2]),
      );
      sum += d;
      if (d > threshold) { changed += 1; idx.push(i); }
    }
    return { pct: (changed / n) * 100, meanAbs: sum / n, idx };
  }

  /**
   * Accept (4), first half: the stipple is visible ONLY within 1.0 m of a cast-shadow edge.
   *
   * Render the frame with the stipple on and with it off, take every pixel the stipple
   * changed, unproject it onto the road, and report its distance to the cube's shadow
   * boundary — which is the exact convex polygon above, not an estimate. Pixels near the
   * sphere's own contact shadow are excluded and counted.
   */
  function stippleBand(): {
    changedPct: number; maxM: number; p99M: number; meanM: number; samples: number; excluded: number; bandM: number;
  } {
    const was = inkUniforms.uStipple.value;
    setStippleEnabled(true);
    const on = framebuffer();
    setStippleEnabled(false);
    const off = framebuffer();
    inkUniforms.uStipple.value = was;
    const nil = { changedPct: 0, maxM: NaN, p99M: NaN, meanM: NaN, samples: 0, excluded: 0, bandM: 1 };
    if (!on || !off) return nil;

    const d = diffPx(on, off, 2);
    const dists: number[] = [];
    let excluded = 0;
    const dir = new THREE.Vector3();
    for (const i of d.idx) {
      const ix = i % on.w;
      const iy = Math.floor(i / on.w);
      // Device px (bottom-up) back to CSS px (top-down).
      const sx = (ix + 0.5) / dpr;
      const sy = (on.h - 1 - iy + 0.5) / dpr;
      const nx = (sx / cssW) * 2 - 1;
      const ny = 1 - (sy / cssH) * 2;
      dir.set(nx, ny, 0.5).unproject(camera).sub(camera.position).normalize();
      if (Math.abs(dir.y) < 1e-6) continue;
      // The stipple only ever lands on a receiver, and both receivers are horizontal.
      for (const planeY of [tapeTopY, 0]) {
        const t = (planeY - camera.position.y) / dir.y;
        if (t <= 0) continue;
        const qx = camera.position.x + dir.x * t;
        const qz = camera.position.z + dir.z * t;
        const isTape = onTape(qx, qz, 0);
        if ((planeY === tapeTopY) !== isTape) continue;
        if (Math.hypot(qx - sphereShadowAt.x, qz - sphereShadowAt.z) < SPHERE_SHADOW_KEEPOUT_M) {
          excluded += 1;
          break;
        }
        dists.push(Math.abs(hullSignedDist(isTape ? polyTape : polyGround, qx, qz)));
        break;
      }
    }
    dists.sort((a, b) => a - b);
    const q = (f: number) => (dists.length ? dists[Math.min(dists.length - 1, Math.floor(f * dists.length))] : NaN);
    return {
      changedPct: d.pct,
      maxM: dists.length ? dists[dists.length - 1] : NaN,
      p99M: q(0.99),
      meanM: dists.length ? dists.reduce((a, b) => a + b, 0) / dists.length : NaN,
      samples: dists.length,
      excluded,
      bandM: 1,
    };
  }

  /** Accept (4), second half: two frames one centimetre of dolly apart. */
  function dollyDiff(metres = 0.01): { d8: number; d32: number; meanAbs: number; metres: number } {
    const a = framebuffer();
    camera.position.copy(baseCam).addScaledVector(camFwd, metres);
    camera.updateMatrixWorld(true);
    const b = framebuffer();
    camera.position.copy(baseCam);
    camera.updateMatrixWorld(true);
    if (!a || !b) return { d8: NaN, d32: NaN, meanAbs: NaN, metres };
    const r8 = diffPx(a, b, 8);
    const r32 = diffPx(a, b, 32);
    return { d8: r8.pct, d32: r32.pct, meanAbs: r8.meanAbs, metres };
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

  function fonts(): {
    ready: boolean[]; tuples: number; doto: string; newsItalic: string; checks: boolean[]; italicFirst: boolean;
  } {
    const doto = canvasFont('doto', 850, 24);
    const newsItalic = canvasFont('news', 400, 48, 'italic');
    const checks = typeof document !== 'undefined' && document.fonts
      ? [document.fonts.check(doto), document.fonts.check(newsItalic)]
      : [];
    return {
      ready: canvasFontsReady(),
      tuples: CANVAS_FONT_TUPLES.length,
      doto,
      newsItalic,
      checks,
      italicFirst: newsItalic.startsWith('italic '),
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
      ndl: { back: ndlBack, lit: ndlLit },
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
      camera.far = 600;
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
      sky.dispose();
      anchors.clear();
      scene.clear();
      bgScene.clear();
    },
  };

  return world;
}
