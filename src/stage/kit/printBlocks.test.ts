/**
 * src/stage/kit/printBlocks.test.ts — owner `kitA` (kitA4).
 *
 * The pure half of the print: the atlas packing (ERRATA 04:37, one draw for every block),
 * the row table (§1.4's spans, the ruled lines of ERRATA 01:11 / 04:41), the gates that
 * reveal each row, the one-cell fit of ERRATA 04:38 (b), and the ink-selector patch's needles
 * in the shipped InkPaper fragment. `environment: node`: `createPrintBlocksKit` draws on a
 * canvas and is graded in page (`layout()`, the census and the cap-height probe).
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { splitDotoNum } from '@/design/DotoNum';
import { INKPAPER_FRAG } from '../materials/inkpaper.glsl';
import { createMats } from '../materials/InkPaperMaterial';
import {
  ATLAS_COLUMNS, ATLAS_GUTTER, ATLAS_MAX_PX, ATLAS_W, K6_CANDLE_BAND_X, NO_LIT_RECT, PERF, PERF4_GAP,
  PRINT_GRAZE, PRINT_INK_NEEDLES, PRINT_W, SPANS, TICK_COUNT, applyInkSelectors, atlasItems, fitLine, fitShared, grazeKeep,
  PRINT_VALUE_FACE, RESULT_LINE_K1, lineAt, liveDecal, valueGlyphFit, packAtlas, patchPrintInk, rowExtent, rowSpecs, type GateState, type LineSpec,
  type Measure, DP_ADVANCE, DP_SIDE_EM, RESULT_CONDENSE, runsWidth,
} from './printBlocks';
import { exampleStory } from './example';
import { FLAT_Z0, FLAT_Z1, TAPE_HALF } from './tape';
import { CANDLE_31_T, RESULT_T0, RESULT_T1, SNAP_DUR, buildWorldTimeline } from '../timeline/chapters';
import { createLadder } from '../timeline/ladder';
import type { RevealBlock, World } from '../types';

/** A monospace fake: every glyph is 0.6 em, so a cell is exactly 0.6 px per px of size. */
const mono: Measure = (_fam, _w, px, s) => 0.6 * px * [...s].length;

const state = (o: Partial<GateState> & { r?: Partial<GateState['reveals']> } = {}): GateState => ({
  front: o.front ?? 6,
  reveals: { imprint: 0, entry: 0, result: 0, ticks: 0, ...(o.r ?? {}) } as GateState['reveals'],
  ticks: o.ticks ?? new Array(TICK_COUNT).fill(0),
});

describe('the atlas — ERRATA 04:37: every block in one texture', () => {
  const rows = rowSpecs();
  const items = atlasItems(rows);
  const { rects, height } = packAtlas(items);

  it('places every cell once, inside the atlas, with its gutter clear of every other', () => {
    expect(Object.keys(rects).sort()).toEqual(items.map((i) => i.key).sort());
    const list = Object.entries(rects);
    for (const [, r] of list) {
      expect(r.x).toBeGreaterThanOrEqual(ATLAS_GUTTER);
      expect(r.y).toBeGreaterThanOrEqual(ATLAS_GUTTER);
      expect(r.x + r.w + ATLAS_GUTTER).toBeLessThanOrEqual(ATLAS_W);
      expect(r.y + r.h + ATLAS_GUTTER).toBeLessThanOrEqual(height);
    }
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i][1];
        const b = list[j][1];
        const apart = a.x + a.w + ATLAS_GUTTER <= b.x || b.x + b.w + ATLAS_GUTTER <= a.x
          || a.y + a.h + ATLAS_GUTTER <= b.y || b.y + b.h + ATLAS_GUTTER <= a.y;
        expect(apart, `${list[i][0]} / ${list[j][0]}`).toBe(true);
      }
    }
  });

  it('stays within the 13 canvases\' 2.56 M px it replaced', () => {
    expect(ATLAS_W * height).toBeLessThanOrEqual(ATLAS_MAX_PX);
    expect(ATLAS_COLUMNS.flat(2).length).toBe(items.length);
  });

  it('POSITIVE CONTROL: a cell left out of the columns, or placed twice, throws', () => {
    expect(() => packAtlas([...items, { key: 'stray', w: 10, h: 10 }])).toThrow(/no column/);
    expect(() => packAtlas(items, [[['header'], ['header']]])).toThrow(/twice|no column/);
  });
});

