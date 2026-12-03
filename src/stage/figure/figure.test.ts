/**
 * src/stage/figure/figure.test.ts — owner `fig`'s acceptance, clause by clause.
 *
 * Every `expect` here is a number the module produces, not a number copied from DESIGN: the
 * palette is read off `FigureSpec`, the bites are read off the live `ShaderMaterial`s the
 * figure's meshes actually carry, the IK residual is the distance from the solved pen tip to
 * §2.6's own track target, and the triangle counts come from the built `BufferGeometry`s.
 *
 * TWO CLAUSES ARE DISPUTED AND BOTH ARE STILL TESTED AS WRITTEN; see `overlap` and `penDown`
 * below for the measurement each dispute rests on.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BITE, createMats, shadeOf } from '../materials/InkPaperMaterial';
import { PAD_C, PAD_L, PAD_TOP_Y, PAD_W, PAD_YAW, PAD_LINES_V as DESK_LINES_V } from '../kit/desk';
import {
  createFigure, HANDL_ELBOW_FLOOR, HANDL_REST_TARGET, seatedRest,
} from './buildPaper';
import type { PaperFigure } from './buildPaper';
import {
  AUDITOR, CALLER, SEATED_LEAN_FIX_DEG, SLOTS, SLOT_BITE, SLOT_SHADE,
} from './cast';
import {
  createDoll, dollProfile, minTripleCross, DOLL_A_HAT, DOLL_B_PHONE, DOLL_CROTCH, DOLL_HEIGHT,
  DOLL_POINTS, DOLL_TRIS,
} from './dolls';
import { HEAD_CENTRE_Y, PEN, PEN_AXIS, VISOR } from './accessories';
import { solveArmToWrist } from './ik';
import { radiusAt } from './cast';
import {
  auditorMoves, axisOverlaps, callerMoves, CASCADE_CAP, retargets, sameBoneOverlaps, travelTime,
} from './moves';
import { PAD_LINES_V, padLines, penSchedule, penTrack, padToWorld } from './pen';
import { FIGURE_EDGE_DEG, hardEdges } from './lines';
import { CHAIN_NAMES, createRig, type ChainName } from './rig';
import { chainGeometry, thumbGeometry } from './skin';
import type { Slot } from './cast';

const mats = createMats();
/** §2.6 writes on the pad's TOP surface, so the pad plane is `PAD_TOP_Y`, not `PAD_C.y`. */
const PAD = padToWorld({ ...PAD_C, y: PAD_TOP_Y }, PAD_YAW, PAD_W, PAD_L);

/** The caller, posed to §2.2's seated rest and running §2.5's script. */
function caller(): PaperFigure {
  const f = createFigure(CALLER, mats) as PaperFigure;
  seatedRest(f, PAD);
  f.schedule(callerMoves(PAD));
  return f;
}

function auditor(): PaperFigure {
  const f = createFigure(AUDITOR, mats) as PaperFigure;
  f.schedule(auditorMoves());
  return f;
}

/** Every uBite the figure's meshes carry, keyed by the lit ink they carry it with. */
function liveBites(f: PaperFigure): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>();
  f.root.traverse((o) => {
    const held = (o as unknown as { material?: unknown }).material;
    if (!held) return;
    for (const mat of Array.isArray(held) ? held : [held]) {
      const u = (mat as { uniforms?: Record<string, { value: unknown }> }).uniforms;
      if (!u?.uBite) continue;
      const hex = `#${(u.uLit.value as THREE.Color).getHexString().toUpperCase()}`;
      const set = out.get(hex) ?? new Set<number>();
      set.add(u.uBite.value as number);
      out.set(hex, set);
    }
  });
  return out;
}

// ---- DESIGN §2.1: nine slots, exact names, exact inks ---------------------------------------

