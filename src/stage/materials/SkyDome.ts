/**
 * src/stage/materials/SkyDome.ts — the paper sky and the sun disc. Owner `mat`.
 *
 * DESIGN §1.5's "Sky dome" block, which is the whole spec:
 *
 *   r 1900. The ramp is **compressed**, because the hero hole shows only 0–6.5° of sky and
 *   the old 0°/30°/zenith ramp read as flat:
 *
 *   | Stop          | Elevation     | Colour                                              |
 *   | Horizon band  | 0 – 1.5°      | `sky.hor` `#EFEBF1`, tinted toward `sky.haze`
 *   |               |               | `#DCD3E8` across the band                           |
 *   | Mid           | 10°           | `sky.mid` `#E4DFEC`                                 |
 *   | Top           | 40° and above | `sky.top` `#D9D3E6`                                 |
 *
 *   Day mix: from beat 3 the zenith lerps toward `sky.topDay` `#E7E3F0` with the light
 *   drift's normalised `u`.
 *   - **Sun disc.** 2.2° wide, `sun` `#FFFDF6`, with a 6° halo at alpha **.20**.
 *   - **Haze.** `mix(color, sky.hor, 1 − exp(−d/900))` on the background pass only.
 *
 * THE SKY IS PAPER-LIGHT (§1.5): violet appears only in the 1.5° horizon haze band and in the
 * cloud shade. `sky.hor` is L* 93.5, which is why `mat`'s §5 accept (1) can ask for 5.0:1
 * between the printer's back-face ink and the sky behind it — 10.39:1 as tabulated.
 *
 * NOT INKPAPER. The dome is unlit flat colour on the BACKGROUND pass (§1.7's two depth
 * passes, near 10 far 2000), has no outline (§1.5: "All horizon objects are drawn in the
 * background pass with no outlines"), casts nothing and receives nothing. It is therefore its
 * own small program and is not counted against `mat`'s "one InkPaper program".
 *
 * THE RAMP IS EVALUATED FROM THE VIEW DIRECTION, not from the vertex's own elevation. A dome
 * of r 1900 seen from a camera at y 2.7 has its horizon one third of a degree below the
 * geometric equator, and the hero hole shows "only 0–6.5° of sky": binning the 1.5° band by
 * vertex position puts it below the frame. `normalize(worldPos − cameraPosition).y` is the
 * true elevation of the ray through each pixel and is what the table describes.
 */
import * as THREE from 'three';
import { sunDirectionAt } from '../camera/light';

/**
 * DESIGN §1.5: r 1900, inside the background pass's far 2000 — measured from the CAMERA, which
 * is why the dome re-centres under it every draw (ERRATA 21:23, see `createSkyDome`).
 */
export const SKY_RADIUS = 1900;

/** DESIGN §1.5 / §1.8, the five sky stops and the sun. */
export const SKY = {
  hor: '#EFEBF1',
  haze: '#DCD3E8',
  mid: '#E4DFEC',
  top: '#D9D3E6',
  topDay: '#E7E3F0',
  sun: '#FFFDF6',
  /**
   * DESIGN §1.3 / §1.8's `groundFar` `#CBC5D2` (L* 80.3), the colour the ground reaches at
   * 250 m — what the dome paints BELOW 0°. See the FRAG's below-horizon line for why.
   */
  groundFar: '#CBC5D2',
} as const;

/** DESIGN §1.5's elevations, in degrees. */
export const SKY_STOPS = { bandTop: 1.5, mid: 10, top: 40 } as const;

/** DESIGN §1.5: the sun disc is 2.2° wide with a 6° halo at alpha .20. */
export const SUN_DISC_DEG = 2.2;
export const SUN_HALO_DEG = 6;
export const SUN_HALO_ALPHA = 0.2;

/** DESIGN §1.5: haze on the background pass only, `1 − exp(−d/900)`. */
export const HAZE_D = 900;