describe('the rows — §1.4\'s spans, each line on its own ruled band', () => {
  const rows = rowSpecs();

  it('keeps every road row on the flat tape and inside the printed column', () => {
    for (const r of rows.filter((x) => x.face === 'road')) {
      expect(r.a0, r.id).toBeGreaterThanOrEqual(FLAT_Z0);
      expect(r.a1, r.id).toBeLessThanOrEqual(FLAT_Z1);
      expect(r.x0, r.id).toBeGreaterThanOrEqual(-TAPE_HALF);
      expect(r.x1, r.id).toBeLessThanOrEqual(TAPE_HALF);
    }
    for (const r of rows.filter((x) => ['b1', 'b2', 'note', 'entry', 'imprint'].includes(x.block))) {
      expect(r.x1 - r.x0, r.id).toBeCloseTo(PRINT_W, 9);
    }
  });

  it('keeps each block\'s rows inside its §1.4 span, and no two rows overlap', () => {
    for (const r of rows) {
      const span = (SPANS as Record<string, readonly [number, number]>)[r.block];
      if (!span || r.face !== 'road') continue;
      expect(r.a0, r.id).toBeGreaterThanOrEqual(span[0]);
      expect(r.a1, r.id).toBeLessThanOrEqual(span[1]);
    }
    const road = rows.filter((r) => r.face === 'road').sort((a, b) => a.a0 - b.a0);
    for (let i = 1; i < road.length; i += 1) {
      const a = road[i - 1];
      const b = road[i];
      const xOverlap = a.x0 < b.x1 && b.x0 < a.x1;
      if (xOverlap) expect(b.a0, `${a.id} / ${b.id}`).toBeGreaterThanOrEqual(a.a1);
    }
  });

  it('prints the hero four as their own rows: TARGET (b2), ENTRY, RESULT, the stamp', () => {
    const ids = rows.map((r) => r.id);
    for (const id of ['b2.2', 'entry', 'result.0', 'result.1', 'imprint']) expect(ids).toContain(id);
  });
});

describe('the gates', () => {
  const rows = rowSpecs();
  const row = (id: string) => rows.find((r) => r.id === id)!;

  it('shows the front rows up to the print front, and the barcode whole at the 24.5 clamp', () => {
    expect(rowExtent(row('b1.0'), state({ front: 6 })).along).toBe(1);
    expect(rowExtent(row('b2.0'), state({ front: 6 })).along).toBe(0);
    expect(rowExtent(row('barcode'), state({ front: 24.5 })).along).toBe(1);
    expect(rowExtent(row('barcode'), state({ front: 23 })).along).toBeGreaterThan(0);
    expect(rowExtent(row('barcode'), state({ front: 23 })).along).toBeLessThan(1);
  });

  it('wipes ENTRY across x and lands the RESULT line before the stamp', () => {
    expect(rowExtent(row('entry'), state({ r: { entry: 0.5 } })).across).toBeCloseTo(0.5, 9);
    expect(rowExtent(row('result.0'), state({ r: { result: 0.55 } })).across).toBe(1);
    const stampAt = (k: number) => rowExtent(row('result.1'), state({ r: { result: k } }));
    expect(stampAt(0.55).along).toBe(0);
    expect(stampAt(0.7).along).toBe(1);
    expect(stampAt(0.7).dissolve).toBeGreaterThan(0);
    expect(stampAt(0.7).dissolve).toBeLessThan(1);
    expect(stampAt(1).dissolve).toBe(1);
  });

  it('the imprint\'s one field: setImprint(k) is setReveal(imprint, 1 − k)', () => {
    // `setImprint` is a shim onto the reveal (ERRATA 04:38 (b)); the row reads only the reveal.
    const viaShim = (k: number) => rowExtent(row('imprint'), state({ r: { imprint: 1 - k } }));
    expect(viaShim(1).along).toBe(0);
    expect(viaShim(0).along).toBe(1);
    expect(viaShim(0).dissolve).toBe(1);
    expect(viaShim(0.5).dissolve).toBeCloseTo(0.5, 9);
  });
});

describe('the fit — ERRATA 04:38 (b): one cell between each label and its value', () => {
  const target: LineSpec = { label: 'TARGET', weight: 500, runs: splitDotoNum(153.69, { frac: 2 }) };
  const entry: LineSpec = { label: 'ENTRY', weight: 500, runs: splitDotoNum(142.31, { frac: 2 }) };

  it('sets label · one cell · value to exactly the column width', () => {
    for (const line of [target, entry]) {
      const px = fitLine(mono, line, 835);
      const f = lineAt(mono, line, px, 835);
      expect(f.gap / f.cell).toBeCloseTo(1, 6);
      expect(f.labelW + f.cell + f.valueW).toBeCloseTo(835, 4);
    }
  });

  it('a shared size keeps at least one cell on every line, and exactly one on the longest', () => {
    const lines = [target, entry];
    const px = fitShared(mono, lines, 835);
    const gaps = lines.map((l) => { const f = lineAt(mono, l, px, 835); return f.gap / f.cell; });
    expect(Math.min(...gaps)).toBeCloseTo(1, 6);
    for (const g of gaps) expect(g).toBeGreaterThanOrEqual(1 - 1e-9);
  });
});

