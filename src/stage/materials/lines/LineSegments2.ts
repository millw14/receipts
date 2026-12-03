/**
 * src/stage/materials/lines/LineSegments2.ts
 *
 * ---------------------------------------------------------------------------
 * MIT FORK — ATTRIBUTION. DO NOT REMOVE.
 *
 * Forked from three.js, `examples/jsm/lines/LineSegments2.js`, at the revision shipped in
 * **three@0.187.0 (r187)** — the exact version in this repository's `package.json`, so the
 * upstream file is readable beside this one at
 * `node_modules/three/examples/jsm/lines/LineSegments2.js`.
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
 *  1. **`onBeforeRender` writes the DRAWING BUFFER size, in device pixels**, where upstream
 *     writes `renderer.getViewport()` — which three reports in CSS pixels. That one line is
 *     the whole reason the three `lines/` files are forked. With upstream's viewport, a
 *     `linewidth` of 1.1 draws 1.1 CSS px and therefore **2.2 device px at DPR 2**, which is
 *     the usual mistake BUILD-PLAN §5's `mat` accept (5) exists to catch: 1.1 px on props
 *     measured at `--dpr 2` AND at `--dpr 1`. See `LineMaterial.ts`'s header.
 *  2. `raycast()` is DROPPED, with its two helpers and the world-space half-width margin —
 *     about 200 lines. Nothing in this stage raycasts an outline: `kitB`'s slip flick casts
 *     against the slip meshes, and the outlines sit at `renderOrder 1` with no pointer
 *     affordance of their own (DESIGN §1.7, §7). Keeping an unused screen-space raycaster
 *     would be dead weight in the ≤ 205 kB gz stage chunk of DESIGN §9.3 mechanism 14.
 *  3. Ported to TypeScript. `computeLineDistances` is upstream's, needed by `dashed`.
 */
import {
  InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, Vector2, Vector3,
  type WebGLRenderer,
} from 'three';
import { LineMaterial } from './LineMaterial';
import { LineSegmentsGeometry } from './LineSegmentsGeometry';

const _start = new Vector3();
const _end = new Vector3();
const _buffer = new Vector2();

export class LineSegments2 extends Mesh<LineSegmentsGeometry, LineMaterial> {
  readonly isLineSegments2 = true;

  /**
   * Upstream assigns `this.type` in the constructor; `@types/three` declares `Object3D.type`
   * readonly and subclasses override it as an initialised field, so that is what this does.
   */
  override readonly type: string = 'LineSegments2';

  constructor(
    geometry: LineSegmentsGeometry = new LineSegmentsGeometry(),
    material: LineMaterial = new LineMaterial(),
  ) {
    super(geometry, material);
  }

  /** Cumulative length per vertex, for `LineMaterial.dashed`. Upstream's, unchanged. */
  computeLineDistances(): this {
    const geometry = this.geometry;
    const instanceStart = geometry.attributes.instanceStart as InterleavedBufferAttribute;
    const instanceEnd = geometry.attributes.instanceEnd as InterleavedBufferAttribute;
    const lineDistances = new Float32Array(2 * instanceStart.count);

    for (let i = 0, j = 0; i < instanceStart.count; i += 1, j += 2) {
      _start.fromBufferAttribute(instanceStart, i);
      _end.fromBufferAttribute(instanceEnd, i);
      lineDistances[j] = j === 0 ? 0 : lineDistances[j - 1];
      lineDistances[j + 1] = lineDistances[j] + _start.distanceTo(_end);
    }

    const buffer = new InstancedInterleavedBuffer(lineDistances, 2, 1);
    geometry.setAttribute('instanceDistanceStart', new InterleavedBufferAttribute(buffer, 1, 0));
    geometry.setAttribute('instanceDistanceEnd', new InterleavedBufferAttribute(buffer, 1, 1));
    return this;
  }

  /**
   * RECEIPTS FORK — change 1. `getDrawingBufferSize` is CSS size × pixelRatio, so
   * `material.linewidth` is in DEVICE pixels and an outline measures the same number of PNG
   * pixels at `--dpr 1` and `--dpr 2`.
   */
  override onBeforeRender(renderer: WebGLRenderer): void {
    const uniforms = this.material.uniforms;
    if (!uniforms?.resolution) return;
    renderer.getDrawingBufferSize(_buffer);
    (uniforms.resolution.value as Vector2).set(_buffer.x, _buffer.y);
  }
}
