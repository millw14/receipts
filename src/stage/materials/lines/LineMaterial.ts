/**
 * src/stage/materials/lines/LineMaterial.ts
 *
 * ---------------------------------------------------------------------------
 * MIT FORK — ATTRIBUTION. DO NOT REMOVE.
 *
 * Forked from three.js, `examples/jsm/lines/LineMaterial.js`, at the revision shipped in
 * **three@0.187.0 (r187)** — the exact version in this repository's `package.json`, so the
 * upstream file is readable beside this one at
 * `node_modules/three/examples/jsm/lines/LineMaterial.js`.
 *
 * The MIT License
 * Copyright © 2010-2026 three.js authors
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this
 * software and associated documentation files (the "Software"), to deal in the Software
 * without restriction, including without limitation the rights to use, copy, modify, merge,
 * publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons
 * to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED,
 * INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR
 * PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE
 * FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
 * OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
 * DEALINGS IN THE SOFTWARE.
 * ---------------------------------------------------------------------------
 *
 * CHANGES FROM UPSTREAM r187, all of them:
 *
 *  1. **THE REASON THE FORK EXISTS: `resolution` is the DRAWING BUFFER, in device pixels.**
 *     Upstream's `LineSegments2.onBeforeRender` writes `renderer.getViewport()`, which three
 *     reports in CSS pixels. The forked vertex shader resolves the half-width as
 *     `offset *= linewidth; offset /= resolution.y;` — so with a CSS-pixel resolution a
 *     `linewidth` of 1.1 draws 1.1 CSS px, which is **2.2 device px at DPR 2**. DESIGN §1.7
 *     specifies "width in device px against `uResolution × DPR`" and `mat`'s BUILD-PLAN §5
 *     accept (5) measures 1.1 px on props at `--dpr 2` **and** at `--dpr 1`, which is only
 *     true if the width is in device pixels. `LineSegments2` here writes
 *     `renderer.getDrawingBufferSize()` instead, and `setLineResolution(w, h, dpr)` in
 *     `EdgeLines.ts` writes `w * dpr, h * dpr` for the same reason. This is the single
 *     behavioural difference; the shader arithmetic is upstream's, untouched.
 *  2. `WORLD_UNITS` is DROPPED, shader and accessor both. Every outline in DESIGN §1.7 is
 *     specified in device px; a world-units path would be 120 lines of dead shader and a
 *     second program for anyone who set the flag by accident.
 *  3. `USE_ALPHA_TO_COVERAGE` is DROPPED. DESIGN §9.3 mechanism 9 is "No MSAA on the main
 *     pass … the fat lines anti-alias themselves", and `alphaToCoverage` only does anything
 *     under MSAA. Without it the cap test is upstream's hard `discard`, which is what gives
 *     the butt-capped, un-feathered ink line §1.7 asks for.
 *
 *     THE SHIPPED RENDERER DISAGREES WITH §9.3, AND THIS FILE DEPENDS ON WHICH WAY IT GOES.
 *     `src/stage/Stage.ts:56` creates the context with `antialias: tier === 'high' || tier
 *     === 'mid'`, and on `/dev/stage` `gl.getParameter(gl.SAMPLES)` reads 4, so today the
 *     hard discard is resolved by MSAA and the outlines measure their nominal width:
 *     1.1221 px for a 1.1 px prop line and 1.2146 for a 1.2 px figure line, the same at
 *     DPR 1.8 and at DPR 1. Filed with core as a REQUESTS line, because only one of the two
 *     can be right.
 *
 *     RULED 2026-12-03 (ERRATA, orchestrator): THE 4× MSAA STAYS, as a recorded deviation
 *     against §9.3 with a MEASURED trigger. The two halves of mechanism 9 have to land
 *     together or the look breaks, and this file implements only the first — the hard
 *     discard, no alpha feather — so flipping `antialias` to false today would leave every
 *     outline aliasing instead of anti-aliasing itself. `qa` owns the flip in Wave 4 and it
 *     is gated on §9's fps targets being measurably missed, not on taste. The three changes
 *     below stay unmade until then, and nothing in this tree may assume SAMPLES is 0: a
 *     1.1 px outline's coverage quantises to quarter pixels under 4×, which is why accept
 *     (5) is 61 perpendicular scans and their mean rather than one scan.
 *
 *     If core sets `antialias: false`, this file needs three changes and they are not made
 *     in advance, because under MSAA they would narrow every outline by double-counting
 *     coverage: (a) a `uFeather` uniform, written from `renderer.getContext()
 *     .getParameter(SAMPLES) > 1 ? 0 : 1` next to `resolution` in LineSegments2's
 *     `onBeforeRender`; (b) in FRAG, after the cap test, `if (uFeather > 0.5) alpha *=
 *     clamp(0.5 * linewidth * (1.0 - abs(vUv.y)) + 0.5, 0.0, 1.0);` — `vUv.y` is ±1 at the
 *     quad's edges and `linewidth` is already a uniform in device px, so that ramp is one
 *     pixel wide whatever the DPR; and (c) `transparent: true`, keeping `depthWrite: true`
 *     so coincident outlines still resolve by depth.
 *  4. Ported to TypeScript, with `linewidth`, `resolution`, `color`, `dashed`, `dashScale`,
 *     `dashSize`, `dashOffset` and `opacity` as typed accessors over the same uniforms.
 *  5. `UniformsLib.line` is NOT mutated. Upstream writes a new entry into three's global
 *     `UniformsLib` and a new `ShaderLib['line']`; a fork that did the same would fight the
 *     copy in `node_modules` if anything ever imported both. The uniforms are built locally.
 *  6. RECEIPTS ADDITION (mat4, ERRATA 2026-12-03 23:39 (a)): the `USE_FACE_PULL` variant and its
 *     `depthPull` cap. Upstream's quad is flat to the lens, so the face an edge bounds hides
 *     the half of the line that lies over it wherever that face comes toward the camera; the
 *     variant moves each side of the quad along its view ray onto its own face's plane. A
 *     segment with no faces (or a material without the define) is moved as a whole by
 *     `flatPull` half-widths instead; at `flatPull` 0 the vertex stage is upstream's.
 */