describe('the values print in the labels\' ink (sceneF r18: an 8 read as a 9 at M6-m, faint value ink)', () => {
  it('sets value glyphs in the labels\' face, condensed into Doto\'s advance and flush right in it', () => {
    expect(PRINT_VALUE_FACE).toBe('mono');
    // Martian Mono wider than the Doto advance: condensed to fit exactly, no offset
    const a = valueGlyphFit(60, 75);
    expect(a.sx).toBeCloseTo(0.8, 12);
    expect(a.dx).toBeCloseTo(0, 12);
    expect(75 * a.sx + a.dx).toBeCloseTo(60, 12);
    // narrower: never widened, set flush right inside the advance (the column is flush right)
    const b = valueGlyphFit(80, 70);
    expect(b.sx).toBe(1);
    expect(b.dx).toBeCloseTo(10, 12);
    expect(70 * b.sx + b.dx).toBeCloseTo(80, 12);
    // a font that has not measured: drawn as is
    expect(valueGlyphFit(0, 70)).toEqual({ sx: 1, dx: 0 });
    expect(valueGlyphFit(60, 0)).toEqual({ sx: 1, dx: 0 });
    expect(valueGlyphFit(Number.NaN, 70)).toEqual({ sx: 1, dx: 0 });
  });

  it('keeps every fit: the value\'s width is still Doto\'s, so the one-cell gap is unchanged (POSITIVE CONTROL: a mono width would move it)', () => {
    // Doto narrower than Martian Mono, as the faces are
    const faces: Measure = (fam, _w, px, s) => (fam === 'doto' ? 0.55 : 0.7) * px * [...s].length;
    const target: LineSpec = { label: 'TARGET', weight: 500, runs: splitDotoNum(153.69, { frac: 2 }) };
    const fit = lineAt(faces, target, 40, 600);
    const digits = target.runs.filter((r) => r.t === 'doto').reduce((n, r) => n + r.s.replace(/\s/g, '').length, 0);
    expect(digits).toBe(5);
    // every value glyph lands inside the advance the fit measured
    for (const r of target.runs) {
      if (r.t !== 'doto') continue;
      const dw = faces('doto', 850, 40, r.s);
      const mw = faces('mono', 500, 40, r.s);
      const g = valueGlyphFit(dw, mw);
      expect(mw * g.sx + g.dx).toBeCloseTo(dw, 9);
      expect(g.sx).toBeLessThan(1);
    }
    const monoValue: Measure = (fam, w, px, s) => faces(fam === 'doto' ? 'mono' : fam, w, px, s);
    expect(lineAt(monoValue, target, 40, 600).gap).toBeLessThan(fit.gap - 1);
  });
});

/**
 * sceneF polish r1: at the K6 aerial at 1440 the tape read 'ENTRY 7241' (the r18 sceneF check, K6
 * T 43.3 and the 6h pause; 1920 and T 45.3 kept the point). §7.13's 0.16 em point projected 1.58
 * CSS px there, and a square under two px can miss every whole pixel at some phase, so trilinear
 * minification left it under the ink threshold. The fit is graded here with the faces' advances as
 * the page measures them (Martian Mono 0.7 em at 500 and 600, Doto's figures 0.6 em; $SCR/out/
 * sceneF/r1/fm.mjs) on the example story's own values, so the em is the one `layout()` reports
 * (in page at 1440: ENTRY 1.0355 m, TARGET 0.9407 m with a 0.22 em point; p5.mjs).
 */
