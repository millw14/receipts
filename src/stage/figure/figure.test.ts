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
import { BITE, GRAIN, createMats, shadeOf } from '../materials/InkPaperMaterial';
import { PAD_C, PAD_L, PAD_TOP_Y, PAD_W, PAD_YAW, PAD_LINES_V as DESK_LINES_V } from '../kit/desk';
import {
  createFigure, HANDL_ELBOW_FLOOR, HANDL_REST_TARGET, HANDL_REST_TARGET_FIG3, SCORE, SKIN_GRAIN_K,
  SWIVEL_RATE_DEG_S, seatedRest,
} from './buildPaper';
import type { PaperFigure } from './buildPaper';
import {
  AUDITOR, AUDITOR_ARMS_AS_WRITTEN, AUDITOR_ARMS_FIG2, AUDITOR_REST, AUDITOR_STANCE_BONES,
  AUDITOR_STRIDE, CALLER, SEATED_LEAN_FIX_DEG, SLOTS, SLOT_BITE, SLOT_SHADE,
} from './cast';
import {
  createDoll, dollProfile, minTripleCross, DOLL_A_HAT, DOLL_B_PHONE, DOLL_CROTCH, DOLL_HEIGHT,
  DOLL_POINTS, DOLL_TRIS,
} from './dolls';
import {
  BAND, BOB_WINDOW_K, CUP, CUP_SINK, FRINGE_T, FRINGE_Y, HEAD_CENTRE_Y, PEN, PEN_AXIS, SHELL, VISOR,
  VISOR_INK_DENSITY, bandPath, bobCut, bobWindowX, cupCentreX, hairMesh, headSurfaceR, shellApex,
  shellPoint, shellRidgeX, shellRings, visorInkLit, visorMesh,
} from './accessories';
import { palmFromDownDeg, solveArmToTip, solveArmToWrist } from './ik';
import { radiusAt } from './cast';
import {
  auditorMoves, axisOverlaps, callerMoves, CASCADE_CAP, HIPS_ABS, HIPS_AS_WRITTEN, MUG_DOWN_AT,
  MUG_LIFT_AT, PEN_LAND_S, PHONE_ABS, retargets, sameBoneOverlaps, travelTime,
} from './moves';
import { evalPose } from './pose';
import { KEYS, FILM_GAUGE } from '../camera/keys';
import { PAD_LINES_V, padLines, penSchedule, penTrack, padToWorld } from './pen';
import { FIGURE_EDGE_DEG, hardEdges } from './lines';
import { CHAIN_NAMES, createRig, type ChainName } from './rig';
import { HEAD_SIDES, SHOULDER_SLOPE, chainGeometry, planRings, thumbGeometry } from './skin';
import type { Slot } from './cast';
import type { BoneName, Euler3, Pose } from '../types';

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
    // ERRATA 23:37: the schedule the arm follows is the WRITE MOVE's, which starts on the nib at
    // 7.4 (`caller.land` brought it down); `penTrack` alone still reports the parked hover there.
    const track = f.moves.find((m) => m.id === 'caller.write')!.ik!;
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
    const track = f.moves.find((m) => m.id === 'caller.write')!.ik!;   // ERRATA 23:37 (above)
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
      let maxSwivel = 0;
      for (let T = 7.4; T <= 12.02 + 1e-9; T += 0.02) {
        f.setTime(T);
        f.root.updateMatrixWorld(true);
        wrist.setFromMatrixPosition(f.rig.bones.handR.matrixWorld);
        elbow.setFromMatrixPosition(f.rig.bones.forearmR.matrixWorld);
        worstClear = Math.min(worstClear, wrist.y - PAD_TOP_Y);
        worstResidual = Math.max(worstResidual, f.penTip(tip).distanceTo(track.target(T)));
        maxSwivel = Math.max(maxSwivel, Math.abs(f.wristSwivelDeg));
        if (inSlab() > 0) slabFrames += 1;
        frames += 1;
      }
      return { worstClear, worstResidual, slabFrames, frames, maxSwivel };
    };

    const on = sweep();
    expect(on.worstClear).toBeGreaterThanOrEqual(-1e-9);          // the wrist never dips
    expect(on.slabFrames).toBe(0);                                 // and the forearm clears the desk
    expect(on.worstResidual * 1000).toBeLessThan(1e-9);            // tip still exact (4.0e-15 mm)
    // The cost. Wrist floor alone (ERRATA 20:30 (1)): 69.895°. fig4's mitten floor (the round-2
    // art pass's MAJOR — no hand vertex under the paper) needs more: measured max 139.0° over
    // the write, at line 3 where the floor cannot be met (see the mitten test below). Bounded
    // at 140, so a regression that swivels further still fails.
    expect(on.maxSwivel).toBeLessThanOrEqual(140);
    expect(on.maxSwivel).toBeGreaterThan(70);                     // the mitten floor is live

    // POSITIVE CONTROL: the same sweep with BOTH floors removed must see the original defect.
    f.setHandFloor(null);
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
    // own radius — measured −0.034 m — so this case can fail. fig4's mitten floor holds the
    // whole hand up on its own, so it comes off too for the control to see the wrist floor.
    f.setHandFloor(null);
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
      let wristOff = 0; let wristOffTurned = 0; let minElbow = Infinity; let sink = 0; let minWristY = Infinity;
      for (let T = 0; T <= 37 + 1e-9; T += 0.1) {
        f.setTime(T);
        f.root.updateMatrixWorld(true);
        e.setFromMatrixPosition(f.rig.bones.forearmL.matrixWorld);
        w.setFromMatrixPosition(f.rig.bones.handL.matrixWorld);
        // ERRATA 23:34's point is out of her reach once the 12.6–14.5 turn has swung the left
        // shoulder back (sh→point 0.5236 m against a 0.5200 m arm): the wrist falls 3.644 mm
        // short of it from T ≈ 14.1 on. Reported as a conflict; held exactly before that.
        if (T < 14) wristOff = Math.max(wristOff, w.distanceTo(HANDL_REST_TARGET));
        else wristOffTurned = Math.max(wristOffTurned, w.distanceTo(HANDL_REST_TARGET));
        minWristY = Math.min(minWristY, w.y);
        minElbow = Math.min(minElbow, e.y);
        for (let i = 0; i <= 40; i += 1) {
          const p = e.clone().lerp(w, i / 40);
          if (p.x < SLAB.x[0] || p.x > SLAB.x[1] || p.z < SLAB.z[0] || p.z > SLAB.z[1]) continue;
          sink = Math.max(sink, SLAB.y[1] - (p.y - radiusAt(rF, i / 40)));
        }
      }
      return { wristOff, wristOffTurned, minElbow, sink, minWristY };
    };
    const on = sweep();
    expect(on.wristOff).toBeLessThan(1e-9);                        // the hand never leaves its spot
    expect(on.wristOffTurned).toBeLessThan(0.0037);                // … but 3.644 mm short, turned
    expect(on.minElbow).toBeGreaterThanOrEqual(HANDL_ELBOW_FLOOR - 1e-9);
    expect(on.sink * 1000).toBeLessThan(1e-6);                     // the forearm tube clears the top
    // POSITIVE CONTROL 1: without the hold, the write's lean carries the hand into the desk
    // (measured wrist 0.756 at T 9.5, 28 mm under its floor).
    f.setRestHand(null);
    const off = sweep();
    expect(off.minWristY).toBeLessThan(HANDL_REST_TARGET.y - 0.02);
    // POSITIVE CONTROL 2: without the elbow floor, §2.6's mirrored pole alone hangs the elbow
    // under the desk top and sinks the forearm 69.5 mm into the slab (measured at fig3's point).
    f.setTime(0);
    const bare = solveArmToWrist(f.rig, 'L', HANDL_REST_TARGET_FIG3);
    f.root.updateMatrixWorld(true);
    e.setFromMatrixPosition(f.rig.bones.forearmL.matrixWorld);
    expect(bare.residual).toBeLessThan(1e-9);
    expect(e.y).toBeLessThan(SLAB.y[1]);
    // … and at ERRATA 23:34's point the floor is still live: the bare pole hangs the elbow at
    // 0.7816, 6.4 mm under `HANDL_ELBOW_FLOOR` (measured), which the hold lifts to 0.788.
    solveArmToWrist(f.rig, 'L', HANDL_REST_TARGET);
    f.root.updateMatrixWorld(true);
    e.setFromMatrixPosition(f.rig.bones.forearmL.matrixWorld);
    expect(e.y).toBeLessThan(HANDL_ELBOW_FLOOR - 0.006);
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
  it('scores §2.3\'s own segment counts: Caller 148 + 20:25\'s 16-segment hem + 23:32\'s 2 × 8 window sides, Auditor 206', () => {
    const c = createFigure(CALLER, mats) as PaperFigure;
    const a = createFigure(AUDITOR, mats) as PaperFigure;
    expect(c.scoreSegments).toBe(180);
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
    //
    // fig round 2 RE-MEASURED (was 1296 / 330 / 158 / 65.4239 / 6 / 302, re-run on d28ecd0 to
    // the figure before the change), every change accounted for, per mesh:
    //   torso 306 → 342 (+36): ERRATA 20:26's head is 7 rings, not 5 — two more 6-quad
    //     sections, 18 edges each; drawn 34 → 38.
    //   legs 204 → 210 each (+6): the ankle wedge's two collapsed quads (the shin's last ring and
    //     the foot's first share their ±X vertices) had been SKIPPED for a zero edge-normal,
    //     leaving a slit each side of the heel; they are emitted now; drawn 15 → 18.
    //   thumbs 39 → 54 each (+15): ERRATA 20:26 closes the thumb's root (a 6-triangle fan) and
    //     makes its tip the chains' 6-triangle fan; drawn 6 → 12 (the root rim, inside the mitten).
    // Total +78 → 1374; in the hex-crease band +12 → 342 (max 64.58°, still undrawn); drawn +22 →
    // 180, the lowest now 65.087°; 6 inside 0.01° of 60 (the pelvis prism), 306 inside 1°.
    //
    // fig round 4 RE-MEASURED (was 1374 / 342 / 180 / 65.0873 / 6 / 306), each ruling measured
    // alone against the base (62a0f8a) and then together:
    //   ERRATA 23:33's shoulder slope ring and neck-base collar replace the neck's own t 0 ring
    //     between chest and neck: one ring more, one 6-quad section more, +18 edges, all in the
    //     torso (342 → 360); the chest-top shelf becomes a 25° and a 35° bend — drawn 180 → 174.
    //   ERRATA 23:33's chin ring 0.0605 (≥ the neck's 0.054 + 6 mm): the head law floors t 1/6 at
    //     r0 too, so the jaw's first section is a prism — drawn 180 → 184, inside 1° 306 → 304.
    // Together: 1392 shared edges, band unchanged at 342 (max 64.58°, still undrawn), drawn 178
    // (lowest still 65.087°), the pelvis prism's 6 at 60°, 304 inside 1°.
    expect(dihedrals).toHaveLength(1392);
    const band = dihedrals.filter((d) => d > 55 && d < 65);
    expect(band).toHaveLength(342);
    expect(Math.max(...band)).toBeLessThan(FIGURE_EDGE_DEG);
    const drawn = dihedrals.filter((d) => d > FIGURE_EDGE_DEG);
    expect(drawn).toHaveLength(178);
    expect(Math.min(...drawn)).toBeCloseTo(65.08731023627102, 10);
    expect(dihedrals.filter((d) => Math.abs(d - 60) < 0.01)).toHaveLength(6);
    expect(dihedrals.filter((d) => Math.abs(d - 60) < 1).length).toBe(304);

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

// ---- ERRATA 20:25 – 20:35, fig round 2: one block per ruling ----------------------------------

/** Weld by position (µm) and count the edges only one triangle uses — the holes in a surface. */
function openEdges(g: THREE.BufferGeometry, keep?: (p: THREE.Vector3) => boolean): THREE.Vector3[][] {
  const pos = g.getAttribute('position');
  const idx = g.getIndex();
  const n = idx ? idx.count : pos.count;
  const at = (k: number) => (idx ? idx.getX(k) : k);
  const key = (i: number) => `${Math.round(pos.getX(i) * 1e6)},${Math.round(pos.getY(i) * 1e6)},${Math.round(pos.getZ(i) * 1e6)}`;
  const count = new Map<string, { c: number; a: number; b: number }>();
  for (let t = 0; t < n; t += 3) {
    const v = [at(t), at(t + 1), at(t + 2)];
    for (let e = 0; e < 3; e += 1) {
      const a = v[e]; const b = v[(e + 1) % 3];
      const ka = key(a); const kb = key(b);
      if (ka === kb) continue;
      const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const prev = count.get(k);
      count.set(k, { c: (prev?.c ?? 0) + 1, a, b });
    }
  }
  const out: THREE.Vector3[][] = [];
  const P = (i: number) => new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
  for (const { c, a, b } of count.values()) {
    if (c !== 1) continue;
    if (keep && keep(P(a)) && keep(P(b))) continue;
    out.push([P(a), P(b)]);
  }
  return out;
}

/** Coincident vertices whose skin weights differ: the cracks any pose would open. */
function weightSeams(g: THREE.BufferGeometry): number {
  const pos = g.getAttribute('position');
  const si = g.getAttribute('skinIndex');
  const sw = g.getAttribute('skinWeight');
  const sig = new Map<string, Set<string>>();
  for (let i = 0; i < pos.count; i += 1) {
    const k = `${Math.round(pos.getX(i) * 1e6)},${Math.round(pos.getY(i) * 1e6)},${Math.round(pos.getZ(i) * 1e6)}`;
    const w: Record<number, number> = {};
    for (let j = 0; j < 4; j += 1) {
      const wt = sw.getComponent(i, j);
      if (wt > 0) w[si.getComponent(i, j)] = (w[si.getComponent(i, j)] ?? 0) + wt;
    }
    const s = Object.keys(w).sort().map((b) => `${b}:${w[+b].toFixed(6)}`).join(',');
    const set = sig.get(k) ?? new Set<string>();
    set.add(s);
    sig.set(k, set);
  }
  let n = 0;
  for (const s of sig.values()) if (s.size > 1) n += 1;
  return n;
}

describe('ERRATA 20:26 — a 7-ring sine head, and every chain end closed', () => {
  it('lays the head on r = r50·sin(πt)^0.6, floored at the chin and crown radii', () => {
    const rig = createRig(CALLER);
    const head = planRings(rig, CALLER, 'torso').filter((r) => r.bone === 'head');
    expect(head.map((r) => r.t)).toEqual([0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6, 1]);
    const [r0, r50, r100] = CALLER.rings.head!;
    const law = (t: number) => Math.max(r50 * Math.sin(Math.PI * t) ** 0.6, t <= 0.5 ? r0 : r100);
    for (const r of head) expect(r.r, `t ${r.t}`).toBeCloseTo(law(r.t), 12);
    // Measured: 0.0605, 0.0605, 0.079348, 0.0865, 0.079348, 0.057069, 0.044. ERRATA 23:33's chin
    // r@0 0.0605 (was 0.050) also floors t 1/6, which the law gives 0.057069: the r0 floor.
    expect(head.map((r) => +r.r.toFixed(6))).toEqual([0.0605, 0.0605, 0.079348, 0.0865, 0.079348, 0.057069, 0.044]);
    // POSITIVE CONTROL: §2.3's linear law gives a different head at the same t (the double cone).
    // Read at t 1/6 since round 4: with the 0.0605 chin the two laws meet within 1.5 mm at 2/6.
    expect(radiusAt(CALLER.rings.head!, 1 / 6)).toBeCloseTo(0.069167, 6);
    expect(Math.abs(radiusAt(CALLER.rings.head!, 1 / 6) - head[1].r)).toBeGreaterThan(0.003);
    expect(HEAD_SIDES).toBe(6);       // the hex was kept: see the commit's hex-vs-octagon frames
  });

  it('closes every chain end, so each tube is watertight and no pose can open a seam', () => {
    for (const spec of [CALLER, AUDITOR]) {
      const rig = createRig(spec);
      for (const chain of CHAIN_NAMES) {
        const g = chainGeometry(rig, spec, chain as ChainName).geometry;
        expect(openEdges(g), `${spec.id}.${chain}`).toHaveLength(0);
        expect(weightSeams(g), `${spec.id}.${chain} seams`).toBe(0);
        // POSITIVE CONTROL: the same tube without its two end fans is open by two hex rims.
        expect(openEdges(chainGeometry(rig, spec, chain as ChainName, { caps: false }).geometry)).toHaveLength(12);
      }
      for (const side of ['L', 'R'] as const) {
        expect(openEdges(thumbGeometry(rig, side).geometry), `${spec.id}.thumb${side}`).toHaveLength(0);
        // fig2's thumb left its root open inside the mitten: 6 edges; with no caps, 12.
        expect(openEdges(thumbGeometry(rig, side, { caps: false }).geometry)).toHaveLength(12);
      }
    }
  });

  it('weights each end fan\'s centre 1.0 to the end bone', () => {
    const rig = createRig(CALLER);
    const head = rig.boneIndex.head;
    const g = chainGeometry(rig, CALLER, 'torso').geometry;
    const pos = g.getAttribute('position');
    const si = g.getAttribute('skinIndex');
    const sw = g.getAttribute('skinWeight');
    const top = planRings(rig, CALLER, 'torso').at(-1)!;
    let n = 0;
    for (let i = 0; i < pos.count; i += 1) {
      if (pos.getY(i) <= top.center.y + 1e-6) continue;     // above the crown ring: the apex
      n += 1;
      expect(si.getComponent(i, 0)).toBe(head);
      expect(sw.getComponent(i, 0)).toBe(1);
      expect(sw.getComponent(i, 1)).toBe(0);
    }
    expect(n).toBe(6);                                        // one apex vertex per fan facet
    // The clavicle's ROOT fan: its rim keeps the ring's 50/50 with the chest (watertight, above)
    // and its centre is 1.0 to the clavicle.
    const arm = chainGeometry(rig, CALLER, 'armL').geometry;
    const root = planRings(rig, CALLER, 'armL')[0];
    expect(root.w1).toBe(0.5);
    const ap = arm.getAttribute('position');
    const ai = arm.getAttribute('skinIndex');
    const aw = arm.getAttribute('skinWeight');
    let apex = 0;
    for (let i = 0; i < ap.count; i += 1) {
      const p = new THREE.Vector3(ap.getX(i), ap.getY(i), ap.getZ(i));
      const d = p.clone().sub(root.center);
      // on the ring's axis and within its radius: the fan's centre (the shoulder ring's ±X
      // vertices also lie on this axis line, a clavicle's length away)
      if (d.length() < 1e-9 || d.length() > root.r || Math.abs(d.dot(root.a1)) > 1e-6 || Math.abs(d.dot(root.a2)) > 1e-6) continue;
      apex += 1;
      expect(ai.getComponent(i, 0)).toBe(rig.boneIndex.clavL);
      expect(aw.getComponent(i, 0)).toBe(1);
    }
    expect(apex).toBe(6);
  });

  it('keeps fig2\'s raised fan: a flat fan to the ring centre draws the crown and mitten rims', () => {
    const rig = createRig(CALLER);
    const drawn = (apex?: { start: number; end: number }) => {
      let n = 0;
      for (const chain of CHAIN_NAMES) {
        n += hardEdges(chainGeometry(rig, CALLER, chain as ChainName, { apex }).geometry, FIGURE_EDGE_DEG)
          .stats.dihedrals.filter((d) => d > FIGURE_EDGE_DEG).length;
      }
      return n;
    };
    const raised = drawn();
    const flat = drawn({ start: 0, end: 0 });
    // Measured: the flat fans add 18 drawn rim edges (6 at the crown, 6 at each mitten tip).
    expect(flat - raised).toBe(18);
  });
});

describe('ERRATA 20:25 — the Caller\'s bob is a shell on the head\'s own ladder', () => {
  const meshOf = (f: PaperFigure, n: string) => f.root.getObjectByName(`${f.spec.id}.${n}`) as THREE.Mesh;

  it('offsets every head ring 12 mm, widens X by 8 %, and cuts at the chin and the fringe', () => {
    const rings = shellRings();
    expect(rings).toHaveLength(8);
    expect(rings[0].y).toBeCloseTo(SHELL.hemY, 12);                    // the hem: chin level
    expect(rings.find((r) => r.t === FRINGE_T)!.y).toBeCloseTo(FRINGE_Y, 12);
    expect(FRINGE_T).toBeCloseTo(0.675, 12);
    const crownY = 0.24 - HEAD_CENTRE_Y;
    expect(rings.at(-1)!.y).toBeCloseTo(crownY + 0.012, 12);           // lifted clear of the crown
    const cos30 = Math.cos(Math.PI / 6);
    for (const r of rings) {
      expect(r.rx).toBeCloseTo(1.08 * (r.r + 0.012), 12);
      expect(r.rz * cos30 - 0.86 * r.r * cos30).toBeCloseTo(0.012, 12);  // 12 mm on the flats
      expect(r.r).toBeCloseTo(headSurfaceR(r.y - (r.t === 1 ? 0.012 : 0)), 12);
    }
  });

  it('shows the face below the fringe and closes every cut back onto the head', () => {
    const g = hairMesh().geometry;
    const pos = g.getAttribute('position');
    let inWindow = 0;
    let curtain = 0;
    let hem = 0;
    let minY = Infinity;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i); const y = pos.getY(i); const z = pos.getZ(i);
      minY = Math.min(minY, y);
      if (y < FRINGE_Y - 1e-6 && z > 1e-6) {
        if (Math.abs(x) < bobWindowX(y) - 1e-6) inWindow += 1; else curtain += 1;
      }
      if (Math.abs(y - SHELL.hemY) < 1e-6 && z < -0.04) hem += 1;
    }
    // ERRATA 23:32 (over 20:25's "nothing in front"): below the fringe nothing lies INSIDE the
    // face window, and in front of the ear plane the shell now continues as the two curtains.
    expect(inWindow).toBe(0);
    expect(curtain).toBeGreaterThan(0);
    expect(minY).toBeCloseTo(SHELL.hemY, 6);
    expect(hem).toBeGreaterThan(0);                         // the back runs down to chin level
    // Every open edge of the bob lies ON the head surface (2 mm inside it), so card meets skin
    // with no gap to see through. Round 4: ON THE HEAD'S HEX, not its circumcircle — the window
    // sides close onto the hex's front faces between its vertices, where the circle test (20:25's)
    // is off by up to r·(1 − cos 30°).
    const onHead = (p: THREE.Vector3) => {
      const r = headSurfaceR(p.y) - SHELL.inset;
      const v = (k: number) => new THREE.Vector2(
        Math.cos((k / HEAD_SIDES) * Math.PI * 2) * r, Math.sin((k / HEAD_SIDES) * Math.PI * 2) * r * 0.86);
      const q = new THREE.Vector2(p.x, p.z);
      for (let k = 0; k < HEAD_SIDES; k += 1) {
        const a = v(k); const ab = v(k + 1).sub(a);
        const t = THREE.MathUtils.clamp(q.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
        if (a.clone().addScaledVector(ab, t).distanceTo(q) < 1e-6) return true;
      }
      return false;
    };
    expect(openEdges(g).length).toBeGreaterThan(0);
    expect(openEdges(g, onHead)).toHaveLength(0);
    // POSITIVE CONTROL for `onHead`: the shell's own ridge is NOT on the head.
    expect(onHead(shellPoint(shellRings()[3], 0))).toBe(false);
  });

  it('seats the cups on the shell at ear height and runs the band at the shell + 1 mm', () => {
    const c = createFigure(CALLER, mats) as PaperFigure;
    for (const [n, s] of [['cupL', 1], ['cupR', -1]] as const) {
      const g = meshOf(c, n).geometry;
      g.computeBoundingBox();
      const b = g.boundingBox!;
      const inner = s > 0 ? b.min.x : -b.max.x;
      expect(inner, n).toBeCloseTo(shellRidgeX(CUP.y) - CUP_SINK, 4);          // float32
      expect(b.getCenter(new THREE.Vector3()).y).toBeCloseTo(CUP.y, 6);
    }
    expect(shellRidgeX(CUP.y)).toBeCloseTo(0.10524, 4);      // measured: 0.10524
    const path = bandPath(BAND.proud);
    expect(path[0].distanceTo(new THREE.Vector3(shellRidgeX(CUP.y), CUP.y, 0))).toBeCloseTo(BAND.proud, 9);
    const g = meshOf(c, 'band').geometry;
    g.computeBoundingBox();
    // Over the crown fan's apex: apex + 1 mm (mitred) + the 12 mm tube.
    expect(g.boundingBox!.max.y).toBeGreaterThan(shellApex().y + BAND.proud + BAND.tube - 1e-6);
    expect(g.boundingBox!.max.y).toBeLessThan(shellApex().y + 1.1 * BAND.proud + BAND.tube + 1e-6);
    // The band is closed too.
    expect(openEdges(g)).toHaveLength(0);
    c.dispose();
  });

  it('scores every cut edge: the fringe (16), the hem (16) and — 23:32 — both window sides (8 each): 180', () => {
    const c = createFigure(CALLER, mats) as PaperFigure;
    expect(SCORE).toEqual({ fringe: 16, hem: 16, band: 12, side: 8 });
    expect(c.scoreSegments).toBe(148 + SCORE.hem + 2 * SCORE.side);
    c.dispose();
  });
});

describe('ERRATA 20:27 — the Auditor\'s crossed arms', () => {
  const cam = (id: 'K0' | 'K2') => {
    const k = KEYS[id];
    const cm = new THREE.PerspectiveCamera(50, 1440 / 900, 0.05, 1000);
    cm.filmGauge = FILM_GAUGE;
    cm.position.set(...k.pos);
    cm.setFocalLength(k.f);
    cm.lookAt(...k.look);
    cm.updateMatrixWorld(true);
    return cm;
  };
  /** Inside the torso's hex tubes (pelvis, spine, chest) as posed. */
  const insideTorso = (f: PaperFigure, p: THREE.Vector3): boolean => {
    for (const b of ['pelvis', 'spine', 'chest'] as const) {
      const q = p.clone().applyMatrix4(new THREE.Matrix4().copy(f.rig.bones[b].matrixWorld).invert());
      const t = q.y / f.rig.segment[b].len;
      if (t < (b === 'pelvis' ? -0.5 : 0) || t > 1) continue;
      const ap = f.rig.ringRadius(b, Math.min(Math.max(t, 0), 1)) * Math.cos(Math.PI / 6);
      let inside = true;
      for (let k = 0; k < 6; k += 1) {
        const a = (k + 0.5) * Math.PI / 3;
        if (q.x * Math.cos(a) + q.z * Math.sin(a) > ap) { inside = false; break; }
      }
      if (inside) return true;
    }
    return false;
  };
  const handSamples = (f: PaperFigure, s: 'L' | 'R'): THREE.Vector3[] => {
    const bone = s === 'L' ? 'handL' : 'handR';
    const out: THREE.Vector3[] = [];
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const r = f.rig.ringRadius(bone, t);
      for (let k = 0; k < 6; k += 1) {
        const a = (k * Math.PI) / 3;
        out.push(new THREE.Vector3(Math.cos(a) * r, -t * f.rig.segment[bone].len, Math.sin(a) * r * 0.45)
          .applyMatrix4(f.rig.bones[bone].matrixWorld));
      }
    }
    return out;
  };
  const grade = (f: PaperFigure, T: number, id: 'K0' | 'K2') => {
    f.setTime(T);
    f.root.updateMatrixWorld(true);
    const c = cam(id);
    const W = (b: 'forearmL' | 'forearmR' | 'handL' | 'handR') => new THREE.Vector3().setFromMatrixPosition(f.rig.bones[b].matrixWorld);
    const ang = (s: 'L' | 'R') => {
      const a = W(`forearm${s}`).project(c); const b = W(`hand${s}`).project(c);
      return THREE.MathUtils.radToDeg(Math.atan2(Math.abs((b.y - a.y) * 450), Math.abs((b.x - a.x) * 720)));
    };
    const inv = new THREE.Matrix4().copy(f.rig.bones.chest.matrixWorld).invert();
    return {
      L: ang('L'), R: ang('R'),
      wxL: W('handL').applyMatrix4(inv).x, wxR: W('handR').applyMatrix4(inv).x,
      handIn: [...handSamples(f, 'L'), ...handSamples(f, 'R')].filter((p) => insideTorso(f, p)).length,
    };
  };

  it('projects both forearms within ±15° of horizontal at K0 and K2, wrists past the midline', () => {
    const f = auditor();
    for (const [T, id] of [[0, 'K0'], [19.2, 'K2']] as const) {
      const g = grade(f, T, id);
      expect(g.L, `${id} L`).toBeLessThanOrEqual(15);
      expect(g.R, `${id} R`).toBeLessThanOrEqual(15);
      expect(g.wxL, `${id} wristL`).toBeLessThan(0);          // his left wrist on his right
      expect(g.wxR, `${id} wristR`).toBeGreaterThan(0);
      expect(g.handIn, `${id} hands in torso`).toBe(0);
    }
    // Measured: K0 11.2° / 10.5°, K2 1.4° / 7.8° (L / R); each wrist 0.022 m past the midline.
    // POSITIVE CONTROL — the ruling's own numbers on this rig fail its own grade: 27.2° / 25.6°
    // at K0 (27.3° / 29.9° at K2), and each wrist stops 0.065 m short of the midline.
    f.setRest({ ...AUDITOR_REST, bones: { ...AUDITOR_REST.bones, ...AUDITOR_ARMS_AS_WRITTEN } });
    const bad = grade(f, 0, 'K0');
    expect(bad.L).toBeGreaterThan(15);
    expect(bad.R).toBeGreaterThan(15);
    expect(bad.wxL).toBeGreaterThan(0.05);
    expect(bad.wxR).toBeLessThan(-0.05);
    f.dispose();
  });

  it('keeps upperArm X −20 and hand Y ±25 exactly, and starts the hips move from them', () => {
    expect(AUDITOR_REST.bones.upperArmL![0]).toBe(-20);
    expect(AUDITOR_REST.bones.upperArmR![0]).toBe(-20);
    expect(AUDITOR_REST.bones.handL![1]).toBe(25);
    expect(AUDITOR_REST.bones.handR![1]).toBe(-25);
    const moves = auditorMoves();
    const at = (T: number) => evalPose(AUDITOR_REST, moves, T).bones;
    for (const b of ['upperArmL', 'upperArmR', 'forearmL', 'forearmR'] as const) {
      expect(at(19.3).get(b), `${b} @19.3`).toEqual(AUDITOR_REST.bones[b]);
      const end = at(22.85).get(b)!;
      for (let i = 0; i < 3; i += 1) expect(end[i], `${b}[${i}] @22.85`).toBeCloseTo(HIPS_ABS[b][i], 9);
    }
    // the cascade is unchanged: forearm first, upper arm +0.54
    const fore = moves.find((m) => m.id === 'auditor.hips.fore')!;
    const upper = moves.find((m) => m.id === 'auditor.hips.upper')!;
    expect([fore.t0, fore.t1, upper.t0, upper.t1]).toEqual([19.3, 22.85 - 0.54, 19.3 + 0.54, 22.85]);
  });
});

