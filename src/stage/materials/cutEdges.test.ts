/**
 * src/stage/materials/cutEdges.test.ts — where the paper is cut (ERRATA 2026-12-04 04:41). Owner `mat`.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import {
  annotateCutEdges, computeCutEdges, cutEdgeStats, CUT_CREASE_DEG, CUT_EDGE_ATTRIBUTE, CUT_FAR, CUT_THIN_M,
} from './cutEdges';
import { THRESHOLD_PROP_DEG } from './EdgeLines';
import { createInkPaperMaterial, scheduleCutEdges } from './InkPaperMaterial';
import { CUT_CAP, CUT_LIFT, INKPAPER_FRAG, INKPAPER_VERT, INKPAPER_VERT_DECAL } from './inkpaper.glsl';

/** The four slots at vertex v, rounded, sorted (slot order is not part of the contract). */
const at = (d: Float32Array, v: number): number[] =>
  [0, 1, 2, 3].map((s) => +d[v * 4 + s].toFixed(4)).sort((a, b) => a - b);

/** The vertices of a BoxGeometry face whose normal is n. */
function faceVerts(g: THREE.BufferGeometry, n: [number, number, number]): number[] {
  const nr = g.getAttribute('normal');
  const out: number[] = [];
  for (let v = 0; v < nr.count; v += 1) {
    if (Math.abs(nr.getX(v) - n[0]) < 1e-6 && Math.abs(nr.getY(v) - n[1]) < 1e-6 && Math.abs(nr.getZ(v) - n[2]) < 1e-6) out.push(v);
  }
  return out;
}

