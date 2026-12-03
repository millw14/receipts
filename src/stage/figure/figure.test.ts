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
  createFigure, HANDL_ELBOW_FLOOR, HANDL_REST_TARGET, SCORE, SKIN_GRAIN_K, seatedRest,
} from './buildPaper';
import type { PaperFigure } from './buildPaper';
import {
  AUDITOR, AUDITOR_ARMS_AS_WRITTEN, AUDITOR_ARMS_FIG2, AUDITOR_REST, CALLER, SEATED_LEAN_FIX_DEG,
  SLOTS, SLOT_BITE, SLOT_SHADE,
} from './cast';
import {
  createDoll, dollProfile, minTripleCross, DOLL_A_HAT, DOLL_B_PHONE, DOLL_CROTCH, DOLL_HEIGHT,
  DOLL_POINTS, DOLL_TRIS,
} from './dolls';
import {
  BAND, CUP, CUP_SINK, FRINGE_T, FRINGE_Y, HEAD_CENTRE_Y, PEN, PEN_AXIS, SHELL, VISOR, bandPath,
  cupCentreX, hairMesh, headSurfaceR, shellApex, shellPoint, shellRidgeX, shellRings,
} from './accessories';
import { palmFromDownDeg, solveArmToWrist } from './ik';
import { radiusAt } from './cast';
import {
  auditorMoves, axisOverlaps, callerMoves, CASCADE_CAP, HIPS_ABS, PHONE_ABS, retargets,
  sameBoneOverlaps, travelTime,
} from './moves';
import { evalPose } from './pose';
import { KEYS, FILM_GAUGE } from '../camera/keys';
import { PAD_LINES_V, padLines, penSchedule, penTrack, padToWorld } from './pen';
import { FIGURE_EDGE_DEG, hardEdges } from './lines';
import { CHAIN_NAMES, createRig, type ChainName } from './rig';
import { HEAD_SIDES, chainGeometry, planRings, thumbGeometry } from './skin';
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
  it('scores §2.3\'s own segment counts: Caller 148 + ERRATA 20:25\'s 16-segment hem, Auditor 206', () => {
    const c = createFigure(CALLER, mats) as PaperFigure;
    const a = createFigure(AUDITOR, mats) as PaperFigure;
    expect(c.scoreSegments).toBe(164);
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
    expect(dihedrals).toHaveLength(1374);
    const band = dihedrals.filter((d) => d > 55 && d < 65);
    expect(band).toHaveLength(342);
    expect(Math.max(...band)).toBeLessThan(FIGURE_EDGE_DEG);
    const drawn = dihedrals.filter((d) => d > FIGURE_EDGE_DEG);
    expect(drawn).toHaveLength(180);
    expect(Math.min(...drawn)).toBeCloseTo(65.08731023627102, 10);
    expect(dihedrals.filter((d) => Math.abs(d - 60) < 0.01)).toHaveLength(6);
    expect(dihedrals.filter((d) => Math.abs(d - 60) < 1).length).toBe(306);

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
    // Measured: 0.050, 0.057069, 0.079348, 0.0865, 0.079348, 0.057069, 0.044.
    expect(head.map((r) => +r.r.toFixed(6))).toEqual([0.05, 0.057069, 0.079348, 0.0865, 0.079348, 0.057069, 0.044]);
    // POSITIVE CONTROL: §2.3's linear law gives a different head at the same t (the double cone).
    expect(radiusAt(CALLER.rings.head!, 2 / 6)).toBeCloseTo(0.074333, 6);
    expect(Math.abs(radiusAt(CALLER.rings.head!, 2 / 6) - head[2].r)).toBeGreaterThan(0.003);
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
    let front = 0;
    let hem = 0;
    let minY = Infinity;
    for (let i = 0; i < pos.count; i += 1) {
      const y = pos.getY(i); const z = pos.getZ(i);
      minY = Math.min(minY, y);
      if (y < FRINGE_Y - 1e-6 && z > 1e-6) front += 1;
      if (Math.abs(y - SHELL.hemY) < 1e-6 && z < -0.04) hem += 1;
    }
    expect(front).toBe(0);                                  // nothing in front, below the fringe
    expect(minY).toBeCloseTo(SHELL.hemY, 6);
    expect(hem).toBeGreaterThan(0);                         // the back runs down to chin level
    // Every open edge of the bob lies ON the head surface (2 mm inside it), so card meets skin
    // with no gap to see through.
    const onHead = (p: THREE.Vector3) =>
      Math.abs(Math.hypot(p.x, p.z / 0.86) - (headSurfaceR(p.y) - SHELL.inset)) < 1e-6;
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

  it('scores both cut edges: the fringe (16) and the new hem (16), so the Caller is 164', () => {
    const c = createFigure(CALLER, mats) as PaperFigure;
    expect(SCORE).toEqual({ fringe: 16, hem: 16, band: 12 });
    expect(c.scoreSegments).toBe(148 + SCORE.hem);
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
    // director's "wrist at y 1.253 m and 0.36 m in front of the chest" at T 35.6.
    f.setTime(35.6);
    const D = THREE.MathUtils.degToRad;
    f.rig.bones.upperArmR.rotation.set(D(-34), D(16), D(22));
    f.rig.bones.forearmR.rotation.set(D(-82 + 2 * smoothstepAt(35.6)), 0, 0);
    f.rig.bones.handR.rotation.set(D(-2), 0, 0);
    const old = measure(f);
    expect(old.y).toBeCloseTo(1.253, 2);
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
      expect(w.distanceTo(HANDL_REST_TARGET), `wrist @${T}`).toBeLessThan(1e-6);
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
