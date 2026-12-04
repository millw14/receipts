/**
 * src/stage/materials/finish.test.ts — mat4's shader-side rulings, pinned in node. Owner `mat`.
 *
 * These read the shader SOURCE: what a frame looks like is measured in the browser (the lane's
 * stills and instruments), what must not silently change is pinned here.
 */
import { describe, expect, it } from 'vitest';
import {
  GRAIN_FAR_END, GRAIN_FAR_START, GRAIN_GRAZE_END, GRAIN_GRAZE_START, GRAIN_SHEET, GRAIN_SHEET_BUCKET,
  GRAIN_SHEET_SKIP, INKPAPER_FRAG, STIPPLE_FALLOFF, STIPPLE_FRINGE_CSS,
} from './inkpaper.glsl';
import * as THREE from 'three';
import { DEPTH_PULL, edgeLinesFor, edgesWithFaces, flatPullFor, outlineMaterial, THRESHOLD_PROP_DEG, WIDTH } from './EdgeLines';
import { createGroundMaterial } from './GroundMaterial';
import { createInkPaperMaterial } from './InkPaperMaterial';
import { silhouetteMaterial } from './Silhouette';

describe('the sheet grain (ERRATA 01:12)', () => {
  it('leaves ERRATA 01:17 (3) alone: the world grain still fades 6 -> 14', () => {
    expect([GRAIN_GRAZE_START, GRAIN_GRAZE_END]).toEqual([6, 14]);
    // 1.45 since the hex re-tiling (mat4 polish 3): the K1 desk top back inside 21:25's 3.2-4.8.
    expect(GRAIN_SHEET).toBe(1.45);
  });

  it('is the complement of the world grain\'s fade', () => {
    expect(INKPAPER_FRAG).toContain('* sqrt(max(1.0 - graze * graze, 0.0))');
    expect(INKPAPER_FRAG).toContain('g = graze * g + sheetK * gs;');
  });

  it('is read at the SURFACE point, never on the direction from the lens (mat4 polish)', () => {
    // The first build's coordinate was normalize(vWorld - cameraPosition): the grain slid over
    // the print under every camera translation. Every tap now takes the world point.
    expect(INKPAPER_FRAG).not.toContain('sheetDir');
    expect(INKPAPER_FRAG).not.toMatch(/dFd[xy]\(\s*normalize\(\s*vWorld - cameraPosition/);
    const taps = INKPAPER_FRAG.match(/sheetLevel\(sp, sx, sy, th, /g) ?? [];
    expect(taps.length).toBe(4);                    // 2 depth octaves x 2 stretch octaves
    for (const plane of ['sp = vWorld.xz;', 'sp = vWorld.zy;', 'sp = vWorld.xy;']) {
      expect(INKPAPER_FRAG).toContain(plane);
    }
    // The camera sets only the crossfade weights: the direction and the stretch are quantised.
    expect(INKPAPER_FRAG).toContain('float kk = floor(kap);');
    expect(INKPAPER_FRAG).toMatch(/float n = ceil\(PI \* exp2\(k\) \/ [0-9.]+\);/);
    expect(GRAIN_SHEET_BUCKET).toBe(1);
  });

  it('re-tiles every tap: no bare repeat of the tile (mat4 polish 2)', () => {
    // A plain repeat put one tile period on screen and one tile row on each screen row wherever
    // the lens looked down a bucket's axis: a weave with hairlines at K4, K7 and K0 (horizontal
    // autocorrelation 0.12-0.20 at the tile's lag; under 0.05 re-tiled). The tap goes through
    // the world grain's hex re-tiling, and nothing else in the sheet path fetches the tile.
    const tap = INKPAPER_FRAG.slice(INKPAPER_FRAG.indexOf('float sheetTap('), INKPAPER_FRAG.indexOf('float sheetLevel('));
    expect(tap).toContain('return grainPlane(q, qx, qy, salt);');
    expect(tap).not.toContain('textureGrad(');
    const level = INKPAPER_FRAG.slice(INKPAPER_FRAG.indexOf('float sheetLevel('), INKPAPER_FRAG.indexOf('One PCF shadow lookup'));
    expect(level).not.toContain('textureGrad(');
    // One salt per (level, bucket), so two buckets never read the same patch offsets.
    expect(level).toContain('base + uint(ja)');
    expect(level).toContain('base + uint(jb)');
  });

  it('skips a tap only where it is under 3 % of the blend', () => {
    expect(GRAIN_SHEET_SKIP).toBeGreaterThan(0);
    expect(GRAIN_SHEET_SKIP).toBeLessThanOrEqual(0.03);
    expect(INKPAPER_FRAG).toContain(`if (wt * (1.0 - w) >= ${GRAIN_SHEET_SKIP.toFixed(4)}) a = sheetTap(`);
    expect(INKPAPER_FRAG).toContain(`if (wt * w >= ${GRAIN_SHEET_SKIP.toFixed(4)})`);
  });

  it('fades out toward the horizon, past every K0 tape pixel', () => {
    // K0's nearest tape is squeezed 11.9:1 (GRAIN_SHEET's note) and must keep all of it.
    expect(GRAIN_FAR_START).toBeGreaterThan(11.9);
    expect(GRAIN_FAR_END).toBeGreaterThan(GRAIN_FAR_START);
    expect(INKPAPER_FRAG).toContain('* farK;');
  });

  it('keeps a facing surface on the 1b-d expression, term for term', () => {
    // gAmp is graze unless the sheet grain was read; the multiply is the old line with gAmp for graze.
    expect(INKPAPER_FRAG).toContain('float gAmp = graze;');
    // ERRATA 18:10 (mat5) puts shadeGain in the line; it is mix(1.0, x, shadeK), exactly 1.0
    // wherever the law leaves the paper lit, so a lit facing surface is still term for term.
    expect(INKPAPER_FRAG).toMatch(/color \*= max\(1\.0 \+ [0-9.]+ \* uGrainK \* shadeGain \* gAmp \* \(2\.0 \* g\), 0\.0\);/);
    expect(INKPAPER_FRAG).toMatch(/float shadeGain = mix\(1\.0, .*, shadeK\);/);
  });

  it('takes the surface point\'s derivatives outside the per-pixel branch', () => {
    const d = INKPAPER_FRAG.indexOf('vec3 sheetDx = dFdx(vWorld);');
    const branch = INKPAPER_FRAG.indexOf('if (sheetK > 0.001) {');
    expect(d).toBeGreaterThan(0);
    expect(branch).toBeGreaterThan(d);
    expect(INKPAPER_FRAG.slice(branch)).not.toMatch(/dFd[xy]\(/);
  });
});

describe('the stipple fringe (ERRATA 21:24, 01:18 (a))', () => {
  it('keeps its reach and thins by the cube of the weight', () => {
    expect(STIPPLE_FRINGE_CSS).toBe(8);
    expect(STIPPLE_FALLOFF).toBe(3);
    expect(INKPAPER_FRAG).toContain('pow(w, 3.0)');
  });
});

describe('outlines (ERRATA 23:39 (a))', () => {
  it('come onto their own faces when they carry them; otherwise kit lines take the whole cap and figure lines none (mat4 polish 2-3)', () => {
    for (const w of [WIDTH.prop, WIDTH.figure, WIDTH.plumb, WIDTH.slip]) {
      // What a kit or a figure builds by hand: no faces, so the flat pull alone.
      const plain = outlineMaterial(w);
      expect(plain.facePull).toBe(false);
      expect(plain.defines?.USE_FACE_PULL).toBeUndefined();
      expect(plain.flatPull).toBe(flatPullFor(w));
      // What edgeLinesFor uses: the variant, capped at DEPTH_PULL half-widths.
      const pulled = outlineMaterial(w, undefined, undefined, true);
      expect(pulled).not.toBe(plain);
      expect(pulled.facePull).toBe(true);
      expect(pulled.depthPull).toBe(DEPTH_PULL);
      expect(pulled.flatPull).toBe(flatPullFor(w));
      expect(pulled.linewidth).toBe(w);
    }
    // Kit lines keep mat4's first build (the whole cap); the figures' lines are upstream's.
    expect(flatPullFor(WIDTH.prop)).toBe(DEPTH_PULL);
    expect(flatPullFor(WIDTH.plumb)).toBe(DEPTH_PULL);
    expect(flatPullFor(WIDTH.slip)).toBe(DEPTH_PULL);
    expect(flatPullFor(WIDTH.figure)).toBe(0);

    const vs = outlineMaterial(WIDTH.prop).vertexShader;
    // The face reads sit inside the variant's #ifdef; the move itself is shared, perspective only.
    const open = vs.lastIndexOf('#ifdef USE_FACE_PULL');
    const close = vs.indexOf('#endif', open);
    for (const line of ['normalMatrix * instanceFaceA', 'normalMatrix * instanceFaceB', 'pull = max( f, 1.0 - depthPull * unit );']) {
      const at = vs.indexOf(line);
      expect(at).toBeGreaterThan(open);
      expect(at).toBeLessThan(close);
    }
    // The clip position is scaled as a whole (xy, z about the projection's offset, w): the point
    // keeps its place on screen.
    expect(vs).toContain('float unit = linewidth / ( projectionMatrix[ 1 ][ 1 ] * resolution.y );');
    expect(vs).toContain('float pull = 1.0 - flatPull * unit;');
    expect(vs).toContain('clip.xy *= pull;');
    expect(vs).toContain('clip.w *= pull;');
    // The three ways a side stays put: its face is turned away, is on the other side of the
    // centre line, or falls away from the lens there.
    expect(vs).toContain('if ( ! lone && nE > 0.0 ) return 1.0;');
    expect(vs).toContain('if ( dot( inPx, offPx ) <= 0.0 ) return 1.0;');
    expect(vs).toContain('if ( r <= 0.0 ) return 1.0;');
    // A clone (kitB's candle wicks clone the shared material) keeps what it was cloned from.
    expect(outlineMaterial(WIDTH.prop).clone().facePull).toBe(false);
    expect(outlineMaterial(WIDTH.prop).clone().flatPull).toBe(DEPTH_PULL);
    expect(outlineMaterial(WIDTH.figure).clone().flatPull).toBe(0);
    expect(outlineMaterial(WIDTH.prop, undefined, undefined, true).clone().facePull).toBe(true);
  });

  it('edgesWithFaces is EdgesGeometry plus the two faces of every edge', () => {
    const box = new THREE.BoxGeometry(2, 1, 3);
    const ref = new THREE.EdgesGeometry(box, THRESHOLD_PROP_DEG);
    const got = edgesWithFaces(box, THRESHOLD_PROP_DEG);
    expect(got.positions).toEqual(Array.from(ref.attributes.position.array));
    expect(got.faces.length).toBe(got.positions.length);
    expect(got.positions.length / 6).toBe(12);
    const p = got.positions;
    const f = got.faces;
    for (let s = 0; s < 12; s += 1) {
      const a = new THREE.Vector3().fromArray(p, s * 6);
      const b = new THREE.Vector3().fromArray(p, s * 6 + 3);
      const e = b.clone().sub(a);
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const nA = new THREE.Vector3().fromArray(f, s * 6);
      const nB = new THREE.Vector3().fromArray(f, s * 6 + 3);
      // Two unit normals, perpendicular to the edge and to each other (a box).
      expect(nA.length()).toBeCloseTo(1, 6);
      expect(nB.length()).toBeCloseTo(1, 6);
      expect(Math.abs(nA.dot(e))).toBeLessThan(1e-6);
      expect(Math.abs(nA.dot(nB))).toBeLessThan(1e-6);
      // Outward: the box is centred on the origin.
      expect(nA.dot(mid)).toBeGreaterThan(0);
      expect(nB.dot(mid)).toBeGreaterThan(0);
      // THE CONVENTION: face A's interior is toward nA x e, face B's toward e x nB. On a convex
      // box each face's interior, from the edge, heads back toward the centre and across to
      // the far side of the OTHER face's plane.
      const inA = nA.clone().cross(e);
      const inB = e.clone().cross(nB);
      expect(inA.dot(nB)).toBeLessThan(0);
      expect(inB.dot(nA)).toBeLessThan(0);
    }

    // A lone sheet: four rim edges, each with face A only.
    const sheet = edgesWithFaces(new THREE.PlaneGeometry(1, 1), THRESHOLD_PROP_DEG);
    expect(sheet.positions.length / 6).toBe(4);
    for (let s = 0; s < 4; s += 1) {
      expect(new THREE.Vector3().fromArray(sheet.faces, s * 6).z).toBeCloseTo(1, 6);
      expect(sheet.faces.slice(s * 6 + 3, s * 6 + 6)).toEqual([0, 0, 0]);
      // The rim's interior (nA x e) points at the sheet's centre.
      const a = new THREE.Vector3().fromArray(sheet.positions, s * 6);
      const b = new THREE.Vector3().fromArray(sheet.positions, s * 6 + 3);
      const inward = new THREE.Vector3(0, 0, 1).cross(b.clone().sub(a));
      expect(inward.dot(a.clone().add(b))).toBeLessThan(0);
    }
  });

  it('edgeLinesFor bakes the faces with the positions, and a mirror keeps the convention', () => {
    const mk = (sx: number) => {
      const root = new THREE.Group();
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
      mesh.position.set(3, 0, 0);
      mesh.rotation.y = 0.4;
      mesh.scale.set(sx, 2, 1);
      root.add(mesh);
      root.updateWorldMatrix(true, true);
      const lines = edgeLinesFor([mesh]) as THREE.Mesh;
      return { lines, centre: new THREE.Vector3(3, 0, 0) };
    };
    for (const sx of [1, -1]) {
      const { lines, centre } = mk(sx);
      const g = lines.geometry;
      const st = g.getAttribute('instanceStart');
      const en = g.getAttribute('instanceEnd');
      const fa = g.getAttribute('instanceFaceA');
      const fb = g.getAttribute('instanceFaceB');
      expect(fa.count).toBe(st.count);
      expect(st.count).toBe(12);
      expect((lines.material as unknown as { facePull: boolean }).facePull).toBe(true);
      for (let s = 0; s < st.count; s += 1) {
        const a = new THREE.Vector3().fromBufferAttribute(st, s);
        const b = new THREE.Vector3().fromBufferAttribute(en, s);
        const e = b.clone().sub(a);
        const nA = new THREE.Vector3().fromBufferAttribute(fa, s);
        const nB = new THREE.Vector3().fromBufferAttribute(fb, s);
        const mid = a.clone().add(b).multiplyScalar(0.5).sub(centre);
        expect(nA.length()).toBeCloseTo(1, 5);
        expect(Math.abs(nA.dot(e))).toBeLessThan(1e-5);
        expect(nA.dot(mid)).toBeGreaterThan(0);           // still outward after the bake
        expect(nB.dot(mid)).toBeGreaterThan(0);
        expect(nA.clone().cross(e).dot(nB)).toBeLessThan(0);   // and still on its own side
        expect(e.clone().cross(nB).dot(nA)).toBeLessThan(0);
      }
    }
  });

  it('setPositions keeps the faces in step: a prefix keeps them, anything else clears them', () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    mesh.updateWorldMatrix(true, true);
    const g = (edgeLinesFor([mesh]) as THREE.Mesh).geometry as unknown as {
      setPositions(a: number[]): unknown; getAttribute(n: string): THREE.InterleavedBufferAttribute;
    };
    const before = Array.from(g.getAttribute('instanceFaceA').data.array);
    const pos = Array.from(g.getAttribute('instanceStart').data.array);
    // The printer's case: two scribe segments appended to the merged outline.
    g.setPositions([...pos, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0]);
    expect(g.getAttribute('instanceStart').count).toBe(14);
    expect(g.getAttribute('instanceFaceA').count).toBe(14);
    const after = Array.from(g.getAttribute('instanceFaceA').data.array);
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after.slice(before.length)).toEqual(new Array(12).fill(0));
    // A rewrite that moves a segment: the faces no longer belong to it.
    const moved = [...pos];
    moved[0] += 1;
    g.setPositions(moved);
    expect(g.getAttribute('instanceFaceA').count).toBe(12);
    expect(Array.from(g.getAttribute('instanceFaceA').data.array).every((v) => v === 0)).toBe(true);
  });

  it('leave the fills where they are: no polygon offset on a fill or a hull (mat4 polish)', () => {
    // Stepping the fills back instead of pulling the lines was tried and withdrawn: it shifts
    // two fills against each other where they meet and took the lab's stipple-band accept (4a)
    // from 100 % to 91.39 % (EdgeLines.ts, DEPTH_PULL's note).
    const fills = [
      createInkPaperMaterial({ lit: '#ffffff' }),
      createInkPaperMaterial({ lit: '#ffffff', shade: '#000000' }),
      createGroundMaterial(),
      silhouetteMaterial(),
    ];
    for (const m of fills) expect(m.polygonOffset).toBe(false);
  });
});
