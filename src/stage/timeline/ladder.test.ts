/**
 * src/stage/timeline/ladder.test.ts — owner `core`.
 *
 * BUILD-PLAN §3's `core` row and §5 Wave 0 acceptance groups 2 and 3, verbatim, plus
 * DESIGN §3.0's two caps on BOTH artboards. There is no desktop-only exemption.
 */
import { describe, expect, it } from 'vitest';
import {
  DESKTOP_KEY_IDS, EYE_LINE_MIN_Y, hFovDeg, HUMAN_KEYS, KEYS, MOBILE_KEY_IDS, TEXEL_2048_CM, texelCm,
} from '../camera/keys';
import {
  auditLadder, CAP_DEG_PER_V, CAP_DOUBLINGS_PER_V, createLadder, cubicBezier, cutJump,
  CUT_CHAPTERS, EXPECTED_EXCLUDED_WINDOWS, RAIL_LONG, RAIL_LONG_PEAK, remapMove, TOTAL_V,
} from './ladder';
import type { ChapterId, Mode } from '../types';

const MODES: Mode[] = ['desktop', 'mobile', 'reduced'];

describe('createLadder — the three totalV values, which never change', () => {
  it('is 17.0 desktop / 15.65 mobile / 4.6 reduced', () => {
    expect(createLadder('desktop').totalV).toBe(17.0);
    expect(createLadder('mobile').totalV).toBe(15.65);
    expect(createLadder('reduced').totalV).toBe(4.6);
  });

  it.each(MODES)('%s: the chapter lengths sum to totalV within 1e-9', (mode) => {
    const l = createLadder(mode);
    const sum = l.chapters.reduce((a, c) => a + (c.v1 - c.v0), 0);
    expect(Math.abs(sum - TOTAL_V[mode])).toBeLessThan(1e-9);
  });

  it.each(MODES)('%s: chapters are contiguous from 0 to totalV', (mode) => {
    const l = createLadder(mode);
    expect(l.chapters[0].v0).toBe(0);
    expect(l.chapters[l.chapters.length - 1].v1).toBeCloseTo(l.totalV, 9);
    for (let i = 1; i < l.chapters.length; i += 1) {
      expect(l.chapters[i].v0).toBeCloseTo(l.chapters[i - 1].v1, 9);
      expect(l.chapters[i].v1).toBeGreaterThan(l.chapters[i].v0);
    }
  });
});

describe('createLadder — the acceptance lookups', () => {
  const d = createLadder('desktop');
  const m = createLadder('mobile');

  it('desktop: at(5.5) is T 16.5 in chapter 2a', () => {
    expect(d.at(5.5).T).toBeCloseTo(16.5, 12);
    expect(d.at(5.5).chapter).toBe('2a');
  });

  it('desktop: vOf(3b) is 8.0 and vOf(7b) is 15.4', () => {
    expect(d.vOf('3b')).toBeCloseTo(8.0, 12);
    expect(d.vOf('7b')).toBeCloseTo(15.4, 12);
  });

  it('mobile: vOf(1a) 0.60, vOf(6) 11.10, vOf(7b) 14.45', () => {
    expect(m.vOf('1a')).toBeCloseTo(0.60, 12);
    expect(m.vOf('6')).toBeCloseTo(11.10, 12);
    expect(m.vOf('7b')).toBeCloseTo(14.45, 12);
  });

  it('desktop holds T = 3 V exactly, across cuts included', () => {
    for (let V = 0; V <= 17.0 + 1e-9; V += 0.05) {
      expect(d.at(V).T).toBeCloseTo(3 * Math.min(V, 17.0), 9);
    }
  });

  it('mobile is NOT T = 3 V, yet its chapter T windows equal the desktop ladder’s element for element', () => {
    expect(m.chapters.map((c) => [c.t0, c.t1])).toEqual(d.chapters.map((c) => [c.t0, c.t1]));
    expect(m.chapters.map((c) => c.id)).toEqual(d.chapters.map((c) => c.id));
    // 15.65 V covering T 0..51.0 is a mean 3.259 T per V, not 3.
    expect(51.0 / m.totalV).toBeCloseTo(3.259, 3);
    expect(m.at(m.totalV).T).toBeCloseTo(51.0, 9);
    expect(m.at(5.0).T).not.toBeCloseTo(15.0, 2);
  });

  it('clamps outside [0, totalV] and never returns a p outside [0, 1]', () => {
    expect(d.at(-3).V).toBe(0);
    expect(d.at(99).V).toBe(17.0);
    for (const V of [-1, 0, 0.0001, 8.9999, 9.0, 17.0, 20]) {
      const s = d.at(V);
      expect(s.p).toBeGreaterThanOrEqual(0);
      expect(s.p).toBeLessThanOrEqual(1);
    }
  });

  it('tOfV agrees with at().T', () => {
    for (let V = 0; V <= 17.0; V += 0.37) expect(d.tOfV(V)).toBeCloseTo(d.at(V).T, 12);
  });
});

