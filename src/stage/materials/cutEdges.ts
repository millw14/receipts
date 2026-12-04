/**
 * src/stage/materials/cutEdges.ts — where a prop's paper is CUT. Owner `mat`.
 *
 * ERRATA 2026-12-04 04:41: "one paper finish across DOM and world: world props get the cards'
 * paper fibre, cut edges and ink treatment". This file is the cut-edge half of mat's share
 * ("fibre and cut-edge shading on every kit material"): it finds, on any geometry an InkPaper
 * material draws, the edges where the sheet is cut, and hands the shader each fragment's
 * distance to them. inkpaper.glsl.ts then lets the paper show at the cut: a hairline of the
 * material's own lit paper along every cut edge of a face the law has put in shade, and the
 * whole of a slab's thin side (CUT_THIN_M), the way a sheet of printed card shows its pale core
 * where it was cut. The shade law itself is not touched (see the GLSL).
 *
 * NO SEAM CHANGE, NO KIT CHANGE. The polisher before this one returned the cut edges as
 * blocked because "the shader has no per-fragment knowledge of which face is a slab's thin
 * side" without a new InkPaperParams field or an attribute the kit lanes write. Neither is
 * needed: the material annotates the geometry itself the first time it draws it
 * (InkPaperMaterial.ts, `scheduleCutEdges`), so every kit geometry — boxes, hand-built slips,
 * cylinders, merged and instanced ones — gets the attribute with no kit file edited and
 * `types.ts` untouched.
 *
 * WHAT IS A CUT EDGE. Triangles are welded by position (0.1 mm). An edge is
 *   - SMOOTH when its two triangles meet within CUT_CREASE_DEG (the prop outline's own 35°,
 *     EdgeLines' THRESHOLD_PROP_DEG): it joins them into one face ("group"), so a 32-sided
 *     cylinder's side is one face and a box face's two triangles are one;
 *   - CUT when the sheet ends there: an open border, a convex crease (the other triangle bends
 *     away behind this one), or a non-manifold edge — on a face of a SOLID: a face with no convex
 *     crease at all is a zero-thickness sheet (a print decal, the tape) and is left out;
 *   - neither when the crease is CONCAVE (an inside corner, where no cut edge is visible).
 *
 * WHAT THE SHADER GETS: `cutEdge`, a vec4 per vertex — the signed distances to up to four CUT
 * PLANES of the vertex's face, divided by the face's short extent. A cut plane contains a run
 * of cut edges and stands perpendicular to the face, so the distance to it is LINEAR over the
 * face and interpolates exactly; a straight edge made of many segments, and a cylinder's whole
 * rim, are one plane each. The shader turns each into DEVICE px with its own screen gradient
 * (scale-free, so instancing and mesh scale need nothing) and keeps the normalised value to cap
 * the hairline at CUT_CAP of a small face. A face with more than four distinct cut planes (a
 * 32-gon cap, a die-cut outline) is left out: CUT_FAR in every slot. A slab's THIN SIDE — a face
 * between two parallel cut planes at most CUT_THIN_M apart, CUT_THIN_ASPECT times longer than
 * that, whose neighbours across those planes are broad — gets 0 in every slot: all of it is cut.
 *
 * Distances are taken from the positions at annotation time. Every kit geometry that moves its
 * vertices moves each face RIGIDLY (the spike's CPU-skinned slips, the drifting clouds), and a
 * distance within a face is invariant under that, so nothing is recomputed.
 */
import * as THREE from 'three';

/** The attribute the InkPaper vertex stage reads. */
export const CUT_EDGE_ATTRIBUTE = 'cutEdge';
/** "No cut plane in this slot": a normalised distance no face reaches. */
export const CUT_FAR = 1e4;
/**
 * Two triangles meeting within this are one face: the prop outline's threshold (EdgeLines'
 * THRESHOLD_PROP_DEG, pinned equal in cutEdges.test.ts; not imported, because EdgeLines imports
 * InkPaperMaterial, which imports this file).
 */
export const CUT_CREASE_DEG = 35;
/** A slab's thin side is at most this thick, in object metres (DESIGN §1.3's die-cut card is 4 cm). */
export const CUT_THIN_M = 0.06;
/** ...and at least this many times longer than it is thick, between two BROAD faces. */
export const CUT_THIN_ASPECT = 4;

