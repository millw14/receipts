/**
 * src/stage/materials/lines/LineSegmentsGeometry.ts
 *
 * ---------------------------------------------------------------------------
 * MIT FORK — ATTRIBUTION. DO NOT REMOVE.
 *
 * Forked from three.js, `examples/jsm/lines/LineSegmentsGeometry.js`, at the revision shipped
 * in **three@0.187.0 (r187)** — the exact version in this repository's `package.json`, so the
 * upstream file is readable beside this one at
 * `node_modules/three/examples/jsm/lines/LineSegmentsGeometry.js`.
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
 *   1. Ported to TypeScript. The instanced quad's positions, uvs and index are upstream's,
 *      unchanged, because they are the geometry the forked vertex shader expects.
 *   2. `fromWireframeGeometry`, `fromMesh`, `fromLineSegments` and `toJSON` are DROPPED. We
 *      build outlines from `EdgesGeometry` only (DESIGN §1.7: "Fat lines from
 *      `EdgesGeometry`"), and a wireframe path in the tree is an invitation to draw the
 *      figure's hex creases, which §1.7's 65° threshold exists to prevent.
 *   3. `setPositions` accepts a plain number array as well as a `Float32Array`, as upstream.
 *
 * WHY FORK AT ALL. One reason, and it is `LineMaterial`'s: upstream resolves `linewidth`
 * against the renderer's VIEWPORT in CSS pixels, so a 1.1 px outline measures 2.2 px at
 * DPR 2. DESIGN §1.7 specifies "width in device px against `uResolution × DPR`" and `mat`'s
 * §5 accept (5) measures 1.1 px at both `--dpr 1` and `--dpr 2`. See `LineMaterial.ts`.
 */
import {
  Box3, Float32BufferAttribute, InstancedBufferGeometry, InstancedInterleavedBuffer,
  InterleavedBufferAttribute, Matrix4, Sphere, Vector3,
} from 'three';

const _box = new Box3();
const _vector = new Vector3();

export class LineSegmentsGeometry extends InstancedBufferGeometry {
  readonly isLineSegmentsGeometry = true;

  constructor() {
    super();
    this.type = 'LineSegmentsGeometry';

    // Upstream's instanced quad: two caps plus the body, as a strip of four rows.
    const positions = [-1, 2, 0, 1, 2, 0, -1, 1, 0, 1, 1, 0, -1, 0, 0, 1, 0, 0, -1, -1, 0, 1, -1, 0];
    const uvs = [-1, 2, 1, 2, -1, 1, 1, 1, -1, -1, 1, -1, -1, -2, 1, -2];
    const index = [0, 2, 1, 2, 3, 1, 2, 4, 3, 4, 5, 3, 4, 6, 5, 6, 7, 5];

    this.setIndex(index);
    this.setAttribute('position', new Float32BufferAttribute(positions, 3));
    this.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  }

  override applyMatrix4(matrix: Matrix4): this {
    const start = this.attributes.instanceStart as InterleavedBufferAttribute | undefined;
    const end = this.attributes.instanceEnd as InterleavedBufferAttribute | undefined;

    if (start !== undefined && end !== undefined) {
      start.applyMatrix4(matrix);
      end.applyMatrix4(matrix);
      start.needsUpdate = true;
    }

    if (this.boundingBox !== null) this.computeBoundingBox();
    if (this.boundingSphere !== null) this.computeBoundingSphere();
    return this;
  }

  /** `xyz xyz` per segment; the length must be a multiple of six. */
  setPositions(array: Float32Array | number[]): this {
    const segments = array instanceof Float32Array ? array : new Float32Array(array);
    const buffer = new InstancedInterleavedBuffer(segments, 6, 1);
    this.setAttribute('instanceStart', new InterleavedBufferAttribute(buffer, 3, 0));
    this.setAttribute('instanceEnd', new InterleavedBufferAttribute(buffer, 3, 3));
    this.instanceCount = (this.attributes.instanceStart as InterleavedBufferAttribute).count;
    this.computeBoundingBox();
    this.computeBoundingSphere();
    return this;
  }

  /** `rgb rgb` per segment; `LineMaterial` needs `vertexColors: true` to read it. */
  setColors(array: Float32Array | number[]): this {
    const colors = array instanceof Float32Array ? array : new Float32Array(array);
    const buffer = new InstancedInterleavedBuffer(colors, 6, 1);
    this.setAttribute('instanceColorStart', new InterleavedBufferAttribute(buffer, 3, 0));
    this.setAttribute('instanceColorEnd', new InterleavedBufferAttribute(buffer, 3, 3));
    return this;
  }

  /** DESIGN §1.7's source: `new THREE.EdgesGeometry(geometry, thresholdDeg)`. */
  fromEdgesGeometry(geometry: { attributes: { position: { array: ArrayLike<number> } } }): this {
    this.setPositions(Array.from(geometry.attributes.position.array));
    return this;
  }

  override computeBoundingBox(): void {
    this.boundingBox ??= new Box3();
    const start = this.attributes.instanceStart as InterleavedBufferAttribute | undefined;
    const end = this.attributes.instanceEnd as InterleavedBufferAttribute | undefined;
    if (start === undefined || end === undefined) return;

    // Upstream calls `Box3.setFromBufferAttribute` on each of the two interleaved views.
    // `@types/three` types that method as taking a plain `BufferAttribute` only, so the two
    // views are walked explicitly here. Same result, same cost, no cast.
    this.boundingBox.makeEmpty();
    _box.makeEmpty();
    for (let i = 0; i < start.count; i += 1) {
      _vector.fromBufferAttribute(start, i);
      this.boundingBox.expandByPoint(_vector);
      _vector.fromBufferAttribute(end, i);
      _box.expandByPoint(_vector);
    }
    this.boundingBox.union(_box);
  }

  override computeBoundingSphere(): void {
    this.boundingSphere ??= new Sphere();
    if (this.boundingBox === null) this.computeBoundingBox();
    const start = this.attributes.instanceStart as InterleavedBufferAttribute | undefined;
    const end = this.attributes.instanceEnd as InterleavedBufferAttribute | undefined;
    if (start === undefined || end === undefined || this.boundingBox === null) return;

    const centre = this.boundingSphere.center;
    this.boundingBox.getCenter(centre);

    let maxSq = 0;
    for (let i = 0; i < start.count; i += 1) {
      _vector.fromBufferAttribute(start, i);
      maxSq = Math.max(maxSq, centre.distanceToSquared(_vector));
      _vector.fromBufferAttribute(end, i);
      maxSq = Math.max(maxSq, centre.distanceToSquared(_vector));
    }
    this.boundingSphere.radius = Math.sqrt(maxSq);
  }
}