describe('the tape\'s decimal point survives the K6 aerial (sceneF polish r1)', () => {
  /** The K6 aerial's scale on the tape at 1440 × 900, CSS px per metre (kitA4v; see the perforation block). */
  const K6_PX_PER_M = 69 / 7.2;
  /** Martian Mono's stem at the line weight (500), in em: the widest ink run across '1', 'I' and '7' at 200 px in page. */
  const STEM_EM = 0.14;
  const faces: Measure = (fam, _w, px, s) => (fam === 'doto' ? 0.6 : 0.7) * px * [...s].length;
  const st = exampleStory();
  const widthOf = (id: string) => { const r = rowSpecs().find((q) => q.id === id)!; return r.x1 - r.x0; };
  /** Each point-carrying line's em (metres) and the x squeeze its glyphs get (RESULT's condense). */
  const lines = () => {
    const target: LineSpec = { label: 'TARGET', weight: 500, runs: splitDotoNum(st.tp, { frac: 2 }) };
    const stop: LineSpec = { label: 'STOP', weight: 500, runs: splitDotoNum(st.sl, { frac: 2 }) };
    const horizon: LineSpec = { label: 'HORIZON', weight: 500, runs: [{ t: 'mono', s: '24H' }] };
    const entry: LineSpec = { label: 'ENTRY', weight: 500, runs: splitDotoNum(st.entry, { frac: 2 }) };
    const result: LineSpec = { label: 'RESULT', weight: 500, runs: splitDotoNum(st.ret, { pct: true, unit: '%', sign: 'always' }) };
    const b2 = fitShared(faces, [target, stop, horizon], widthOf('b2.2'));
    return [
      { name: 'TARGET', line: target, em: b2, sx: 1 },
      { name: 'STOP', line: stop, em: b2, sx: 1 },
      { name: 'ENTRY', line: entry, em: fitLine(faces, entry, widthOf('entry')), sx: 1 },
      { name: 'RESULT', line: result, em: fitLine(faces, result, widthOf('result.0') / RESULT_CONDENSE), sx: RESULT_CONDENSE },
    ];
  };

  it('reproduces the page\'s fit: every graded line carries exactly one point', () => {
    for (const l of lines()) expect(l.line.runs.filter((r) => r.t === 'dp'), l.name).toHaveLength(1);
    const e = lines().find((l) => l.name === 'ENTRY')!;
    // the page's ENTRY em at a 0.22 em point was 1.0355 m; this point's advance is 0.008 em wider
    expect(e.em).toBeGreaterThan(1.02);
    expect(e.em).toBeLessThan(1.04);
  });

  it('is >= 2 CSS px square on TARGET, STOP and ENTRY at K6 1440, and wider than a value stem on every line, RESULT\'s condense included', () => {
    for (const l of lines()) {
      const side = DP_SIDE_EM * l.em * K6_PX_PER_M;
      const stem = STEM_EM * l.em * K6_PX_PER_M;
      expect(side * l.sx, `${l.name} point across`).toBeGreaterThan(stem);
      expect(side, `${l.name} point down`).toBeGreaterThan(stem);
      if (l.name !== 'RESULT') expect(side, l.name).toBeGreaterThanOrEqual(2);
    }
  });

  it('POSITIVE CONTROL: §7.13\'s point (0.16 em, advancing 1.35 sides) on the same lines is under 2 px — 1.58 on ENTRY, the line that lost it', () => {
    for (const l of lines()) {
      if (l.name === 'RESULT') continue;
      // the same fit with the old point's advance
      const total = (px: number) => faces('mono', 500, px, l.line.label) + faces('mono', 500, px, '0') + runsWidth(faces, l.line.runs, px)
        - DP_SIDE_EM * px * DP_ADVANCE + 0.16 * px * 1.35;
      const em = l.name === 'ENTRY' ? widthOf('entry') / total(1) : l.em * (total(1) + DP_SIDE_EM * DP_ADVANCE - 0.16 * 1.35) / total(1);
      const side = 0.16 * em * K6_PX_PER_M;
      expect(side, l.name).toBeLessThan(2);
      if (l.name === 'ENTRY') expect(side).toBeCloseTo(1.58, 1);
    }
  });

  it('keeps the fit: label, one cell and value still fill the column with the wider point', () => {
    for (const l of lines()) {
      if (l.name === 'STOP') continue;          // STOP shares TARGET's size: it keeps more than a cell
      const w = l.name === 'RESULT' ? widthOf('result.0') / RESULT_CONDENSE : widthOf(l.name === 'ENTRY' ? 'entry' : 'b2.2');
      const f = lineAt(faces, l.line, l.em, w);
      expect(f.gap / f.cell, l.name).toBeCloseTo(1, 6);
    }
  });
});

describe('the ink selectors — patched into the shipped InkPaper fragment', () => {
  it('finds each needle exactly once and replaces the one printInk mix', () => {
    for (const n of Object.values(PRINT_INK_NEEDLES)) {
      expect(INKPAPER_FRAG.split(n).length - 1, n).toBe(1);
    }
    const out = patchPrintInk(INKPAPER_FRAG);
    expect(out).not.toBeNull();
    expect(out!).toContain('uniform vec3 uInkG;');
    expect(out!).toContain('rcptDissolve');
    expect(out!.includes(PRINT_INK_NEEDLES.ink)).toBe(false);
  });

  it('POSITIVE CONTROL: a fragment whose needle moved is refused, not half-patched', () => {
    expect(patchPrintInk(INKPAPER_FRAG.replace(PRINT_INK_NEEDLES.cov, 'inkCov = a;'))).toBeNull();
    expect(patchPrintInk(INKPAPER_FRAG + PRINT_INK_NEEDLES.cov)).toBeNull();
    expect(patchPrintInk(INKPAPER_FRAG.replace(PRINT_INK_NEEDLES.law, 'float ndl = dot(N, L);'))).toBeNull();
  });

  it('lifts the cast shadow inside uLitRect only, after the shadow and its stipple are final', () => {
    const out = patchPrintInk(INKPAPER_FRAG)!;
    expect(out).toContain('uniform vec4 uLitRect;');
    const lift = out.indexOf('shadow = 1.0;', out.indexOf('uLitRect.x'));
    // After the last write the stipple makes, and before the law reads `shadow`.
    expect(lift).toBeGreaterThan(out.lastIndexOf('shadow = c0 * (1.0 - ink);'));
    expect(lift).toBeLessThan(out.indexOf('* shadow;'));
    expect(lift).toBeLessThan(out.indexOf(PRINT_INK_NEEDLES.law));
  });

  it('gives every patched material an EMPTY lit rect by default: no UV in 0..1 falls in it', () => {
    const mat = createMats().make({ lit: 0xffffff, decal: { map: new THREE.Texture(), printFront: { value: 1 }, s0: 0, s1: 1 } });
    const u = applyInkSelectors(mat, { r: 0xff0000, g: 0x00ff00, b: 0x0000ff });
    expect(u.uLitRect.value.toArray()).toEqual([...NO_LIT_RECT]);
    expect(NO_LIT_RECT[0]).toBeGreaterThan(1);
    expect(NO_LIT_RECT[2]).toBeLessThan(0);
    expect(mat.uniforms.uLitRect).toBe(u.uLitRect);
    mat.dispose();
  });
});

