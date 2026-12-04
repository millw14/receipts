/**
 * src/stage/kit/kit5.test.ts — the integration round's kit items, measured in node. Owner `kit5`.
 *
 *   - ERRATA 2026-12-04 18:15, example vs live: on the example call's data the board's second row
 *     and the stamp's imprint say `EXAMPLE · ENTRY MARK`; an example price never stands beside a
 *     live slot or the word PHOENIX.
 *   - ERRATA 14:55 / 18:10 road wiring: the flat gate's and board's cards fade in on an ordered
 *     dither, with their cut lines, on their OWN materials (one program each, no blend).
 *   - ERRATA 18:10 mat4 (1): the K7 slips' material has its stipple off.
 *
 * `environment: node`: the props that draw on a `<canvas>` run under a recording-free fake
 * document (the pattern `desk.test.ts` uses).
 */
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMats } from '../materials/InkPaperMaterial';
import { INTRO_SHOT, type IntroData } from '../types';
import { exampleData } from '@/intro/fx/introCopy';
import { createBoard } from './board';
import { EXAMPLE_MARK_LINE, isExampleData } from './example';
import { createGate, fadingPaperLineMaterial, paperLineMaterial } from './gate';
import { ABSENT_SLOT, imprintLine } from './printBlocks';
import { createSpike } from './spike';

/** A live read: today's slot and mark, the server's clock. */
const LIVE: IntroData = { ...INTRO_SHOT, slot: 312_501_118, solMark: 61.2, at: '2026-12-04T18:02:11.000Z', source: 'live' };

function fakeDocument() {
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(t, k) {
      if (k in t) return t[k as string];
      if (k === 'measureText') return (s: string) => ({ width: 10 * String(s).length, actualBoundingBoxAscent: 7 });
      if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      return () => undefined;
    },
    set(t, k, v) { t[k as string] = v; return true; },
  });
  return {
    createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }),
    documentElement: {},
  };
}

const g = globalThis as Record<string, unknown>;
let keepDoc: unknown;
let keepGCS: unknown;
beforeAll(() => {
  keepDoc = g.document;
  keepGCS = g.getComputedStyle;
  g.document = fakeDocument();
  g.getComputedStyle = () => ({ getPropertyValue: () => '' });
});
afterAll(() => {
  g.document = keepDoc;
  g.getComputedStyle = keepGCS;
});

describe('ERRATA 18:15 — the example says it is the example', () => {
  it('recognises the example call\'s data (exampleData, and the pinned ?shot=1 payload), never a live read', () => {
    expect(isExampleData(exampleData(LIVE))).toBe(true);
    expect(isExampleData(INTRO_SHOT)).toBe(true);
    // Positive controls: a live read, and a live read that happens to share the example's price.
    expect(isExampleData(LIVE)).toBe(false);
    expect(isExampleData({ ...LIVE, solMark: INTRO_SHOT.solMark })).toBe(false);
  });

  it('the board\'s second row: EXAMPLE · ENTRY MARK on the example, PHOENIX MARK · SLOT on live data', () => {
    const board = createBoard(createMats());
    board.setData(exampleData(LIVE));
    const ex = board.metrics();
    expect(board.example).toBe(true);
    expect(ex.row1).toBe('SOL-PERP  142.31');
    expect(ex.row2).toBe(EXAMPLE_MARK_LINE);
    expect(ex.row2).not.toMatch(/PHOENIX|SLOT|\d/);
    // Every glyph of the new row is in the 5 × 7 table (the Y was added for it).
    expect(ex.unknown).toEqual([]);
    // The row still fits the type width it is fitted to.
    expect(ex.row2Width).toBeLessThanOrEqual(8.6 + 1e-9);
    // The frozen setText keeps the example's row while the data is the example's.
    board.setText('142.31', String(LIVE.slot));
    expect(board.metrics().row2).toBe(EXAMPLE_MARK_LINE);
    // Positive control: live data prints §1.3's row with the live slot under the live mark.
    board.setData(LIVE);
    expect(board.example).toBe(false);
    expect(board.metrics().row1).toBe('SOL-PERP  61.20');
    expect(board.metrics().row2).toBe(`PHOENIX MARK · SLOT ${LIVE.slot}`);
    board.dispose();
  });

  it('the stamp\'s imprint, the tape line above the ENTRY: the same words on the example, the slot on live data', () => {
    expect(imprintLine(exampleData(LIVE))).toBe(EXAMPLE_MARK_LINE);
    expect(imprintLine(INTRO_SHOT)).toBe(EXAMPLE_MARK_LINE);
    expect(imprintLine(LIVE)).toBe(`SLOT ${LIVE.slot}`);
    expect(imprintLine({ ...LIVE, slot: 0 })).toBe(`SLOT ${ABSENT_SLOT}`);
  });
});