describe('createLadder — chapter ids and the three feed cuts', () => {
  it.each(['desktop', 'mobile'] as const)('%s: the fifteen ids of DESIGN §3.2', (mode) => {
    expect(createLadder(mode).chapters.map((c) => c.id)).toEqual([
      'H', '1a', '1b', '2a', '2b', '3a', '3b', '4c', '4b', '5c', '5b', '6', '6h', '7c', '7b',
    ]);
  });

  it.each(['desktop', 'mobile'] as const)('%s: 4c, 5c and 7c are 0.4 V each and carry cut: true', (mode) => {
    const l = createLadder(mode);
    for (const id of CUT_CHAPTERS) {
      const ch = l.chapters.find((c) => c.id === id);
      expect(ch, id).toBeDefined();
      expect(ch!.cut).toBe(true);
      expect(ch!.v1 - ch!.v0).toBeCloseTo(0.4, 9);
      expect(ch!.from).toBeDefined();
      expect(ch!.to).toBeTruthy();
    }
    expect(l.chapters.filter((c) => c.cut)).toHaveLength(3);
  });

  it.each(MODES)('%s: no chapter id W, P, F or Ft survives from v1.0', (mode) => {
    const ids = createLadder(mode).chapters.map((c) => c.id) as string[];
    for (const dead of ['W', 'P', 'F', 'Ft']) expect(ids).not.toContain(dead);
  });

  it('reduced is eight stills, 4.6 V, with no camera move at all', () => {
    const r = createLadder('reduced');
    expect(r.chapters).toHaveLength(8);
    expect(r.chapters.map((c) => c.id)).toEqual(['H', '1b', '2b', '3b', '4b', '5b', '6h', '7b']);
    expect(r.chapters.every((c) => !c.from && !c.cut)).toBe(true);
    expect(r.chapters.map((c) => c.to)).toEqual(DESKTOP_KEY_IDS.slice());
  });

  it('every chapter carries at least one window span, inside its own V range', () => {
    for (const mode of MODES) {
      const l = createLadder(mode);
      for (const ch of l.chapters) {
        expect(ch.window.length, `${mode} ${ch.id}`).toBeGreaterThan(0);
        for (const w of ch.window) {
          expect(w.v0).toBeGreaterThanOrEqual(ch.v0 - 1e-9);
          expect(w.v1).toBeLessThanOrEqual(ch.v1 + 1e-9);
          expect(w.v1).toBeGreaterThan(w.v0);
        }
      }
    }
  });

  it('a feed cut closes to slot on toss and reopens on ink', () => {
    for (const mode of ['desktop', 'mobile'] as const) {
      const l = createLadder(mode);
      for (const id of CUT_CHAPTERS) {
        const ch = l.chapters.find((c) => c.id === id)!;
        expect(ch.window[0].to).toBe('slot');
        expect(ch.window[0].ease).toBe('toss');
        expect(ch.window[1].from).toBe('slot');
        expect(ch.window[1].ease).toBe('ink');
      }
    }
  });
});