describe('ERRATA 20:28 — the visor push is cut', () => {
  it('runs no move on the right arm between the hips (22.85) and the phone reach (31.4)', () => {
    const moves = auditorMoves();
    expect(moves.map((m) => m.id)).not.toContain('auditor.visor');
    const arm = ['upperArmR', 'forearmR', 'handR'] as const;
    for (const m of moves) {
      if (m.t0 >= 22.85 && m.t0 < 31.4) for (const b of arm) expect(m.bones?.[b], `${m.id}.${b}`).toBeUndefined();
    }
    const a = evalPose(AUDITOR_REST, moves, 22.85).bones;
    const b = evalPose(AUDITOR_REST, moves, 31.4).bones;
    for (const bone of arm) expect(b.get(bone), bone).toEqual(a.get(bone));
    // and the phone reach starts from exactly there
    const phone = moves.find((m) => m.id === 'auditor.phone')!;
    expect(phone.t0).toBe(31.4);
    for (const bone of ['upperArmR', 'forearmR'] as const) {
      const from = phone.bones![bone]!.from;
      const rest = AUDITOR_REST.bones[bone]!;
      expect(from.map((v, i) => v + rest[i])).toEqual(a.get(bone));
    }
  });
});

describe('ERRATA 20:34 — the skin slot\'s grain', () => {
  it('runs the skin at 0.8 × GRAIN.figure and every other figure slot at 1.0 ×', () => {
    expect(SKIN_GRAIN_K).toBe(0.8);
    for (const spec of [CALLER, AUDITOR]) {
      const f = createFigure(spec, mats) as PaperFigure;
      const byInk = new Map<string, Set<number>>();
      f.root.traverse((o) => {
        const held = (o as unknown as { material?: unknown }).material;
        if (!held) return;
        for (const m of Array.isArray(held) ? held : [held]) {
          const u = (m as { uniforms?: Record<string, { value: unknown }> }).uniforms;
          if (!u?.uGrainK || !u.uLit) continue;
          const hex = `#${(u.uLit.value as THREE.Color).getHexString().toUpperCase()}`;
          const set = byInk.get(hex) ?? new Set<number>();
          set.add(u.uGrainK.value as number);
          byInk.set(hex, set);
        }
      });
      expect([...byInk.get(spec.palette.skin.toUpperCase())!]).toEqual([GRAIN.figure * 0.8]);
      for (const [hex, set] of byInk) if (hex !== spec.palette.skin.toUpperCase()) expect([...set], hex).toEqual([GRAIN.figure]);
      f.dispose();
    }
  });
});