/**
 * THE DISC FADES AT THE WINDOW'S EDGES (ERRATA 2026-12-04 18:10, "kitC4 sun"): the sun's
 * contribution — disc and halo — is multiplied by `smoothstep(0, SUN_EDGE_FADE_D · d, e)`, `e` the
 * pixel's distance to the nearest edge of the paper window and `d` the disc's own diameter on
 * screen. So the paper never cuts a bright disc: at V 0.40–0.49 the window's top edge slides up
 * across it and at V 0.98–1.10 the dive carries it out through the left edge (kitC4 measured both
 * as hard cuts), and in both the disc now meets the edge at zero and is whole only from 0.5 d in.
 * The HUD's SLOT tape hangs 14u–46u inside the top edge (intro.css `.r-hud`), all of it inside the
 * 0.5 d band at every artboard (d is 122 CSS px at 1440 × 900), so it can only ever lie over the
 * faded part. kitC's nav margin of 0.64–0.71 d (light.ts, ELEV_0) clears the band, so the nav
 * window still shows the whole disc.
 *
 * The edge is read where every other piece of paper reads it: the four px custom properties the
 * window engine writes on `<html>` (`--r-win-t/-r/-b/-l`, src/intro/paperWindow.ts: "one write per
 * frame moves every piece of paper and nothing positions itself from a second number"). A page with
 * no paper window (a dev stage) has none, and its window is the viewport.
 */
export const SUN_EDGE_FADE_D = 0.5;

/** The window engine's four inset properties, CSS px, on `<html>`'s inline style. */
export const WINDOW_INSET_VARS = ['--r-win-t', '--r-win-r', '--r-win-b', '--r-win-l'] as const;

/**
 * The paper window's insets in CSS px, `[top, right, bottom, left]`, as the window engine last
 * wrote them; 0 for any it has not written (no window: the viewport is the window). Inline style
 * only — the stylesheet's defaults are unresolved `calc()`s, and the engine writes inline.
 */
export function readWindowInsets(root: { style: { getPropertyValue(p: string): string } } | null =
  typeof document === 'undefined' ? null : document.documentElement): [number, number, number, number] {
  const out: [number, number, number, number] = [0, 0, 0, 0];
  if (!root) return out;
  for (let i = 0; i < 4; i += 1) {
    const v = Number.parseFloat(root.style.getPropertyValue(WINDOW_INSET_VARS[i]));
    out[i] = Number.isFinite(v) ? v : 0;
  }
  return out;
}

/**
 * The shader's edge fade, in JS: the sun's weight at a pixel `edgePx` inside the nearest window
 * edge (negative outside), for a disc `discPx` across — both in the same px. `smoothstep(0, 0.5 d)`.
 */
export function sunEdgeFade(edgePx: number, discPx: number): number {
  const w = Math.max(SUN_EDGE_FADE_D * discPx, 1e-6);
  const t = THREE.MathUtils.clamp(edgePx / w, 0, 1);
  return t * t * (3 - 2 * t);
}