describe('KEYS — DESIGN §3.1', () => {
  it('has exactly sixteen keys, K0–K7 and M0–M7', () => {
    expect(Object.keys(KEYS)).toHaveLength(16);
    expect(Object.keys(KEYS)).toEqual([...DESKTOP_KEY_IDS, ...MOBILE_KEY_IDS]);
    for (const [id, k] of Object.entries(KEYS)) expect(k.id).toBe(id);
  });

  it('K7.f is 70 and M7.f is 34', () => {
    expect(KEYS.K7.f).toBe(70);
    expect(KEYS.M7.f).toBe(34);
  });

  it('keeps the three desktop human holds on long lenses, with K2 the one wide', () => {
    expect([KEYS.K1.f, KEYS.K3.f, KEYS.K5.f]).toEqual([55, 42, 55]);
    expect(KEYS.K2.f).toBe(38);
    // DESIGN §3.1's hFOV table is printed to 1 dp, so 0.1° is the right tolerance:
    // hFOV = 2·atan(17.5/f) gives 49.45 at f 38, which the table lists as 49.4.
    for (const [f, spec] of [[85, 23.3], [75, 26.3], [70, 28.1], [55, 35.4], [42, 45.3], [38, 49.4], [35, 53.1]]) {
      expect(Math.abs(hFovDeg(f) - spec), `f ${f}`).toBeLessThanOrEqual(0.1);
    }
  });

  it('THE EYE-LINE RULE: every key framing a human has pos[1] >= 1.35', () => {
    for (const id of HUMAN_KEYS) {
      expect(KEYS[id].pos[1], `${id}.pos.y`).toBeGreaterThanOrEqual(EYE_LINE_MIN_Y);
    }
  });

  // §3.0's eye-line rule set K1's STATION, (−11.82, 1.40, 12.90), looking at (−8.07, 1.28, 9.23)
  // at d = 5.25. §3.1:744 then permits a look-only nudge — never pos, never f — and the cam2
  // polish took one (art-direction MAJOR, the subject sat low under blank tape): the station
  // and the distance are held, only the aim moves.
  it('K1 stands exactly at (−11.82, 1.40, 12.90); its look-only nudge holds the 5.25 m distance', () => {
    expect(KEYS.K1.pos).toEqual([-11.82, 1.40, 12.90]);
    expect(KEYS.K1.look).toEqual([-8.0708, 1.0163, 9.2474]);
    const d0 = Math.hypot(-11.82 + 8.07, 1.40 - 1.28, 12.90 - 9.23);
    const d = Math.hypot(KEYS.K1.pos[0] - KEYS.K1.look[0], KEYS.K1.pos[1] - KEYS.K1.look[1], KEYS.K1.pos[2] - KEYS.K1.look[2]);
    expect(Math.abs(d - d0)).toBeLessThan(1e-4);
  });

  it('carries K6 up (1,0,0) and M6 up (0,0,−1), and (0,1,0) everywhere else', () => {
    expect(KEYS.K6.up).toEqual([1, 0, 0]);
    expect(KEYS.M6.up).toEqual([0, 0, -1]);
    for (const [id, k] of Object.entries(KEYS)) {
      if (id !== 'K6' && id !== 'M6') expect(k.up, id).toBeUndefined();
    }
  });

  it('gives the three printer boxes a y-max of 14, so the 13.85 bulge apex casts', () => {
    for (const id of ['K0', 'K5', 'K6'] as const) expect(KEYS[id].shadowBox[1][1]).toBe(14);
  });

  it('matches DESIGN §3.4’s shadow texels at 2048² within 10 %, all <= 7 cm', () => {
    for (const id of DESKTOP_KEY_IDS) {
      const measured = texelCm(KEYS[id], 2048);
      const spec = TEXEL_2048_CM[id];
      expect(Math.abs(measured - spec) / spec, `${id} ${measured.toFixed(2)} vs ${spec}`).toBeLessThanOrEqual(0.10);
      expect(measured).toBeLessThanOrEqual(7);
    }
  });

  it('keeps every shadow box non-degenerate with its floor at y 0', () => {
    for (const [id, k] of Object.entries(KEYS)) {
      const [lo, hi] = k.shadowBox;
      expect(lo[1], id).toBe(0);
      for (let a = 0; a < 3; a += 1) expect(hi[a], `${id}[${a}]`).toBeGreaterThan(lo[a]);
      expect(k.far).toBeGreaterThan(0);
    }
  });
});