import {
  Color, ShaderMaterial, UniformsLib, UniformsUtils, Vector2,
  type ColorRepresentation, type ShaderMaterialParameters,
} from 'three';

/** Upstream's vertex shader, with the `WORLD_UNITS` branch removed. */
const VERT = /* glsl */ `
#include <common>
#include <color_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>

uniform float linewidth;
uniform vec2 resolution;
uniform float depthPull;
uniform float flatPull;

attribute vec3 instanceStart;
attribute vec3 instanceEnd;

#ifdef USE_FACE_PULL
  // RECEIPTS FORK (mat4): the two faces this segment is an edge of (LineSegmentsGeometry.setFaces).
  attribute vec3 instanceFaceA;
  attribute vec3 instanceFaceB;

  // How far a quad vertex must come along its own view ray to lie ON the plane of one face of
  // its edge, as a scale of its view position: 1 = stay, under 1 = toward the lens.
  //   n       the face's normal                      inward  a vector into the face from the edge
  //   e       the edge's point                       dE      its view ray, e / -e.z
  //   d       the vertex's view ray (z = -1)         offPx   the vertex's offset from the centre
  //   lone    the edge has no other face (a sheet's rim): the face counts from either side
  // all in view space, offPx in pixels (direction only).
  float facePull( vec3 n, vec3 inward, vec3 e, vec3 d, vec3 dE, vec2 offPx, bool lone ) {
    float nE = dot( n, dE );                                   // < 0: the face looks at the lens
    if ( abs( nE ) < 1e-7 ) return 1.0;                        // exactly edge-on: no plane to reach
    if ( ! lone && nE > 0.0 ) return 1.0;                      // turned away: nothing to clear
    // The face covers the side of the centre line its interior projects to; this vertex clears
    // only the face on its own side.
    vec2 inPx = inward.xy * ( - e.z ) + e.xy * inward.z;
    if ( dot( inPx, offPx ) <= 0.0 ) return 1.0;
    // The plane through e: n.(s d - e) = 0, and e = -e.z dE, so s / -e.z = nE / (n.d).
    float r = dot( n.xy, d.xy - dE.xy ) / nE;
    if ( r <= 0.0 ) return 1.0;                                // the face falls away here: already clear
    return 1.0 / ( 1.0 + r );
  }
#endif

attribute vec3 instanceColorStart;
attribute vec3 instanceColorEnd;

varying vec2 vUv;

#ifdef USE_DASH
  uniform float dashScale;
  attribute float instanceDistanceStart;
  attribute float instanceDistanceEnd;
  varying float vLineDistance;
#endif

float trimSegmentAlpha( const in vec4 start, const in vec4 end ) {
  // the interpolation factor that trims the segment so it ends between the camera plane and
  // the near plane
  float a = projectionMatrix[ 2 ][ 2 ];
  float b = projectionMatrix[ 3 ][ 2 ];
  float nearEstimate = ( a > 0.0 ) ? ( - b / ( a + 1.0 ) ) : ( - 0.5 * b / a );
  return ( nearEstimate - start.z ) / ( end.z - start.z );
}

void main() {
  #ifdef USE_COLOR
    vColor.xyz = ( position.y < 0.5 ) ? instanceColorStart : instanceColorEnd;
  #endif

  float aspect = resolution.x / resolution.y;

  vec4 start = modelViewMatrix * vec4( instanceStart, 1.0 );
  vec4 end = modelViewMatrix * vec4( instanceEnd, 1.0 );

  #ifdef USE_DASH
    float lineDistanceStart = dashScale * instanceDistanceStart;
    float lineDistanceEnd = dashScale * instanceDistanceEnd;
  #endif

  vUv = uv;

  // segments that terminate in or behind the camera plane need ndc-space care
  bool perspective = ( projectionMatrix[ 2 ][ 3 ] == - 1.0 );

  if ( perspective ) {
    if ( start.z < 0.0 && end.z >= 0.0 ) {
      float alpha = trimSegmentAlpha( start, end );
      end.xyz = mix( start.xyz, end.xyz, alpha );
      #ifdef USE_DASH
        lineDistanceEnd = mix( lineDistanceStart, lineDistanceEnd, alpha );
      #endif
    } else if ( end.z < 0.0 && start.z >= 0.0 ) {
      float alpha = trimSegmentAlpha( end, start );
      start.xyz = mix( end.xyz, start.xyz, alpha );
      #ifdef USE_DASH
        lineDistanceStart = mix( lineDistanceEnd, lineDistanceStart, alpha );
      #endif
    }
  }

  #ifdef USE_DASH
    vLineDistance = ( position.y < 0.5 ) ? lineDistanceStart : lineDistanceEnd;
  #endif

  vec4 clipStart = projectionMatrix * start;
  vec4 clipEnd = projectionMatrix * end;

  vec3 ndcStart = clipStart.xyz / clipStart.w;
  vec3 ndcEnd = clipEnd.xyz / clipEnd.w;

  vec2 dir = ndcEnd.xy - ndcStart.xy;
  dir.x *= aspect;
  dir = normalize( dir );

  vec2 offset = vec2( dir.y, - dir.x );
  dir.x /= aspect;
  offset.x /= aspect;

  if ( position.x < 0.0 ) offset *= - 1.0;

  // butt caps: the quad is extended by half a width past each end (DESIGN 1.7)
  if ( position.y < 0.0 ) {
    offset += - dir;
  } else if ( position.y > 1.0 ) {
    offset += dir;
  }

  offset *= linewidth;

  // RECEIPTS FORK: resolution is the DRAWING BUFFER in device px, so linewidth is in device
  // px and measures the same at DPR 1 and DPR 2. Upstream passes the CSS viewport here.
  offset /= resolution.y;

  vec4 clip = ( position.y < 0.5 ) ? clipStart : clipEnd;
  offset *= clip.w;
  clip.xy += offset;

  // RECEIPTS FORK (mat4, ERRATA 23:39 (a)): the quad comes toward the lens ALONG ITS VIEW RAY, so
  // every point keeps its place on screen and only its depth changes. Perspective only.
  //   - a segment that carries its faces (USE_FACE_PULL): each side comes until it lies on the
  //     plane of the face on that side, and no further than depthPull half-widths of depth;
  //   - a segment with no faces: the whole quad comes by flatPull half-widths of depth.
  // See DEPTH_PULL and flatPullFor in EdgeLines.ts.
  if ( perspective ) {
    float unit = linewidth / ( projectionMatrix[ 1 ][ 1 ] * resolution.y );
    float pull = 1.0 - flatPull * unit;
    #ifdef USE_FACE_PULL
      float hasA = dot( instanceFaceA, instanceFaceA );
      float hasB = dot( instanceFaceB, instanceFaceB );
      if ( hasA + hasB > 0.25 ) {
        vec3 e = ( position.y < 0.5 ) ? start.xyz : end.xyz;
        vec3 dE = e / ( - e.z );
        vec3 d = vec3( ( clip.xy / clip.w + vec2( projectionMatrix[ 2 ][ 0 ], projectionMatrix[ 2 ][ 1 ] ) )
          / vec2( projectionMatrix[ 0 ][ 0 ], projectionMatrix[ 1 ][ 1 ] ), - 1.0 );
        vec3 eDir = end.xyz - start.xyz;
        vec2 offPx = vec2( offset.x * aspect, offset.y );
        float f = 1.0;
        if ( hasA > 0.25 ) {
          vec3 nA = normalize( normalMatrix * instanceFaceA );
          f = min( f, facePull( nA, cross( nA, eDir ), e, d, dE, offPx, hasB <= 0.25 ) );
        }
        if ( hasB > 0.25 ) {
          vec3 nB = normalize( normalMatrix * instanceFaceB );
          f = min( f, facePull( nB, cross( eDir, nB ), e, d, dE, offPx, hasA <= 0.25 ) );
        }
        pull = max( f, 1.0 - depthPull * unit );
      }
    #endif
    clip.xy *= pull;
    clip.z = ( clip.z - projectionMatrix[ 3 ][ 2 ] ) * pull + projectionMatrix[ 3 ][ 2 ];
    clip.w *= pull;
  }

  gl_Position = clip;

  vec4 mvPosition = ( position.y < 0.5 ) ? start : end;   // an approximation, as upstream

  #include <logdepthbuf_vertex>
  #include <clipping_planes_vertex>
}
`;