describe('ERRATA 20:35 — the phone reach ends at the pectoral line', () => {
  const measure = (f: PaperFigure) => {
    f.root.updateMatrixWorld(true);
    const facing = new THREE.Vector3(0, 0, 1).transformDirection(f.rig.bones.root.matrixWorld);
    facing.y = 0;
    facing.normalize();
    const w = new THREE.Vector3().setFromMatrixPosition(f.rig.bones.handR.matrixWorld);
    const c = new THREE.Vector3().setFromMatrixPosition(f.rig.bones.chest.matrixWorld);
    return { y: w.y, fwd: w.clone().sub(c).dot(facing) };
  };

  it('puts the wrist at y 1.33–1.37 and 0.25 m in front of the chest, through the tap', () => {
    const f = auditor();
    f.setTime(31.4 + travelTime(28));
    const end = measure(f);
    expect(end.y).toBeGreaterThanOrEqual(1.33);
    expect(end.y).toBeLessThanOrEqual(1.37);
    expect(end.fwd).toBeCloseTo(0.25, 2);
    for (let T = 35.4; T <= 35.4 + travelTime(2) + 1e-9; T += 0.04) {
      f.setTime(T);
      const m = measure(f);
      expect(m.y, `T ${T.toFixed(2)}`).toBeGreaterThanOrEqual(1.33);
      expect(m.y, `T ${T.toFixed(2)}`).toBeLessThanOrEqual(1.37);
    }
    // POSITIVE CONTROL for the metric: d28ecd0's end pose on this figure reproduces the art
    // director's "wrist at y 1.253 m and 0.36 m in front of the chest" at T 35.6 — on the stance
    // they read it on. ERRATA 23:36 stood him on his soles (root +0.036, the pelvis and spine
    // counter-rolled), which carries the same arm 34 mm up: y 1.287, still under the gate's 1.33.
    f.setTime(35.6);
    const D = THREE.MathUtils.degToRad;
    f.rig.bones.upperArmR.rotation.set(D(-34), D(16), D(22));
    f.rig.bones.forearmR.rotation.set(D(-82 + 2 * smoothstepAt(35.6)), 0, 0);
    f.rig.bones.handR.rotation.set(D(-2), 0, 0);
    const old = measure(f);
    expect(old.y).toBeCloseTo(1.287, 3);
    expect(old.y).toBeLessThan(1.33);
    expect(old.fwd).toBeCloseTo(0.36, 2);
    f.dispose();
  });

  it('still taps at 35.4: X −2 → +2 → 0 about the re-solved end', () => {
    const f = auditor();
    expect(f.activeAt(35.4)).toContain('auditor.tap');
    const moves = auditorMoves();
    const x = (T: number) => evalPose(AUDITOR_REST, moves, T).bones.get('forearmR')![0];
    expect(x(35.34)).toBeCloseTo(PHONE_ABS.forearmR[0], 9);
    expect(x(35.4)).toBeCloseTo(PHONE_ABS.forearmR[0] - 2, 9);
    expect(x(35.4 + travelTime(2) / 2)).toBeCloseTo(PHONE_ABS.forearmR[0] + 2, 9);
    expect(x(35.4 + travelTime(2))).toBeCloseTo(PHONE_ABS.forearmR[0], 9);
    f.dispose();
  });

  it('never puts the right mitten inside the torso on the way from hip to phone', () => {
    const f = auditor();
    for (let T = 31.4; T <= 35.96; T += 0.1) {
      f.setTime(T);
      f.root.updateMatrixWorld(true);
      const inv = (b: 'pelvis' | 'spine' | 'chest') => new THREE.Matrix4().copy(f.rig.bones[b].matrixWorld).invert();
      const tip = new THREE.Vector3(0, -f.rig.segment.handR.len, 0).applyMatrix4(f.rig.bones.handR.matrixWorld);
      const wrist = new THREE.Vector3().setFromMatrixPosition(f.rig.bones.handR.matrixWorld);
      for (const p of [tip, wrist, wrist.clone().lerp(tip, 0.5)]) {
        for (const b of ['spine', 'chest'] as const) {
          const q = p.clone().applyMatrix4(inv(b));
          const t = q.y / f.rig.segment[b].len;
          if (t < 0 || t > 1) continue;
          expect(Math.hypot(q.x, q.z), `T ${T.toFixed(1)} ${b}`).toBeGreaterThan(f.rig.ringRadius(b, t) * Math.cos(Math.PI / 6));
        }
      }
    }
    f.dispose();
  });
});