describe('railLong — the one camera ease', () => {
  it('is cubic-bezier(.355, 0, .645, 1) and peaks at 1.550×', () => {
    expect(RAIL_LONG).toEqual([0.355, 0, 0.645, 1]);
    // For cubic-bezier(a, 0, 1−a, 1) the peak derivative is exactly 1/(1−a).
    expect(1 / (1 - 0.355)).toBeCloseTo(RAIL_LONG_PEAK, 2);
    let peak = 0;
    const h = 1e-4;
    for (let t = h; t < 1 - h; t += 1e-3) {
      const slope = (cubicBezier(0.355, 0, 0.645, 1, t + h) - cubicBezier(0.355, 0, 0.645, 1, t - h)) / (2 * h);
      peak = Math.max(peak, slope);
    }
    expect(peak).toBeCloseTo(RAIL_LONG_PEAK, 2);
  });

  it('is a proper timing function: 0 at 0, 1 at 1, monotone, symmetric about the midpoint', () => {
    expect(cubicBezier(0.355, 0, 0.645, 1, 0)).toBe(0);
    expect(cubicBezier(0.355, 0, 0.645, 1, 1)).toBe(1);
    expect(cubicBezier(0.355, 0, 0.645, 1, 0.5)).toBeCloseTo(0.5, 6);
    let prev = -1;
    for (let t = 0; t <= 1; t += 0.01) {
      const y = cubicBezier(0.355, 0, 0.645, 1, t);
      expect(y).toBeGreaterThanOrEqual(prev);
      prev = y;
    }
  });

  it('remaps a move over 0.15 V of hold-in and 0.20 V of hold-out', () => {
    // A 2.2 V dive: the move itself runs over 1.85 V.
    expect(remapMove(0.15 / 2.2, 2.2)).toBeCloseTo(0, 9);
    expect(remapMove(1 - 0.20 / 2.2, 2.2)).toBeCloseTo(1, 9);
    expect(remapMove(0, 2.2)).toBe(0);
    expect(remapMove(1, 2.2)).toBe(1);
  });
});

/**
 * DESIGN §3.0's audited tables. `tools/solve.mjs` (owner `cam`) checks the same two series to
 * 0.01, so these assertions are the same figures a second, browser-free implementation must
 * reproduce.
 */
const AUDIT_TABLE: Record<'desktop' | 'mobile', Array<[ChapterId, number, number]>> = {
  //            chapter  peak dbl/V  deg/V
  // 3a deg/V RE-MEASURED 2026-12-03 (cam2): 53.5 -> 53.0 (53.0339; dbl/V 3.0225, unchanged at
  // 2 dp), because K3's look took §3.1's look-only nudge (2.46, 4.58, 26.45) -> (2.3239, 3.9413,
  // 26.4042). Measured independently of this file's audit (own 0.05 V windowing over
  // `cameraAt`, three.js quaternion angleTo), which reproduces the OLD 53.5049 on the old key.
  // 1a deg/V RE-MEASURED 2026-12-03 (cam2 polish): 27.8 -> 28.1 (28.0653; dbl/V 3.5998,
  // unchanged), because K1's look took §3.1's look-only re-aim (-8.07, 1.28, 9.23) ->
  // (-8.0708, 1.0163, 9.2474). Same independent windowing ($SCR/cam2p/move-indep.mjs), which
  // reproduces the OLD 27.7998 on the old key; 2a moves 24.2552 -> 24.2063, inside its 24.2.
  // 2a deg/V 24.2 -> 24.4 (24.4394) and 3a deg/V 53.0 -> 52.2 (52.2454) RE-MEASURED 2026-12-03
  // (cam2 polish; dbl/V 3.7859 / 3.0224, unchanged), because K2's look took §3.1's look-only
  // re-aim (-4.42, 4.66, 24.08) -> (-4.6895, 5.5067, 23.9489). Same independent windowing,
  // which reproduces the OLD 24.2063 / 53.0339 on the old key.
  desktop: [['1a', 3.60, 28.1], ['2a', 3.79, 24.4], ['3a', 3.03, 52.2], ['6', 3.29, 85.2]],
  mobile: [['1a', 3.97, 24.9], ['2a', 3.90, 23.6], ['3a', 2.01, 73.2], ['6', 3.95, 44.1]],
};