describe('the grazing sheen (ERRATA 2026-12-04 22:20 item 5)', () => {
  it('multiplies the print\'s coverage by rcptGraze(|n·v|), after the dissolve, before the ink mix', () => {
    const out = patchPrintInk(INKPAPER_FRAG)!;
    for (const u of ['uniform vec3 uGraze;', 'uniform vec3 uGrazeBar;', 'uniform vec4 uGrazeRect;']) expect(out).toContain(u);
    expect(out).toContain('return mix( g.z, 1.0, smoothstep( g.x, g.y, ndv ) );');
    const graze = out.indexOf('inkCov *= rcptImp ? 1.0 : rcptGraze( rcptNdv, rcptBar ? uGrazeBar : uGraze );');
    expect(graze).toBeGreaterThan(-1);
    expect(graze).toBeGreaterThan(out.indexOf('rcptDissolve( vDecalUv, uDisB'));
    expect(graze).toBeLessThan(out.indexOf('lit_lin = mix( lit_lin, rcptInk, inkCov );'));
    expect(out).toContain('float rcptNdv = abs( dot( N, normalize( cameraPosition - vWorld ) ) );');
    // N is the fragment's own normal, declared ahead of the decal block.
    expect(out.indexOf('vec3 N = normalize(vNWorld);')).toBeLessThan(graze);
  });

  it('is OFF on every material that does not opt in (the desk sheet, the mug): (0, 1, 1) at every angle, empty rect', () => {
    const mat = createMats().make({ lit: 0xffffff, decal: { map: new THREE.Texture(), printFront: { value: 1 }, s0: 0, s1: 1 } });
    const u = applyInkSelectors(mat, { r: 0xff0000, g: 0x00ff00, b: 0x0000ff });
    for (const v of [u.uGraze.value, u.uGrazeBar.value]) {
      const [deep, end, keep] = v.toArray();
      for (const ndv of [0, 0.01, 0.05, 0.2, 1]) expect(grazeKeep(ndv, { deep, end, keep })).toBe(1);
    }
    expect(u.uGrazeRect.value.toArray()).toEqual([...NO_LIT_RECT]);
    expect(mat.uniforms.uGraze).toBe(u.uGraze);
    expect(mat.uniforms.uGrazeRect).toBe(u.uGrazeRect);
    mat.dispose();
  });

  // |n·v| on the tape under the pixels, measured in page (the camera's ray onto the tape at y 0.03).
  const HATCH = [0.0538, 0.0572, 0.061, 0.058, 0.0647, 0.0758, 0.1034, 0.1119, 0.1224];   // the barcode, 1440 V7.45 / V11.8, 390 V10.6
  const K2_WORDS = [0.1144, 0.1354, 0.1557, 0.1799, 0.1856];                             // LONG … HORIZON, 1440 V 5.0

  it('fades the barcode where it hatched to <= 0.6 of its ink, and leaves K2\'s words at full ink', () => {
    for (const ndv of HATCH) expect(grazeKeep(ndv, PRINT_GRAZE.barcode), String(ndv)).toBeLessThanOrEqual(0.6);
    for (const ndv of K2_WORDS) expect(grazeKeep(ndv, PRINT_GRAZE.all), String(ndv)).toBe(1);
    for (const ndv of [0.25, 0.5, 1]) expect(grazeKeep(ndv, PRINT_GRAZE.barcode)).toBe(1);
  });

  it('POSITIVE CONTROL: one law for every row cannot do both — the barcode\'s law would fade K2\'s words', () => {
    expect(Math.min(...K2_WORDS.map((ndv) => grazeKeep(ndv, PRINT_GRAZE.barcode)))).toBeLessThan(0.9);
    expect(Math.max(...HATCH.map((ndv) => grazeKeep(ndv, PRINT_GRAZE.all)))).toBe(1);   // ...and the words' law leaves the phone's barcode black
  });

  // |n·v| at the blocks.imprint anchor (verifier, kitA6 r1): the K2 holds V 5.9–6.9, and V 7.45.
  const K2_IMPRINT = [0.0587, 0.0608];

  it('exempts the stamp\'s imprint cell (uDisA, the rect its dissolve reads) from the sheen: K2\'s payoff keeps full ink', () => {
    const out = patchPrintInk(INKPAPER_FRAG)!;
    const imp = out.indexOf('bool rcptImp = vDecalUv.x >= uDisA.x && vDecalUv.x <= uDisA.z && vDecalUv.y >= uDisA.y && vDecalUv.y <= uDisA.w;');
    expect(imp).toBeGreaterThan(out.indexOf('uniform vec4 uDisA;'));
    const graze = out.indexOf('inkCov *= rcptImp ? 1.0 : rcptGraze( rcptNdv, rcptBar ? uGrazeBar : uGraze );');
    expect(graze).toBeGreaterThan(imp);
    // The exemption reads the dissolve's own rect, so the imprint keeps its specks-to-solid arrival.
    expect(out.indexOf('rcptDissolve( vDecalUv, uDisA, uDisAk, rcptW )')).toBeLessThan(graze);
    // ...and that cell is not the barcode's, so the barcode keeps its sheen.
    const { rects } = packAtlas(atlasItems(rowSpecs()));
    const a = rects.imprint;
    const b = rects.barcode;
    expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
  });

  it('POSITIVE CONTROL: without the exemption, the every-row law would take over a quarter of the imprint\'s ink at K2', () => {
    for (const ndv of K2_IMPRINT) expect(grazeKeep(ndv, PRINT_GRAZE.all), String(ndv)).toBeLessThan(0.8);
  });
});