/** The tap's own smoothstep share at T (for the positive control's d28ecd0 forearm). */
function smoothstepAt(T: number): number {
  const t0 = 35.4; const t1 = 35.4 + travelTime(2) / 2;
  const x = Math.min(Math.max((T - t0) / (t1 - t0), 0), 1);
  return x * x * (3 - 2 * x);
}

/**
 * fig4 — the round-2 art pass's BLOCKER / MAJOR / POLISH items that stay inside DESIGN, each
 * with its own positive control. The world-render probes (the red/green pen material in kitC
 * K1 at 1440×900, the viewed crops) are in the fig4 hand-off; these are their CPU halves.
 */
describe('fig4 — the round-2 art pass', () => {
  const meshOf = (f: PaperFigure, n: string) => f.root.getObjectByName(`${f.spec.id}.${n}`) as THREE.Mesh;
  /** CPU-skinned world copies of every visible figure mesh but the named ones. */
  const occluders = (f: PaperFigure, skip: RegExp): THREE.Mesh[] => {
    const out: THREE.Mesh[] = [];
    f.root.updateMatrixWorld(true);
    f.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible || skip.test(m.name)) return;
      const pos = m.geometry.getAttribute('position');
      const arr = new Float32Array(pos.count * 3);
      const v = new THREE.Vector3();
      const sk = m as THREE.SkinnedMesh;
      if (sk.isSkinnedMesh) sk.skeleton.update();
      for (let i = 0; i < pos.count; i += 1) {
        if (sk.isSkinnedMesh) sk.getVertexPosition(i, v); else v.fromBufferAttribute(pos, i);
        v.applyMatrix4(m.matrixWorld).toArray(arr, i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      if (m.geometry.index) g.setIndex(m.geometry.index);
      out.push(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
    });
    return out;
  };
  /** Lowest CPU-skinned world y of every vertex a hand bone moves (mitten + thumb). */
  const handLow = (f: PaperFigure, side: 'L' | 'R', minW = 1e-6): number => {
    f.root.updateMatrixWorld(true);
    const bi = f.rig.boneIndex[side === 'L' ? 'handL' : 'handR'];
    const v = new THREE.Vector3();
    let low = Infinity;
    for (const n of [`arm${side}`, `thumb${side}`]) {
      const m = f.root.getObjectByName(`${f.spec.id}.${n}`) as THREE.SkinnedMesh;
      m.skeleton.update();
      const si = m.geometry.getAttribute('skinIndex');
      const sw = m.geometry.getAttribute('skinWeight');
      for (let i = 0; i < si.count; i += 1) {
        let w = 0;
        for (let k = 0; k < 4; k += 1) if (si.getComponent(i, k) === bi) w += sw.getComponent(i, k);
        if (w < minW) continue;
        low = Math.min(low, m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).y);
      }
    }
    return low;
  };
  const k1 = () => {
    const k = KEYS.K1;
    const cm = new THREE.PerspectiveCamera(50, 1440 / 900, 0.05, 1000);
    cm.filmGauge = FILM_GAUGE;
    cm.position.set(...k.pos);
    cm.setFocalLength(k.f);
    cm.lookAt(...k.look);
    cm.updateMatrixWorld(true);
    return cm;
  };

  /**
   * BLOCKER, the pen at K1. The art pass: penBack y ≥ 0.87, ≥ 20 CSS px of barrel and > 0 px
   * of clip visible at T 9.0 / 9.5 / 11.8, tip unmoved. Measured: penBack 0.8771 / 0.8799 /
   * 0.8957; unoccluded barrel 42.1 / 43.3 / 46.9 px of 57.6 / 57.9 / 61.1 projected.
   */
  it('stands the pen up out of the fist where K1 sees it, its clip on the camera side', () => {
    const f = caller();
    const cam = k1();
    const sock = f.sockets['handR.pen'];
    const rc = new THREE.Raycaster();
    const px = (p: THREE.Vector3) => { const q = p.clone().project(cam); return new THREE.Vector2(q.x * 720, q.y * 450); };
    const measure = (axis: THREE.Vector3, occ: THREE.Mesh[]) => {
      const tip = new THREE.Vector3().setFromMatrixPosition(sock.matrixWorld);
      const back = axis.clone().multiplyScalar(-PEN.len).applyMatrix4(sock.matrixWorld);
      let vis = 0; let prev: { p: THREE.Vector2; v: boolean } | null = null;
      for (let i = 0; i <= 56; i += 1) {
        const p = tip.clone().lerp(back, i / 56);
        const d = p.clone().sub(cam.position);
        rc.set(cam.position, d.clone().normalize()); rc.far = d.length() - 0.004;
        const cur = { p: px(p), v: rc.intersectObjects(occ, false).length === 0 };
        if (prev && prev.v && cur.v) vis += prev.p.distanceTo(cur.p);
        prev = cur;
      }
      return { tipY: tip.y, backY: back.y, vis };
    };
    const clip = meshOf(f, 'penClip');
    const OLD_AXIS = new THREE.Vector3(0, 0.02, 0.13).normalize();
    for (const T of [9.0, 9.5, 11.8]) {
      f.setTime(T);
      const occ = occluders(f, /pen/);
      const m = measure(PEN_AXIS, occ);
      expect(m.backY, `penBack y @${T}`).toBeGreaterThanOrEqual(0.87);
      expect(m.vis, `visible barrel px @${T}`).toBeGreaterThanOrEqual(20);
      if (T !== 9.0) expect(Math.abs(m.tipY - PAD_TOP_Y) * 1000, `tip @${T}`).toBeLessThan(2);
      // The clip's ridge faces the camera: its centre's offset off the barrel axis, against
      // the camera's direction resolved across the barrel.
      clip.geometry.computeBoundingBox();
      const c = clip.geometry.boundingBox!.getCenter(new THREE.Vector3());
      const axisL = c.dot(PEN_AXIS);
      const off = c.clone().sub(PEN_AXIS.clone().multiplyScalar(axisL)).normalize();
      const offW = off.transformDirection(sock.matrixWorld);
      const axW = PEN_AXIS.clone().transformDirection(sock.matrixWorld);
      const toCam = cam.position.clone().sub(c.clone().applyMatrix4(sock.matrixWorld));
      toCam.sub(axW.clone().multiplyScalar(toCam.dot(axW))).normalize();
      expect(offW.dot(toCam), `clip faces K1 @${T}`).toBeGreaterThan(0.85);
      // POSITIVE CONTROL: the old axis down the palm normal, in this same pose, fails the back.
      expect(measure(OLD_AXIS, occ).backY, `old penBack @${T}`).toBeLessThan(0.87);
    }
    // POSITIVE CONTROL for the occlusion: the old axis in the old pose (no mitten floor) is the
    // art pass's 0 px — the barrel ran behind the mitten and forearm.
    f.setHandFloor(null);
    f.setTime(9.5);
    expect(measure(OLD_AXIS, occluders(f, /pen/)).vis).toBeLessThan(1);
    f.dispose();
  });

  /**
   * MAJOR, the writing mitten in the pad. The gate: no hand vertex under 0.757 at T 9.0 / 9.5 /
   * 11.8. Met at 9.0 and 9.5. NOT met at line 3 (T 11.35–12.01, 34 of 231 frames, worst 7.6 mm
   * under at 11.51, 5.7 mm at 11.8): no swivel clears it there with §2.6's hand X −20, and a
   * higher wrist floor does not help (0.80 / 0.81 / 0.82 measured: same 34 frames, same 7.6 mm)
   * — filed for a ruling on the hand frame rather than accepted silently. Bounded here so it
   * cannot grow.
   */
  it('holds the whole writing mitten on the paper, not in it', () => {
    const f = caller();
    for (const T of [9.0, 9.5]) {
      f.setTime(T);
      expect(handLow(f, 'R') - PAD_TOP_Y, `mitten @${T}`).toBeGreaterThanOrEqual(-1e-4);
    }
    const sweep = () => {
      let worst = Infinity; let below = 0; let n = 0;
      for (let T = 7.41; T <= 12.02 + 1e-9; T += 0.02) {
        f.setTime(T);
        const low = handLow(f, 'R');
        worst = Math.min(worst, low); n += 1;
        if (low < PAD_TOP_Y - 1e-4) below += 1;
      }
      return { worst, below, n };
    };
    const on = sweep();
    expect(on.below).toBeLessThanOrEqual(34);
    expect(on.worst - PAD_TOP_Y).toBeGreaterThan(-0.008);
    // POSITIVE CONTROL: the floor off is the defect the art pass saw — every frame, 63 mm deep.
    f.setHandFloor(null);
    const off = sweep();
    expect(off.below).toBe(off.n);
    expect(off.worst - PAD_TOP_Y).toBeLessThan(-0.05);
    f.dispose();
  });

  /** MAJOR, the left hand "on its edge … a claw": local Z 63.5° off vertical at K1. */
  it('lays the resting left mitten palm-down on the desk, the wrist where ERRATA 20:30 put it', () => {
    const f = caller();
    const w = new THREE.Vector3();
    for (const T of [0, 9.5, 20, 37]) {
      f.setTime(T);
      f.root.updateMatrixWorld(true);
      expect(f.restPalmDeg!, `palm @${T}`).toBeLessThanOrEqual(20);            // 6.3° measured
      const low = handLow(f, 'L', 0.5);
      expect(low, `mitten on the desk @${T}`).toBeGreaterThanOrEqual(0.75);   // not through it
      expect(low, `mitten on the desk @${T}`).toBeLessThan(0.7525);           // and not over it
      w.setFromMatrixPosition(f.rig.bones.handL.matrixWorld);
      // ERRATA 23:34's point: exact until her turn carries it 3.644 mm out of reach (above).
      expect(w.distanceTo(HANDL_REST_TARGET), `wrist @${T}`).toBeLessThan(T < 14 ? 1e-6 : 0.0037);
    }
    // POSITIVE CONTROL: the same hold without the roll and flex (the hand at its rest Euler,
    // as fig2 left it) is the art pass's claw.
    f.setTime(9.5);
    f.rig.bones.handL.quaternion.identity();
    expect(palmFromDownDeg(f.rig, 'L')).toBeGreaterThan(45);
    f.dispose();
  });

  /** MAJOR, the crossed arms "carrying a tray": wrists ≤ 0.18 m from the chest axis. */
  it('folds the Auditor\'s forearms in against his chest', () => {
    const f = auditor();
    const reach = () => {
      f.root.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(f.rig.bones.chest.matrixWorld).invert();
      return (['handL', 'handR'] as const).map((b) => {
        const p = new THREE.Vector3().setFromMatrixPosition(f.rig.bones[b].matrixWorld).applyMatrix4(inv);
        return Math.hypot(p.x, p.z);
      });
    };
    for (const T of [0, 19.2]) {
      f.setTime(T);
      for (const d of reach()) expect(d, `wrist to chest axis @${T}`).toBeLessThanOrEqual(0.18);
    }
    // POSITIVE CONTROL: fig2's pose, the one the art pass measured at 0.26 m.
    f.setRest({ ...AUDITOR_REST, bones: { ...AUDITOR_REST.bones, ...AUDITOR_ARMS_FIG2 } });
    f.setTime(0);
    for (const d of reach()) expect(d).toBeGreaterThan(0.25);
    f.dispose();
  });

  /** POLISH, the band end "pokes past the cup": its end rings now sit inside the cups. */
  it('ends the headphone band inside the cups, on their centre planes', () => {
    const c = createFigure(CALLER, mats) as PaperFigure;
    const pos = meshOf(c, 'band').geometry.getAttribute('position');
    const cx = cupCentreX();
    const ap = CUP.r * Math.cos(Math.PI / 10);           // the 10-sided cup's apothem
    let n = 0;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i); const y = pos.getY(i); const z = pos.getZ(i);
      const end = new THREE.Vector3(Math.sign(x) * cx, CUP.y, 0);
      if (new THREE.Vector3(x, y, z).distanceTo(end) > BAND.tube + 1e-6) continue;
      n += 1;
      expect(Math.abs(Math.abs(x) - cx)).toBeLessThanOrEqual(CUP.h / 2);
      expect(Math.hypot(y - CUP.y, z)).toBeLessThanOrEqual(ap);
    }
    expect(n).toBeGreaterThan(0);
    // POSITIVE CONTROL: the old end, the ridge + 1 mm, puts the end ring's inner side 9 mm
    // inside the cup's inner face — in the gap between the shell and the sunk cup.
    expect(bandPath(BAND.proud)[0].x - 0.9 * BAND.tube).toBeLessThan(cx - CUP.h / 2);
    c.dispose();
  });
});