const WELD = 1e4;                     // 0.1 mm
const PLANE_DOT = 0.995;              // two cut planes with normals this close are one plane...
const PLANE_TOL = 2e-4;               // ...when they are this close (metres) along that normal
const PAIR_DOT = -0.98;               // two cut planes this close to opposite bound a slab

export interface CutEdgeReport {
  triangles: number;
  groups: number;
  /** Faces that received distances. */
  cutGroups: number;
  /** Faces drawn wholly as cut (a slab's thin side). */
  thinGroups: number;
  /** Faces left out for having more than four cut planes. */
  skippedGroups: number;
  /** Faces left out because a vertex they index is also another face's (see the per-vertex pass). */
  conflicts: number;
}

interface Plane { nx: number; ny: number; nz: number; c: number; len: number }

/** Union-find over triangles. */
function find(parent: Int32Array, i: number): number {
  let r = i;
  while (parent[r] !== r) r = parent[r];
  while (parent[i] !== r) { const n = parent[i]; parent[i] = r; i = n; }
  return r;
}

/**
 * The `cutEdge` values for a geometry: 4 floats per vertex. Returns null for a geometry with no
 * triangles to annotate. Pure: the geometry is not modified (`annotateCutEdges` sets it).
 */
export function computeCutEdges(geometry: THREE.BufferGeometry): { data: Float32Array; report: CutEdgeReport } | null {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
  if (!pos || pos.itemSize < 3) return null;
  const nV = pos.count;
  const index = geometry.getIndex();
  const nT = Math.floor((index ? index.count : nV) / 3);
  if (nT === 0) return null;

  // --- vertices, welded ---------------------------------------------------------------------
  const P = new Float64Array(nV * 3);
  const weld = new Int32Array(nV);
  const keys = new Map<string, number>();
  for (let v = 0; v < nV; v += 1) {
    const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
    P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z;
    const k = `${Math.round(x * WELD)},${Math.round(y * WELD)},${Math.round(z * WELD)}`;
    let w = keys.get(k);
    if (w === undefined) { w = keys.size; keys.set(k, w); }
    weld[v] = w;
  }
  const nW = keys.size;

  // --- triangles: vertex ids, unit normals, degenerate flags -------------------------------
  const T = new Int32Array(nT * 3);
  const N = new Float64Array(nT * 3);
  const ok = new Uint8Array(nT);
  for (let t = 0; t < nT; t += 1) {
    for (let k = 0; k < 3; k += 1) T[t * 3 + k] = index ? index.getX(t * 3 + k) : t * 3 + k;
    const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    const wa = weld[T[t * 3]], wb = weld[T[t * 3 + 1]], wc = weld[T[t * 3 + 2]];
    if (l < 1e-12 || wa === wb || wb === wc || wc === wa) continue;
    N[t * 3] = nx / l; N[t * 3 + 1] = ny / l; N[t * 3 + 2] = nz / l;
    ok[t] = 1;
  }

  // --- edges -> half-edges (t * 3 + k is the edge from corner k to corner k + 1) ----------
  const edges = new Map<number, number[]>();
  for (let t = 0; t < nT; t += 1) {
    if (!ok[t]) continue;
    for (let k = 0; k < 3; k += 1) {
      const a = weld[T[t * 3 + k]], b = weld[T[t * 3 + ((k + 1) % 3)]];
      const key = a < b ? a * nW + b : b * nW + a;
      const list = edges.get(key);
      if (list) list.push(t * 3 + k); else edges.set(key, [t * 3 + k]);
    }
  }

  const creaseDot = Math.cos(THREE.MathUtils.DEG2RAD * CUT_CREASE_DEG);
  const parent = new Int32Array(nT);
  for (let t = 0; t < nT; t += 1) parent[t] = t;
  // cut[h] = 1 when half-edge h is a cut edge of its triangle; across[h] = the triangle across it.
  // 1 = a convex crease, 2 = an open border or a non-manifold edge.
  const cut = new Uint8Array(nT * 3);
  const across = new Int32Array(nT * 3).fill(-1);
  const sideOf = (t: number, o: number): number => {
    // Signed height of vertex o over triangle t's plane.
    const a = T[t * 3] * 3;
    return N[t * 3] * (P[o * 3] - P[a]) + N[t * 3 + 1] * (P[o * 3 + 1] - P[a + 1]) + N[t * 3 + 2] * (P[o * 3 + 2] - P[a + 2]);
  };
  for (const list of edges.values()) {
    if (list.length === 2) {
      const [h1, h2] = list;
      const t1 = (h1 / 3) | 0, t2 = (h2 / 3) | 0;
      across[h1] = t2; across[h2] = t1;
      const d = N[t1 * 3] * N[t2 * 3] + N[t1 * 3 + 1] * N[t2 * 3 + 1] + N[t1 * 3 + 2] * N[t2 * 3 + 2];
      if (d >= creaseDot) {
        const r1 = find(parent, t1), r2 = find(parent, t2);
        if (r1 !== r2) parent[r1] = r2;
        continue;
      }
      // A crease: convex (cut) when each triangle's far corner lies on or behind the other's plane.
      const o2 = T[t2 * 3 + ((h2 % 3) + 2) % 3];
      const o1 = T[t1 * 3 + ((h1 % 3) + 2) % 3];
      const eps = 1e-6;
      if (sideOf(t1, o2) <= eps && sideOf(t2, o1) <= eps) { cut[h1] = 1; cut[h2] = 1; }
    } else {
      for (const h of list) cut[h] = 2;           // open border, or non-manifold
    }
  }

  // --- faces (groups): their cut planes, clustered --------------------------------------------
  const groupOf = new Int32Array(nT).fill(-1);
  const roots = new Map<number, number>();
  for (let t = 0; t < nT; t += 1) {
    if (!ok[t]) continue;
    const r = find(parent, t);
    let g = roots.get(r);
    if (g === undefined) { g = roots.size; roots.set(r, g); }
    groupOf[t] = g;
  }
  const nG = roots.size;
  const planes: Plane[][] = Array.from({ length: nG }, () => []);
  // A face that already has more than four cut planes is left out; stop collecting there, so a
  // die-cut outline of a thousand segments costs nothing quadratic.
  const overflow = new Uint8Array(nG);
  // A face whose every cut is an OPEN border is a zero-thickness sheet: a print decal floating on
  // its slip or on the tape, the tape strip itself. Its border is where the PRINT stops, not where
  // a slab of paper was cut, and a hairline there drew a rectangle inside every spike slip (mat4
  // polish, viewed at K7). Only a face with at least one convex crease — a solid's — is cut.
  const crease = new Uint8Array(nG);
  // For each group and plane: the groups across that plane's edges (for the thin-side test).
  const acrossG: Set<number>[][] = Array.from({ length: nG }, () => []);
  const lo = new Float64Array(nG * 3).fill(Infinity);
  const hi = new Float64Array(nG * 3).fill(-Infinity);

  for (let t = 0; t < nT; t += 1) {
    const g = groupOf[t];
    if (g < 0) continue;
    for (let k = 0; k < 3; k += 1) {
      const v = T[t * 3 + k] * 3;
      for (let i = 0; i < 3; i += 1) { lo[g * 3 + i] = Math.min(lo[g * 3 + i], P[v + i]); hi[g * 3 + i] = Math.max(hi[g * 3 + i], P[v + i]); }
    }
    for (let k = 0; k < 3; k += 1) {
      const h = t * 3 + k;
      if (!cut[h]) continue;
      if (cut[h] === 1) crease[g] = 1;
      if (overflow[g]) continue;
      const a = T[t * 3 + k] * 3, b = T[t * 3 + ((k + 1) % 3)] * 3, c = T[t * 3 + ((k + 2) % 3)] * 3;
      let ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      const len = Math.hypot(ux, uy, uz);
      ux /= len; uy /= len; uz /= len;
      // In-plane normal of the edge, toward the triangle's own far corner.
      let mx = N[t * 3 + 1] * uz - N[t * 3 + 2] * uy;
      let my = N[t * 3 + 2] * ux - N[t * 3] * uz;
      let mz = N[t * 3] * uy - N[t * 3 + 1] * ux;
      const ml = Math.hypot(mx, my, mz);
      mx /= ml; my /= ml; mz /= ml;
      if (mx * (P[c] - P[a]) + my * (P[c + 1] - P[a + 1]) + mz * (P[c + 2] - P[a + 2]) < 0) { mx = -mx; my = -my; mz = -mz; }
      const pc = mx * P[a] + my * P[a + 1] + mz * P[a + 2];
      const list = planes[g];
      let j = 0;
      for (; j < list.length; j += 1) {
        const q = list[j];
        if (q.nx * mx + q.ny * my + q.nz * mz > PLANE_DOT && Math.abs(q.nx * P[a] + q.ny * P[a + 1] + q.nz * P[a + 2] - q.c) < PLANE_TOL) break;
      }
      if (j === list.length) {
        if (list.length === 4) { overflow[g] = 1; continue; }
        list.push({ nx: mx, ny: my, nz: mz, c: pc, len });
        acrossG[g].push(new Set());
      } else list[j].len += len;
      if (across[h] >= 0 && groupOf[across[h]] >= 0) acrossG[g][j].add(groupOf[across[h]]);
    }
  }

  // --- per face: the four slots, its short extent, and whether it is a slab's thin side -------
  const anyVertexOf = new Int32Array(nG).fill(-1);
  for (let t = 0; t < nT; t += 1) if (groupOf[t] >= 0 && anyVertexOf[groupOf[t]] < 0) anyVertexOf[groupOf[t]] = T[t * 3];
  const dist = (p: Plane, v: number): number => p.nx * P[v * 3] + p.ny * P[v * 3 + 1] + p.nz * P[v * 3 + 2] - p.c;

  const slots: (Plane | null)[][] = new Array(nG);
  const shortExt = new Float64Array(nG);
  const pairSep = new Float64Array(nG).fill(Infinity);
  const pairIdx: [number, number][] = new Array(nG);
  const status = new Uint8Array(nG);       // 0 none, 1 distances, 2 thin, 3 skipped, 4 shared vertex
  for (let g = 0; g < nG; g += 1) {
    const list = planes[g];
    const ext = [hi[g * 3] - lo[g * 3], hi[g * 3 + 1] - lo[g * 3 + 1], hi[g * 3 + 2] - lo[g * 3 + 2]].sort((p, q) => p - q);
    shortExt[g] = ext[1];
    if (list.length === 0 || !crease[g]) { slots[g] = [null, null, null, null]; continue; }
    if (overflow[g]) { status[g] = 3; slots[g] = [null, null, null, null]; continue; }
    const order = list.map((_, i) => i).sort((p, q) => list[q].len - list[p].len);
    const used = new Set<number>();
    const s: (Plane | null)[] = [];
    let best: [number, number] | null = null;
    let bestSep = Infinity;
    for (const i of order) {
      if (used.has(i)) continue;
      const pi = list[i];
      const j = order.find((jj) => jj !== i && !used.has(jj)
        && pi.nx * list[jj].nx + pi.ny * list[jj].ny + pi.nz * list[jj].nz < PAIR_DOT);
      if (j !== undefined) {
        used.add(i); used.add(j);
        s.push(pi, list[j]);
        const v = anyVertexOf[g];
        const sep = dist(pi, v) + dist(list[j], v);
        if (sep < bestSep) { bestSep = sep; best = [i, j]; }
      }
    }
    for (const i of order) if (!used.has(i)) s.push(list[i]);
    while (s.length < 4) s.push(null);
    slots[g] = s;
    pairSep[g] = bestSep;
    if (best) pairIdx[g] = best;
    if (Number.isFinite(bestSep) && bestSep > 0) shortExt[g] = Math.min(shortExt[g], bestSep);
    status[g] = 1;
  }
  // The thin side: a pair at most CUT_THIN_M apart on a face CUT_THIN_ASPECT times longer, and
  // every face across either plane is broad. A prism leg's sides are each other's neighbours and
  // none is broad, so a 3 cm leg stays a shaded stick; a 4 cm card's rim is drawn as cut.
  for (let g = 0; g < nG; g += 1) {
    if (status[g] !== 1 || !pairIdx[g]) continue;
    const sep = pairSep[g];
    const ext = Math.hypot(hi[g * 3] - lo[g * 3], hi[g * 3 + 1] - lo[g * 3 + 1], hi[g * 3 + 2] - lo[g * 3 + 2]);
    if (!(sep > 0 && sep <= CUT_THIN_M && ext >= CUT_THIN_ASPECT * sep)) continue;
    const [i, j] = pairIdx[g];
    let broad = true;
    let seen = 0;
    for (const set of [acrossG[g][i], acrossG[g][j]]) {
      for (const n of set) { seen += 1; if (shortExt[n] < CUT_THIN_ASPECT * sep) broad = false; }
    }
    if (broad && seen > 0) status[g] = 2;
  }

  // --- per vertex ---------------------------------------------------------------------------
  // A vertex is SHARED when triangles of two faces index it (an indexed prism whose side faces
  // meet at a crease, e.g. a 7-sided leg). One value cannot serve both faces' planes, and a
  // wrong one interpolates a stray hairline across the face, so every face that touches a shared
  // vertex is left out (CUT_FAR) — both sides of it, consistently.
  const owner = new Int32Array(nV).fill(-1);
  const shared = new Uint8Array(nV);
  for (let t = 0; t < nT; t += 1) {
    const g = groupOf[t];
    if (g < 0) continue;
    for (let k = 0; k < 3; k += 1) {
      const v = T[t * 3 + k];
      if (owner[v] < 0) owner[v] = g; else if (owner[v] !== g) shared[v] = 1;
    }
  }
  let conflicts = 0;
  for (let t = 0; t < nT; t += 1) {
    const g = groupOf[t];
    if (g < 0) continue;
    for (let k = 0; k < 3; k += 1) {
      const v = T[t * 3 + k];
      if (shared[v] && (status[g] === 1 || status[g] === 2)) { status[g] = 4; conflicts += 1; }
    }
  }
  const data = new Float32Array(nV * 4).fill(CUT_FAR);
  for (let t = 0; t < nT; t += 1) {
    const g = groupOf[t];
    if (g < 0 || (status[g] !== 1 && status[g] !== 2)) continue;
    for (let k = 0; k < 3; k += 1) {
      const v = T[t * 3 + k];
      for (let s = 0; s < 4; s += 1) {
        const p = slots[g][s];
        data[v * 4 + s] = status[g] === 2 ? 0 : p ? dist(p, v) / Math.max(shortExt[g], 1e-6) : CUT_FAR;
      }
    }
  }

  let cutGroups = 0, thinGroups = 0, skippedGroups = 0;
  for (let g = 0; g < nG; g += 1) {
    if (status[g] === 1) cutGroups += 1;
    else if (status[g] === 2) thinGroups += 1;
    else if (status[g] === 3) skippedGroups += 1;
  }
  return { data, report: { triangles: nT, groups: nG, cutGroups, thinGroups, skippedGroups, conflicts } };
}