describe('printBlocks: the printed perforation (ERRATA 04:41), sized to resolve at the K6 aerial', () => {
  /**
   * The K6 aerial's scale on the tape at 1440 × 900, CSS px per metre: kitA4v's `__vis` boxes
   * put a 7.2 m line at 69 px (483 → 552), and kitA4's polish projected 1.62 px for the 0.17 m
   * stroke at 13230 (9.5 px/m), projected in page. This pins the world sizes to that scale.
   */
  const K6_PX_PER_M = 69 / 7.2;

  it('reaches the art pass\'s floor at K6: stroke ≥ 1.5 CSS px, rings ≥ 3 CSS px across', () => {
    expect(PERF.stroke * K6_PX_PER_M).toBeGreaterThanOrEqual(1.5);
    expect(PERF.ringD * K6_PX_PER_M).toBeGreaterThanOrEqual(3);
    // POSITIVE CONTROL: the kitA4 builder's rule (0.022 m dashes, 0.07 m rings) fails the same floor.
    expect(0.022 * K6_PX_PER_M).toBeLessThan(1.5);
    expect(0.07 * K6_PX_PER_M).toBeLessThan(3);
  });

  it('fills the column with nine whole rings and eight dashes, each dash clear of its rings', () => {
    expect(PERF.x0 - PERF.ringD / 2).toBeCloseTo(0, 9);
    expect(PERF.x0 + PERF.periods * PERF.pitch + PERF.ringD / 2).toBeCloseTo(PRINT_W, 9);
    expect(PERF.gap).toBeGreaterThan(PERF.ringD);
    expect(PERF.pitch - PERF.gap).toBeGreaterThan(2 * PERF.stroke);
    expect(PERF.ringD).toBeLessThan(PERF.row);
  });

  it('puts each perforation row in a gap between blocks, overlapping no other road row', () => {
    const rows = rowSpecs().filter((r) => r.face === 'road');
    const perfs = rows.filter((r) => r.block === 'perf');
    // Four perforations; perf.4 is printed as two halves either side of the candle column.
    expect(new Set(perfs.map((p) => p.id.replace(/[ab]$/, '')))).toEqual(new Set(['perf.1', 'perf.2', 'perf.3', 'perf.4']));
    expect(perfs).toHaveLength(5);
    for (const p of perfs) {
      expect(p.a1 - p.a0).toBeCloseTo(PERF.row, 9);
      for (const r of rows) {
        if (r === p) continue;
        const along = Math.min(p.a1, r.a1) - Math.max(p.a0, r.a0);
        const across = Math.min(p.x1, r.x1) - Math.max(p.x0, r.x0);
        expect(along > 0 && across > 0, `${p.id} vs ${r.id}`).toBe(false);
      }
    }
  });
});