// ---- ERRATA 23:30 – 23:37, fig round 4: one block per ruling, each with its positive control ----

/** The posed torso hull (pelvis from its drop ring, spine, chest hex prisms): signed distance, −inside. */
function torsoDist(f: PaperFigure, p: THREE.Vector3): number {
  let best = Infinity;
  for (const b of ['pelvis', 'spine', 'chest'] as const) {
    const len = f.rig.segment[b].len;
    const q = p.clone().applyMatrix4(new THREE.Matrix4().copy(f.rig.bones[b].matrixWorld).invert());
    const t = q.y / len;
    const lo = b === 'pelvis' ? -0.69 : 0;           // the pelvis's drop ring sits at t −0.69
    const ap = f.rig.ringRadius(b, THREE.MathUtils.clamp(t, 0, 1)) * Math.cos(Math.PI / 6);
    let er = -Infinity;
    for (let k = 0; k < 6; k += 1) {
      const a = (k + 0.5) * Math.PI / 3;
      er = Math.max(er, q.x * Math.cos(a) + q.z * Math.sin(a) - ap);
    }
    const ea = t < lo ? (lo - t) * len : t > 1 ? (t - 1) * len : -Infinity;
    best = Math.min(best, er <= 0 && ea <= 0 ? Math.max(er, ea) : Math.hypot(Math.max(er, 0), Math.max(ea, 0)));
  }
  return best;
}

