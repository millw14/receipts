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
  color = mix(color, uSunColor, clamp(halo + disc, 0.0, 1.0));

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
    uSunDir: { value: new THREE.Vector3(0, 0.17, -0.98).normalize() },
    uDay: { value: 0 },
    uBandTop: { value: Math.sin(THREE.MathUtils.degToRad(SKY_STOPS.bandTop)) },
    uMidStop: { value: Math.sin(THREE.MathUtils.degToRad(SKY_STOPS.mid)) },
    uTopStop: { value: Math.sin(THREE.MathUtils.degToRad(SKY_STOPS.top)) },
    uDiscCos: { value: Math.cos(THREE.MathUtils.degToRad(SUN_DISC_DEG / 2)) },
    uHaloCos: { value: Math.cos(THREE.MathUtils.degToRad(SUN_HALO_DEG / 2)) },
    uHaloAlpha: { value: SUN_HALO_ALPHA },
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
  const camWorld = new THREE.Vector3();
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    camWorld.setFromMatrixPosition(camera.matrixWorld);
    camWorld.y = 0;
    if (mesh.parent) mesh.parent.worldToLocal(camWorld);
    mesh.position.copy(camWorld);
    mesh.updateMatrixWorld();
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