/** Upstream's fragment shader, with `WORLD_UNITS` and `USE_ALPHA_TO_COVERAGE` removed. */
const FRAG = /* glsl */ `
uniform vec3 diffuse;
uniform float opacity;
uniform float linewidth;

#ifdef USE_DASH
  uniform float dashOffset;
  uniform float dashSize;
  uniform float gapSize;
  varying float vLineDistance;
#endif

varying vec2 vUv;

#include <common>
#include <color_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>

void main() {
  float alpha = opacity;
  vec4 diffuseColor = vec4( diffuse, alpha );

  #include <clipping_planes_fragment>

  #ifdef USE_DASH
    if ( vUv.y < - 1.0 || vUv.y > 1.0 ) discard;                                  // endcaps
    if ( mod( vLineDistance + dashOffset, dashSize + gapSize ) > dashSize ) discard;
  #endif

  // round the cap region off at the half-width, hard: no feathering, so the ink edge is an
  // ink edge (DESIGN 1.7's butt caps)
  if ( abs( vUv.y ) > 1.0 ) {
    float a = vUv.x;
    float b = ( vUv.y > 0.0 ) ? vUv.y - 1.0 : vUv.y + 1.0;
    if ( a * a + b * b > 1.0 ) discard;
  }

  #include <logdepthbuf_fragment>
  #include <color_fragment>

  gl_FragColor = vec4( diffuseColor.rgb, alpha );

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <premultiplied_alpha_fragment>
}
`;