const totals = { geometries: 0, triangles: 0, thinGroups: 0, cutGroups: 0, skippedGroups: 0, conflicts: 0, ms: 0, maxMs: 0 };

/** What `annotateCutEdges` has done this session, for the lane's measurements. */
export function cutEdgeStats(): Readonly<typeof totals> {
  return { ...totals };
}

/**
 * Set `cutEdge` on a geometry that has none. Idempotent. A geometry with no position attribute,
 * or none to annotate, is left as it is and the material's default (CUT_FAR) applies.
 */
export function annotateCutEdges(geometry: THREE.BufferGeometry): CutEdgeReport | null {
  if (geometry.getAttribute(CUT_EDGE_ATTRIBUTE)) return null;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const r = computeCutEdges(geometry);
  if (!r) return null;
  geometry.setAttribute(CUT_EDGE_ATTRIBUTE, new THREE.BufferAttribute(r.data, 4));
  totals.geometries += 1;
  totals.triangles += r.report.triangles;
  totals.thinGroups += r.report.thinGroups;
  totals.cutGroups += r.report.cutGroups;
  totals.skippedGroups += r.report.skippedGroups;
  totals.conflicts += r.report.conflicts;
  const dt = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  totals.ms += dt;
  totals.maxMs = Math.max(totals.maxMs, dt);
  return r.report;
}