describe('palette', () => {
  it('has nine slots named exactly hair, skin, top, top2, bottom, cuff, shoes, accent, visor', () => {
    expect(SLOTS).toEqual(['hair', 'skin', 'top', 'top2', 'bottom', 'cuff', 'shoes', 'accent', 'visor']);
    for (const spec of [CALLER, AUDITOR]) {
      expect(Object.keys(spec.palette)).toEqual([...SLOTS]);
      expect(Object.keys(spec.palette)).toHaveLength(9);
      // Nine real inks, not nine keys with holes in them.
      for (const s of SLOTS) expect(spec.palette[s]).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it('carries §2.1\'s Caller inks: top #443493, top2 = top, cuff #E6E1EC, accent #E9E64A', () => {
    expect(CALLER.palette.top).toBe('#443493');
    expect(CALLER.palette.top2).toBe(CALLER.palette.top);
    expect(CALLER.palette.cuff).toBe('#E6E1EC');
    expect(CALLER.palette.accent).toBe('#E9E64A');
  });

  it('carries §2.1\'s Auditor inks: top #F7F3EA, top2 #5B5590, cuff + visor #E6E1EC, accent #E9E64A', () => {
    expect(AUDITOR.palette.top).toBe('#F7F3EA');
    expect(AUDITOR.palette.top2).toBe('#5B5590');
    expect(AUDITOR.palette.cuff).toBe('#E6E1EC');
    expect(AUDITOR.palette.visor).toBe('#E6E1EC');
    expect(AUDITOR.palette.accent).toBe('#E9E64A');
  });
});

// ---- DESIGN §1.7: every slot's uBite is its own row -----------------------------------------

describe('bite', () => {
  /** §1.7's rows, by slot, with the two conflicts resolved as `cast.ts` documents them. */
  const ROW: Record<'caller' | 'auditor', Record<Slot, number>> = {
    caller: {
      hair: BITE.explicit,    // "hair … pass shade"
      skin: BITE.skin,
      top: BITE.explicit,     // "sweater … pass shade"
      top2: BITE.explicit,    // = top
      bottom: BITE.cloth,     // "trousers"
      cuff: BITE.cloth,       // RULED 12-03: worn cloth, not the die-cut stub
      shoes: BITE.explicit,   // conflict B: §1.7 has no row for the `outline` ink
      accent: BITE.explicit,  // conflict A: §2.1 prints an explicit shade for the highlighter
      visor: BITE.cloth,
    },
    auditor: {
      hair: BITE.explicit,
      skin: BITE.skin,
      top: BITE.cloth,        // "shirt"
      top2: BITE.cloth,       // "waistcoat"
      bottom: BITE.explicit,  // §2.1 gives the trousers an explicit #1B1247
      cuff: BITE.cloth,
      shoes: BITE.explicit,
      accent: BITE.explicit,
      visor: BITE.cloth,      // "visor"
    },
  };

  it('declares each slot at its §1.7 row', () => {
    for (const who of ['caller', 'auditor'] as const) {
      for (const s of SLOTS) expect(SLOT_BITE[who][s]).toBe(ROW[who][s]);
    }
  });

  it('puts that uBite on the material the mesh actually holds', () => {
    for (const spec of [CALLER, AUDITOR]) {
      const f = createFigure(spec, mats) as PaperFigure;
      const live = liveBites(f);
      // Every slot's ink is present on the figure, carrying exactly its row's bite.
      for (const s of SLOTS) {
        const ink = spec.palette[s].toUpperCase();
        const seen = live.get(ink);
        if (spec.id === 'caller' && s === 'visor') continue;   // §2.1: she has no visor
        expect(seen, `${spec.id}.${s} ink ${ink} missing from the built figure`).toBeDefined();
        expect([...seen!]).toContain(ROW[spec.id][s]);
      }
      // And nothing on the figure carries a bite no slot asked for.
      const allowed = new Set(SLOTS.map((s) => ROW[spec.id][s]));
      for (const [ink, set] of live) {
        for (const b of set) expect(allowed, `${ink} carries an unasked bite ${b}`).toContain(b);
      }
      f.dispose();
    }
  });

  it('justifies conflict B arithmetically: a 0.55 bite makes the outline ink BRIGHTER in shade', () => {
    const outline = CALLER.palette.shoes;              // #16112B, §2.1's `outline`
    const litBlue = new THREE.Color(outline).b;        // linear-sRGB, three's working space
    const atCloth = shadeOf({ lit: outline, bite: BITE.cloth })[2];
    const atZero = shadeOf({ lit: outline, bite: BITE.explicit })[2];
    // §1.7's law is mix(lit·0.26, INK, uBite): INK is #3E2F8F, far brighter in blue than the
    // outline ink itself, so biting the darkest ink in the palette towards it INVERTS the
    // shading. 0.00 is the only row that keeps shade below lit.
    expect(atZero).toBeCloseTo(0.26 * litBlue, 6);
    expect(atCloth / litBlue).toBeGreaterThan(6);
    expect(atZero / litBlue).toBeCloseTo(0.26, 6);
  });

  it('justifies conflict A: the highlighter row exists but §2.1 declares an explicit shade', () => {
    expect(BITE.highlighter).toBe(0.42);               // the row is real
    expect(SLOT_SHADE.caller.accent).toBe('#9C9A3A');  // and §2.1 bypasses it
    expect(SLOT_BITE.caller.accent).toBe(BITE.explicit);
    // "pass shade" means the bite is never read, which `shadeOf` shows: the shade wins outright.
    expect(shadeOf({ lit: CALLER.palette.accent, shade: '#9C9A3A', bite: BITE.highlighter }))
      .toEqual([...new THREE.Color('#9C9A3A').toArray()]);
  });

  /**
   * ERRATA 2026-12-03 08:40 assigned this check to `fig` and nothing on the branch performed
   * it: the Auditor's visor and the Caller's paper cuffs take bite 0.55, and their shade is
   * DERIVED, so §2's re-ruled `#615B89` / L* 40.8 (back `#4D486E` / L* 32.4) has to be what
   * `mat`'s law returns rather than a hex copied from §2's old 0.74 die-cut row. Added at the
   * Wave 1b-b merge; without it a drift in the law lands silently on both figures.
   */
  it('derives §2\'s re-ruled visor/cuff shade from mat\'s law: #615B89 / 40.814, back #4D486E / 32.446', () => {
    const lStar = (Y: number) => (Y <= 0.008856 ? 903.2963 * Y : 116 * Math.cbrt(Y) - 16);
    const lumOf = (lin: readonly [number, number, number]) =>
      0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    const hexOf = (lin: readonly [number, number, number]) => `#${new THREE.Color()
      .setRGB(lin[0], lin[1], lin[2], THREE.LinearSRGBColorSpace)
      .getHexString(THREE.SRGBColorSpace).toUpperCase()}`;

    // Both slots carry §2's one worn albedo at §1.7's cloth bite, and NEITHER is explicit.
    expect(AUDITOR.palette.visor).toBe('#E6E1EC');
    expect(CALLER.palette.cuff).toBe('#E6E1EC');
    expect(SLOT_BITE.auditor.visor).toBe(BITE.cloth);
    expect(SLOT_BITE.caller.cuff).toBe(BITE.cloth);
    expect(SLOT_SHADE.auditor.visor).toBeUndefined();
    expect(SLOT_SHADE.caller.cuff).toBeUndefined();

    const front = shadeOf({ lit: '#E6E1EC', bite: BITE.cloth }, 0) as [number, number, number];
    const back = shadeOf({ lit: '#E6E1EC', bite: BITE.cloth }, 1) as [number, number, number];
    expect(hexOf(front)).toBe('#615B89');
    expect(lStar(lumOf(front))).toBeCloseTo(40.814279456920474, 10);
    expect(hexOf(back)).toBe('#4D486E');
    expect(lStar(lumOf(back))).toBeCloseTo(32.445643945062656, 10);
    // And it is NOT the 0.74 die-cut pair §2 used to print, which is the error ERRATA fixed.
    expect(hexOf(shadeOf({ lit: '#E6E1EC', bite: BITE.diecut }, 0) as [number, number, number]))
      .toBe('#544C8B');
  });
});

// ---- DESIGN §2.4: the motion law ------------------------------------------------------------

describe('travelTime', () => {
  it('is 0.3 + 0.13·cm, so travelTime(28) = 3.94', () => {
    // 0.3 + 0.13·28 in IEEE-754 doubles is 3.9399999999999995, not the decimal 3.94: the
    // clause is the arithmetic, so it is asserted to the double's own precision.
    expect(travelTime(28)).toBeCloseTo(3.94, 12);
    expect(travelTime(28)).toBe(0.3 + 0.13 * 28);
    expect(travelTime(0)).toBe(0.3);
    expect(travelTime(10) - travelTime(0)).toBeCloseTo(1.3, 12);
  });
});

describe('overlap', () => {
  it('schedules no two moves on one bone AXIS, in either script', () => {
    expect(axisOverlaps(callerMoves(PAD))).toEqual([]);
    expect(axisOverlaps(auditorMoves())).toEqual([]);
  });

  it('DISPUTED — "no overlapping moves on one bone" is unsatisfiable for §2.5\'s Auditor', () => {
    // §2.4 rule 9: "two moves may share a bone only on different axes". §2.5 then authors the
    // Auditor's startle as a chest X excursion that runs INSIDE the chest Y re-target of
    // `auditor.look.chest`. So the accept's "no overlapping moves on one bone" cannot hold for
    // a script that follows §2.5, and the strongest true statement is the one above: no two
    // moves share a bone AND an axis. These are the exact pairs that share a bone:
    const pairs = sameBoneOverlaps(auditorMoves());
    expect(pairs).toEqual([
      ['auditor.look.chest', 'auditor.startle', 'chest'],
      ['auditor.look.chest', 'auditor.startle.back', 'chest'],
    ]);
    // Both are legal under rule 9, which is exactly what `axisOverlaps` proves above.
    expect(sameBoneOverlaps(callerMoves(PAD))).toEqual([]);
  });

  it('throws on a same-axis overlap rather than composing it silently', () => {
    const f = auditor();
    expect(() => f.schedule([
      { id: 'a', t0: 1, t1: 3, bones: { chest: { from: [0, 0, 0], to: [5, 0, 0] } } },
      { id: 'b', t0: 2, t1: 4, bones: { chest: { from: [0, 0, 0], to: [9, 0, 0] } } },
    ])).toThrow(/overlaps .* on bone 'chest' axis X/);
    f.dispose();
  });
});

describe('cascade', () => {
  it('keeps chest ≤ 18° and head ≤ 30° on every re-target', () => {
    for (const moves of [callerMoves(PAD), auditorMoves()]) {
      const rows = retargets(moves);
      expect(rows.length).toBeGreaterThan(0);
      for (const r of rows) {
        expect(r.chest, `${r.id} chest`).toBeLessThanOrEqual(CASCADE_CAP.chest);
        expect(r.head, `${r.id} head`).toBeLessThanOrEqual(CASCADE_CAP.head);
      }
    }
    expect(CASCADE_CAP).toEqual({ chest: 18, head: 30 });
    // The caps are reached, not merely respected: the Caller's turn to the printer is the
    // full 18/30 pair §2.4 rule 4 allows.
    const c = retargets(callerMoves(PAD));
    expect(Math.max(...c.map((r) => r.chest))).toBe(18);
    expect(Math.max(...c.map((r) => r.head))).toBe(30);
  });
});

describe('script', () => {
  it('has auditor.tap active at T 35.4', () => {
    const f = auditor();
    expect(f.activeAt(35.4)).toContain('auditor.tap');
    f.dispose();
  });

  it('holds nothing at the Caller\'s T 0 — §2.5\'s first row has an empty bones column', () => {
    const f = caller();
    f.setTime(0);
    expect(f.activeAt(0)).toEqual([]);
    f.dispose();
  });
});

// ---- DESIGN §2.6: the pen on the pad --------------------------------------------------------

describe('ik', () => {
  it('reaches every pen point within 2 mm', () => {
    const f = caller();
    const lines = padLines();
    const track = penTrack(lines, 7.4, PAD);
    const sched = penSchedule(lines, 7.4);
    let worst = 0;
    let worstAt = 0;
    const tip = new THREE.Vector3();
    for (const [a, b] of sched.strokes) {
      for (let i = 0; i <= 40; i += 1) {
        const t = a + ((b - a) * i) / 40;
        f.setTime(t);
        const d = f.penTip(tip).distanceTo(track.target(t));
        if (d > worst) { worst = d; worstAt = t; }
      }
    }
    expect(worst * 1000, `worst residual at T ${worstAt.toFixed(3)}`).toBeLessThanOrEqual(2);
    // The analytic solve is exact when the target is in reach, so the bound is not merely met.
    expect(worst * 1000).toBeLessThan(0.001);
    f.dispose();
  });

  it('needs §2.2\'s lean corrected to reach the pad at all — a reported deviation', () => {
    // `cast.ts` documents the measurement; this pins the number so a change to §2.2, to the
    // pad's place or to §2.6's baselines fails here instead of silently clamping the elbow.
    expect(SEATED_LEAN_FIX_DEG).toBe(22);
    expect(CALLER.palette.skin).toBe('#EDE5DA');
  });

  it('rests with the pen hovering 4.5 cm above the pad, posed and not animated', () => {
    const f = caller();
    f.setTime(0);
    expect(f.penTip().y - PAD_TOP_Y).toBeCloseTo(0.045, 4);
    f.dispose();
  });

  it('DISPUTED — T 8.5 is inside §2.6\'s own hover, so "pen down" cannot be graded there', () => {
    // The accept shoots `?T=8.5` and asks for the tip "within 4 mm of the pad when down".
    // §2.6's schedule puts 8.155 → 9.105 in the RETURN between line 1 and line 2, so at 8.5
    // the pen is deliberately up. The clause is graded at the down samples instead.
    const f = caller();
    const track = penTrack(padLines(), 7.4, PAD);
    expect(track.progress(8.5).down).toBe(false);
    const tip = new THREE.Vector3();
    for (const t of [7.4, 8.0, 8.155, 9.105, 10.0, 11.46, 12.02]) {
      f.setTime(t);
      if (!track.progress(t).down) continue;
      expect(Math.abs(f.penTip(tip).y - PAD_TOP_Y) * 1000, `tip height at T ${t}`).toBeLessThanOrEqual(4);
    }
    f.dispose();
  });

  it('writes on the three baselines kitA actually rules', () => {
    expect([...PAD_LINES_V]).toEqual([...DESK_LINES_V]);
    expect(padLines().map((l) => l.v)).toEqual([...PAD_LINES_V]);
  });

  /**
   * THE WRIST STAYS ABOVE THE PAPER — the Wave 1b-b finding, with its own positive control.
   * §2.6's pole alone put `handR`'s origin up to 100.4807 mm UNDER the pad and ran the forearm
   * axis through `kit/desk.ts`'s top slab in every frame of the write; the pen's forward reach
   * hid it from every tip-only accept. `minWristY` fixes it by the least swivel about the
   * shoulder→tip axis, which cannot move the tip.
   */
  it('keeps the writing wrist above the paper, and still lands the tip exactly', () => {
    const SLAB = { min: [-9.05, 0.71, 8.675], max: [-7.75, 0.75, 9.325] } as const;
    const f = caller();
    const track = penTrack(padLines(), 7.4, PAD);
    // ERRATA 18:26, ADOPTED by the 1b-b art pass: the floor is the paper PLUS handR r@50 %.
    expect(f.writePlaneY).toBeCloseTo(PAD_TOP_Y + CALLER.rings.handR![1], 12);

    const wrist = new THREE.Vector3();
    const elbow = new THREE.Vector3();
    const tip = new THREE.Vector3();
    const inSlab = () => {
      let n = 0;
      for (let i = 0; i <= 40; i += 1) {
        const p = elbow.clone().lerp(wrist, i / 40);
        if (p.x >= SLAB.min[0] && p.x <= SLAB.max[0] && p.y >= SLAB.min[1] && p.y <= SLAB.max[1]
          && p.z >= SLAB.min[2] && p.z <= SLAB.max[2]) n += 1;
      }
      return n;
    };
    const sweep = () => {
      let worstClear = Infinity;
      let worstResidual = 0;
      let slabFrames = 0;
      let frames = 0;
      for (let T = 7.4; T <= 12.02 + 1e-9; T += 0.02) {
        f.setTime(T);
        f.root.updateMatrixWorld(true);
        wrist.setFromMatrixPosition(f.rig.bones.handR.matrixWorld);
        elbow.setFromMatrixPosition(f.rig.bones.forearmR.matrixWorld);
        worstClear = Math.min(worstClear, wrist.y - PAD_TOP_Y);
        worstResidual = Math.max(worstResidual, f.penTip(tip).distanceTo(track.target(T)));
        if (inSlab() > 0) slabFrames += 1;
        frames += 1;
      }
      return { worstClear, worstResidual, slabFrames, frames };
    };

    const on = sweep();
    expect(on.worstClear).toBeGreaterThanOrEqual(-1e-9);          // the wrist never dips
    expect(on.slabFrames).toBe(0);                                 // and the forearm clears the desk
    expect(on.worstResidual * 1000).toBeLessThan(1e-9);            // tip still exact (4.0e-15 mm)
    // The cost the integrator measured and the art pass accepted: 69.895° (53.312° on the bare
    // plane). Bounded at 70, so a regression that swivels further still fails.
    expect(Math.abs(f.wristSwivelDeg)).toBeLessThanOrEqual(70);

    // POSITIVE CONTROL: the same sweep with the floor removed must see the original defect.
    f.setWritePlane(null);
    const off = sweep();
    expect(off.worstClear * 1000).toBeLessThan(-100);              // −100.4807 mm
    expect(off.slabFrames).toBe(off.frames);                       // every frame, not some
    expect(off.worstResidual * 1000).toBeLessThan(1e-9);           // the tip was never the bug
    f.dispose();
  });

  /**
   * ERRATA 18:26 (+ handR), adopted: the WHOLE mitten rests on the paper, not just the wrist
   * origin. Measured over the write: min(wristY − handR r@50 %) − PAD_TOP_Y = −1.4e-15 m.
   */
  it('rests the writing mitten ON the paper: wristY − handR r@50 % ≥ PAD_TOP_Y over the write', () => {
    const f = caller();
    const rH = radiusAt(CALLER.rings.handR!, 0.5);
    const wrist = new THREE.Vector3();
    const minLift = () => {
      let m = Infinity;
      for (let T = 7.4; T <= 12.02 + 1e-9; T += 0.02) {
        f.setTime(T);
        f.root.updateMatrixWorld(true);
        wrist.setFromMatrixPosition(f.rig.bones.handR.matrixWorld);
        m = Math.min(m, wrist.y - rH - PAD_TOP_Y);
      }
      return m;
    };
    expect(minLift()).toBeGreaterThanOrEqual(-1e-9);
    // POSITIVE CONTROL: the pre-ERRATA floor (the bare paper plane) sinks the mitten by its
    // own radius — measured −0.034 m — so this case can fail.
    f.setWritePlane(PAD_TOP_Y);
    expect(minLift()).toBeLessThan(-0.033);
    f.dispose();
  });

  /**
   * The resting LEFT forearm lies ON the desk and stays there (fig2; the art pass's MAJOR).
   * The desk top slab is kitA's, restated here as the volume it occupies.
   */
  it('lays the resting left forearm on the desk and holds the hand there through T 0–37', () => {
    const SLAB = { x: [-9.05, -7.75], y: [0.71, 0.75], z: [8.675, 9.325] } as const;
    const f = caller();
    const rF = CALLER.rings.forearmL!;
    const e = new THREE.Vector3();
    const w = new THREE.Vector3();
    const sweep = () => {
      let wristOff = 0; let minElbow = Infinity; let sink = 0; let minWristY = Infinity;
      for (let T = 0; T <= 37 + 1e-9; T += 0.1) {
        f.setTime(T);
        f.root.updateMatrixWorld(true);
        e.setFromMatrixPosition(f.rig.bones.forearmL.matrixWorld);
        w.setFromMatrixPosition(f.rig.bones.handL.matrixWorld);
        wristOff = Math.max(wristOff, w.distanceTo(HANDL_REST_TARGET));
        minWristY = Math.min(minWristY, w.y);
        minElbow = Math.min(minElbow, e.y);
        for (let i = 0; i <= 40; i += 1) {
          const p = e.clone().lerp(w, i / 40);
          if (p.x < SLAB.x[0] || p.x > SLAB.x[1] || p.z < SLAB.z[0] || p.z > SLAB.z[1]) continue;
          sink = Math.max(sink, SLAB.y[1] - (p.y - radiusAt(rF, i / 40)));
        }
      }
      return { wristOff, minElbow, sink, minWristY };
    };
    const on = sweep();
    expect(on.wristOff).toBeLessThan(1e-9);                        // the hand never leaves its spot
    expect(on.minElbow).toBeGreaterThanOrEqual(HANDL_ELBOW_FLOOR - 1e-9);
    expect(on.sink * 1000).toBeLessThan(1e-6);                     // the forearm tube clears the top
    // POSITIVE CONTROL 1: without the hold, the write's lean carries the hand into the desk
    // (measured wrist 0.756 at T 9.5, 28 mm under its floor).
    f.setRestHand(null);
    const off = sweep();
    expect(off.minWristY).toBeLessThan(HANDL_REST_TARGET.y - 0.02);
    // POSITIVE CONTROL 2: without the elbow floor, §2.6's mirrored pole alone hangs the elbow
    // under the desk top and sinks the forearm 69.5 mm into the slab (measured).
    f.setTime(0);
    const bare = solveArmToWrist(f.rig, 'L', HANDL_REST_TARGET);
    f.root.updateMatrixWorld(true);
    e.setFromMatrixPosition(f.rig.bones.forearmL.matrixWorld);
    expect(bare.residual).toBeLessThan(1e-9);
    expect(e.y).toBeLessThan(SLAB.y[1]);
    f.dispose();
  });
});

// ---- the 1b-b art pass's accessory placement (fig2) --------------------------------------------

describe('accessories', () => {
  /** A named accessory mesh of a figure. */
  const meshOf = (f: PaperFigure, n: string) => f.root.getObjectByName(`${f.spec.id}.${n}`) as THREE.Mesh;

  it('hangs the head accessories from the head CENTRE, not the chin', () => {
    const c = createFigure(CALLER, mats) as PaperFigure;
    const a = createFigure(AUDITOR, mats) as PaperFigure;
    // Head-centre space, where every §2.3 head-local number is authored: each accessory is a
    // direct child of `headCentre` with an identity transform, so its geometry box IS in it.
    const box = (f: PaperFigure, n: string) => {
      const m = meshOf(f, n);
      expect(m.parent!.name, n).toBe(`${f.spec.id}.headCentre`);
      m.geometry.computeBoundingBox();
      return m.geometry.boundingBox!;
    };
    for (const f of [c, a]) {
      const hc = f.root.getObjectByName(`${f.spec.id}.headCentre`)!;
      expect(hc.parent).toBe(f.rig.bones.head);
      expect(hc.position.y).toBeCloseTo(HEAD_CENTRE_Y * (f.spec.boneScale.head ?? 1), 12);
    }
    // The cups sit at ear height: their centres within 1 cm of the head centre.
    for (const n of ['cupL', 'cupR']) {
      expect(Math.abs(box(c, n).getCenter(new THREE.Vector3()).y)).toBeLessThan(0.01);
    }
    // The visor: its top flush at auditor.svg's +0.129, all of it above the centre (the brim's
    // 15°-down tip included), and its brim FORWARD, its tip ahead of the nose.
    const vb = box(a, 'visor');
    const nb = box(a, 'nose');
    expect(vb.max.y).toBeCloseTo(VISOR.topY, 6);     // float32 positions
    expect(vb.min.y).toBeGreaterThan(0);
    expect(vb.max.z).toBeGreaterThan(nb.max.z + 0.05);
    // POSITIVE CONTROL for the bearing: the merged build's `a = −π/2 + (i/bs)·π` centred the
    // brim on +X, which would make max.x the far tip; it is max.z by the full brim.
    expect(vb.max.z - vb.max.x).toBeGreaterThan(0.05);
    c.dispose(); a.dispose();
  });

  it('puts §1.3\'s pen in her right hand, its writing tip ON socket handR.pen', () => {
    const c = createFigure(CALLER, mats) as PaperFigure;
    c.root.updateMatrixWorld(true);
    const pen = meshOf(c, 'pen');
    expect(pen.parent).toBe(c.sockets['handR.pen']);
    // The tip is the geometry's lowest point along the pen axis, and it is the socket origin.
    const pos = pen.geometry.getAttribute('position');
    let lo = Infinity; let hi = -Infinity;
    const q = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 1) {
      const t = q.fromBufferAttribute(pos, i).dot(PEN_AXIS);
      lo = Math.min(lo, t); hi = Math.max(hi, t);
    }
    expect(hi).toBeCloseTo(0, 9);                                    // the point, at the socket
    expect(-lo).toBeCloseTo(PEN.len, 3);                             // 0.14 back up the hand
    c.dispose();
  });

  it('keeps the thin accessories out of the inverted hull', () => {
    const c = createFigure(CALLER, mats) as PaperFigure;
    const a = createFigure(AUDITOR, mats) as PaperFigure;
    const hulled = (f: PaperFigure) => {
      const out: string[] = [];
      f.root.traverse((o) => { if (o.name.endsWith('.silhouette')) out.push(o.name.replace(/\.silhouette$/, '')); });
      return out;
    };
    for (const n of ['band', 'pen', 'penClip']) expect(hulled(c)).not.toContain(`caller.${n}`);
    for (const n of ['visor', 'garterL', 'garterR', 'pencil']) expect(hulled(a)).not.toContain(`auditor.${n}`);
    // and the solid ones keep theirs
    for (const n of ['hair', 'cupL', 'cupR']) expect(hulled(c)).toContain(`caller.${n}`);
    for (const n of ['hair', 'nose']) expect(hulled(a)).toContain(`auditor.${n}`);
    c.dispose(); a.dispose();
  });
});

// ---- DESIGN §2.3 and §2.7: the budgets ------------------------------------------------------

describe('triangles', () => {
  it('keeps the Caller ≤ 3500 and the Auditor ≤ 3800, hulls included', () => {
    const c = createFigure(CALLER, mats) as PaperFigure;
    const a = createFigure(AUDITOR, mats) as PaperFigure;
    expect(c.triangles).toBeLessThanOrEqual(3500);
    expect(a.triangles).toBeLessThanOrEqual(3800);
    // REPLACES A NO-OP (Wave 1b-b): `trianglesWithHull` WAS `triangles * 2`, so asserting the
    // product only restated the getter. The claim worth
    // checking is the one the doubling rests on — every hull SHARES its source mesh's
    // geometry object, so the hull costs no vertex. Checked by identity below rather than by
    // `geometry.id`: ids are process-wide allocation counters (this pair reads 16-26 and
    // 29-40 here), not an invariant of the build.
    // fig2: 7 chain/thumb meshes + hair + two cups for her (10; the band and pen are thin), and
    // 7 + crop + nose for him (9; visor, garters and pencil are thin).
    for (const [fig, hulls] of [[c, 10], [a, 9]] as const) {
      const sources = new Map<string, THREE.Mesh>();
      const sil: THREE.Mesh[] = [];
      fig.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        if (m.name.endsWith('.silhouette')) sil.push(m); else sources.set(m.name, m);
      });
      expect(sil, `${fig.spec.id} hulls`).toHaveLength(hulls);
      let hullTris = 0;
      for (const h of sil) {
        const src = sources.get(h.name.replace(/\.silhouette$/, ''));
        expect(src, h.name).toBeDefined();
        expect(h.geometry, h.name).toBe(src!.geometry);
        const idx = h.geometry.getIndex();
        hullTris += idx ? idx.count / 3 : h.geometry.getAttribute('position').count / 3;
      }
      // `trianglesWithHull` is exact, not `× 2`, now that some accessories carry no hull.
      expect(fig.trianglesWithHull).toBe(fig.triangles + hullTris);
    }
    expect(c.trianglesWithHull).toBeLessThanOrEqual(3500);
    expect(a.trianglesWithHull).toBeLessThanOrEqual(3800);
    c.dispose();
    a.dispose();
  });

  it('gives each doll exactly 120 triangles', () => {
    for (const w of ['A', 'B'] as const) {
      const d = createDoll(w, mats) as unknown as { triangles: number };
      expect(d.triangles, `doll ${w}`).toBe(DOLL_TRIS);
      const p = dollProfile(w);
      expect(p).toHaveLength(DOLL_POINTS);
      // 4n − 4 = 120 holds only while earcut keeps every vertex, which needs a simple ring
      // with no collinear triple. Both are asserted, because both were broken once.
      expect(minTripleCross(p), `doll ${w} collinear triple`).toBeGreaterThan(1e-5);
      expect(selfCrossings(p), `doll ${w} self-intersections`).toBe(0);
    }
  });

  /** The 1b-b art pass's doll reads (fig2), asserted on the outline itself. */
  it('gives each doll two legs, shoulders ≥ 1.6× the head, and its own prop read', () => {
    const widthAt = (p: Array<[number, number]>, y: number) => {
      const xs: number[] = [];
      for (let i = 0; i < p.length; i += 1) {
        const [x0, y0] = p[i]; const [x1, y1] = p[(i + 1) % p.length];
        if ((y0 - y) * (y1 - y) < 0) xs.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
      }
      return xs.sort((a, b) => a - b);
    };
    for (const w of ['A', 'B'] as const) {
      const p = dollProfile(w);
      const h = DOLL_HEIGHT[w];
      // Two legs: just under the crotch apex the outline crosses 4 times, not 2.
      expect(p).toContainEqual([0, DOLL_CROTCH * h]);
      expect(widthAt(p, DOLL_CROTCH * h - 0.01)).toHaveLength(4);
      expect(widthAt(p, DOLL_CROTCH * h + 0.01)).toHaveLength(2);
    }
    // Doll-A: head width (its straight sides) vs shoulder width, and the brim wider than both
    // the head and the crown.
    const A = dollProfile('A');
    const shoulderA = Math.max(...A.map(([x]) => Math.abs(x)));
    expect((2 * shoulderA) / (2 * DOLL_A_HAT.headHalf)).toBeGreaterThanOrEqual(1.6);
    expect(DOLL_A_HAT.brimHalf).toBeGreaterThan(DOLL_A_HAT.headHalf * 1.5);
    expect(widthAt(A, DOLL_A_HAT.brimY + DOLL_A_HAT.brimThick / 2)).toEqual(
      [-DOLL_A_HAT.brimHalf, DOLL_A_HAT.brimHalf].map((v) => expect.closeTo(v, 9)),
    );
    // Doll-B: the raised arm ≥ 0.05 m across its hand, and the phone four right angles.
    const B = dollProfile('B');
    const [ho, hi] = [B[6], B[7]];
    expect(Math.hypot(hi[0] - ho[0], hi[1] - ho[1])).toBeGreaterThanOrEqual(0.05);
    const ph = B.slice(18, 22);     // right 9 + head 7 + shoulder tip + forearm top → ti, to, bo, bi
    for (let i = 0; i < 4; i += 1) {
      const a = ph[i]; const b = ph[(i + 1) % 4]; const c = ph[(i + 2) % 4];
      const dot = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
      expect(Math.abs(dot)).toBeLessThan(1e-12);
    }
    expect(Math.hypot(ph[1][0] - ph[0][0], ph[1][1] - ph[0][1])).toBeCloseTo(DOLL_B_PHONE.w, 9);
    expect(Math.hypot(ph[2][0] - ph[1][0], ph[2][1] - ph[1][1])).toBeCloseTo(DOLL_B_PHONE.h, 9);
  });
});