describe('printBlocks: perf.4 breaks across the candle column (kitA4 polish r2)', () => {
  const rows = rowSpecs();
  const row = (id: string) => rows.find((r) => r.id === id)!;
  const ringX = (k: number) => -PRINT_W / 2 + PERF.x0 + k * PERF.pitch;

  it('prints nothing inside the K6 candle band, and each half ends on a whole ring', () => {
    const a = row('perf.4a');
    const b = row('perf.4b');
    expect(a.x0).toBeCloseTo(-PRINT_W / 2, 9);
    expect(b.x1).toBeCloseTo(PRINT_W / 2, 9);
    expect(a.x1).toBeLessThanOrEqual(-K6_CANDLE_BAND_X - 0.05);
    expect(b.x0).toBeGreaterThanOrEqual(K6_CANDLE_BAND_X + 0.05);
    // Ring 3 and ring 5 are whole inside their halves, and no dash toward the centre starts.
    expect(ringX(3) + PERF.ringD / 2).toBeLessThan(a.x1);
    expect(ringX(3) + PERF.gap / 2).toBeGreaterThan(a.x1);
    expect(ringX(5) - PERF.ringD / 2).toBeGreaterThan(b.x0);
    expect(ringX(5) - PERF.gap / 2).toBeLessThan(b.x0);
    expect(PERF4_GAP).toBeCloseTo(-a.x1, 9);
    expect(PERF4_GAP).toBeCloseTo(b.x0, 9);
  });

  it('maps each half onto its own stretch of the shared rule, texel for texel', () => {
    for (const r of [row('perf.4a'), row('perf.4b')]) {
      const [f0, f1] = r.artU!;
      expect(r.art).toBe('perf');
      expect(-PRINT_W / 2 + f0 * PRINT_W).toBeCloseTo(r.x0, 9);
      expect(-PRINT_W / 2 + f1 * PRINT_W).toBeCloseTo(r.x1, 9);
    }
    // The shared cell keeps perf.1's full-width size.
    const cell = atlasItems(rows).find((i) => i.key === 'perf')!;
    expect(cell.w).toBe(Math.round(PRINT_W * row('perf.1').ppm));
  });

  it('wipes as ONE rule across the column: the head reaches each half when the sweep does', () => {
    const at = (k: number) => [row('perf.4a'), row('perf.4b')]
      .map((r) => rowExtent(r, state({ r: { result: k } })).across);
    const head = (k: number) => -PRINT_W / 2 + (k / 0.25) * PRINT_W;
    for (const k of [0.02, 0.05, 0.1, 0.125, 0.15, 0.2, 0.24]) {
      const [ea, eb] = at(k);
      const a = row('perf.4a');
      const b = row('perf.4b');
      expect(a.x0 + ea * (a.x1 - a.x0)).toBeCloseTo(Math.min(Math.max(head(k), a.x0), a.x1), 6);
      expect(b.x0 + eb * (b.x1 - b.x0)).toBeCloseTo(Math.min(Math.max(head(k), b.x0), b.x1), 6);
    }
    expect(at(0.25)).toEqual([1, 1]);
    expect(at(0)).toEqual([0, 0]);
  });

  it('POSITIVE CONTROL: kitA4\'s full-width perf.4 put its centre ring at x 0, inside the band', () => {
    expect(Math.abs(ringX(4))).toBeLessThan(1e-9);
    expect(Math.abs(ringX(4))).toBeLessThan(K6_CANDLE_BAND_X);
  });
});

describe('printBlocks: liveDecal — the material samples the texture its owner redraws', () => {
  it('re-points uDecalMap at the caller\'s texture; POSITIVE CONTROL: without it the material holds a copy', () => {
    const tex = new THREE.Texture();
    tex.name = 'probe';
    const mat = createMats().make({ lit: 0xffffff, decal: { map: tex, printFront: { value: 1 }, s0: 0, s1: 1 } });
    const before = mat.uniforms.uDecalMap.value as THREE.Texture;
    expect(before).not.toBe(tex);
    const v = before.version;
    tex.needsUpdate = true;
    expect(before.version).toBe(v);
    liveDecal(mat, tex);
    expect(mat.uniforms.uDecalMap.value).toBe(tex);
    liveDecal(mat, tex);
    expect(mat.uniforms.uDecalMap.value).toBe(tex);
    mat.dispose();
  });
});

/**
 * ERRATA 2026-12-05 10:40, "4b road tape (09:15)": "printBlocks' result.1 block (TARGET HIT) is
 * revealed only from T 31.3 (candle 31's snap), so the scene's stamp and the DOM RESULT row resolve
 * together". Graded on the SHIPPED schedule: `cam`'s chapters timeline drives a recording `blocks`
 * part, and every result row's gate (`rowExtent`) is read at each T. (The green TARGET HIT the art
 * pass saw at K4 was an old road's stamp, not this block: see oldRoads.ts, WHICH STAMP LIES WHERE.)
 */