export interface LineMaterialParameters extends ShaderMaterialParameters {
  color?: ColorRepresentation;
  /** DEVICE pixels. DESIGN §1.7: 1.1 on props, 1.2 on figures, 1.5 on the plumb, 0.9 on slips. */
  linewidth?: number;
  dashed?: boolean;
  dashScale?: number;
  dashSize?: number;
  dashOffset?: number;
  gapSize?: number;
}

export class LineMaterial extends ShaderMaterial {
  readonly isLineMaterial = true;

  constructor(parameters: LineMaterialParameters = {}) {
    const { color, linewidth, dashed, dashScale, dashSize, dashOffset, gapSize, ...rest } = parameters;

    super({
      ...rest,
      uniforms: UniformsUtils.merge([
        UniformsLib.common,
        {
          worldUnits: { value: 0 },
          linewidth: { value: 1 },
          resolution: { value: new Vector2(1, 1) },
          depthPull: { value: 0 },
          flatPull: { value: 0 },
          dashOffset: { value: 0 },
          dashScale: { value: 1 },
          dashSize: { value: 1 },
          gapSize: { value: 1 },
        },
      ]),
      vertexShader: VERT,
      fragmentShader: FRAG,
      clipping: true,
    });

    this.type = 'LineMaterial';

    if (color !== undefined) this.color = color;
    if (linewidth !== undefined) this.linewidth = linewidth;
    if (dashed !== undefined) this.dashed = dashed;
    if (dashScale !== undefined) this.dashScale = dashScale;
    if (dashSize !== undefined) this.dashSize = dashSize;
    if (dashOffset !== undefined) this.dashOffset = dashOffset;
    if (gapSize !== undefined) this.gapSize = gapSize;

    // A face-pull material on a geometry with no faces reads zeros (no pull), not whatever
    // constant another program last left at that attribute location.
    // (`@types/three` types the map as its three built-in names; three reads it by any name.)
    const defaults = this.defaultAttributeValues as unknown as Record<string, number[]>;
    defaults.instanceFaceA = [0, 0, 0];
    defaults.instanceFaceB = [0, 0, 0];
  }