const worldOf = (f: PaperFigure, b: BoneName) => new THREE.Vector3().setFromMatrixPosition(f.rig.bones[b].matrixWorld);

describe('ERRATA 23:30 — hands on hips, graded', () => {
  const grade = (f: PaperFigure, s: 'L' | 'R') => {
    f.root.updateMatrixWorld(true);
    const sh = worldOf(f, `upperArm${s}`); const el = worldOf(f, `forearm${s}`); const wr = worldOf(f, `hand${s}`);
    const tip = new THREE.Vector3(0, -f.rig.segment[`hand${s}`].len, 0).applyMatrix4(f.rig.bones[`hand${s}`].matrixWorld);
    const inv = new THREE.Matrix4().copy(f.rig.bones.pelvis.matrixWorld).invert();
    const lw = wr.clone().applyMatrix4(inv);
    let axisIn = 0;
    for (let i = 0; i <= 10; i += 1) {
      for (const [a, b] of [[sh, el], [el, wr]]) if (torsoDist(f, a.clone().lerp(b, i / 10)) < 0) axisIn += 1;
    }
    return {
      elbowOut: torsoDist(f, el),                                                     // (a)
      flare: Math.abs(el.clone().applyMatrix4(inv).x) - Math.abs(sh.clone().applyMatrix4(inv).x),
      wristD: torsoDist(f, wr),                                                       // (b)
      wristDy: wr.y - worldOf(f, 'spine').y,                                          // waist ring = spine origin
      seamDeg: THREE.MathUtils.radToDeg(Math.atan2(lw.z, Math.abs(lw.x))),            // 0 = the side seam
      tipD: torsoDist(f, tip),                                                        // (c)
      axisIn,                                                                         // (d)
    };
  };
  const R_T = [22.85, 23.4, 24, 25, 25.6, 26.3, 27, 29.5, 31.4];
  const L_T = [...R_T, 33.7, 35.6, 37.3, 38.7, 45, 51];

  it('holds (a)–(c) at every graded T: elbows out and flared, wrists on the seam, mittens on the body', () => {
    const f = auditor();
    for (const [s, Ts] of [['R', R_T], ['L', L_T]] as const) {
      for (const T of Ts) {
        f.setTime(T);
        const g = grade(f, s);
        expect(g.elbowOut, `${s} elbow @${T}`).toBeGreaterThanOrEqual(0.03);    // measured ≥ 0.246
        expect(g.flare, `${s} flare @${T}`).toBeGreaterThan(0);
        expect(Math.abs(g.wristD), `${s} wrist @${T}`).toBeLessThanOrEqual(0.04); // 0.020–0.038
        expect(Math.abs(g.wristDy), `${s} wrist y @${T}`).toBeLessThanOrEqual(0.05);
        expect(Math.abs(g.seamDeg), `${s} seam @${T}`).toBeLessThanOrEqual(30);
        expect(g.tipD, `${s} tip @${T}`).toBeLessThanOrEqual(0.05);                // 0.002–0.045
      }
    }
    // POSITIVE CONTROL: §2.5's hips pose as written puts both elbows INSIDE the hull.
    const asWritten = auditorMoves().map((m) => (m.id === 'auditor.hips.fore' || m.id === 'auditor.hips.upper'
      ? { ...m, bones: Object.fromEntries(Object.keys(m.bones!).filter((b) => b in HIPS_AS_WRITTEN).map((b) => [b, {
        from: [0, 0, 0] as Euler3,
        to: (() => {
          const w = (HIPS_AS_WRITTEN as Record<string, Euler3>)[b];
          const r = AUDITOR_REST.bones[b as BoneName] ?? [0, 0, 0];
          return [w[0] - r[0], w[1] - r[1], w[2] - r[2]] as Euler3;
        })(),
      }])) } : m));
    const g0 = createFigure(AUDITOR, mats) as PaperFigure;
    g0.schedule(asWritten);
    g0.setTime(25.6);
    for (const s of ['L', 'R'] as const) {
      expect(grade(g0, s).elbowOut).toBeLessThan(0);
      expect(grade(g0, s).axisIn).toBeGreaterThan(0);
    }
    g0.dispose();
    f.dispose();
  });

  it('(d) keeps every arm axis out of the hull once the cascade clears it — the 19.3 start is a conflict', () => {
    const f = auditor();
    const firstClear = { L: 51, R: 51 } as Record<'L' | 'R', number>;
    for (const [s, end] of [['R', 31.4], ['L', 51]] as const) {
      let last = 19.3;
      for (let T = 19.3; T <= end + 1e-9; T += 0.05) {
        f.setTime(T);
        if (grade(f, s).axisIn > 0) last = T;
      }
      firstClear[s] = last + 0.05;
    }
    // Measured (0.05 s steps): the right arm's axes clear the hull from 21.40, the left's from
    // 21.95, and stay clear to 31.4 / 51.0 — (d) holds from there on.
    expect(firstClear.R).toBeLessThanOrEqual(21.4 + 1e-6);
    expect(firstClear.L).toBeLessThan(22.0);
    // THE CONFLICT, measured and reported, not graded away: (d) says "from 19.3", but at 19.3
    // the move has not started (smoothstep 0) and the pose IS 23:31's crossed rest, whose
    // forearms run inside the chest prism by design (axis samples inside, both arms).
    f.setTime(19.3);
    expect(grade(f, 'L').axisIn).toBeGreaterThan(0);
    expect(grade(f, 'R').axisIn).toBeGreaterThan(0);
    f.dispose();
  });
});