describe('printBlocks: the result rows stay unprinted until candle 31 snaps (10:40)', () => {
  const RESULT_ROWS = ['perf.4a', 'perf.4b', 'result.0', 'result.1'];
  const drive = (mode: 'desktop' | 'mobile') => {
    const reveals: Record<RevealBlock, number> = { imprint: 0, entry: 0, ticks: 0, result: 0 };
    const parts = { blocks: { setReveal: (b: RevealBlock, k: number, i?: number) => { if (b !== 'ticks' || !i) reveals[b] = k; } } };
    const tl = buildWorldTimeline({ parts: {} } as unknown as World, createLadder(mode), parts);
    const at = (T: number) => {
      tl.time(T);
      return Object.fromEntries(rowSpecs().filter((r) => RESULT_ROWS.includes(r.id)).map((r) => {
        const e = rowExtent(r, { front: 24.5, reveals, ticks: [] });
        return [r.id, e.along * e.across];
      }));
    };
    return { at, kill: () => tl.kill() };
  };

  it('prints no result row at any T before 31.3, on both ladders; the stamp is solid by the 5c cut', () => {
    for (const mode of ['desktop', 'mobile'] as const) {
      const d = drive(mode);
      for (let T = 0; T < CANDLE_31_T; T += 0.01) {
        for (const [id, shown] of Object.entries(d.at(T))) expect(shown, `${mode} ${id} T ${T.toFixed(2)}`).toBe(0);
      }
      // The stamp (k0 RESULT_LINE_K1 of the result reveal) lands at RESULT_T0 + 0.55 (RESULT_T1 - RESULT_T0):
      // T 33.03 on the 2026-12-03 21:17 schedule (32.7 -> 33.3), T 31.63 once cam8 lands ERRATA 10:40's
      // snap schedule (31.3 -> 31.9; $SCR/out/kitA8p/req/cam8-result-reveal.patch). Both are after the snap.
      const first = (() => { for (let T = CANDLE_31_T; T <= 40; T += 0.01) if (d.at(T)['result.1'] > 0) return T; return NaN; })();
      expect(first).toBeGreaterThanOrEqual(CANDLE_31_T);
      expect(first).toBeCloseTo(RESULT_T0 + RESULT_LINE_K1 * (RESULT_T1 - RESULT_T0), 1);
      expect(d.at(RESULT_T1 + 0.1)['result.1']).toBe(1);
      d.kill();
    }
  });

  it('on the 10:40 snap schedule (CANDLE_31_T -> + SNAP_DUR) result.1 first prints at T 31.63 and is solid by 31.9, inside 4b', () => {
    // The ramp cam8 is asked to ship, read through the same gate. The shipped-schedule test above
    // follows RESULT_T0 / RESULT_T1, so it reads this schedule too once chapters.ts carries it.
    const r1 = rowSpecs().find((r) => r.id === 'result.1')!;
    const shown = (T: number) => {
      const k = Math.min(Math.max((T - CANDLE_31_T) / SNAP_DUR, 0), 1);
      const e = rowExtent(r1, { front: 24.5, reveals: { imprint: 0, entry: 0, ticks: 0, result: k }, ticks: [] });
      return e.along * e.across;
    };
    let first = NaN;
    for (let T = 30; T <= 34; T += 0.005) if (shown(T) > 0) { first = T; break; }
    expect(first).toBeGreaterThanOrEqual(CANDLE_31_T);
    expect(first).toBeCloseTo(CANDLE_31_T + RESULT_LINE_K1 * SNAP_DUR, 1);
    expect(Math.abs(first - 31.63)).toBeLessThan(0.02);
    expect(shown(CANDLE_31_T + SNAP_DUR)).toBe(1);
    for (const mode of ['desktop', 'mobile'] as const) {
      const b4 = createLadder(mode).chapters.find((c) => c.id === '4b')!;
      expect(CANDLE_31_T + SNAP_DUR, mode).toBeLessThanOrEqual(b4.t1);
      expect(first, mode).toBeGreaterThan(b4.t0);
    }
  });

  it('POSITIVE CONTROL: the same gate read at a reveal that started at K4 (T 30.3) shows result.1 before the snap', () => {
    const r1 = rowSpecs().find((r) => r.id === 'result.1')!;
    // A reveal ramp over T 30.3 – 30.9 puts k at 1 by T 30.9 < 31.3.
    const k = (T: number) => Math.min(Math.max((T - 30.3) / 0.6, 0), 1);
    const e = rowExtent(r1, { front: 24.5, reveals: { imprint: 0, entry: 0, ticks: 0, result: k(31.0) }, ticks: [] });
    expect(e.along * e.across).toBe(1);
  });
});