  get color(): Color { return this.uniforms.diffuse.value as Color; }
  set color(value: ColorRepresentation) {
    const c = this.uniforms.diffuse.value as Color;
    if (value instanceof Color) c.copy(value);
    else c.set(value);
  }

  /**
   * DEVICE pixels — see change 1 in the header.
   *
   * The guard is UPSTREAM'S and must stay. `ShaderMaterial`'s own constructor runs
   * `this.uniforms = {}` and then `this.linewidth = 1` — before `setValues` has installed the
   * real uniform set — so without it this setter writes `.value` on `undefined` and every
   * `new LineMaterial()` throws before it has a chance to be wrong about anything else.
   */
  get linewidth(): number { return (this.uniforms?.linewidth?.value as number) ?? 1; }
  set linewidth(value: number) {
    if (!this.uniforms?.linewidth) return;
    this.uniforms.linewidth.value = value;
  }

  /** The DRAWING BUFFER size in device px, not the CSS viewport. */
  get resolution(): Vector2 { return this.uniforms.resolution.value as Vector2; }
  set resolution(value: Vector2) { (this.uniforms.resolution.value as Vector2).copy(value); }

  get dashed(): boolean { return 'USE_DASH' in (this.defines ?? {}); }
  set dashed(value: boolean) {
    if (value === this.dashed) return;
    this.defines ??= {};
    if (value) this.defines.USE_DASH = '';
    else delete this.defines.USE_DASH;
    this.needsUpdate = true;
  }

  /**
   * RECEIPTS FORK (mat4): read the geometry's FACES (`LineSegmentsGeometry.setFaces`) and bring
   * each side of the line onto its own face, up to `depthPull` half-widths of depth. A separate
   * program (the define `USE_FACE_PULL`), so a line with no faces runs upstream's vertex stage
   * untouched and declares no attribute its geometry does not have.
   */
  get facePull(): boolean { return 'USE_FACE_PULL' in (this.defines ?? {}); }
  set facePull(value: boolean) {
    if (value === this.facePull) return;
    this.defines ??= {};
    if (value) this.defines.USE_FACE_PULL = '';
    else delete this.defines.USE_FACE_PULL;
    this.needsUpdate = true;
  }

  /** The cap on `facePull`, in half-widths of depth. */
  get depthPull(): number { return this.uniforms.depthPull.value as number; }
  set depthPull(value: number) { this.uniforms.depthPull.value = value; }

  /** The pull of a segment that carries no faces, in half-widths of depth. 0 = upstream's quad. */
  get flatPull(): number { return this.uniforms.flatPull.value as number; }
  set flatPull(value: number) { this.uniforms.flatPull.value = value; }

  get dashScale(): number { return this.uniforms.dashScale.value as number; }
  set dashScale(value: number) { this.uniforms.dashScale.value = value; }

  get dashSize(): number { return this.uniforms.dashSize.value as number; }
  set dashSize(value: number) { this.uniforms.dashSize.value = value; }

  get dashOffset(): number { return this.uniforms.dashOffset.value as number; }
  set dashOffset(value: number) { this.uniforms.dashOffset.value = value; }

  get gapSize(): number { return this.uniforms.gapSize.value as number; }
  set gapSize(value: number) { this.uniforms.gapSize.value = value; }

  override get opacity(): number { return (this.uniforms?.opacity.value as number) ?? 1; }
  override set opacity(value: number) { if (this.uniforms) this.uniforms.opacity.value = value; }
}
