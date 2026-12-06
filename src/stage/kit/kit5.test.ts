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
import { exampleStory } from './example';
import { ROW2_PITCH_GLYPHS, TYPE_W, createBoard } from './board';
import { PAD_CAP, PAD_LINES_V, PAD_LINE_LEN, PAD_L, PAD_PX_H, PAD_PX_W, PAD_W, createDeskKit } from './desk';
import { EXAMPLE_MARK_LINE, EXAMPLE_SOURCE, LIVE_SOURCE, isExampleData } from './example';
import { createGate, fadingPaperLineMaterial, paperLineMaterial } from './gate';
import { ABSENT_SLOT, imprintLine } from './printBlocks';
import { createSpike } from './spike';

/** A live read: today's slot and mark, the server's clock. */
const LIVE: IntroData = { ...INTRO_SHOT, slot: 312_501_118, solMark: 61.2, at: '2026-12-04T18:02:11.000Z', source: 'live' };

/** Every string a canvas of the fake document was asked to print, in order. */
const printed: string[] = [];
/** Every `rect(x, y, w, h)` a canvas of the fake document was asked to path (the pad's clips). */
const rects: number[][] = [];

function fakeDocument() {
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(t, k) {
      if (k in t) return t[k as string];
      if (k === 'fillText') return (s: unknown) => { printed.push(String(s)); };
      if (k === 'rect') return (...a: number[]) => { rects.push(a); };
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
    expect(ex.row1).toBe(`SOL-PERP  ${INTRO_SHOT.solMark.toFixed(2)}`);
    expect(ex.row2).toBe(EXAMPLE_MARK_LINE);
    expect(ex.row2).not.toMatch(/PHOENIX|SLOT|\d/);
    // Every glyph of the new row is in the 5 × 7 table (the Y was added for it).
    expect(ex.unknown).toEqual([]);
    // The row still fits the type width it is fitted to.
    expect(ex.row2Width).toBeLessThanOrEqual(8.6 + 1e-9);
    // The frozen setText keeps the example's row while the data is the example's.
    board.setText(INTRO_SHOT.solMark.toFixed(2), String(LIVE.slot));
    expect(board.metrics().row2).toBe(EXAMPLE_MARK_LINE);
    // Positive control: live data prints §1.3's row with the live slot under the live mark.
    board.setData(LIVE);
    expect(board.example).toBe(false);
    expect(board.metrics().row1).toBe('SOL-PERP  61.20');
    expect(board.metrics().row2).toBe(`PHOENIX MARK · SLOT ${LIVE.slot}`);
    board.dispose();
  });

  it('the desk phone\'s screen: EXAMPLE under the example\'s mark, PHOENIX under a live one (kit5 polish)', () => {
    const desk = createDeskKit(createMats());
    const EX = exampleStory();
    // Road passes isExampleData(ctx.data); the example's frozen call and the ?shot=1 payload both say so.
    printed.length = 0;
    desk.setStory(EX.tp, EX.sl, exampleData(LIVE).solMark, isExampleData(exampleData(LIVE)));
    expect(desk.screenRows()).toEqual(['SOL-PERP', INTRO_SHOT.solMark.toFixed(2), EXAMPLE_SOURCE]);
    expect(printed).toContain(EXAMPLE_SOURCE);
    expect(printed).not.toContain(LIVE_SOURCE);
    // A caller that passes only the mark (the dev worlds before this round) still gets EXAMPLE under the example's mark.
    desk.setStory(EX.tp, EX.sl, 0);
    printed.length = 0;
    desk.setStory(EX.tp, EX.sl, INTRO_SHOT.solMark);
    expect(desk.screenRows()[2]).toBe(EXAMPLE_SOURCE);
    expect(printed).toContain(EXAMPLE_SOURCE);
    // POSITIVE CONTROL: a live read prints the venue, and the flag alone re-draws the screen
    // (a live read that shares the example's price is still live).
    printed.length = 0;
    desk.setStory(EX.tp, EX.sl, LIVE.solMark, isExampleData(LIVE));
    expect(desk.screenRows()).toEqual(['SOL-PERP', '61.20', LIVE_SOURCE]);
    expect(printed).toContain(LIVE_SOURCE);
    expect(printed).not.toContain(EXAMPLE_SOURCE);
    printed.length = 0;
    desk.setStory(EX.tp, EX.sl, INTRO_SHOT.solMark, isExampleData({ ...LIVE, solMark: INTRO_SHOT.solMark }));
    expect(desk.screenRows()).toEqual(['SOL-PERP', INTRO_SHOT.solMark.toFixed(2), LIVE_SOURCE]);
    expect(printed).toContain(LIVE_SOURCE);
    desk.dispose();
  });

  it('the board\'s second row keeps §1.3\'s 29-glyph pitch on the example and is centred (kit5 polish)', () => {
    const board = createBoard(createMats());
    const pitch29 = TYPE_W / (6 * ROW2_PITCH_GLYPHS - 1);
    board.setData(exampleData(LIVE));
    const ex = board.metrics();
    expect(ex.row2.length).toBe(20);
    expect(ex.row2Pitch).toBeCloseTo(pitch29, 12);
    expect(ex.row2Width).toBeCloseTo((6 * 20 - 1) * pitch29, 12);
    // Centred: as much panel left of the row as right of it.
    expect(ex.row2X0).toBeCloseTo(-ex.row2Width / 2, 12);
    // Live data is 29 glyphs: the same pitch, the full type width, and the same left edge as before.
    board.setData(LIVE);
    const live = board.metrics();
    expect(live.row2.length).toBe(29);
    expect(live.row2Pitch).toBeCloseTo(pitch29, 12);
    expect(live.row2Width).toBeCloseTo(TYPE_W, 12);
    expect(live.row2X0).toBeCloseTo(-TYPE_W / 2, 12);
    // A 10-digit slot (30 glyphs) is still fitted inside the type width.
    board.setData({ ...LIVE, slot: 1_312_501_118 });
    expect(board.metrics().row2Width).toBeCloseTo(TYPE_W, 12);
    expect(board.metrics().row2Pitch).toBeLessThan(pitch29);
    // POSITIVE CONTROL: fitting the example's own 20 glyphs to TYPE_W (what the board did before)
    // is a pitch 45 % wider than the live board's — the stretch the verifier saw.
    const stretched = TYPE_W / (6 * 20 - 1);
    expect(stretched / pitch29).toBeGreaterThan(1.4);
    expect(Math.abs(ex.row2Pitch - stretched)).toBeGreaterThan(0.02);
    board.dispose();
  });

  it('the stamp\'s imprint, the tape line above the ENTRY: the same words on the example, the slot on live data', () => {
    expect(imprintLine(exampleData(LIVE))).toBe(EXAMPLE_MARK_LINE);
    expect(imprintLine(INTRO_SHOT)).toBe(EXAMPLE_MARK_LINE);
    expect(imprintLine(LIVE)).toBe(`SLOT ${LIVE.slot}`);
    expect(imprintLine({ ...LIVE, slot: 0 })).toBe(`SLOT ${ABSENT_SLOT}`);
  });
});