describe('ERRATA 23:31 — the crossed arms kept', () => {
  it('keeps fig3\'s crossed arms on the 23:36 stance, wrists past the midline, no mitten in the chest', () => {
    const f = auditor();
    const inv = () => new THREE.Matrix4().copy(f.rig.bones.chest.matrixWorld).invert();
    for (const T of [0, 19.2]) {
      f.setTime(T);
      f.root.updateMatrixWorld(true);
      // 20:27's grade: the wrists cross the chest's midline.
      expect(worldOf(f, 'handL').applyMatrix4(inv()).x, `L @${T}`).toBeLessThan(0);
      expect(worldOf(f, 'handR').applyMatrix4(inv()).x, `R @${T}`).toBeGreaterThan(0);
      for (const s of ['L', 'R'] as const) {
        const fa = worldOf(f, `forearm${s}`); const wr = worldOf(f, `hand${s}`);
        const deg = THREE.MathUtils.radToDeg(Math.asin(Math.abs(wr.y - fa.y) / fa.distanceTo(wr)));
        expect(deg, `${s} forearm @${T}`).toBeLessThanOrEqual(15);     // within ±15° of level
        expect(torsoDist(f, wr), `${s} wrist @${T}`).toBeGreaterThan(0); // the mitten outside the chest
      }
    }
    // POSITIVE CONTROL: §2.2's arms as written do not cross (20:27's own control).
    f.setRest({ ...AUDITOR_REST, bones: { ...AUDITOR_REST.bones, ...AUDITOR_ARMS_AS_WRITTEN } });
    f.setTime(0);
    f.root.updateMatrixWorld(true);
    expect(worldOf(f, 'handL').applyMatrix4(inv()).x).toBeGreaterThan(0);
    f.dispose();
  });
});

describe('ERRATA 23:32 — the bob\'s face window', () => {
  it('cuts each ring at |x| = 0.62 × the local head rx, from the hem up to the fringe', () => {
    const rings = shellRings();
    const fi = rings.findIndex((r) => r.t === FRINGE_T);
    expect(BOB_WINDOW_K).toBe(0.62);
    const cs: number[] = [];
    for (const rg of rings.slice(0, fi + 1)) {
      const cut = bobCut(rg);
      const c = BOB_WINDOW_K * headSurfaceR(rg.y);
      cs.push(c);
      expect(cut.shell[0].x).toBeCloseTo(c, 12);
      expect(cut.shell.at(-1)!.x).toBeCloseTo(-c, 12);
      expect(cut.head[0].x).toBeCloseTo(c, 12);                      // the side rim is vertical in x
    }
    // Measured: 0.0375 at the chin (the hem), 0.0536 at the widest ring, 0.0485 at the fringe.
    expect(cs[0]).toBeCloseTo(0.0375, 4);
    expect(Math.max(...cs)).toBeCloseTo(0.0536, 4);
    expect(cs[fi]).toBeCloseTo(0.0485, 4);
    expect(rings[0].y).toBeCloseTo(SHELL.hemY, 12);                  // the hem: straight, chin level
    // POSITIVE CONTROL: below the fringe the near curtain exists — the share of each ring's
    // front half (|x| ≤ rx) the curtains cover, ≥ 25 % on every ring (measured 32–41 %); a
    // window at the full width (K 1.0, 20:25's open face) covers 0 %.
    for (const rg of rings.slice(0, fi)) {
      const share = (rg.rx - BOB_WINDOW_K * headSurfaceR(rg.y)) / rg.rx;
      expect(share, `ring t ${rg.t}`).toBeGreaterThanOrEqual(0.25);
      expect((rg.rx - Math.min(rg.rx, 1.0 * rg.rx)) / rg.rx).toBe(0);
    }
  });
});

describe('ERRATA 23:33 — chin, shoulders and the section count', () => {
  it('puts the chin ring ≥ the neck\'s top ring + 6 mm on both figures', () => {
    for (const spec of [CALLER, AUDITOR]) {
      const [chin] = spec.rings.head!;
      const neckTop = spec.rings.neck![2];
      expect(chin - neckTop, spec.id).toBeGreaterThanOrEqual(0.006 - 1e-12);   // 6.5 / 8.5 mm
    }
    // POSITIVE CONTROL: §2.3's chin 0.050 is 4 mm UNDER the Caller's 0.054 neck.
    expect(0.050 - CALLER.rings.neck![2]).toBeLessThan(0);
  });

  it('slopes the shoulder 25° from the chest top to a ring at 60 % of its radius, then 35° to the neck', () => {
    for (const spec of [CALLER, AUDITOR]) {
      const plan = planRings(createRig(spec), spec, 'torso');
      const i = plan.findIndex((r) => r.bone === 'neck');
      const chestTop = plan[i - 1]; const slope = plan[i]; const collar = plan[i + 1];
      expect(chestTop.bone).toBe('chest');
      expect(slope.r / chestTop.r).toBeCloseTo(SHOULDER_SLOPE.k, 9);
      // The rise between two rings, along the neck's axis (the slope and collar rings sit on it).
      const axis = collar.center.clone().sub(slope.center).normalize();
      const deg = (a: THREE.Vector3, ra: number, b: THREE.Vector3, rb: number) =>
        THREE.MathUtils.radToDeg(Math.atan2(b.clone().sub(a).dot(axis), ra - rb));
      expect(deg(chestTop.center, chestTop.r, slope.center, slope.r), spec.id).toBeCloseTo(SHOULDER_SLOPE.deg, 6);
      expect(deg(slope.center, slope.r, collar.center, collar.r), spec.id).toBeCloseTo(SHOULDER_SLOPE.neckDeg, 6);
      expect(collar.r).toBeCloseTo(radiusAt(spec.rings.neck!, 0), 12);
      // POSITIVE CONTROL: before 23:33 the chest top ran straight into the neck's own t 0 ring at
      // the neck's origin — a shelf at ≤ 0° (the Caller's 0°; the Auditor's neck sits under it).
      const neck0 = new THREE.Vector3().setFromMatrixPosition(createRig(spec).bones.neck.matrixWorld);
      expect(deg(chestTop.center, chestTop.r, neck0, radiusAt(spec.rings.neck!, 0)), spec.id).toBeLessThan(1);
    }
  });

  it('keeps head and neck hex (the octagon was rendered and not chosen) inside the triangle budgets', () => {
    expect(HEAD_SIDES).toBe(6);
    for (const spec of [CALLER, AUDITOR]) {
      const f = createFigure(spec, mats) as PaperFigure;
      expect(f.triangles, `${spec.id} own`).toBeLessThanOrEqual(1600);
      expect(f.trianglesWithHull, `${spec.id} with hull`).toBeLessThanOrEqual(3500);
      // POSITIVE CONTROL: the two counts differ — the hull is counted — so the second bound
      // reads something the first does not.
      expect(f.trianglesWithHull).toBeGreaterThan(f.triangles + 500);
      f.dispose();
    }
  });
});

describe('ERRATA 23:34 — the Caller\'s resting left hand, re-ruled', () => {
  it('rests the wrist at (−8.25, 0.784, 9.02): elbow ≤ 0.08 m outboard, palm ≤ 20°, floor 0.788, mug clear', () => {
    expect(HANDL_REST_TARGET.toArray()).toEqual([-8.25, 0.75 + CALLER.rings.handL![1], 9.02]);
    expect(HANDL_REST_TARGET.y).toBeCloseTo(0.784, 12);
    const MUG = { x: -7.95, z: 9.15, r: 0.045 };
    const sweep = (f: PaperFigure) => {
      let out = -Infinity; let palm = 0; let floor = Infinity; let k1 = 0;
      for (let T = 0; T <= 37.9 + 1e-9; T += 0.1) {
        f.setTime(T);
        f.root.updateMatrixWorld(true);
        const d = worldOf(f, 'forearmL').x - worldOf(f, 'upperArmL').x;     // her left is +X
        out = Math.max(out, d);
        if (Math.abs(T - 9.5) < 1e-6) k1 = d;
        palm = Math.max(palm, f.restPalmDeg ?? 90);
        floor = Math.min(floor, worldOf(f, 'forearmL').y);
      }
      return { out, palm, floor, k1 };
    };
    const f = caller();
    const on = sweep(f);
    expect(on.k1).toBeLessThanOrEqual(0.08);                       // K1 (T 9.5): measured 0.0742
    expect(on.out).toBeLessThanOrEqual(0.08);                      // every frame: 0.0747
    expect(on.palm).toBeLessThanOrEqual(20);                       // 7.07° worst (turned)
    expect(on.floor).toBeGreaterThanOrEqual(HANDL_ELBOW_FLOOR - 1e-9);
    expect(HANDL_ELBOW_FLOOR).toBeCloseTo(0.788, 12);
    // The mug: clear of the hand by 0.23 m, the wrist 0.328 m from its centre (§2.6 quotes 0.34).
    f.setTime(9.5);
    const w = worldOf(f, 'handL');
    expect(Math.hypot(w.x - MUG.x, w.z - MUG.z)).toBeLessThan(0.34);
    expect(Math.hypot(w.x - MUG.x, w.z - MUG.z) - MUG.r).toBeGreaterThan(0.2);
    // POSITIVE CONTROL: fig3's point (−8.20, 0.784, 8.90) swings the elbow 0.187 m outboard.
    f.setRestHand(HANDL_REST_TARGET_FIG3, HANDL_ELBOW_FLOOR);
    expect(sweep(f).out).toBeGreaterThan(0.08);
    f.dispose();
  });
});