const VERT = /* glsl */ `
// Receipts sky dome — vertex. DESIGN 1.5.
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
// Receipts sky dome — fragment. DESIGN 1.5's COMPRESSED ramp: the hero hole shows only
// 0-6.5 degrees of sky, so the stops are 0-1.5, 10 and 40 degrees and not 0/30/zenith.
uniform vec3 uHor;
uniform vec3 uHaze;
uniform vec3 uMid;
uniform vec3 uTop;
uniform vec3 uTopDay;
uniform vec3 uGroundFar;   // below 0 deg: DESIGN 1.8's groundFar, never sky.hor
uniform vec3 uSunColor;
uniform vec3 uSunDir;      // WORLD space, toward the sun
uniform float uDay;        // 0 before beat 3, 1 at the end of the light drift
uniform float uBandTop;    // 1.5 degrees, as sin(elevation)
uniform float uMidStop;    // 10 degrees
uniform float uTopStop;    // 40 degrees
uniform float uDiscCos;    // cos(2.2/2 degrees)
uniform float uHaloCos;    // cos(6/2 degrees)
uniform float uHaloAlpha;
uniform vec4 uWinPx;       // the paper window in DEVICE px, gl_FragCoord's frame: x0, y0, x1, y1
uniform float uDiscPx;     // the disc's diameter in device px (2.2 deg on this lens)

varying vec3 vWorld;

void main() {
  // The elevation of the RAY through this pixel, not of the vertex: at r 1900 seen from
  // y 2.7 the two differ by a third of a degree, which is a fifth of the whole 1.5 deg band.
  vec3 dir = normalize(vWorld - cameraPosition);
  float s = clamp(dir.y, -1.0, 1.0);          // sin(elevation)

  // 0 - 1.5 deg: sky.hor tinted toward sky.haze ACROSS the band, so the violet only ever
  // appears in that 1.5 deg strip (1.5's "The sky is paper-light").
  vec3 band = mix(uHor, uHaze, clamp(s / uBandTop, 0.0, 1.0));
  // 1.5 -> 10 deg, then 10 -> 40 deg and flat above.
  vec3 upper = mix(uMid, mix(uTop, uTopDay, uDay), smoothstep(uMidStop, uTopStop, s));
  vec3 color = mix(band, upper, smoothstep(uBandTop, uMidStop, s));

  // BELOW THE GEOMETRIC HORIZON THE DOME IS THE FAR GROUND, flat. The ground plane does NOT
  // cover it: a plane that ends at 300 m sits 0.5 deg below the true horizon from a 2.7 m eye,
  // and the dome shows through the gap. Painted sky.hor (L* 93.5) it read as a hard white strip
  // between the ridge bases and the ground at K0-K2 — 10 CSS px tall at K0, 27 at K2, the
  // brightest band in the lower half of the frame (1b-b-r art pass, BLOCKER). The world below
  // the horizon is ground, and DESIGN 1.3 / 1.8 give the ground at 250 m as groundFar
  // #CBC5D2 (L* 80.3), still in the paper family, so the join with the road's own far fade
  // is continuous. The step is softened over 0.0004 of sin(elevation) — 1.2 CSS px at K0's
  // lens — so it is one clean edge, not an aliased stair. Nothing at or above 0 deg moves.
  color = mix(uGroundFar, color, smoothstep(-0.0004, 0.0, s));

  // Sun disc 2.2 deg wide plus a 6 deg halo at alpha .20. One smoothstep each, in the cosine
  // of the angle to the sun, so neither is distorted near the zenith.
  float c = dot(dir, normalize(uSunDir));
  float halo = smoothstep(uHaloCos, 1.0, c) * uHaloAlpha;
  float disc = smoothstep(uDiscCos, mix(uDiscCos, 1.0, 0.06), c);
  // The window's edge fade (SUN_EDGE_FADE_D): zero ON the paper's edge, whole from 0.5 d inside it,
  // so no edge of the window ever cuts a bright disc. Outside the window the paper covers the sky.
  vec2 fc = gl_FragCoord.xy;
  float edge = min(min(fc.x - uWinPx.x, uWinPx.z - fc.x), min(fc.y - uWinPx.y, uWinPx.w - fc.y));
  float edgeFade = smoothstep(0.0, ${SUN_EDGE_FADE_D.toFixed(2)} * max(uDiscPx, 1.0), edge);
  color = mix(color, uSunColor, clamp(halo + disc, 0.0, 1.0) * edgeFade);

  gl_FragColor = vec4(color, 1.0);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface SkyDome {
  readonly mesh: THREE.Mesh;
  /** DESIGN §1.5's day mix: 0 before beat 3, 1 at the end of the drift. */
  setDay(u: number): void;
  /** WORLD space, toward the sun. Keep it the same vector the InkPaper law uses. */
  setSunDirection(dir: THREE.Vector3): void;
  /** The sky colour a ray of a given elevation resolves to, for a contrast check. */
  colorAtElevation(deg: number): THREE.Color;
  dispose(): void;
}

/**
 * The dome.
 *
 * `BackSide` so the camera inside it sees the inner surface; `depthWrite: false` and
 * `depthTest: false` because it is the first thing drawn in the background pass and nothing
 * behind it exists. 32 × 16 segments: the ramp is a smooth function of the per-pixel ray, so
 * the tessellation only has to be round enough that the silhouette of the dome is not a
 * polygon — and that is one draw call against §9.3's background budget of 9.
 */
export function createSkyDome(): SkyDome {
  const uniforms: Record<string, THREE.IUniform> = {
    uHor: { value: new THREE.Color(SKY.hor) },
    uHaze: { value: new THREE.Color(SKY.haze) },
    uMid: { value: new THREE.Color(SKY.mid) },
    uTop: { value: new THREE.Color(SKY.top) },
    uTopDay: { value: new THREE.Color(SKY.topDay) },
    uGroundFar: { value: new THREE.Color(SKY.groundFar) },
    uSunColor: { value: new THREE.Color(SKY.sun) },
    // The sun at path time 0, from cam's light.ts (ERRATA 2026-12-04 18:10: no stale copies). A
    // world moves it with setSunDirection every frame; this is only the first frame's.
    uSunDir: { value: sunDirectionAt(0) },
    uDay: { value: 0 },
    uBandTop: { value: Math.sin(THREE.MathUtils.degToRad(SKY_STOPS.bandTop)) },
    uMidStop: { value: Math.sin(THREE.MathUtils.degToRad(SKY_STOPS.mid)) },
    uTopStop: { value: Math.sin(THREE.MathUtils.degToRad(SKY_STOPS.top)) },
    uDiscCos: { value: Math.cos(THREE.MathUtils.degToRad(SUN_DISC_DEG / 2)) },
    uHaloCos: { value: Math.cos(THREE.MathUtils.degToRad(SUN_HALO_DEG / 2)) },
    uHaloAlpha: { value: SUN_HALO_ALPHA },
    // Written per draw (onBeforeRender) from the window and the lens; these only stand until then.
    uWinPx: { value: new THREE.Vector4(-1e6, -1e6, 1e6, 1e6) },
    uDiscPx: { value: 1 },
  };

  const material = new THREE.ShaderMaterial({
    name: 'SkyDome',
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    transparent: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 32, 16), material);
  mesh.name = 'horizon.sky';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // First in the background pass, under everything else on it.
  mesh.renderOrder = -1000;
  mesh.userData.noOutline = true;     // §1.5: horizon objects have no outlines

  // THE DOME FOLLOWS THE CAMERA IN x AND z (ERRATA 2026-12-03 21:23). Centred on the world
  // origin, the r 1900 dome sits up to 1900 + |camera xz| away, and the background pass's far
  // plane is 2000: at K4 (camera x −175) the whole sky fell past it and drew the clear colour
  // #ECEAE4 — byte-identical to the DOM paper — and at the old K7 station (z 152.68) the
  // clipped cap drew a pale trapezoid over the ridges. Re-centred under the camera, the dome is
  // never farther than √(1900² + y²) — 1900.02 m from K4's camera at (−175, 9.4, 55) — whatever
  // the key.
  //
  // NOTHING ON SCREEN MOVES BECAUSE OF IT. The FRAG takes every colour from the ray through
  // the pixel, normalize(vWorld − cameraPosition), and a pixel's ray is the same ray wherever
  // along it the dome's surface happens to sit; only the depth at which it is drawn changes.
  //
  // Done here, per draw, rather than by each world: `onBeforeRender` runs before three forms
  // modelViewMatrix, with the camera of THIS pass, so every world that draws the dome (kitC's
  // horizon, kitb, the lab, road) gets it without a line of its own. The y stays 0 (the ERRATA's
  // `mesh.position.set(camera.position.x, 0, camera.position.z)`); a parent transform, if a
  // world gives the dome one, is undone so the CENTRE lands under the camera in world space.
  //
  // THE WINDOW AND THE DISC'S SIZE, per draw too (SUN_EDGE_FADE_D). The insets are CSS px from the
  // viewport's edges; the canvas fills the viewport (Stage.ts), so in the drawing buffer the window
  // is the insets times the pixel ratio, flipped to gl_FragCoord's bottom-left origin. The disc's
  // diameter is its 2.2° on this lens: 2 tan(1.1°) times the vertical focal length in device px,
  // P[1][1] · H / 2 (the rig's aim offset is a pure shift, so P[1][1] is the lens's own).
  const camWorld = new THREE.Vector3();
  const size = new THREE.Vector2();
  const discTan = 2 * Math.tan(THREE.MathUtils.degToRad(SUN_DISC_DEG / 2));
  mesh.onBeforeRender = (renderer, _scene, camera) => {
    camWorld.setFromMatrixPosition(camera.matrixWorld);
    camWorld.y = 0;
    if (mesh.parent) mesh.parent.worldToLocal(camWorld);
    mesh.position.copy(camWorld);
    mesh.updateMatrixWorld();

    renderer.getSize(size);
    const dpr = renderer.getPixelRatio();
    const [t, r, b, l] = readWindowInsets();
    (uniforms.uWinPx.value as THREE.Vector4).set(l * dpr, b * dpr, (size.x - r) * dpr, (size.y - t) * dpr);
    const focalPx = camera.projectionMatrix.elements[5] * 0.5 * size.y * dpr;
    uniforms.uDiscPx.value = discTan * focalPx;
  };

  return {
    mesh,
    setDay(u: number) { uniforms.uDay.value = THREE.MathUtils.clamp(u, 0, 1); },
    setSunDirection(dir: THREE.Vector3) { (uniforms.uSunDir.value as THREE.Vector3).copy(dir).normalize(); },

    /**
     * The same ramp in JS, so a world can print the sky value it is about to draw and
     * `mat`'s printer-back-face / sky-horizon ratio is checkable without a framebuffer read.
     * Returns LINEAR RGB in a `THREE.Color`, like every other colour in this stage.
     */
    colorAtElevation(deg: number): THREE.Color {
      const s = Math.sin(THREE.MathUtils.degToRad(deg));
      const bandTop = uniforms.uBandTop.value as number;
      const midStop = uniforms.uMidStop.value as number;
      const topStop = uniforms.uTopStop.value as number;
      const smooth = (a: number, b: number, x: number) => {
        const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
        return t * t * (3 - 2 * t);
      };
      // Below the horizon the shader paints groundFar (see the FRAG); the 0.0004 blend at the
      // join is narrower than any elevation a caller can usefully ask for.
      if (s <= 0) return (uniforms.uGroundFar.value as THREE.Color).clone();
      const hor = (uniforms.uHor.value as THREE.Color).clone();
      const band = hor.clone().lerp(uniforms.uHaze.value as THREE.Color, THREE.MathUtils.clamp(s / bandTop, 0, 1));
      const topMix = (uniforms.uTop.value as THREE.Color).clone()
        .lerp(uniforms.uTopDay.value as THREE.Color, uniforms.uDay.value as number);
      const upper = (uniforms.uMid.value as THREE.Color).clone().lerp(topMix, smooth(midStop, topStop, s));
      return band.lerp(upper, smooth(bandTop, midStop, s));
    },

    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * DESIGN §1.5's haze, for a world that shades its own horizon objects without the InkPaper
 * law: `mix(col, sky.hor, 1 − exp(−d/900))`, `d` in metres. Returned as a factor so the
 * caller can apply it to whatever colour it is drawing.
 */
export function hazeAt(distanceM: number): number {
  return 1 - Math.exp(-distanceM / HAZE_D);
}