describe('audit() — DESIGN §3.0, on BOTH artboards', () => {
  it.each(['desktop', 'mobile'] as const)('%s: passes maxDoublingsPerV <= 4.0 and maxDegPerV <= 90', (mode) => {
    const a = auditLadder(createLadder(mode));
    expect(a.maxDoublingsPerV).toBeLessThanOrEqual(CAP_DOUBLINGS_PER_V);
    expect(a.maxDegPerV).toBeLessThanOrEqual(CAP_DEG_PER_V);
    expect(a.maxDoublingsPerV).toBeGreaterThan(0);
    expect(a.maxDegPerV).toBeGreaterThan(0);
  });

  it.each(['desktop', 'mobile'] as const)('%s: excludedWindows is exactly 273', (mode) => {
    // 0.45 / 0.005 + 1 = 91 dropped window starts per cut, times three non-overlapping cuts.
    expect(auditLadder(createLadder(mode)).excludedWindows).toBe(EXPECTED_EXCLUDED_WINDOWS);
    expect(3 * (0.45 / 0.005 + 1)).toBe(EXPECTED_EXCLUDED_WINDOWS);
  });

  it.each(['desktop', 'mobile'] as const)('%s: reproduces §3.0’s per-move table', (mode) => {
    const a = auditLadder(createLadder(mode));
    const by = new Map(a.perChapter.map((r) => [r.id, r]));
    for (const [id, dbl, deg] of AUDIT_TABLE[mode]) {
      const row = by.get(id)!;
      // The doublings column is printed to 2 dp and matches to 0.01 — the same tolerance
      // tools/solve.mjs gates on. The deg/V column is printed to 1 dp and is truncated in
      // places (24.26 appears as 24.2), so 0.1 is its last-digit tolerance.
      expect(Math.abs(row.doublingsPerV - dbl), `${mode} ${id} dbl ${row.doublingsPerV.toFixed(3)}`).toBeLessThanOrEqual(0.01);
      expect(Math.abs(row.degPerV - deg), `${mode} ${id} deg ${row.degPerV.toFixed(2)}`).toBeLessThanOrEqual(0.1);
    }
  });

  it.each(['desktop', 'mobile'] as const)('%s: EXCLUDES cut windows rather than scoring them 0', (mode) => {
    const a = auditLadder(createLadder(mode));
    // A window that straddles a cut is never sampled, so no cut chapter can contribute a peak.
    for (const row of a.perChapter.filter((r) => r.excluded)) {
      expect(row.doublingsPerV).toBe(0);
      expect(row.degPerV).toBe(0);
    }
    // And the jump it hides blows both caps, which is why dropping the window is the honest
    // statement and scoring it 0 would be a lie about the data.
    const l = createLadder(mode);
    for (const id of CUT_CHAPTERS) {
      const j = cutJump(l, id);
      expect(j.doublings / 0.05, `${mode} ${id} dbl/V`).toBeGreaterThan(CAP_DOUBLINGS_PER_V);
      expect(j.deg / 0.05, `${mode} ${id} deg/V`).toBeGreaterThan(CAP_DEG_PER_V);
    }
  });

  it('puts the three DESKTOP cuts in the measured 26.67–74.00 doublings/V band', () => {
    // RE-MEASURED 2026-12-03 (cam2), because ERRATA 18:10's K7 re-solve moved 7c again: the
    // desktop three are now 64.5867 / 73.9969 / 26.6752 dbl/V (was 26.7539 for 7c) and
    // 2221.3 / 2298.2 / 1752.2 deg/V (7c was 2402.9; its jump is now 87.611°, not 120.144°, as
    // the new station looks across the road rather than down it). Old floors kept below.
    // RE-MEASURED AT THE WAVE 1b-b MERGE, because cam's K0/K7 re-solve moves 7c's jump and
    // this row was the pre-solve one. §3.0's quoted "~57-74 doublings/V" no longer bounds the
    // desktop three: they are 64.58670364884739 / 73.99688563327521 / 26.75386950745559, so
    // the band is 26.75-74.00. The mobile three are 30.774163469944035 / 60.93757205897918 /
    // 78.39916742844689. All six remain far outside §3.0's caps either way, which is the point
    // the exclusion rests on. §3.0:623's own 57-74 is stale and is filed for the orchestrator.
    const d = createLadder('desktop');
    for (const id of CUT_CHAPTERS) {
      const rate = cutJump(d, id).doublings / 0.05;
      expect(rate, `${id} ${rate.toFixed(1)}`).toBeGreaterThanOrEqual(26.67); // was 26.75
      expect(rate, `${id} ${rate.toFixed(1)}`).toBeLessThanOrEqual(74.1);
    }
    for (const id of CUT_CHAPTERS) {
      expect(cutJump(d, id).deg / 0.05).toBeGreaterThan(1750); // was 2000
    }
  });

  it('reproduces DESIGN §3.5’s six cut jumps', () => {
    const d = createLadder('desktop');
    const m = createLadder('mobile');
    const spec: Array<[ReturnType<typeof createLadder>, ChapterId, number, number]> = [
      // 7c re-measured after cam's K0/K7 re-solve: was [2.867, 130.0] before it.
      // RE-MEASURED 2026-12-03 (cam2) after the K3/K4 look-only nudges and ERRATA 18:10's K7
      // re-solve, independently of cutJump (three.js Matrix4.lookAt + Quaternion.angleTo):
      // 4c 110.9 -> 111.07 (111.0663), 5c 114.9 unchanged (114.9093), 7c [1.338, 120.144] ->
      // [1.334, 87.611] (1.333760, 87.6110). The same script reproduces the OLD figures on the
      // old keys (3.229335 / 110.8547, 3.699844 / 114.9016, 1.337693 / 120.1438).
      [d, '4c', 3.229, 111.07], [d, '5c', 3.700, 114.9], [d, '7c', 1.334, 87.611],
      [m, '4c', 1.539, 142.1], [m, '5c', 3.047, 179.0], [m, '7c', 3.920, 100.8],
    ];
    for (const [l, id, dbl, deg] of spec) {
      const j = cutJump(l, id);
      expect(j.doublings, `${id} dbl`).toBeCloseTo(dbl, 2);
      expect(j.deg, `${id} deg`).toBeCloseTo(deg, 1);
    }
  });

  it('samples at 0.005 V over a 0.05 V window across the whole ladder', () => {
    const a = auditLadder(createLadder('desktop'));
    // Window starts run 0 .. totalV − 0.05 inclusive on the 0.005 grid.
    expect(a.sampledWindows + a.excludedWindows).toBe(Math.round((17.0 - 0.05) / 0.005) + 1);
  });

  it('refuses the reduced ladder, which has no camera moves to audit', () => {
    expect(() => auditLadder(createLadder('reduced'))).toThrow(/reduced ladder/i);
  });
});