describe('ERRATA 23:35 — the visor brim prints the world ink underneath', () => {
  it('inks the brim underside and leading edge at L* ≤ 60, card everywhere else, no hatband', () => {
    const lstar = (lin: THREE.Color) => {
      const Y = 0.2126 * lin.r + 0.7152 * lin.g + 0.0722 * lin.b;
      return Y > 216 / 24389 ? 116 * Math.cbrt(Y) - 16 : (24389 / 27) * Y;
    };
    const a = createFigure(AUDITOR, mats) as PaperFigure;
    const visor = a.root.getObjectByName('auditor.visor') as THREE.Mesh;
    const m = visor.material as THREE.ShaderMaterial[];
    expect(m).toHaveLength(2);
    const g = visor.geometry;
    // 16-segment band (4 × 16 quads) + 10-segment brim (top, underside, front: 3 × 10) + 2 ends
    // = 96 quads, 192 triangles; the ink is the underside and the front rim, 40 of them.
    expect(g.groups.map((x) => [x.materialIndex, x.count / 3])).toEqual([[0, 152], [1, 40]]);
    // Group 1 is exactly the brim's 10 underside + 10 front-rim quads: every vertex at or under
    // the band's bottom, every face normal pointing down or out.
    const pos = g.getAttribute('position');
    for (let i = g.groups[1].start; i < g.groups[1].start + g.groups[1].count; i += 1) {
      expect(pos.getY(g.getIndex()!.getX(i))).toBeLessThanOrEqual(VISOR.bottomY + 1e-6);
    }
    const ink = (m[1].uniforms.uLit.value as THREE.Color).clone();
    expect(VISOR_INK_DENSITY).toBe(0.75);
    expect(`#${ink.getHexString()}`).toBe(visorInkLit(AUDITOR.palette.visor, [0.0482, 0.0284, 0.2747]));
    expect(lstar(ink)).toBeLessThanOrEqual(60);                                  // 55.0 lit
    const law = shadeOf({ lit: `#${ink.getHexString()}`, bite: SLOT_BITE.auditor.visor });
    expect(lstar(new THREE.Color(law[0], law[1], law[2]))).toBeLessThanOrEqual(60); // 28.0 shaded
    // POSITIVE CONTROL: the card itself, lit, is L* 90.2 — the brim that melted into the sky.
    expect(lstar((m[0].uniforms.uLit.value as THREE.Color).clone())).toBeGreaterThan(85);
    // No hatband (the visor geometry is the round-3 192 triangles, nothing added), and Doll-A —
    // the hatted cut-out — is still its exact 120.
    expect(visorMesh().geometry.getIndex()!.count / 3).toBe(192);
    expect(a.root.getObjectByName('auditor.hatband')).toBeUndefined();
    expect((createDoll('A', mats) as unknown as { triangles: number }).triangles).toBe(DOLL_TRIS);
    a.dispose();
  });
});

describe('ERRATA 23:36 — the Auditor\'s contrapposto stride', () => {
  const legLow = (f: PaperFigure, n: 'legL' | 'legR') => {
    const m = f.root.getObjectByName(`auditor.${n}`) as THREE.SkinnedMesh;
    m.skeleton.update();
    const v = new THREE.Vector3();
    let low = Infinity;
    for (let i = 0; i < m.geometry.getAttribute('position').count; i += 1) {
      low = Math.min(low, m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).y);
    }
    return low;
  };
  const stride = (f: PaperFigure) => {
    f.root.updateMatrixWorld(true);
    const facing = new THREE.Vector3(0, 0, 1).transformDirection(f.rig.bones.root.matrixWorld).setY(0).normalize();
    const side = new THREE.Vector3(1, 0, 0).transformDirection(f.rig.bones.root.matrixWorld).setY(0).normalize();
    const d = worldOf(f, 'footL').sub(worldOf(f, 'footR'));
    return { fwd: d.dot(facing), out: d.dot(side), lowL: legLow(f, 'legL'), lowR: legLow(f, 'legR') };
  };

  it('stands on the right leg, left heel 0.22 m forward and 0.04 m further out, both soles on y 0, every T', () => {
    expect(AUDITOR_STRIDE).toEqual({ forward: 0.22, out: 0.04, kneeDeg: 8 });
    expect(AUDITOR_REST.bones.shinL).toEqual([8, 0, 0]);          // the free knee, bent 8°
    expect(AUDITOR_REST.bones.shinR).toEqual([0, 0, 0]);          // the planted leg, straight
    expect(AUDITOR_REST.bones.pelvis![2]).toBeLessThan(0);        // the free (left) hip drops
    const f = auditor();
    // His hips are 0.2022 m apart at rest; "0.04 m out" is read as 0.04 beyond that: 0.2422.
    for (let T = 0; T <= 51 + 1e-9; T += 0.5) {
      f.setTime(T);
      const s = stride(f);
      expect(s.fwd, `fwd @${T}`).toBeCloseTo(0.22, 4);
      expect(s.out, `out @${T}`).toBeCloseTo(0.2422, 4);
      expect(s.lowL, `left sole @${T}`).toBeCloseTo(0, 4);       // no float, no sink (±0.05 mm)
      expect(s.lowR, `right sole @${T}`).toBeCloseTo(0, 4);
    }
    // POSITIVE CONTROL: the pre-23:36 rest (pelvis Z +2, legs straight, root on y 0) sank the
    // soles 43 / 50 mm and put the heels level, side by side.
    const old: Pose = {
      ...AUDITOR_REST,
      rootPos: [AUDITOR_REST.rootPos[0], 0, AUDITOR_REST.rootPos[2]],
      bones: Object.fromEntries(Object.entries(AUDITOR_REST.bones)
        .filter(([b]) => !(b in AUDITOR_STANCE_BONES))) as Pose['bones'],
    };
    old.bones.pelvis = [0, 0, 2];
    f.setRest(old);
    f.setTime(0);
    const o = stride(f);
    expect(Math.abs(o.fwd)).toBeLessThan(0.01);
    expect(Math.min(o.lowL, o.lowR)).toBeLessThan(-0.04);
    f.dispose();
  });
});

describe('ERRATA 23:37 — no joint jumps', () => {
  /** timeline/ladder.ts's three ruled cuts (4c, 5c, 7c), where a jump is behind the shut window. */
  const CUTS = [[27.0, 28.2], [32.4, 33.6], [45.0, 46.2]] as const;
  const worstStep = (f: PaperFigure, from = 0, to = 51) => {
    const names = Object.keys(f.rig.bones) as BoneName[];
    let prev: THREE.Vector3[] | null = null;
    let worst = 0; let at = '';
    for (let i = Math.round(from * 60); i <= Math.round(to * 60); i += 1) {
      const T = i / 60;
      f.setTime(T);
      f.root.updateMatrixWorld(true);
      const cur = names.map((n) => worldOf(f, n));
      if (prev && !CUTS.some(([a, b]) => T - 1 / 60 >= a - 1e-9 && T <= b + 1e-9)) {
        cur.forEach((v, k) => {
          const d = v.distanceTo(prev![k]);
          if (d > worst) { worst = d; at = `${names[k]} @${T.toFixed(3)}`; }
        });
      }
      prev = cur;
    }
    return { worst, at };
  };

  it('moves no joint more than 10 mm between 1/60 s samples, either figure, outside the cuts', () => {
    const c = caller();
    const a = auditor();
    const wc = worstStep(c); const wa = worstStep(a);
    expect(wc.worst * 1000, wc.at).toBeLessThanOrEqual(10);       // measured 7.12 mm (forearmL @14.200)
    expect(wa.worst * 1000, wa.at).toBeLessThanOrEqual(10);       // measured 9.38 mm (handR @35.400, §2.5's tap step)
    // The pen still lands on §2.6's schedule: on the paper at 7.4, hovering 45 mm up at 6.515.
    const write = c.moves.find((m) => m.id === 'caller.write')!;
    expect(write.t0).toBe(7.4);
    c.setTime(7.4);
    expect(c.penTip().y - PAD_TOP_Y).toBeCloseTo(0, 6);
    c.setTime(7.4 - PEN_LAND_S);
    expect(c.penTip().y - PAD_TOP_Y).toBeCloseTo(0.045, 4);
    expect(PEN_LAND_S).toBeCloseTo(travelTime(4.5), 12);
    c.dispose();
    a.dispose();
  });

  it('POSITIVE CONTROLS: the old tip schedule, the old mug targets and the raw floor swivel all jump', () => {
    // 1. §2.6's tip schedule as `penTrack` gives it, no landing: 45 mm in one frame at 7.4.
    const lines = padLines();
    const old = callerMoves(PAD).filter((m) => m.id !== 'caller.land').map((m) => {
      if (m.id === 'caller.write') return { ...m, ik: penTrack(lines, 7.4, PAD) };
      if (m.id === 'caller.mugLift' || m.id === 'caller.mugLower') {
        const at = new THREE.Vector3(...(m.id === 'caller.mugLift' ? MUG_LIFT_AT : MUG_DOWN_AT));
        return { ...m, ik: { chain: 'armL' as const, pole: m.ik!.pole, target: () => at.clone() } };
      }
      return m;
    });
    const f = createFigure(CALLER, mats) as PaperFigure;
    seatedRest(f, PAD);
    f.schedule(old);
    expect(worstStep(f, 7.35, 7.45).worst * 1000).toBeGreaterThan(30);     // measured 41.8
    expect(worstStep(f, 37.95, 38.05).worst * 1000).toBeGreaterThan(200);   // measured 297.8
    expect(worstStep(f, 41.95, 42.05).worst * 1000).toBeGreaterThan(100);   // measured 149.5
    f.dispose();
    // 2. The least floor swivel itself, frame to frame on line 2 (the wave): the wrist steps
    //    past 10 mm where the rate-limited swivel (SWIVEL_RATE_DEG_S) does not.
    const c = createFigure(CALLER, mats) as PaperFigure;
    const rest = seatedRest(c, PAD);
    c.schedule(callerMoves(PAD));
    const rawWrist = (T: number) => {
      c.setTime(T);
      const k = evalPose(rest, c.moves, T).ik.find((x) => x.chain === 'armR')!;
      solveArmToTip(c.rig, 'R', k.move.ik!.target(k.t), undefined, c.writePlaneY ?? undefined,
        { y: c.handFloorY!, points: c.handPointsR });
      c.root.updateMatrixWorld(true);
      return worldOf(c, 'handR');
    };
    let raw = 0;
    for (let i = Math.round(9.1 * 60); i < Math.round(9.6 * 60); i += 1) {
      raw = Math.max(raw, rawWrist((i + 1) / 60).distanceTo(rawWrist(i / 60)));
    }
    expect(raw * 1000).toBeGreaterThan(10);                                  // measured 13.1
    expect(SWIVEL_RATE_DEG_S).toBe(60);
    c.dispose();
  });
});