describe('outlines', () => {
  it('scores §2.3\'s own segment counts: Caller 148, Auditor 206', () => {
    const c = createFigure(CALLER, mats) as PaperFigure;
    const a = createFigure(AUDITOR, mats) as PaperFigure;
    expect(c.scoreSegments).toBe(148);
    expect(a.scoreSegments).toBe(206);
    c.dispose();
    a.dispose();
  });

  /**
   * REPLACES A NO-OP (Wave 1b-b). This case used to assert `min > 0 && max < 90` on
   * `creaseRange()`, which cannot fail: `buildPaper.ts:324` only records a dihedral when
   * `d > 1 && d < 85`, so the span is clamped inside the assertion before the test sees it.
   * What is actually checkable is the SPLIT the 65° threshold produces, measured here off the
   * Caller's seven own meshes (five chains + two thumbs) with `hardEdges` at §1.7's threshold.
   */
  it('draws edge lines at 65°, leaving the hex tube\'s own ~60° crease undrawn', () => {
    expect(FIGURE_EDGE_DEG).toBe(65);
    const rig = createRig(CALLER);
    const dihedrals: number[] = [];
    for (const chain of CHAIN_NAMES) {
      dihedrals.push(...hardEdges(chainGeometry(rig, CALLER, chain as ChainName).geometry,
        FIGURE_EDGE_DEG).stats.dihedrals);
    }
    for (const side of ['L', 'R'] as const) {
      dihedrals.push(...hardEdges(thumbGeometry(rig, side).geometry, FIGURE_EDGE_DEG).stats.dihedrals);
    }
    // The measured population, to the figure: 1296 shared edges, of which 330 sit in the
    // hex-crease band (55°, 65°) and are NOT drawn, and the lowest edge that IS drawn is
    // 65.42392552406797° — above the threshold, so the hex's own crease never reads as a line.
    //
    // fig2 RE-MEASURED (was 1248 / 316 / 176 / 0 / 288), every change accounted for: the
    // pelvis drop ring adds one 6-quad section to the torso (+18 edges) and each of the 14
    // terminal caps went from a 4-triangle flat hex to a 6-triangle fan to an apex (+3 each:
    // +42, total +48 → 1296). The apex lifts the cap facets, so the cap RIM dihedral falls from
    // ~90° to 80.17° (pelvis), 82.8° (clavicle), 65.73°/82.77° (feet) — still drawn — and below
    // 65° at the crown and the mitten tips (6 rims each on the head and two hands: −18 drawn →
    // 158, +14 in the band → 330), so the crown no longer outlines as a hex bolt. The new pelvis
    // section is an untapered prism (radius held at r@0), so its six creases sit EXACTLY at
    // 60° (within 3e-7°): 6 inside 0.01° of 60, 302 inside 1°.
    expect(dihedrals).toHaveLength(1296);
    const band = dihedrals.filter((d) => d > 55 && d < 65);
    expect(band).toHaveLength(330);
    expect(Math.max(...band)).toBeLessThan(FIGURE_EDGE_DEG);
    const drawn = dihedrals.filter((d) => d > FIGURE_EDGE_DEG);
    expect(drawn).toHaveLength(158);
    expect(Math.min(...drawn)).toBeCloseTo(65.42392552406797, 10);
    expect(dihedrals.filter((d) => Math.abs(d - 60) < 0.01)).toHaveLength(6);
    expect(dihedrals.filter((d) => Math.abs(d - 60) < 1).length).toBe(302);

    const c = createFigure(CALLER, mats) as PaperFigure;
    expect(c.edgeSegments).toBeGreaterThan(0);
    c.dispose();
  });
});

/** Brute-force count of crossing non-adjacent edge pairs in a closed polygon. */
function selfCrossings(p: ReadonlyArray<readonly [number, number]>): number {
  const side = (
    a: readonly [number, number], b: readonly [number, number], c: readonly [number, number],
  ): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let n = 0;
  for (let i = 0; i < p.length; i += 1) {
    for (let j = i + 2; j < p.length; j += 1) {
      if (i === 0 && j === p.length - 1) continue;
      const a = p[i]; const b = p[(i + 1) % p.length];
      const c = p[j]; const d = p[(j + 1) % p.length];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) n += 1;
    }
  }
  return n;
}