describe('ERRATA 2026-12-06 17:00 — the pad\'s line 1 writes fully and stops at its last glyph (REPIN F9)', () => {
  // The pad's page geometry, from desk.ts's exported §2.6 constants (the left margin is 2.5 cm).
  const PPM_U = PAD_PX_W / PAD_W;
  const PPM_V = PAD_PX_H / PAD_L;
  const capPx = PAD_CAP * PPM_V;
  /** The width of line `line`'s clip on the last redraw, found by its x0 and its baseline. */
  const clipW = (line: 0 | 1 | 2): number => {
    const y = Math.round(PAD_LINES_V[line] * PPM_V) - capPx * 1.8;
    const hit = rects.filter((r) => Math.abs(r[0] - 0.025 * PPM_U) < 1e-6 && Math.abs(r[1] - y) < 1e-6);
    expect(hit.length).toBeGreaterThan(0);
    return hit[hit.length - 1][2];
  };
  const revealAll = (desk: ReturnType<typeof createDeskKit>, u: number) => {
    for (const l of [0, 1, 2] as const) { rects.length = 0; desk.pad.reveal(l, u); }
  };

  it('clips line 1 to its own ink, so u 1 is its last digit; lines 0 and 2 keep their stroke', () => {
    const desk = createDeskKit(createMats());
    const EX = exampleStory();
    desk.setStory(EX.tp, EX.sl, INTRO_SHOT.solMark, true);
    revealAll(desk, 1);
    const full = clipW(1);
    // shorter than §2.6's 7.5 cm stroke: the example's ink, not the stroke
    expect(full).toBeLessThan(PAD_LINE_LEN[1] * PPM_U - 1);
    expect(clipW(0)).toBeCloseTo(PAD_LINE_LEN[0] * PPM_U, 9);
    expect(clipW(2)).toBeCloseTo(PAD_LINE_LEN[2] * PPM_U, 9);
    // linear in u, so the reveal still follows the pen's progress
    rects.length = 0;
    desk.pad.reveal(1, 0.5);
    expect(clipW(1)).toBeCloseTo(full / 2, 9);
    // every glyph of the levels is set under that clip
    printed.length = 0;
    desk.pad.reveal(1, 1);
    expect(printed.join('')).toContain(EX.tp.toFixed(2).replace('.', ''));
    // POSITIVE CONTROL: longer levels give a longer clip, by exactly their two extra figures'
    // advance (the fake canvas measures 10 px a glyph), so the clip reads the ink, not a constant.
    rects.length = 0;
    desk.setStory(153.69, 136.62, INTRO_SHOT.solMark, true); // new levels redraw the page at u 1
    expect(clipW(1) - full).toBeCloseTo(20, 9);
    desk.dispose();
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

describe('POLISH K3 (scene10): the lock pair is centred on the price\'s INK, not its advance', () => {
  it('centres both uprights on the outermost lit dots of the example\'s price, with the old width (POSITIVE CONTROL: the advance span is off-centre)', () => {
    const board = createBoard(createMats());
    board.setData(exampleData(LIVE));
    const m = board.metrics();
    const inkMid = (m.priceInk[0] + m.priceInk[1]) / 2;
    const lockMid = (m.lockSpan[0] + m.lockSpan[1]) / 2;
    expect(Math.abs(lockMid - inkMid)).toBeLessThan(1e-9);
    // The pair keeps the advance span's width: only its centre moves.
    expect(m.lockSpan[1] - m.lockSpan[0]).toBeCloseTo(m.priceAdvance[1] - m.priceAdvance[0], 12);
    // Clear of the ink on both sides by the same margin.
    expect(m.priceInk[0] - m.lockSpan[0]).toBeCloseTo(m.lockSpan[1] - m.priceInk[1], 12);
    expect(m.priceInk[0] - m.lockSpan[0]).toBeGreaterThan(0.05);
    // CONTROL: on this price the ADVANCE span's centre is not the ink's — the old pair stood off it.
    const advMid = (m.priceAdvance[0] + m.priceAdvance[1]) / 2;
    expect(Math.abs(advMid - inkMid)).toBeGreaterThan(0.25 * m.row1Pitch);
    // Every lit dot of the price lies inside the ink extent (the extent is the dots' own edges).
    expect(m.priceInk[0]).toBeGreaterThan(m.priceAdvance[0]);
    expect(m.priceInk[1]).toBeLessThan(m.priceAdvance[1]);
    board.dispose();
  });

  it('follows a live price too: the pair re-centres on whatever ink the new figures light', () => {
    const board = createBoard(createMats());
    board.setData(LIVE);
    const m = board.metrics();
    expect(Math.abs((m.lockSpan[0] + m.lockSpan[1]) / 2 - (m.priceInk[0] + m.priceInk[1]) / 2)).toBeLessThan(1e-9);
    board.dispose();
  });
});

describe('POLISH K3 (scene10 polish): the bracket pair is a mirror image — `[ price ]`, never `] price ]`', () => {
  /** The six lock bars' x extents (upL, upR, armTL, armBL, armTR, armBR), read off the solid's vertices. */
  function bars(board: ReturnType<typeof createBoard>): Array<[number, number]> {
    const mesh = board.root.getObjectByName('board.solidMesh') as THREE.Mesh;
    const P = mesh.geometry.attributes.position;
    const per = new THREE.BoxGeometry(1, 1, 1).toNonIndexed().attributes.position.count;
    const b0 = P.count - 6 * per;
    const out: Array<[number, number]> = [];
    for (let b = 0; b < 6; b += 1) {
      let lo = Infinity; let hi = -Infinity;
      for (let i = 0; i < per; i += 1) { const x = P.getX(b0 + b * per + i); lo = Math.min(lo, x); hi = Math.max(hi, x); }
      out.push([lo, hi]);
    }
    return out;
  }

  for (const [name, data] of [['the example', exampleData(LIVE)], ['a live price', LIVE]] as const) {
    it(`points every arm inward and mirrors the left half onto the right about the pair's centre (${name})`, () => {
      const board = createBoard(createMats());
      board.setData(data);
      board.setLock(1);
      const m = board.metrics();
      const cx = (m.lockSpan[0] + m.lockSpan[1]) / 2;
      const [upL, upR, armTL, armBL, armTR, armBR] = bars(board);
      // The uprights stand on the span's ends.
      expect((upL[0] + upL[1]) / 2).toBeCloseTo(m.lockSpan[0], 6);
      expect((upR[0] + upR[1]) / 2).toBeCloseTo(m.lockSpan[1], 6);
      // Left arms run RIGHT of the left upright (toward the price); right arms run LEFT of the right one.
      for (const a of [armTL, armBL]) { expect(a[0]).toBeCloseTo(m.lockSpan[0], 6); expect(a[1]).toBeGreaterThan(m.lockSpan[0] + 0.3); }
      for (const a of [armTR, armBR]) { expect(a[1]).toBeCloseTo(m.lockSpan[1], 6); expect(a[0]).toBeLessThan(m.lockSpan[1] - 0.3); }
      // Mirror symmetry: each left bar reflected about cx lands on its right partner.
      const mirror = ([lo, hi]: [number, number]): [number, number] => [2 * cx - hi, 2 * cx - lo];
      for (const [l, r] of [[upL, upR], [armTL, armTR], [armBL, armBR]] as const) {
        expect(mirror(l)[0]).toBeCloseTo(r[0], 6);
        expect(mirror(l)[1]).toBeCloseTo(r[1], 6);
      }
      // POSITIVE CONTROL: both uprights sit right of panel x 0, so the old sign-of-x rule (`x < 0`)
      // would have sent the left arms outward — this case is the one that broke.
      expect(m.lockSpan[0]).toBeGreaterThan(0);
      board.dispose();
    });
  }
});