describe('cut edges (ERRATA 04:41)', () => {
  it('uses the prop outline threshold for a crease', () => {
    expect(CUT_CREASE_DEG).toBe(THRESHOLD_PROP_DEG);
  });

  it('gives a box face its four edges, normalised by the face\'s short extent', () => {
    const g = new THREE.BoxGeometry(2, 1, 0.5);           // the +Z face is 2 x 1
    const r = computeCutEdges(g)!;
    expect(r.report.conflicts).toBe(0);
    expect(r.report.thinGroups).toBe(0);
    expect(r.report.cutGroups).toBe(6);
    // A corner of the +Z face sits on two cut planes (0) and is a full width / height from the
    // other two: 2 / 1 and 1 / 1 in units of the face's short extent (1 m).
    for (const v of faceVerts(g, [0, 0, 1])) expect(at(r.data, v)).toEqual([0, 0, 1, 2]);
    // The +X face is 0.5 x 1: short extent 0.5, so the far planes read 1 and 2.
    for (const v of faceVerts(g, [1, 0, 0])) expect(at(r.data, v)).toEqual([0, 0, 1, 2]);
  });

  it('draws a slab\'s thin side as cut all over, and only a slab\'s', () => {
    const card = new THREE.BoxGeometry(1.2, 0.9, 0.04);    // a 4 cm die-cut card (DESIGN §1.3)
    const r = computeCutEdges(card)!;
    expect(r.report.thinGroups).toBe(4);
    for (const n of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]] as [number, number, number][]) {
      for (const v of faceVerts(card, n)) expect(at(r.data, v)).toEqual([0, 0, 0, 0]);
    }
    for (const v of faceVerts(card, [0, 0, 1])) expect(Math.min(...at(r.data, v))).toBe(0);
    // A thick block is no slab: no thin side.
    expect(computeCutEdges(new THREE.BoxGeometry(0.9, 9, 0.9))!.report.thinGroups).toBe(0);
    // A 3 cm prism leg is thin and long, but its sides' neighbours are as narrow as they are:
    // it stays a shaded stick, not a paper-white one.
    const leg = new THREE.CylinderGeometry(0.015, 0.015, 0.7, 7, 1);
    const rl = computeCutEdges(leg)!;
    expect(rl.report.thinGroups).toBe(0);
    // ...and its seven sides share their seam vertices (indexed, 51 deg apart), so no value can
    // serve both neighbours: every side is left out rather than drawn with a stray hairline.
    expect(rl.report.cutGroups).toBe(0);
    expect(rl.report.conflicts).toBeGreaterThan(0);
    // Thicker than CUT_THIN_M is not a thin side.
    expect(computeCutEdges(new THREE.BoxGeometry(1.2, 0.9, CUT_THIN_M * 1.5))!.report.thinGroups).toBe(0);
  });

  it('treats a smooth cylinder side as one face with its two rims, and leaves its caps out', () => {
    const g = new THREE.CylinderGeometry(0.5, 0.5, 2, 32, 1);
    const r = computeCutEdges(g)!;
    expect(r.report.conflicts).toBe(0);
    expect(r.report.cutGroups).toBe(1);                   // the side
    expect(r.report.skippedGroups).toBe(2);               // two 32-gon caps: more than four planes
    // A side vertex on the top rim: 0 to the top rim's plane, 2 m / short extent to the bottom's.
    const pos = g.getAttribute('position');
    const nr = g.getAttribute('normal');
    for (let v = 0; v < pos.count; v += 1) {
      if (Math.abs(nr.getY(v)) > 0.5) {
        expect(at(r.data, v)).toEqual([CUT_FAR, CUT_FAR, CUT_FAR, CUT_FAR]);
      } else {
        const s = at(r.data, v).filter((x) => x < CUT_FAR);
        expect(s.length).toBe(2);
        expect(s[0]).toBe(0);
      }
    }
  });

  it('does not cut a concave crease (an inside corner)', () => {
    // A solid L prism, 0.5 deep: the walls meeting at the inner corner (1, 1) meet concavely.
    const shape = new THREE.Shape([
      new THREE.Vector2(0, 0), new THREE.Vector2(2, 0), new THREE.Vector2(2, 1),
      new THREE.Vector2(1, 1), new THREE.Vector2(1, 2), new THREE.Vector2(0, 2),
    ]);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: false });
    const r = computeCutEdges(g)!;
    const pos = g.getAttribute('position');
    let seen = 0;
    for (let v = 0; v < pos.count; v += 1) {
      if (Math.abs(pos.getX(v) - 1) > 1e-6 || Math.abs(pos.getY(v) - 1) > 1e-6) continue;
      const s = at(r.data, v).filter((x) => x < CUT_FAR);
      if (s.length === 0) continue;                       // the 6-sided caps are left out
      seen += 1;
      // On a wall at the inner corner: the cap plane through this vertex is 0, and NOTHING else —
      // the concave edge it also sits on is not a cut.
      expect(s.filter((x) => x === 0).length).toBe(1);
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('leaves a zero-thickness sheet out: a decal\'s border is where the print stops, not a cut', () => {
    const plane = new THREE.PlaneGeometry(1, 0.6);
    const r = computeCutEdges(plane)!;
    expect(r.report.cutGroups).toBe(0);
    for (let v = 0; v < 4; v += 1) expect(at(r.data, v)).toEqual([CUT_FAR, CUT_FAR, CUT_FAR, CUT_FAR]);
    // A decal quad floating on a box, in one geometry (spike.ts's slips): the box is cut, the
    // decal is not.
    const g = mergeGeometries([new THREE.BoxGeometry(3, 0.02, 1.6), plane.clone().rotateX(-Math.PI / 2).translate(0, 0.011, 0)], false)!;
    const rg = computeCutEdges(g)!;
    expect(rg.report.cutGroups + rg.report.thinGroups).toBe(6);
    for (let v = 24; v < 28; v += 1) expect(at(rg.data, v)).toEqual([CUT_FAR, CUT_FAR, CUT_FAR, CUT_FAR]);
  });

  it('is scale-free per instance: an InstancedMesh shares one annotation', () => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    const n0 = cutEdgeStats().geometries;
    expect(annotateCutEdges(g)).not.toBeNull();
    expect(cutEdgeStats().geometries).toBe(n0 + 1);
    expect(g.getAttribute(CUT_EDGE_ATTRIBUTE).itemSize).toBe(4);
    expect(annotateCutEdges(g)).toBeNull();              // idempotent
  });

  it('annotates after the draw, keeps it while the positions stay, and redoes it when they are replaced', async () => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.Mesh(g);
    scheduleCutEdges(g, mesh);
    expect(g.getAttribute(CUT_EDGE_ATTRIBUTE)).toBeUndefined();   // never during the draw
    await Promise.resolve();
    const first = g.getAttribute(CUT_EDGE_ATTRIBUTE);
    expect(first.count).toBe(24);
    scheduleCutEdges(g, mesh);
    expect(g.getAttribute(CUT_EDGE_ATTRIBUTE)).toBe(first);
    // oldRoads.ts-style rebuild: new positions with a different count.
    const big = new THREE.BoxGeometry(2, 2, 2, 2, 1, 1);
    g.setAttribute('position', big.getAttribute('position'));
    g.setAttribute('normal', big.getAttribute('normal'));
    g.setIndex(big.getIndex());
    scheduleCutEdges(g, mesh);
    expect(g.getAttribute(CUT_EDGE_ATTRIBUTE)).toBeUndefined();   // the stale one is dropped at once
    await Promise.resolve();
    expect(g.getAttribute(CUT_EDGE_ATTRIBUTE).count).toBe(big.getAttribute('position').count);
    // A skinned figure is never annotated.
    const s = new THREE.BoxGeometry(1, 1, 1);
    scheduleCutEdges(s, Object.assign(new THREE.Mesh(s), { isSkinnedMesh: true }));
    await Promise.resolve();
    expect(s.getAttribute(CUT_EDGE_ATTRIBUTE)).toBeUndefined();
  });

  it('is read by the one InkPaper source, after the law, on shade only', () => {
    expect(INKPAPER_VERT).toContain('attribute vec4 cutEdge;');
    expect(INKPAPER_VERT).toContain('vCut = cutEdge;');
    expect(INKPAPER_VERT_DECAL).toContain('vCut = cutEdge;');
    // After the five law lines, toward lit by the shade's share only: a lit face cannot move.
    const law = INKPAPER_FRAG.indexOf('vec3 color     = mix(shade_lin, lit_lin, f);');
    const cutLine = INKPAPER_FRAG.indexOf('color = mix(color, lit_lin, cutK * (1.0 - f));');
    expect(law).toBeGreaterThan(0);
    expect(cutLine).toBeGreaterThan(law);
    expect(CUT_LIFT).toBeLessThan(1);
    expect(CUT_CAP).toBeLessThanOrEqual(0.25);
    // An unannotated geometry reads CUT_FAR: no cut edge.
    const m = createInkPaperMaterial({ lit: '#D8D3CC' });
    expect((m.defaultAttributeValues as Record<string, number[]>)[CUT_EDGE_ATTRIBUTE]).toEqual([CUT_FAR, CUT_FAR, CUT_FAR, CUT_FAR]);
    expect(m.uniforms.uCutEdge.value).toBe(1);
  });
});