describe('ERRATA 14:55 — the flat gate and board fade in on a dither', () => {
  /** The card's paper mesh: `gate.card` is the mesh, `board.card` a group holding `board.cardMesh`. */
  const cardOf = (name: 'gate' | 'board', root: THREE.Object3D) =>
    root.getObjectByName(name === 'gate' ? 'gate.card' : 'board.cardMesh') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | undefined;
  for (const [name, make] of [['gate', createGate], ['board', createBoard]] as const) {
    it(`${name}: setFade drives its card's uDither and its cut lines' uFade, on materials of its own`, () => {
      const p = make(createMats());
      const card = cardOf(name, p.root);
      expect(card, `${name}.card`).toBeTruthy();
      const lines: THREE.Mesh[] = [];
      p.root.traverse((o) => { if (/outline\.card|cardLines/.test(o.name)) lines.push(o as THREE.Mesh); });
      expect(lines.length).toBe(1);
      const lineMat = lines[0].material as THREE.ShaderMaterial;
      expect(p.fade).toBe(1);
      p.setFade(0.5);
      expect(p.fade).toBe(0.5);
      expect(card!.material.uniforms.uDither.value).toBe(0.5);
      expect(lineMat.uniforms.uFade.value).toBe(0.5);
      p.setFade(-1);
      expect(card!.material.uniforms.uDither.value).toBe(0);
      p.setFade(2);
      expect(card!.material.uniforms.uDither.value).toBe(1);
      // Its own: a second prop built from the same Mats does not move with it.
      const q = make(createMats());
      p.setFade(0.25);
      expect(q.fade).toBe(1);
      const qCard = cardOf(name, q.root)!;
      expect(qCard.material.uniforms.uDither.value).toBe(1);
      expect(qCard.material).not.toBe(card!.material);
      p.dispose();
      q.dispose();
    });
  }

  it('the gate card and the board card no longer share one material (they fade at different T)', () => {
    const m = createMats();
    const gate = createGate(m);
    const board = createBoard(m);
    const gc = cardOf('gate', gate.root)!;
    const bc = cardOf('board', board.root)!;
    expect(gc.material).not.toBe(bc.material);
    gate.setFade(0.3);
    expect(board.fade).toBe(1);
    gate.dispose();
    board.dispose();
  });

  it('the fading line material is the paper-line program with a uFade discard: same source, own uniform, shared sun', () => {
    const base = paperLineMaterial();
    const a = fadingPaperLineMaterial();
    const b = fadingPaperLineMaterial();
    expect(a.fragmentShader).toBe(base.fragmentShader);
    expect(a.vertexShader).toBe(base.vertexShader);
    expect(base.fragmentShader).toContain('uniform float uFade;');
    expect(base.fragmentShader.match(/discard;/g)?.length).toBeGreaterThanOrEqual(1);
    expect(base.uniforms.uFade.value).toBe(1);
    expect(a.uniforms.uFade).not.toBe(b.uniforms.uFade);
    expect(a.uniforms.uSunDir).toBe(base.uniforms.uSunDir);
    expect(a.transparent).toBe(false);
  });
});

describe('ERRATA 18:10 mat4 (1) — the K7 slips are not stippled', () => {
  it('builds the slip material with uStippleOn 0 (the structure keeps its stipple)', () => {
    const spike = createSpike(createMats(), [], 0);
    const slips = spike.root.getObjectByName('spike.slips') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    expect(slips).toBeTruthy();
    expect(slips.material.uniforms.uStippleOn.value).toBe(0);
    // Positive control: the spike's own structure is the default (stipple on).
    const structure = spike.root.getObjectByName('spike.structure') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    expect(structure.material.uniforms.uStippleOn.value).toBe(1);
    spike.dispose();
  });
});

describe('ERRATA 18:10 kitC4 sun — the stale copies read light.ts', () => {
  it('the stub world\'s T 0 sun is AZ_0 / ELEV_0, and its sunDirection is the light rig\'s', async () => {
    const light = await import('../camera/light');
    const stub = await import('../stub/world');
    expect(stub.SUN_T0).toEqual({ azDeg: light.AZ_0, elevDeg: light.ELEV_0 });
    expect(stub.sunDirection).toBe(light.sunDirection);
    // Positive control: the copy it replaced (§1.6's first row, az −18 / elev 10) is not 01:13's sun.
    expect([light.AZ_0, light.ELEV_0]).not.toEqual([-18, 10]);
  });

  it('the kitA dev world exports light.ts\'s own sunAt', async () => {
    const light = await import('../camera/light');
    const kitA = await import('@/app/(dev)/dev/_worlds/kitA');
    expect(kitA.sunAt).toBe(light.sunAt);
  });
});
