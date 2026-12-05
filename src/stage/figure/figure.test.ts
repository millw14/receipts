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
import { INKPAPER_FRAG, INKPAPER_VERT } from '../materials/inkpaper.glsl';
import {
  CHAIR_C, DESK_C, PAD_C, PAD_L, PAD_TOP_Y, PAD_W, PAD_YAW, PAD_LINES_V as DESK_LINES_V, TOP_D, TOP_T, TOP_W, TOP_Y,
} from '../kit/desk';
import { PARTS_LAYER, VERTEX_INK_UNIFORMS, vertexInkShaders } from './body';
import {
  createFigure, HANDL_ELBOW_FLOOR, HANDR_ELBOW_FLOOR, HANDL_REST_TARGET, HANDL_REST_TARGET_2334, HANDL_REST_TARGET_FIG3,
  INSEAM_FROM, INSEAM_TO, PRONATE_K, SCORE, SKIN_GRAIN_K, SWIVEL_RATE_DEG_S, pronateInForearm, seatedRest, tubeBlendAt,
} from './buildPaper';
import type { PaperFigure } from './buildPaper';
import {
  AUDITOR, AUDITOR_ARMS_AS_WRITTEN, AUDITOR_ARMS_FIG2, AUDITOR_FOREARM_R_FIG3, AUDITOR_REST, AUDITOR_STANCE_BONES,
  AUDITOR_HIP_WIDTH, AUDITOR_STRIDE, AUDITOR_THIGH_X, CALLER, HH, SEATED_LEAN_FIX_DEG, SLOTS, SLOT_BITE,
  SLOT_SHADE,
} from './cast';
import {
  createDoll, dollProfile, minTripleCross, DOLL_A_HAT, DOLL_B_PHONE, DOLL_CROTCH, DOLL_HEIGHT,
  DOLL_POINTS, DOLL_TRIS,
} from './dolls';
import {
  BAND, BOB_WINDOW_K, CROP_PROFILE, CROP_THICK, CUP, CUP_SINK, FRINGE_T, FRINGE_Y, HEAD_CENTRE_Y, LOCK, PEN, PEN_AXIS,
  PEN_EXIT, PEN_ROLL_DEG, SHELL, TIP, VISOR, WINDOW_PROFILE,
  VISOR_INK_DENSITY, bandPath, bobCut, bobWindowX, bobWindowXs, cupCentreX, hairMesh, headSurfaceR, shellApex,
  shellPoint, shellRidgeX, shellRings, visorInkLit, visorMesh, windowRings,
} from './accessories';
import { palmFromDownDeg, rollPalmDown, solveArmToGrip, solveArmToTip, solveArmToWrist } from './ik';
import { radiusAt } from './cast';
import {
  auditorMoves, axisOverlaps, callerMoves, CASCADE_CAP, HIPS_ABS, HIPS_AS_WRITTEN, MUG_DOWN_AT,
  MUG_GRIP_YAW_DEG, MUG_LIFT_AT, PEN_LAND_S, PEN_REST, PHONE_ABS, mugGripQuat, retargets, sameBoneOverlaps, travelTime,
} from './moves';
import { evalPose } from './pose';
import { KEYS, FILM_GAUGE, aspectLens } from '../camera/keys';
import { PAD_LINES_V, padLines, penSchedule, penTrack, padToWorld } from './pen';
import { FIGURE_EDGE_DEG, hardEdges } from './lines';
import {
  CHAIN_NAMES, PEN_TIP_LOCAL, SOCKET, WRIST_ROLL_DEG, WRIST_X_DEG, createRig, wristQuat, type ChainName,
} from './rig';
import {
  AUDITOR_CROWN_APEX, AUDITOR_HEAD_SIDES, CAP_APEX, HEAD_SIDES, MITTEN_CURL, SHOULDER_SLOPE, THUMB_SPLIT, chainGeometry,
  curlsMitten, headSidesFor, planRings, sidesOf, thumbGeometry,
} from './skin';
import type { Slot } from './cast';
import type { BoneName, Euler3, KeyId, Pose } from '../types';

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

  /**
   * ERRATA 12-04 03:35: "reach is fixed by geometry, not posture … SEATED_LEAN_FIX_DEG drops so the
   * spine lean is ≤ +12 and head pitch ≤ +4 relative to the neck; the acromion sits ≥ 0.06 m
   * below ear height at K1. The 22° deviation is withdrawn."
   */
  it('ERRATA 03:35: sits her upright — spine ≤ +12, head ≤ +4 on the neck, the acromion ≥ 0.06 m under the ear', () => {
    expect(SEATED_LEAN_FIX_DEG).toBe(0);
    expect(CALLER.palette.skin).toBe('#EDE5DA');
    const f = createFigure(CALLER, mats) as PaperFigure;
    const rest = seatedRest(f, PAD);
    f.schedule(callerMoves(PAD));
    // The seat itself: the chair 0.10 m nearer the desk, her root 0.04 m in front of its centre.
    expect(CHAIR_C.z).toBeCloseTo(8.42, 12);
    expect(rest.rootPos![2] - CHAIR_C.z).toBeCloseTo(0.04, 12);
    const xDeg = (b: BoneName) => THREE.MathUtils.radToDeg(f.rig.bones[b].rotation.x);
    let spine = -Infinity; let head = -Infinity;
    for (let T = 0; T <= 12.5 + 1e-9; T += 0.05) {          // her whole seated hold, to the turn
      f.setTime(T);
      spine = Math.max(spine, xDeg('spine')); head = Math.max(head, xDeg('head'));
    }
    expect(spine).toBeCloseTo(11, 9);                       // §2.2's +8 and §2.5's +3 write lean
    expect(spine).toBeLessThanOrEqual(12);
    expect(head).toBeCloseTo(4, 9);
    expect(head).toBeLessThanOrEqual(4);
    // The ear is the cup's centre; the acromion is the upper arm's own origin. Measured 0.2196.
    const drop = () => {
      f.setTime(9.5);
      f.root.updateMatrixWorld(true);
      const ear = Math.min(...['cupL', 'cupR'].map((n) => {
        const m = f.root.getObjectByName(`caller.${n}`) as THREE.Mesh;
        m.geometry.computeBoundingBox();
        return m.geometry.boundingBox!.getCenter(new THREE.Vector3()).applyMatrix4(m.matrixWorld).y;
      }));
      return ear - Math.max(worldOf(f, 'upperArmL').y, worldOf(f, 'upperArmR').y);
    };
    const upright = drop();
    expect(upright).toBeGreaterThanOrEqual(0.06);
    // POSITIVE CONTROL: the withdrawn posture (spine X 30, head X +22) on this same seat drops
    // the ear 0.090 m toward the shoulder line (0.1298) — the measure moves with the hunch.
    f.setRest({ ...rest, bones: { ...rest.bones, spine: [30, 0, 0], head: [22, 0, 0] } });
    expect(drop()).toBeLessThan(upright - 0.05);
    f.dispose();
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
    // fig5 RE-MEASURED (was 139.0° in (70°, 140°]): with the wrist rolled thumb-up the mitten
    // rests on its edge and the floors ask for 17.53° at most — the elbow no longer wings up.
    // fig5 POLISH RE-MEASURED (was 17.53° in (10°, 25°]): the elbow floor (`HANDR_ELBOW_FLOOR`,
    // the test below) and the roll re-tuned for it (88 → 81) ask for 29.59° at line 1's first
    // stroke; the elbow is still 0.135 m UNDER the shoulder there.
    expect(on.maxSwivel).toBeLessThanOrEqual(32);
    expect(on.maxSwivel).toBeGreaterThan(10);                     // the mitten floor is live
    expect(on.worstClear * 1000).toBeGreaterThan(40);              // the wrist rides 44.3 mm up

    // POSITIVE CONTROL: the same sweep with BOTH floors removed must see the original defect.
    f.setHandFloor(null);
    f.setWritePlane(null);
    const off = sweep();
    // fig5: on the rolled wrist §2.6's pole ALONE keeps the wrist over the paper (38.0 mm at roll
    // 88, 26.4 mm at the polish's 81) and the forearm AXIS off the slab — the floors steer the
    // mitten's edge (the test below) and the elbow joint's tube (`HANDR_ELBOW_FLOOR`).
    expect(off.worstClear * 1000).toBeGreaterThan(20);
    expect(off.slabFrames).toBe(0);
    expect(off.worstResidual * 1000).toBeLessThan(1e-9);
    // … so the control is the hand frame the floors were built for: §2.6's X −20 with no roll and
    // the tip at (0, −0.02, +0.13), solved bare on this upright body. Every frame of the write puts
    // the wrist under the paper (86.8 mm at worst) and the forearm through the desk, and the tip
    // itself is out of reach (20.6 mm short) — the reach the withdrawn 22° lean was buying.
    {
      const OLDQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(-20));
      let worst = Infinity; let slab = 0; let n = 0; let res = 0;
      for (let T = 7.4; T <= 12.02 + 1e-9; T += 0.02) {
        f.setTime(T);
        const r = solveArmToTip(f.rig, 'R', track.target(T), [0, -0.02, 0.13], undefined, undefined, undefined, OLDQ);
        f.root.updateMatrixWorld(true);
        wrist.setFromMatrixPosition(f.rig.bones.handR.matrixWorld);
        elbow.setFromMatrixPosition(f.rig.bones.forearmR.matrixWorld);
        worst = Math.min(worst, wrist.y - PAD_TOP_Y); res = Math.max(res, r.residual);
        if (inSlab() > 0) slab += 1; n += 1;
      }
      expect(worst * 1000).toBeLessThan(-80);                      // −86.84 mm
      expect(slab).toBe(n);                                        // every frame, not some
      expect(res * 1000).toBeGreaterThan(15);                      // 20.56 mm short of the line
    }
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
    expect(minLift()).toBeGreaterThanOrEqual(-1e-9);               // fig5: 10.3 mm clear
    // POSITIVE CONTROL. With the mitten floor off and the plane at the bare paper the widest ring
    // sinks 7.6 mm at the polish's roll of 81 (at fig5's 88 it stayed 4.0 mm clear, which is why
    // that round's control had to be the older hand below) …
    f.setHandFloor(null);
    f.setWritePlane(PAD_TOP_Y);
    const bare = minLift();
    expect(bare * 1000).toBeLessThan(-5);
    expect(bare * 1000).toBeGreaterThan(-10);
    // … and the hand frame the floor was adopted for (ERRATA 18:26): the un-rolled X −20 wrist
    // with the old tip, bare, sinks the mitten's widest ring 120.8 mm.
    {
      const OLDQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(-20));
      const track = f.moves.find((m) => m.id === 'caller.write')!.ik!;
      let m = Infinity;
      for (let T = 7.4; T <= 12.02 + 1e-9; T += 0.02) {
        f.setTime(T);
        solveArmToTip(f.rig, 'R', track.target(T), [0, -0.02, 0.13], undefined, undefined, undefined, OLDQ);
        f.root.updateMatrixWorld(true);
        wrist.setFromMatrixPosition(f.rig.bones.handR.matrixWorld);
        m = Math.min(m, wrist.y - rH - PAD_TOP_Y);
      }
      expect(m).toBeLessThan(-0.1);
    }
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
        // fig5 (ERRATA 12-04 03:39, "a wrist error ≤ 4 mm for T ≥ 14"): on the re-placed point
        // (`HANDL_REST_TARGET`, z 8.96) the turned arm reaches it — both errors are 0.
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
    expect(on.wristOffTurned * 1000).toBeLessThanOrEqual(4);       // ERRATA 03:39's bound …
    expect(on.wristOffTurned).toBeLessThan(1e-9);                  // … met exactly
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
    // fig5 RE-MEASURED on the upright body: 0.7690 (was under the 0.75 top itself) — the forearm's
    // elbow ring (r 0.038) 19 mm into the slab.
    expect(e.y).toBeLessThan(HANDL_ELBOW_FLOOR - 0.015);
    // … and at the held point (fig5: z 8.96) the bare pole carries the elbow 10 mm ABOVE the floor
    // while she sits back (0.7982 at T 0); it is §2.5's write lean that drops it under — 0.7837
    // at T 9.7, 4.3 mm below `HANDL_ELBOW_FLOOR` — which the hold lifts to 0.788. Still live.
    solveArmToWrist(f.rig, 'L', HANDL_REST_TARGET);
    f.root.updateMatrixWorld(true);
    e.setFromMatrixPosition(f.rig.bones.forearmL.matrixWorld);
    expect(e.y).toBeGreaterThan(HANDL_ELBOW_FLOOR + 0.005);
    f.setTime(9.7);
    solveArmToWrist(f.rig, 'L', HANDL_REST_TARGET);
    f.root.updateMatrixWorld(true);
    e.setFromMatrixPosition(f.rig.bones.forearmL.matrixWorld);
    expect(e.y).toBeLessThan(HANDL_ELBOW_FLOOR - 0.004);
    // POSITIVE CONTROL 3 (fig5): ERRATA 23:34's own point on the 03:35 body. The turned arm cannot
    // reach it — the wrist stands 49.3 mm short for every T ≥ 14.85, against 03:39's 4 mm.
    f.setRestHand(HANDL_REST_TARGET_2334, HANDL_ELBOW_FLOOR);
    let short = 0;
    for (let T = 14; T <= 37 + 1e-9; T += 0.1) {
      f.setTime(T);
      f.root.updateMatrixWorld(true);
      short = Math.max(short, w.setFromMatrixPosition(f.rig.bones.handL.matrixWorld).distanceTo(HANDL_REST_TARGET_2334));
    }
    expect(short * 1000).toBeGreaterThan(45);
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

  /**
   * fig5 (ERRATA 12-04 04:37): one merged body and ONE hull per figure. The hull's geometry
   * shares the body's buffers and draws only the SOLID parts' range; the thin parts are packed
   * after it, so they are in the body and out of the hull by a draw range, not by a mesh each.
   */
  it('keeps the thin accessories out of the inverted hull', () => {
    const c = createFigure(CALLER, mats) as PaperFigure;
    const a = createFigure(AUDITOR, mats) as PaperFigure;
    for (const [f, thin, solid] of [
      [c, ['band', 'pen', 'penClip'], ['torso', 'armL', 'armR', 'legL', 'legR', 'thumbL', 'thumbR', 'hair', 'cupL', 'cupR']],
      [a, ['visor', 'garterL', 'garterR', 'pencil'], ['torso', 'armL', 'armR', 'legL', 'legR', 'thumbL', 'thumbR', 'hair', 'nose']],
    ] as const) {
      const id = f.spec.id;
      const hulls: THREE.Mesh[] = [];
      f.root.traverse((o) => { if (o.name.endsWith('.silhouette')) hulls.push(o as THREE.Mesh); });
      expect(hulls.map((h) => h.name)).toEqual([`${id}.body.silhouette`]);
      const range = hulls[0].geometry.drawRange;
      expect(range.start).toBe(0);
      const byName = new Map(f.parts.map((p) => [p.name, p]));
      expect([...byName.keys()].sort()).toEqual([...thin, ...solid].map((n) => `${id}.${n}`).sort());
      for (const n of solid) {
        const p = byName.get(`${id}.${n}`)!;
        expect(p.thin, n).toBe(false);
        expect(p.start + p.count, n).toBeLessThanOrEqual(range.count);       // drawn by the hull
      }
      for (const n of thin) {
        const p = byName.get(`${id}.${n}`)!;
        expect(p.thin, n).toBe(true);
        expect(p.start, n).toBeGreaterThanOrEqual(range.count);              // past its range
      }
      // The ranges tile the body exactly: no part is drawn twice and none is missing.
      const sorted = [...f.parts].sort((p, q) => p.start - q.start);
      let at = 0;
      for (const p of sorted) { expect(p.start, p.name).toBe(at); at += p.count; }
      expect(at).toBe(f.body!.geometry.getAttribute('position').count);
      expect(range.count).toBe(sorted.filter((p) => !p.thin).reduce((n, p) => n + p.count, 0));
    }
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
    // product only restated the getter. fig5: the figure draws ONE body and ONE hull (ERRATA
    // 12-04 04:37). The hull costs no vertex — it reads the body's own buffers (checked by
    // identity) over the solid parts' draw range — and the body's triangles are exactly the
    // parts': her 10 solid parts + band, pen and clip; his 9 + visor, garters and pencil.
    for (const [fig, parts] of [[c, 13], [a, 13]] as const) {
      const sil: THREE.Mesh[] = [];
      let partTris = 0;
      fig.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        if (m.name.endsWith('.silhouette')) { sil.push(m); return; }
        if (m === fig.body || (o as unknown as { isLineSegments2?: boolean }).isLineSegments2) return;
        if (!fig.parts.some((p) => p.name === m.name)) return;
        const idx = m.geometry.getIndex();
        partTris += (idx ? idx.count : m.geometry.getAttribute('position').count) / 3;
      });
      expect(fig.parts, `${fig.spec.id} parts`).toHaveLength(parts);
      expect(sil, `${fig.spec.id} hulls`).toHaveLength(1);
      const body = fig.body!;
      for (const k of ['position', 'normal', 'skinIndex', 'skinWeight']) {
        expect(sil[0].geometry.getAttribute(k), k).toBe(body.geometry.getAttribute(k));
      }
      expect(body.geometry.getIndex()).toBeNull();
      const bodyTris = body.geometry.getAttribute('position').count / 3;
      expect(bodyTris).toBe(partTris);
      expect(fig.triangles).toBe(bodyTris);
      const hullTris = sil[0].geometry.drawRange.count / 3;
      expect(hullTris).toBeLessThan(bodyTris);                    // the thin parts carry no hull
      // `trianglesWithHull` is exact, not `× 2`.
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
  it('scores §2.3\'s own segment counts: Caller 148 + 20:25\'s 16-segment hem + 23:32\'s window sides (fig7: 2 × 11), Auditor 206 + 03:40\'s 4 × 8 inseam', () => {
    const c = createFigure(CALLER, mats) as PaperFigure;
    const a = createFigure(AUDITOR, mats) as PaperFigure;
    // fig7 (ERRATA 12-04 22:20): 23:32's 2 × 8 sides were 180; the profiled sides keep a corner on
    // each of `windowRings`' 11 bands, so 2 × 11 — measured 186.
    expect(c.scoreSegments).toBe(186);
    expect(c.scoreSegments).toBe(148 + SCORE.hem + 2 * SCORE.side);
    // fig5, ERRATA 12-04 03:40 (5): + the inseam score, 8 segments front and 8 back on the
    // thighs, and (fig5 polish) the same two strokes on down the shins.
    expect(a.scoreSegments).toBe(206 + 4 * SCORE.inseam);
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
    //
    // fig5 RE-MEASURED (was 1392 / 342 / 178 / 65.0873 / 6 / 304): the Caller's head and neck are
    // 8-sided (ERRATA 23:33, chosen this round — `skin.ts` `HEAD_SIDES`). Two more columns on
    // every head and neck section and on the crown fan: 1392 → 1452 shared edges, all in the
    // torso. Their lengthwise creases are an octagon's ~45°, not a hex's ~60°, so they LEAVE the
    // (55°, 65°) band (342 → 330) and are further from the 65° threshold than the hex's were
    // (54 edges now sit in (40°, 50°)); drawn 178 → 168, the lowest drawn edge 65.730°; the pelvis
    // prism's 6 at 60° are untouched; inside 1° of 60: 304 → 295.
    expect(dihedrals).toHaveLength(1452);
    const band = dihedrals.filter((d) => d > 55 && d < 65);
    expect(band).toHaveLength(330);
    expect(Math.max(...band)).toBeLessThan(FIGURE_EDGE_DEG);
    const drawn = dihedrals.filter((d) => d > FIGURE_EDGE_DEG);
    expect(drawn).toHaveLength(168);
    expect(Math.min(...drawn)).toBeCloseTo(65.7297294755406, 10);
    expect(dihedrals.filter((d) => Math.abs(d - 60) < 0.01)).toHaveLength(6);
    expect(dihedrals.filter((d) => Math.abs(d - 60) < 1).length).toBe(295);
    expect(dihedrals.filter((d) => d > 40 && d < 50)).toHaveLength(54);
    // POSITIVE CONTROL / the Auditor, who keeps the hex: no edge of his in the octagon's band
    // beyond what a hex figure has, and his own totals as fig4 left them (1440 / 360 / 206).
    {
      const rigA = createRig(AUDITOR); const dA: number[] = [];
      for (const chain of CHAIN_NAMES) dA.push(...hardEdges(chainGeometry(rigA, AUDITOR, chain as ChainName).geometry, FIGURE_EDGE_DEG).stats.dihedrals);
      for (const side of ['L', 'R'] as const) dA.push(...hardEdges(thumbGeometry(rigA, side).geometry, FIGURE_EDGE_DEG).stats.dihedrals);
      expect([dA.length, dA.filter((d) => d > 55 && d < 65).length, dA.filter((d) => d > FIGURE_EDGE_DEG).length]).toEqual([1440, 360, 206]);
    }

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
    expect(HEAD_SIDES).toBe(8);       // fig5: the Caller's octagon (ERRATA 23:33), see `skin.ts`
    expect(AUDITOR_HEAD_SIDES).toBe(6);
  });

  it('closes every chain end, so each tube is watertight and no pose can open a seam', () => {
    for (const spec of [CALLER, AUDITOR]) {
      const rig = createRig(spec);
      for (const chain of CHAIN_NAMES) {
        const g = chainGeometry(rig, spec, chain as ChainName).geometry;
        expect(openEdges(g), `${spec.id}.${chain}`).toHaveLength(0);
        expect(weightSeams(g), `${spec.id}.${chain} seams`).toBe(0);
        // POSITIVE CONTROL: the same tube without its two end fans is open by two rims — two hex
        // rims, or (fig5) the pelvis hex and the Caller's 8-sided crown.
        expect(openEdges(chainGeometry(rig, spec, chain as ChainName, { caps: false }).geometry))
          .toHaveLength(chain === 'torso' ? 6 + headSidesFor(spec) : 12);
      }
      for (const side of ['L', 'R'] as const) {
        expect(openEdges(thumbGeometry(rig, side).geometry), `${spec.id}.thumb${side}`).toHaveLength(0);
        // fig7: the split thumb is the same closed tube, swung.
        expect(openEdges(thumbGeometry(rig, side, { spread: true }).geometry), `${spec.id}.thumb${side} split`).toHaveLength(0);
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
    expect(n).toBe(HEAD_SIDES);                               // one apex vertex per fan facet (8)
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
    // Measured: the flat fans add 20 drawn rim edges (fig5: 8 at the octagon crown, 6 at each
    // mitten tip; 18 on the hex head).
    expect(flat - raised).toBe(HEAD_SIDES + 12);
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
    const cosF = Math.cos(Math.PI / HEAD_SIDES);          // a flat's apothem: fig5, the octagon's
    for (const r of rings) {
      expect(r.rx).toBeCloseTo(1.08 * (r.r + 0.012), 12);
      expect(r.rz * cosF - 0.86 * r.r * cosF).toBeCloseTo(0.012, 12);    // 12 mm on the flats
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
    let inWindow23 = 0;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i); const y = pos.getY(i); const z = pos.getZ(i);
      minY = Math.min(minY, y);
      // fig7: the window's own two sides (`bobWindowXs`), hem to fringe; the tips hang below it.
      if (y < FRINGE_Y - 1e-6 && y > SHELL.hemY - 1e-6 && z > 1e-6) {
        const { plus, minus } = bobWindowXs(y);
        if (x < plus - 1e-6 && x > -minus + 1e-6) inWindow += 1; else curtain += 1;
        if (Math.abs(x) < bobWindowX(y) - 1e-6) inWindow23 += 1;
      }
      if (Math.abs(y - SHELL.hemY) < 1e-6 && z < -0.04) hem += 1;
    }
    // ERRATA 23:32 (over 20:25's "nothing in front"): below the fringe nothing lies INSIDE the
    // face window, and in front of the ear plane the shell now continues as the two curtains.
    expect(inWindow).toBe(0);
    expect(curtain).toBeGreaterThan(0);
    // POSITIVE CONTROL (fig7): read against 23:32's symmetric line instead, the far side's
    // pulled-in profile DOES stand inside it — the cut moved, and this count sees it.
    expect(inWindow23).toBeGreaterThan(0);
    // fig7: the lowest point is the tips' (`TIP`), `drop` under the chin-level hem.
    expect(minY).toBeCloseTo(SHELL.hemY - TIP.drop, 6);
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
    // fig5 (ERRATA 12-04 03:42): the band's CREST is the + 1 mm path — over the crown fan's apex
    // it tops out at apex + 1 mm (mitred), not at apex + 1 mm + a 12 mm tube.
    expect(g.boundingBox!.max.y).toBeGreaterThan(shellApex().y + BAND.proud - 1e-6);
    expect(g.boundingBox!.max.y).toBeLessThan(shellApex().y + 1.1 * BAND.proud + 1e-6);
    // No vertex of it stands further off the head's axis plane than the shell's own ridge + the
    // mitred 1 mm, and it keeps §2.3's 12 mm either side of the crest.
    const bp = g.getAttribute('position');
    let maxX = 0; let maxZ = 0;
    for (let i = 0; i < bp.count; i += 1) { maxX = Math.max(maxX, Math.abs(bp.getX(i))); maxZ = Math.max(maxZ, Math.abs(bp.getZ(i))); }
    expect(maxZ).toBeCloseTo(BAND.tube * Math.sin(Math.PI / 3), 6);
    expect(maxX).toBeLessThanOrEqual(Math.max(cupCentreX(), ...shellRings().map((r) => r.rx)) + 1.5 * BAND.proud);
    // POSITIVE CONTROL: the round tube this replaced stood proud + tube = 13 mm off the shell.
    expect(BAND.proud + BAND.tube).toBeGreaterThan(10 * BAND.proud);
    // The band is closed too.
    expect(openEdges(g)).toHaveLength(0);
    c.dispose();
  });

  it('scores every cut edge: the fringe (16), the hem (16) and — 23:32 — both window sides (fig7: 11 each): 186', () => {
    const c = createFigure(CALLER, mats) as PaperFigure;
    expect(SCORE).toEqual({ fringe: 16, hem: 16, band: 12, side: 11, inseam: 8 });
    expect(windowRings()).toHaveLength(SCORE.side + 1);           // one segment a band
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
    // ERRATA 12-04 18:10: K2 is graded at its hold, T 19.2, and here over the whole CROSSED part
    // of that hold (cam4's 2b, T 17.7 → the hips move's start at 19.3), in 0.05 s steps.
    const k2 = Array.from({ length: 32 }, (_, i) => +(17.7 + i * 0.05).toFixed(2));
    expect(k2.at(-1)).toBe(19.25);
    let worstK2R = 0;
    for (const [T, id] of [[0, 'K0'], [19.2, 'K2'], ...k2.map((t) => [t, 'K2'] as const)] as const) {
      const g = grade(f, T, id);
      expect(g.L, `${id} L @${T}`).toBeLessThanOrEqual(15);
      expect(g.R, `${id} R @${T}`).toBeLessThanOrEqual(15);
      expect(g.wxL, `${id} wristL @${T}`).toBeLessThan(0);          // his left wrist on his right
      expect(g.wxR, `${id} wristR @${T}`).toBeGreaterThan(0);
      expect(g.handIn, `${id} hands in torso @${T}`).toBe(0);
      if (id === 'K2') worstK2R = Math.max(worstK2R, g.R);
    }
    // Measured (fig6): K0 1.7° / 0.8°, K2 at T 19.2 1.0° / 5.9° (L / R), the right at most 6.1°
    // over the crossed hold (T 19.1); wrists 0.060 / 0.081 m past the midline.
    expect(worstK2R).toBeLessThanOrEqual(7);
    // POSITIVE CONTROL for 18:10 — fig3's right forearm (X −85) under cam4's K2: 23.5° at T 19.2,
    // 34.2° at T 17.7. It passed at cam3's K2 (9.3°); the station moved, the forearm did not.
    f.setRest({ ...AUDITOR_REST, bones: { ...AUDITOR_REST.bones, ...AUDITOR_FOREARM_R_FIG3 } });
    expect(grade(f, 19.2, 'K2').R).toBeGreaterThan(20);
    expect(grade(f, 17.7, 'K2').R).toBeGreaterThan(30);
    expect(grade(f, 0, 'K0').R).toBeLessThanOrEqual(15);        // K0 passed it then and passes now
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
  it('runs the skin at 0.8 × GRAIN.figure; the Caller\'s sweater, hood and shoes at GRAIN.sweater, her trousers at GRAIN.trousers, her earcups at GRAIN.paper; every other figure slot at 1.0 ×', () => {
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
      // The Caller's own grains, by ink. ERRATA 2026-12-04 22:20: her sweater (top / top2, and the pen
      // that wears `top`) reads GRAIN.sweater. ERRATA 2026-12-05 05:15 ("figure mottle beyond the
      // sweater"): her trousers (`bottom`, which also dresses her lower legs) read GRAIN.trousers, her
      // hood (`hair`) and shoes (`shoes`, which also dress her headband) the sweater's dark-violet
      // GRAIN.sweater, and her earcups (`accent`, with the pen clip) the lit paper's GRAIN.paper.
      const own = new Map<string, number>(spec.id === 'caller' ? [
        [spec.palette.top.toUpperCase(), GRAIN.sweater],
        [spec.palette.hair.toUpperCase(), GRAIN.sweater],
        [spec.palette.shoes.toUpperCase(), GRAIN.sweater],
        [spec.palette.bottom.toUpperCase(), GRAIN.trousers],
        [spec.palette.accent.toUpperCase(), GRAIN.paper],
      ] : []);
      for (const [hex, k] of own) expect([...byInk.get(hex)!], hex).toEqual([k]);
      for (const [hex, set] of byInk) if (hex !== spec.palette.skin.toUpperCase()) expect([...set], hex).toEqual([own.get(hex) ?? GRAIN.figure]);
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
    // fig4 polish: note 8's flush thighs re-solved the stance (root +0.0353, pelvis Z −8.47), so
    // the same arm sits 1.1 mm lower: y 1.286.
    f.setTime(35.6);
    const D = THREE.MathUtils.degToRad;
    f.rig.bones.upperArmR.rotation.set(D(-34), D(16), D(22));
    f.rig.bones.forearmR.rotation.set(D(-82 + 2 * smoothstepAt(35.6)), 0, 0);
    f.rig.bones.handR.rotation.set(D(-2), 0, 0);
    const old = measure(f);
    expect(old.y).toBeCloseTo(1.286, 3);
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
      // fig5: the merged `<id>.body` and its one hull are every part again — the parts are the occluders.
      if (!m.isMesh || !m.visible || skip.test(m.name) || /\.body(\.silhouette)?$/.test(m.name)) return;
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
   * BLOCKER, the pen at K1. fig4's art pass asked penBack y ≥ 0.87 and ≥ 20 CSS px of barrel for
   * a pen standing 61° out of the heel of the fist. ERRATA 12-04 03:36 re-rules the grip: tip at
   * hand-local (0, −0.11, +0.10), "the barrel exits between thumb and index edge at ~45° to the
   * pad". Measured at T 9.0 / 9.5 / 11.8 (fig6, on fig5's exit and cam4's K1): elevation 43.5° /
   * 45.5° / 45.9°, penBack y 0.858 / 0.857 / 0.858, unoccluded barrel 18.7 / 19.5 / 19.3 CSS px (a
   * 45° pen shows less of itself than a 61° one: fig4's 20 px is reported as not met, not
   * redefined), clip ridge on K1.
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
      const elev = THREE.MathUtils.radToDeg(Math.asin(PEN_AXIS.clone().negate().transformDirection(sock.matrixWorld).y));
      expect(elev, `elevation @${T}`).toBeGreaterThan(40);
      expect(elev, `elevation @${T}`).toBeLessThan(50);
      expect(m.backY, `penBack @${T}`).toBeGreaterThan(0.85);
      expect(m.vis, `barrel px @${T}`).toBeGreaterThanOrEqual(18);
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
      // ERRATA 12-04 18:10: the clip FACES K1 — 0.9982 / 0.9974 / 0.9991 (3.5° / 4.1° / 2.4° off).
      expect(offW.dot(toCam), `clip @${T}`).toBeGreaterThan(0.99);
      // POSITIVE CONTROL for 18:10: fig5's roll, 72, on the same barrel — 0.930 / 0.873 / 0.887.
      const at72 = c.clone().sub(PEN_AXIS.clone().multiplyScalar(axisL)).normalize()
        .applyAxisAngle(PEN_AXIS, THREE.MathUtils.degToRad(72 - PEN_ROLL_DEG)).transformDirection(sock.matrixWorld);
      expect(at72.dot(toCam), `roll 72 @${T}`).toBeLessThan(0.95);
      // POSITIVE CONTROL for the roll: the same ridge un-rolled (`PEN_ROLL_DEG` taken back off)
      // stands 67°–76° round the barrel from the camera.
      const unrolled = c.clone().sub(PEN_AXIS.clone().multiplyScalar(axisL)).normalize()
        .applyAxisAngle(PEN_AXIS, -THREE.MathUtils.degToRad(PEN_ROLL_DEG)).transformDirection(sock.matrixWorld);
      expect(unrolled.dot(toCam), `un-rolled clip @${T}`).toBeLessThan(0.5);
      // POSITIVE CONTROL for the occlusion: the palm-normal axis fig4 replaced shows a third less
      // barrel past the same mitten (12.5 / 11.7 / 12.2 px).
      expect(measure(OLD_AXIS, occ).vis, `old axis @${T}`).toBeLessThan(m.vis - 5);
    }
    f.dispose();
  });

  /**
   * MAJOR, the writing mitten in the pad. The gate: no hand vertex under 0.757 at T 9.0 / 9.5 /
   * 11.8. fig4 could not meet it on line 3 with §2.6's flat hand (34 of 231 frames, 7.6 mm) and
   * filed for a ruling on the hand frame; ERRATA 12-04 03:36 is that ruling. On the rolled wrist
   * the gate is met on EVERY frame of the write: 0 of 231 under, the mitten's low point 0.43 mm
   * clear of the paper at worst.
   */
  it('holds the whole writing mitten on the paper, not in it', () => {
    const f = caller();
    for (const T of [9.0, 9.5, 11.8]) {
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
    expect(on.n).toBe(231);
    expect(on.below).toBe(0);
    expect(on.worst - PAD_TOP_Y).toBeGreaterThanOrEqual(-1e-4);
    // POSITIVE CONTROL: the mitten floor off — 117 of the 231 frames dip into the pad, 11.6 mm at
    // worst (the flat hand's 63 mm is `ik`'s pre-fig5 control).
    f.setHandFloor(null);
    const off = sweep();
    expect(off.below).toBeGreaterThan(100);
    expect(off.worst - PAD_TOP_Y).toBeLessThan(-0.01);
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
  it('cuts each ring at |x| = 0.62 × the local head rx (fig7: ± `WINDOW_PROFILE`), from the hem up to the fringe', () => {
    // fig7: the window is cut on `windowRings` — the ladder's rings up to the fringe, every one of
    // them kept, plus one ring per `WINDOW_PROFILE` row.
    const rings = windowRings();
    const ladder = shellRings();
    const fi = ladder.findIndex((r) => r.t === FRINGE_T);
    for (const lr of ladder.slice(0, fi + 1)) expect(rings.some((r) => Math.abs(r.y - lr.y) < 1e-12), `${lr.y}`).toBe(true);
    expect(BOB_WINDOW_K).toBe(0.62);
    const cs: number[] = [];
    for (const rg of rings) {
      const cut = bobCut(rg);
      const c = BOB_WINDOW_K * headSurfaceR(rg.y);
      const { plus, minus } = bobWindowXs(rg.y);
      cs.push(c);
      expect(cut.shell[0].x).toBeCloseTo(plus, 12);
      expect(cut.shell.at(-1)!.x).toBeCloseTo(-minus, 12);
      expect(cut.head[0].x).toBeCloseTo(plus, 12);                   // the side rim is vertical in x
      expect(cut.head.at(-1)!.x).toBeCloseTo(-minus, 12);
    }
    // 23:32's line under the profile, measured: 0.0375 at the chin (the hem), 0.0536 at the
    // widest ring, 0.0485 at the fringe.
    expect(cs[0]).toBeCloseTo(0.0375, 4);
    expect(Math.max(...cs)).toBeCloseTo(0.0536, 4);
    expect(cs.at(-1)!).toBeCloseTo(0.0485, 4);
    expect(rings[0].y).toBeCloseTo(SHELL.hemY, 12);                  // the hem: straight, chin level
    expect(rings.at(-1)!.y).toBeCloseTo(FRINGE_Y, 12);
    // POSITIVE CONTROL: below the fringe the near curtain exists — the share of each ring's
    // front half (|x| ≤ rx) the curtains cover, on the WIDER of the two sides, ≥ 25 % on every
    // ring (measured 35–52 %, the least at the ear tab); a window at the full width (K 1.0,
    // 20:25's open face) covers 0 %.
    for (const rg of rings.slice(0, -1)) {
      const { plus, minus } = bobWindowXs(rg.y);
      const share = (rg.rx - Math.max(plus, minus)) / rg.rx;
      expect(share, `ring y ${rg.y}`).toBeGreaterThanOrEqual(0.25);
      expect((rg.rx - Math.min(rg.rx, 1.0 * rg.rx)) / rg.rx).toBe(0);
    }
  });
});

describe('fig7, ERRATA 12-04 22:20 — the Caller at B1: profile, ear cue, hood-edge tip, thumb split', () => {
  it('cuts a profile into the window\'s far side — brow, notch, nose, mouth, chin — and an ear tab into its near side', () => {
    const rings = windowRings();
    const far = rings.map((r) => bobWindowXs(r.y).plus);
    const near = rings.map((r) => bobWindowXs(r.y).minus);
    const base = rings.map((r) => bobWindowX(r.y));
    const peaks = (a: number[]) => a.filter((v, i) => i > 0 && i < a.length - 1 && v > a[i - 1] && v > a[i + 1]).length;
    // The far edge (her left, the side K1 and M1 see a profile on) turns out three times, hem to
    // fringe: chin, nose, brow (fig7 polish dropped the lip row: 0 px on the B1 mask, all jog).
    expect(peaks(far)).toBe(3);
    // POSITIVE CONTROL: 23:32's line at the same rings swells once, at the widest ring.
    expect(peaks(base)).toBe(1);
    const at = (y: number) => rings.findIndex((r) => Math.abs(r.y - y) < 1e-12);
    const [chin, under, nose, bridge, notch, brow] = [-0.084, -0.034, -0.030, -0.004, 0.010, 0.012].map(at);
    expect(Math.min(chin, under, nose, bridge, notch, brow)).toBeGreaterThanOrEqual(0);
    // In cut space the nose stands ≥ 38 mm proud of the bridge row over it and the row under it
    // (measured 39.8 / 41.9 mm); the brow sits 2 mm over the notch and ≥ 32 mm proud of it
    // (measured 33.8). The B1 mask is graded in the next test.
    expect(far[nose] - far[bridge]).toBeGreaterThan(0.038);
    expect(far[nose] - far[under]).toBeGreaterThan(0.038);
    expect(rings[brow].y - rings[notch].y).toBeCloseTo(0.002, 9);
    expect(far[brow] - far[notch]).toBeGreaterThan(0.032);
    expect(far[chin] - Math.max(far[chin - 1], far[chin + 1])).toBeGreaterThan(0.020);
    // The far side never cuts OUT past the head's k1 vertex (0.707 r): past it the cut turns away
    // from the cameras and reads as nothing (the reason the profile is cut inward).
    for (const [i, r] of rings.entries()) expect(far[i], `far y ${r.y}`).toBeLessThan(Math.SQRT1_2 * headSurfaceR(r.y));
    // The near side: 23:32's line except the ear tab, 20–24 mm out at y 0.010…0.020 — inside the
    // cup's height (its centre + 0.004 ± its r 0.050), beside it, not under it (the polish moved it
    // up from −0.004…−0.036, where it read as a jaw jog) — easing back to the line at the fringe
    // and at the bridge row.
    const tab = near.map((n, i) => n - base[i]);
    expect(Math.max(...tab)).toBeCloseTo(0.024, 12);
    for (const [i, r] of rings.entries()) {
      if (tab[i] > 1e-9) {
        expect(r.y, `tab y ${r.y}`).toBeGreaterThan(CUP.y - CUP.r);
        expect(r.y, `tab y ${r.y}`).toBeLessThan(CUP.y + CUP.r);
      }
      if (r.y <= -0.004 + 1e-12) expect(tab[i], `y ${r.y}`).toBe(0);
    }
    expect(tab.at(-1)).toBe(0);                                      // the fringe corner
    expect(tab.filter((d) => d > 0.019).length).toBe(3);
    // Every row is a cut of the existing plane — no row adds a vertex inside the window
    // (the 20:25 block's `inWindow`) — and the two ends are the fringe and the hem.
    expect(WINDOW_PROFILE[0].y).toBe(FRINGE_Y);
    expect(WINDOW_PROFILE.at(-1)!.y).toBe(SHELL.hemY);
  });

  /**
   * fig7 verifier MF2: "the profile does not reach the face plane's silhouette at B1". Graded the
   * way the verifier's B1 part mask reads it (/dev/figure?who=caller&key=K1&T=10.8&ids=1, 1440 ×
   * 900 dpr 2): the far edge of the face px per device row. Seen from K1 the far rim faces the
   * camera, so that edge is the window's far cut on the HEAD surface (`bobCut(...).head[0]`); it is
   * projected here through /dev/figure's own K1 camera (no aspect lens) with her seated and posed at
   * T 10.8. Against the rendered mask (fig7 polish, scr/out/fig7/p1): nose row 779 x 958, + 9 px
   * over the row 8 above and + 18 over the row 8 below; brow 751 → notch 758, 16 px in 7 rows.
   */
  it('stands the nose ≥ 6 px out of the B1 far edge 8 rows either side, and drops the brow ≥ 10 px within 8 rows', () => {
    const f = caller();
    f.setTime(10.8);
    f.root.updateMatrixWorld(true);
    const hc = f.root.getObjectByName('caller.headCentre')!;
    hc.updateWorldMatrix(true, false);
    const k = KEYS.K1;
    const cam = new THREE.PerspectiveCamera(50, 1440 / 900, 0.05, k.far);
    cam.filmGauge = FILM_GAUGE;
    cam.position.set(...k.pos); cam.setFocalLength(k.f); cam.lookAt(...k.look); cam.updateMatrixWorld(true);
    const dev = (p: THREE.Vector3) => { const v = p.clone().applyMatrix4(hc.matrixWorld).project(cam); return [(v.x + 1) * 1440, (1 - v.y) * 900] as const; };
    const rings = windowRings();
    const grade = (cutAt: (r: (typeof rings)[number]) => THREE.Vector3) => {
      const pts = rings.map((r) => ({ y: r.y, p: dev(cutAt(r)) }));
      const poly = pts.map((q) => q.p).sort((a, b) => a[1] - b[1]);
      const xAt = (row: number) => {
        let best = -Infinity;
        for (let i = 0; i + 1 < poly.length; i += 1) {
          const [x0, y0] = poly[i]; const [x1, y1] = poly[i + 1];
          if (row < Math.min(y0, y1) || row > Math.max(y0, y1)) continue;
          best = Math.max(best, y1 === y0 ? Math.max(x0, x1) : x0 + ((row - y0) / (y1 - y0)) * (x1 - x0));
        }
        return best;
      };
      const rowOf = (y: number) => pts.find((q) => Math.abs(q.y - y) < 1e-12)!.p[1];
      const n = Math.round(rowOf(-0.030));
      const b = Math.round(rowOf(0.012)); const t = Math.round(rowOf(0.010));
      return { above: xAt(n) - xAt(n - 8), below: xAt(n) - xAt(n + 8), drop: xAt(b) - xAt(t), rows: t - b,
        localMax: [-4, -3, -2, -1, 1, 2, 3, 4].every((d) => xAt(n + d) <= xAt(n)) };
    };
    const g = grade((r) => bobCut(r).head[0]);
    expect(g.localMax).toBe(true);
    expect(g.above, 'nose over the row 8 above').toBeGreaterThanOrEqual(6);      // measured 8.7
    expect(g.below, 'nose over the row 8 below').toBeGreaterThanOrEqual(6);      // measured 15.6
    expect(g.drop, 'brow → notch, px').toBeGreaterThanOrEqual(10);              // measured 15.3
    expect(g.rows, 'brow → notch, rows').toBeLessThanOrEqual(8);                // measured 8 (7.6)
    // POSITIVE CONTROL: the same rings cut on 23:32's straight line give no nose at B1 — the far
    // edge runs inward going down (measured − 4.5 px against the row 8 above).
    const straight = grade((r) => bobCut(r, HEAD_SIDES, 0, { plus: bobWindowX(r.y), minus: bobWindowX(r.y) }).head[0]);
    expect(straight.above).toBeLessThan(0);
    f.dispose();
  });

  it('hangs a tip under the near window corner of the hem, `drop` below it, closed onto the hem rim', () => {
    const g = hairMesh().geometry;
    const pos = g.getAttribute('position');
    const below = new Map<string, THREE.Vector3>();
    for (let i = 0; i < pos.count; i += 1) {
      const v = new THREE.Vector3().fromBufferAttribute(pos, i);
      if (v.y < SHELL.hemY - 1e-6) below.set(v.toArray().map((x) => x.toFixed(6)).join(), v);
    }
    // Exactly one point hangs under the hem — the tip's apex — at the near (−x) corner, `drop`
    // under it and ahead of it. The far corner's tip is gone (fig7 polish: a beard notch at K1).
    const tips = [...below.values()];
    expect(tips).toHaveLength(1);
    const cut = bobCut(windowRings()[0]);
    const [tip, corner, head] = [tips[0], cut.shell.at(-1)!, cut.head.at(-1)!];
    expect(tip.x).toBeLessThan(0);
    expect(tip.y).toBeCloseTo(SHELL.hemY - TIP.drop, 6);
    const mid = corner.clone().add(head).multiplyScalar(0.5);
    expect(tip.z - mid.z).toBeCloseTo(TIP.fwd, 6);
    expect(tip.x - mid.x).toBeCloseTo(TIP.in, 6);                     // toward the chin (+x)
    // POSITIVE CONTROL: the bob without it ends at the hem — 20:25's minY — so the count above
    // reads the tip and nothing else: built with `TIP.drop` 0 the apex would sit ON the hem.
    expect(TIP.drop).toBeGreaterThan(0.02);
    // Watertight: the 20:25 block's `openEdges(g, onHead)` (0) covers the tip's edges too.
    expect(openEdges(g).every((e) => e.every((p) => p.y >= SHELL.hemY - 1e-6))).toBe(true);
  });

  /** The thumb's axis (root ring centre → tip ring centre) in the hand bone's frame. */
  const axisOf = (g: THREE.BufferGeometry, rig: ReturnType<typeof createRig>, side: 'L' | 'R') => {
    const inv = new THREE.Matrix4().copy(rig.bones[side === 'L' ? 'handL' : 'handR'].matrixWorld).invert();
    const p = g.getAttribute('position');
    const root = new THREE.Vector3(); const tip = new THREE.Vector3();
    // `caps: false`: 2 bands × 6 quads × 4 vertices (root-ring a, b; next-ring c, d).
    for (let q = 0; q < 6; q += 1) {
      root.add(new THREE.Vector3().fromBufferAttribute(p, q * 4).applyMatrix4(inv));
      tip.add(new THREE.Vector3().fromBufferAttribute(p, 24 + q * 4 + 2).applyMatrix4(inv));
    }
    return tip.sub(root).normalize();
  };
  const down = new THREE.Vector3(0, -1, 0);                       // the paddle's length

  it('swings the Caller\'s resting (left) thumb 40° out of the paddle, in its plane — the split', () => {
    expect(THUMB_SPLIT.L).toEqual({ spreadDeg: 40, opposeDeg: 0 });
    const rig = createRig(CALLER);
    const split = axisOf(thumbGeometry(rig, 'L', { spread: true, caps: false }).geometry, rig, 'L');
    expect(THREE.MathUtils.radToDeg(split.angleTo(down))).toBeCloseTo(40, 4);       // float32
    expect(split.x).toBeGreaterThan(0);                            // away from the fingers
    expect(Math.abs(split.z)).toBeLessThan(1e-6);                  // in the paddle's own plane
    // POSITIVE CONTROL: §2.3's thumb lies along the paddle — the 0° that fused them.
    const fused = axisOf(thumbGeometry(rig, 'L', { caps: false }).geometry, rig, 'L');
    expect(THREE.MathUtils.radToDeg(fused.angleTo(down))).toBeLessThan(1e-3);
  });

  /**
   * fig7 verifier MF1: the left's 40° on the writing hand — its wrist rolled thumb-up — lifted the
   * thumb straight up off the pen. The probe is the verifier's: the thumbR vertex furthest from
   * the handR origin, skinned at the posed T, against `PEN_EXIT` (world height) and against the
   * barrel's line `PEN_EXIT` → `PEN_TIP_LOCAL` in hand space.
   */
  it('opposes the writing (right) thumb toward the barrel: tip ≤ 12 mm over PEN_EXIT and ≤ 57 mm off the pen line', () => {
    expect(THUMB_SPLIT.R).toEqual({ spreadDeg: 10, opposeDeg: 15 });
    const rig = createRig(CALLER);
    const swung = axisOf(thumbGeometry(rig, 'R', { spread: true, caps: false }).geometry, rig, 'R');
    expect(swung.z).toBeGreaterThan(0.2);                          // toward the palm and the barrel
    expect(swung.x).toBeLessThan(0);                               // a little off the paddle (−x)
    const exitL = new THREE.Vector3(...PEN_EXIT);
    const line = new THREE.Vector3(...PEN_TIP_LOCAL).sub(exitL).normalize();
    /** The tip vertex in hand space (the figure's thumbs are rigid to the hand, weight 1.0). */
    const tipOf = (g: THREE.BufferGeometry) => {
      const inv = new THREE.Matrix4().copy(rig.bones.handR.matrixWorld).invert();
      const p = g.getAttribute('position'); let best = new THREE.Vector3();
      for (let i = 0; i < p.count; i += 1) { const v = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(inv); if (v.length() > best.length()) best = v; }
      return best;
    };
    const f = caller();
    const grade = (tip: THREE.Vector3) => {
      const rel = tip.clone().sub(exitL);
      const off = rel.sub(line.clone().multiplyScalar(rel.dot(line))).length() * 1000;
      const over = [9.0, 10.8, 11.8].map((T) => {
        f.setTime(T); f.root.updateMatrixWorld(true);
        const m = f.bones.handR.matrixWorld;
        return (tip.clone().applyMatrix4(m).y - exitL.clone().applyMatrix4(m).y) * 1000;
      });
      return { over, off };
    };
    const built = tipOf(thumbGeometry(rig, 'R', { spread: true }).geometry);
    // Her built right thumb is that one: the mesh's tip vertex, skinned at the posed T, is the same.
    const mesh = f.root.getObjectByName('caller.thumbR') as THREE.SkinnedMesh;
    f.setTime(10.8); f.root.updateMatrixWorld(true); mesh.skeleton.update();
    const inv = new THREE.Matrix4().copy(f.bones.handR.matrixWorld).invert();
    let skinned = new THREE.Vector3(); const v = new THREE.Vector3();
    for (let i = 0; i < mesh.geometry.getAttribute('position').count; i += 1) {
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv);
      if (v.length() > skinned.length()) skinned = v.clone();
    }
    expect(skinned.distanceTo(built) * 1000).toBeLessThan(0.01);
    const g = grade(built);
    for (const [i, T] of [9.0, 10.8, 11.8].entries()) expect(g.over[i], `over PEN_EXIT @${T}`).toBeLessThanOrEqual(12);  // 6.6 / 0.2 / 6.5
    expect(g.off, 'off the pen line').toBeLessThanOrEqual(57);                                                       // 53.3
    // POSITIVE CONTROL: the 40° spread this replaces, on the same probe — the regression, 31.6 /
    // 39.3 mm over and 76.7 mm off — and §2.3's own thumb, 10.8 / 4.2 / 10.9 and 56.9.
    const reg = grade(tipOf(thumbGeometry(rig, 'R', { split: THUMB_SPLIT.L }).geometry));
    expect(Math.min(...reg.over)).toBeGreaterThan(30);
    expect(reg.off).toBeGreaterThan(70);
    const d23 = grade(tipOf(thumbGeometry(rig, 'R').geometry));
    expect(Math.max(...d23.over)).toBeCloseTo(10.9, 0);
    expect(d23.off).toBeCloseTo(56.9, 0);
    f.dispose();
  });

  it('builds those swings into the Caller and keeps §2.3\'s thumbs for the Auditor', () => {
    const c = createFigure(CALLER, mats) as PaperFigure;
    const rig = createRig(CALLER);
    for (const side of ['L', 'R'] as const) {
      const built = (c.root.getObjectByName(`caller.thumb${side}`) as THREE.Mesh).geometry.getAttribute('position');
      const want = thumbGeometry(rig, side, { spread: true }).geometry.getAttribute('position');
      expect(built.count).toBe(want.count);
      let d = 0;
      for (let i = 0; i < want.count; i += 1) d = Math.max(d, Math.abs(built.getX(i) - want.getX(i)) + Math.abs(built.getY(i) - want.getY(i)) + Math.abs(built.getZ(i) - want.getZ(i)));
      expect(d, side).toBeLessThan(1e-5);
    }
    c.dispose();
    const a = createFigure(AUDITOR, mats) as PaperFigure;
    const ar = createRig(AUDITOR);
    for (const side of ['L', 'R'] as const) {
      const built = (a.root.getObjectByName(`auditor.thumb${side}`) as THREE.Mesh).geometry.getAttribute('position');
      const want = thumbGeometry(ar, side).geometry.getAttribute('position');
      let d = 0;
      for (let i = 0; i < want.count; i += 1) d = Math.max(d, Math.abs(built.getX(i) - want.getX(i)) + Math.abs(built.getY(i) - want.getY(i)) + Math.abs(built.getZ(i) - want.getZ(i)));
      expect(d, side).toBeLessThan(1e-5);
    }
    a.dispose();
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

  it('gives the Caller an 8-sided head and neck and keeps the Auditor hex, inside the triangle budgets', () => {
    // ERRATA 23:33 let the lane choose after rendering both. fig5 chose per figure: the octagon
    // for her (the K1 hex / octagon crops), the hex for him (an 8-sided crown stands 1.7 mm
    // outside his crop — `accessories` M4).
    expect([HEAD_SIDES, AUDITOR_HEAD_SIDES]).toEqual([8, 6]);
    expect([headSidesFor(CALLER), headSidesFor(AUDITOR)]).toEqual([8, 6]);
    expect((['head', 'neck', 'chest', 'spine', 'handR'] as const).map((b) => sidesOf(b, CALLER))).toEqual([8, 8, 6, 6, 6]);
    expect((['head', 'neck', 'chest'] as const).map((b) => sidesOf(b, AUDITOR))).toEqual([6, 6, 6]);
    // fig5 polish: the Caller's + 34 are the bob's lock over the band (26) and its tail (8), twice
    // with the hull. fig6 (ERRATA 12-04 18:10) mirrors the lock onto her right: + 34 / + 68 more.
    // fig7 (ERRATA 12-04 22:20): + 128 / + 256 — the bob's window cut on `windowRings`' 12 rings,
    // not the ladder's 6 up to the fringe (6 more bands of curtain and window-side rims, 20
    // triangles each, measured), and its two 4-triangle tips. fig7 polish: − 8 / − 16 — the far
    // tip is gone (4) and the re-cut profile leaves 4 more of the clamped (zero-area) curtain quads
    // that `triOut` drops; still 12 rings (measured).
    for (const [spec, own, withHull] of [[CALLER, 1562, 2960], [AUDITOR, 1492, 2568]] as const) {
      const f = createFigure(spec, mats) as PaperFigure;
      expect([f.triangles, f.trianglesWithHull], spec.id).toEqual([own, withHull]);     // measured
      expect(f.triangles, `${spec.id} own`).toBeLessThanOrEqual(1600);
      expect(f.trianglesWithHull, `${spec.id} with hull`).toBeLessThanOrEqual(3500);
      // POSITIVE CONTROL: the two counts differ — the hull is counted — so the second bound
      // reads something the first does not.
      expect(f.trianglesWithHull).toBeGreaterThan(f.triangles + 500);
      f.dispose();
    }
  });
});

describe('ERRATA 23:34 → 12-04 18:10 — the Caller\'s resting left hand, ruled at (−8.25, 0.784, 8.96)', () => {
  it('rests the wrist at (−8.25, 0.784, 8.96) — 18:10\'s ruling (23:34\'s 9.02 re-placed for 03:35\'s seat): elbow ≤ 0.08 m outboard, palm ≤ 20°, floor 0.788, mug clear', () => {
    expect(HANDL_REST_TARGET.toArray()).toEqual([-8.25, 0.75 + CALLER.rings.handL![1], 8.96]);
    expect(HANDL_REST_TARGET.y).toBeCloseTo(0.784, 12);
    // 23:34's superseded point, kept only as a control.
    expect(HANDL_REST_TARGET_2334.toArray()).toEqual([-8.25, HANDL_REST_TARGET.y, 9.02]);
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
    expect(on.k1).toBeLessThanOrEqual(0.08);                       // K1 (T 9.5): measured 0.0692
    expect(on.out).toBeLessThanOrEqual(0.08);                      // every frame: 0.0697
    expect(on.palm).toBeLessThanOrEqual(20);                       // 6.28° worst
    expect(on.floor).toBeGreaterThanOrEqual(HANDL_ELBOW_FLOOR - 1e-9);
    expect(HANDL_ELBOW_FLOOR).toBeCloseTo(0.788, 12);
    // The mug: clear of the hand by 0.31 m, the wrist 0.355 m from its centre (§2.6 quotes 0.34
    // for 23:34's point, 0.06 m nearer the pad).
    f.setTime(9.5);
    const w = worldOf(f, 'handL');
    expect(Math.hypot(w.x - MUG.x, w.z - MUG.z)).toBeLessThan(0.36);
    expect(Math.hypot(w.x - MUG.x, w.z - MUG.z) - MUG.r).toBeGreaterThan(0.2);
    // POSITIVE CONTROL 1: fig3's point (−8.20, 0.784, 8.90) swings the elbow 0.145 m outboard.
    f.setRestHand(HANDL_REST_TARGET_FIG3, HANDL_ELBOW_FLOOR);
    expect(sweep(f).out).toBeGreaterThan(0.12);
    // POSITIVE CONTROL 2: 0.03 m nearer her (z 8.93, this round's first placement) wings it to
    // 0.0986 — the grade reads the difference between two points 30 mm apart.
    f.setRestHand(new THREE.Vector3(-8.25, HANDL_REST_TARGET.y, 8.93), HANDL_ELBOW_FLOOR);
    expect(sweep(f).out).toBeGreaterThan(0.09);
    // 23:34's own point keeps the elbow in (0.010 m) but is out of the turned arm's reach by
    // 49.3 mm (`ik`, "lays the resting left forearm …"), which is why it moved.
    expect(HANDL_REST_TARGET_2334.z - HANDL_REST_TARGET.z).toBeCloseTo(0.06, 12);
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
    // His hips are 2 × AUDITOR_THIGH_X = 0.1428 m apart at rest (auditor.svg note 8's flush
    // thighs; 0.2022 before fig4's polish); "0.04 m out" is read as 0.04 beyond that: 0.1828.
    expect(2 * AUDITOR_THIGH_X + AUDITOR_STRIDE.out).toBeCloseTo(0.1828, 4);
    for (let T = 0; T <= 51 + 1e-9; T += 0.5) {
      f.setTime(T);
      const s = stride(f);
      expect(s.fwd, `fwd @${T}`).toBeCloseTo(0.22, 4);
      expect(s.out, `out @${T}`).toBeCloseTo(2 * AUDITOR_THIGH_X + AUDITOR_STRIDE.out, 4);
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
    expect(wc.worst * 1000, wc.at).toBeLessThanOrEqual(10);       // measured 4.96 mm (forearmR @9.650)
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

  it('POSITIVE CONTROLS: the old tip schedule and the old mug targets jump; the raw floor swivel no longer needs its rate limit', () => {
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
    expect(worstStep(f, 7.35, 7.45).worst * 1000).toBeGreaterThan(30);     // 45.4 mm, the landing
    expect(worstStep(f, 37.95, 38.05).worst * 1000).toBeGreaterThan(200);  // 230.4 mm, the lift
    expect(worstStep(f, 41.95, 42.05).worst * 1000).toBeGreaterThan(100);  // 186.1 mm, the lower
    f.dispose();
    // 2. The least floor swivel itself, frame to frame on line 2 (the wave). On fig4's flat hand
    //    the wrist stepped past 10 mm where the rate-limited swivel (SWIVEL_RATE_DEG_S) did not.
    //    fig5: on the rolled wrist the floors ask for 17.5° at most (was 139°), and the raw
    //    least swivel steps 4.75 mm — the limit is kept as a margin, no longer as the fix.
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
    expect(raw * 1000).toBeGreaterThan(2);
    expect(raw * 1000).toBeLessThan(10);
    expect(SWIVEL_RATE_DEG_S).toBe(60);
    c.dispose();
  });
});

// ---------------------------------------------------------------------------------------------
// fig4 polish — the round-4 verifier's must-fix and the art pass's MAJORs, each with its control.
// ---------------------------------------------------------------------------------------------

/** A key camera at an artboard size, through camera/keys.ts's own aspect lens (zoom + shift). */
function polishCam(id: KeyId, w = 1440, h = 900): THREE.PerspectiveCamera {
  const k = KEYS[id];
  const c = new THREE.PerspectiveCamera(50, w / h, 0.05, k.far);
  c.filmGauge = FILM_GAUGE;
  if (k.up) c.up.set(...k.up);
  c.position.set(...k.pos);
  c.setFocalLength(k.f);
  c.lookAt(...k.look);
  const lens = aspectLens(id, w, h);
  c.zoom = lens.zoom;
  if (lens.shiftY !== 0) c.setViewOffset(c.aspect, 1, 0, lens.shiftY, c.aspect, 1);
  c.updateProjectionMatrix();
  c.updateMatrixWorld(true);
  return c;
}

interface Sil { W: number; H: number; d: Uint8Array }
/**
 * A CPU silhouette of a posed figure in DEVICE px at dpr 2: its meshes (skinned or rigid), not the
 * inverted hull and not the line passes. `keep` picks meshes by name, `vtx` triangles by vertex.
 * Checked against the dpr-2 renders this polish made (K3 gaps, K5 hip rows): dilated by 2 device px
 * (`grow`) it gives the rendered outlined silhouette to within 0.5 css px.
 */
function silhouette(f: PaperFigure, cam: THREE.Camera, w = 1440, h = 900,
  keep: (name: string) => boolean = () => true, vtx?: (m: THREE.Mesh, i: number) => boolean): Sil {
  const W = w * 2; const H = h * 2; const d = new Uint8Array(W * H);
  f.root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  f.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (o as unknown as { isLineSegments2?: boolean }).isLineSegments2) return;
    const mat = m.material as THREE.ShaderMaterial;
    if (!Array.isArray(mat) && mat?.uniforms?.uWidthPx) return;               // the hull
    if (o.name.endsWith('.body') || !keep(o.name)) return;     // fig5: the parts, not their merge
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return;
    const pos = m.geometry.getAttribute('position');
    const sk = (m as THREE.SkinnedMesh).isSkinnedMesh ? (m as THREE.SkinnedMesh) : null;
    const px = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i += 1) {
      if (sk) sk.getVertexPosition(i, v); else v.fromBufferAttribute(pos, i);
      v.applyMatrix4(m.matrixWorld).project(cam);
      px[i * 2] = (v.x * 0.5 + 0.5) * W; px[i * 2 + 1] = (0.5 - v.y * 0.5) * H;
    }
    const idx = m.geometry.getIndex();
    const n = idx ? idx.count : pos.count;
    for (let t = 0; t < n; t += 3) {
      const [a, b, c] = [t, t + 1, t + 2].map((j) => (idx ? idx.getX(j) : j));
      if (vtx && !(vtx(m, a) && vtx(m, b) && vtx(m, c))) continue;
      const [ax, ay, bx, by, cx, cy] = [px[a * 2], px[a * 2 + 1], px[b * 2], px[b * 2 + 1], px[c * 2], px[c * 2 + 1]];
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 1e-9) continue;
      for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(H - 1, Math.ceil(Math.max(ay, by, cy))); y += 1) {
        for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx))); x += 1) {
          const sx = x + 0.5; const sy = y + 0.5;
          const w0 = ((bx - sx) * (cy - sy) - (by - sy) * (cx - sx)) / area;
          const w1 = ((cx - sx) * (ay - sy) - (cy - sy) * (ax - sx)) / area;
          if (w0 >= 0 && w1 >= 0 && 1 - w0 - w1 >= 0) d[y * W + x] = 1;
        }
      }
    }
  });
  return { W, H, d };
}
/** Grow a silhouette by a disc of `r` device px (the 1.5 px hull plus the line's antialiasing). */
function grow(s: Sil, r = 2): Sil {
  const d = new Uint8Array(s.W * s.H);
  for (let y = 0; y < s.H; y += 1) for (let x = 0; x < s.W; x += 1) {
    if (!s.d[y * s.W + x]) continue;
    for (let dy = -r; dy <= r; dy += 1) for (let dx = -r; dx <= r; dx += 1) {
      const X = x + dx; const Y = y + dy;
      if (dx * dx + dy * dy <= r * r && X >= 0 && Y >= 0 && X < s.W && Y < s.H) d[Y * s.W + X] = 1;
    }
  }
  return { ...s, d };
}
const cssAt = (p: THREE.Vector3, cam: THREE.Camera, w = 1440, h = 900): [number, number] => {
  const n = p.clone().project(cam);
  return [(n.x * 0.5 + 0.5) * w, (0.5 - n.y * 0.5) * h];
};
/** The verifier's walk: background run from the spine column out to the arm, elbow row ± 4 css rows. */
function elbowGap(s: Sil, spineX: number, ex: number, ey: number): number[] {
  const dir = Math.sign(ex - spineX);
  const out: number[] = [];
  for (let dy = -4; dy <= 4; dy += 1) {
    const y = Math.round((ey + dy) * 2);
    let x = Math.round(spineX * 2); let st = 0; let t = -1; let a = -1;
    for (let k = 0; k < 600; k += 1, x += dir) {
      const on = s.d[y * s.W + x] === 1;
      if (st === 0 && !on) { t = x - dir; st = 1; } else if (st === 1 && on) { a = x; break; }
    }
    out.push(a < 0 ? Infinity : (Math.abs(a - t) - 1) / 2);
  }
  return out;
}

/** c2ec406's left hips arm (fig4's builder), kept as the controls' "before". */
const HIPS_L_C2EC406 = { upperArmL: [46.0, -38.5, 29.0], forearmL: [-103.2, 0, 0], handL: [35.4, -38.8, 22.7] } as const;
const withLeftArm = (L: typeof HIPS_L_C2EC406): ReturnType<typeof auditorMoves> => {
  const rel = (b: BoneName, abs: readonly number[]): Euler3 => {
    const r = AUDITOR_REST.bones[b] ?? [0, 0, 0];
    return [abs[0] - r[0], abs[1] - r[1], abs[2] - r[2]];
  };
  return auditorMoves().map((m) => {
    if (m.id === 'auditor.hips.fore') {
      return { ...m, bones: { ...m.bones!, forearmL: { from: [0, 0, 0], to: rel('forearmL', L.forearmL) }, handL: { from: [0, 0, 0], to: rel('handL', L.handL) } } };
    }
    if (m.id === 'auditor.hips.upper') return { ...m, bones: { ...m.bones!, upperArmL: { from: [0, 0, 0], to: rel('upperArmL', L.upperArmL) } } };
    return m;
  });
};

describe('fig4 polish — the round-4 verifier and art pass', () => {
  it('23:30 (e) WITH the outline: K3 from behind, left arm gap ≥ 12 css px at the elbow row and ≥ 9 over ±4 rows, T 24–27', () => {
    const cam = polishCam('K3');
    const gaps = (f: PaperFigure, T: number) => {
      f.setTime(T);
      const s = grow(silhouette(f, cam));
      const e = cssAt(worldOf(f, 'forearmL'), cam);
      return elbowGap(s, cssAt(worldOf(f, 'spine'), cam)[0], e[0], e[1]);
    };
    const f = auditor();
    for (const T of [24, 25.6, 27]) {
      const g = gaps(f, T);
      expect(g[4], `elbow row @${T}`).toBeGreaterThanOrEqual(12);           // proxy 22 / 24 / 23.5; dpr-2 render 23.5 / 24.5 / 23.5
      expect(Math.min(...g), `±4 rows @${T}`).toBeGreaterThanOrEqual(9);    // proxy 10 / 10.5 / 9.5; render 9.5 / 10 / 9.5
    }
    // The left arm's swivel (moves.ts `HIPS_ABS`) kept the wrist on the waist: 23:30 (a)–(d) are
    // still graded by their own tests above. POSITIVE CONTROL: c2ec406's left arm on this stance
    // closes the gap under 12 at T 27 (proxy 11; the verifier's render of c2ec406 10.5).
    const old = createFigure(AUDITOR, mats) as PaperFigure;
    old.schedule(withLeftArm(HIPS_L_C2EC406));
    expect(gaps(old, 27)[4]).toBeLessThan(12);
    expect(Math.min(...gaps(old, 24))).toBeLessThan(9);                      // proxy 6
    old.dispose();
    f.dispose();
  });

  it('K5: the left mitten shows its broad face — ≥ 1.8 × c2ec406\'s projected area, ≥ 6 css px across', () => {
    const area = (f: PaperFigure, id: KeyId, w: number, h: number) => {
      f.setTime(35.6);
      const hb = f.rig.boneIndex.handL;
      const onHand = (m: THREE.Mesh, i: number) => {
        const si = m.geometry.getAttribute('skinIndex'); const sw = m.geometry.getAttribute('skinWeight');
        if (!si) return true;
        let best = -1; let bw = -1;
        for (let k = 0; k < 4; k += 1) if (sw.getComponent(i, k) > bw) { bw = sw.getComponent(i, k); best = si.getComponent(i, k); }
        return best === hb;
      };
      const s = silhouette(f, polishCam(id, w, h), w, h, (n) => n === 'auditor.armL' || n === 'auditor.thumbL', onHand);
      const pts: Array<[number, number]> = [];
      for (let y = 0; y < s.H; y += 1) for (let x = 0; x < s.W; x += 1) if (s.d[y * s.W + x]) pts.push([x, y]);
      const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length; const my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
      let xx = 0; let yy = 0; let xy = 0;
      for (const [x, y] of pts) { xx += (x - mx) ** 2; yy += (y - my) ** 2; xy += (x - mx) * (y - my); }
      const th = 0.5 * Math.atan2(2 * xy, xx - yy);
      const across = pts.map(([x, y]) => -(x - mx) * Math.sin(th) + (y - my) * Math.cos(th));
      return { css2: pts.length / 4, minor: (Math.max(...across) - Math.min(...across) + 1) / 2 };
    };
    const f = auditor();
    const old = createFigure(AUDITOR, mats) as PaperFigure;
    old.schedule(withLeftArm(HIPS_L_C2EC406));
    const now = area(f, 'K5', 1440, 900); const was = area(old, 'K5', 1440, 900);
    expect(now.css2 / was.css2).toBeGreaterThanOrEqual(1.8);                // 328 / 176 = 1.86
    expect(now.minor).toBeGreaterThanOrEqual(6);                            // 13.0 (c2ec406 8.3)
    const nowM = area(f, 'M5', 390, 844); const wasM = area(old, 'M5', 390, 844);
    expect(nowM.css2 / wasM.css2).toBeGreaterThanOrEqual(1.8);              // 214 / 110 = 1.95
    // The swivel turned the BACK of the hand to K5 (a back-of-hand rest), palm onto the hip.
    f.setTime(35.6); f.root.updateMatrixWorld(true);
    const palm = new THREE.Vector3(0, 0, 1).transformDirection(f.rig.bones.handL.matrixWorld);
    const toCam = polishCam('K5').position.clone().sub(worldOf(f, 'handL')).normalize();
    expect(palm.dot(toCam)).toBeLessThan(-0.8);                             // −0.94
    old.dispose();
    f.dispose();
  });

  it('M2: the cuff score ring takes the skinned cuff\'s influences and rides it at K1 T 9.5', () => {
    // Bind-space rings from a fresh rig; skinning matrices from the posed figure.
    const bind = createRig(CALLER);
    const c = caller();
    c.setTime(9.5);
    c.root.updateMatrixWorld(true);
    const sk = c.rig.skeleton;
    const M = sk.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, sk.boneInverses[i]));
    const skin = (p: THREE.Vector3, ws: Array<[number, number]>) => ws
      .reduce((acc, [b, w]) => acc.addScaledVector(p.clone().applyMatrix4(M[b]), w), new THREE.Vector3());
    for (const [chain, bone] of [['armL', 'forearmL'], ['armR', 'forearmR']] as const) {
      const rings = planRings(bind, CALLER, chain).filter((r) => r.bone === bone);
      const ra = rings.find((r) => r.t === 0.5)!; const rb = rings.find((r) => r.t === 0.94)!;
      const s = (0.92 - 0.5) / (0.94 - 0.5);
      const blend = tubeBlendAt(c.rig, CALLER, bone, 0.92);
      const own = c.rig.boneIndex[bone];
      let worst = 0; let rigid = 0;
      for (let k = 0; k < 6; k += 1) {
        const ang = (k / 6) * Math.PI * 2;
        const at = (r: typeof ra) => r.center.clone().addScaledVector(r.a1, Math.cos(ang) * r.r).addScaledVector(r.a2, Math.sin(ang) * r.r * r.zScale);
        const pa = at(ra); const pb = at(rb);
        // The mesh's surface there: its two rings, skinned, then the quad's straight line between them.
        const wa: Array<[number, number]> = [[ra.b1, ra.w1], [ra.b2, ra.w2]];
        const wb: Array<[number, number]> = [[rb.b1, rb.w1], [rb.b2, rb.w2]];
        const surf = skin(pa, wa).multiplyScalar(1 - s).add(skin(pb, wb).multiplyScalar(s));
        const p = pa.clone().lerp(pb, s);
        worst = Math.max(worst, skin(p, [[own, 1 - blend.w2], [blend.b2, blend.w2]]).distanceTo(surf));
        rigid = Math.max(rigid, skin(p, [[own, 1]]).distanceTo(surf));
      }
      expect(worst, `${bone} cuff ring off its cuff (m)`).toBeLessThan(0.003);
      // POSITIVE CONTROL: the ring as c2ec406 built it, 1.0 to the forearm, stands off the cuff —
      // 15.7 mm since fig6's `PRONATE_K` moved half the wrist's 139° twist into the forearm (it
      // was > 20 mm with all of it at the wrist), still 5 × this test's bound.
      if (bone === 'forearmL') expect(rigid).toBeGreaterThan(0.015);
    }
    c.dispose();
  });

  it('M4: the Auditor\'s crown fan sits inside his crop, its apex ≥ 3 mm under it', () => {
    const cropTop = (z: number): number => {
      let best = -Infinity;
      for (let i = 0; i < CROP_PROFILE.length; i += 1) {
        const [z0, y0] = CROP_PROFILE[i]; const [z1, y1] = CROP_PROFILE[(i + 1) % CROP_PROFILE.length];
        if ((z0 - z) * (z1 - z) > 0 || z0 === z1) continue;
        best = Math.max(best, y0 + ((z - z0) / (z1 - z0)) * (y1 - y0));
      }
      return best;
    };
    const clearance = (f: PaperFigure) => {
      f.setTime(35.6); f.root.updateMatrixWorld(true);
      const hc = f.root.getObjectByName('auditor.headCentre')!;
      const inv = new THREE.Matrix4().copy(hc.matrixWorld).invert();
      const torso = f.root.getObjectByName('auditor.torso') as THREE.SkinnedMesh;
      const si = torso.geometry.getAttribute('skinIndex'); const sw = torso.geometry.getAttribute('skinWeight');
      const v = new THREE.Vector3();
      let all = Infinity; let apex = Infinity;
      for (let i = 0; i < torso.geometry.getAttribute('position').count; i += 1) {
        let w = 0;
        for (let k = 0; k < 4; k += 1) if (si.getComponent(i, k) === f.rig.boneIndex.head) w += sw.getComponent(i, k);
        if (w < 0.5) continue;
        torso.getVertexPosition(i, v); v.applyMatrix4(torso.matrixWorld).applyMatrix4(inv);
        if (v.y < VISOR.topY - 0.02) continue;
        const c = Math.min(cropTop(v.z) - v.y, CROP_THICK / 2 - Math.abs(v.x));
        all = Math.min(all, c);
        if (Math.hypot(v.x, v.z) < 1e-6) apex = c;
      }
      return { all, apex };
    };
    expect(AUDITOR_CROWN_APEX).toBe(0.06);
    const f = auditor();
    const now = clearance(f);
    expect(now.apex).toBeGreaterThanOrEqual(0.003);                         // 5.1 mm
    expect(now.all).toBeGreaterThan(0);                                     // the crown ring's rim: 0.68 mm
    // POSITIVE CONTROL: the shared CAP_APEX.end crown (c2ec406) stands 4.96 mm OUT through the crop.
    const torso = f.root.getObjectByName('auditor.torso') as THREE.SkinnedMesh;
    torso.geometry = chainGeometry(createRig(AUDITOR), AUDITOR, 'torso', { apex: CAP_APEX }).geometry;
    expect(clearance(f).apex).toBeLessThan(-0.004);
    // The Caller's crown (and her shell, which copies it) keeps CAP_APEX.end.
    expect(shellApex().y).toBeCloseTo(shellRings().at(-1)!.y + CAP_APEX.end * shellRings().at(-1)!.rx, 9);
    f.dispose();
  });

  it('M5: his thighs hang flush with §2.0\'s hip width, so the K5 hip outline steps ≤ 1 css px (rows 508–548)', () => {
    // auditor.svg note 8: axis = hip width / 2 − thigh r@0 = 0.0714; thighs span 0.2992 (§2.0's 1.19 HH).
    expect(AUDITOR_HIP_WIDTH).toBeCloseTo(1.19 * HH.auditor, 12);
    expect(AUDITOR_THIGH_X).toBeCloseTo(0.0714, 4);
    const f = auditor();
    expect(f.rig.bones.thighL.position.x).toBeCloseTo(AUDITOR_THIGH_X, 12);
    expect(f.rig.bones.thighR.position.x).toBeCloseTo(-AUDITOR_THIGH_X, 12);
    expect(2 * (AUDITOR_THIGH_X + AUDITOR.rings.thighL![0])).toBeCloseTo(0.2992, 4);
    // The Caller's §2.2 axis is untouched (flush to 0.4 mm already).
    expect(createRig(CALLER).bones.thighL.position.x).toBe(0.085);
    const cam = polishCam('K5');
    const steps = (g: PaperFigure) => {
      g.setTime(35.6);
      const s = grow(silhouette(g, cam, 1440, 900, (n) => n === 'auditor.torso' || n.startsWith('auditor.leg')));
      let prev: [number, number] | null = null; let worst = 0;
      for (let yc = 508; yc <= 548; yc += 2) { // the hips (pelvis css y 527, thighs 532–536) at cam4's K5
        const y = yc * 2; let a = -1; let b = -1;
        for (let x = 1200; x < 1640; x += 1) if (s.d[y * s.W + x]) { if (a < 0) a = x; b = x; }
        if (prev) worst = Math.max(worst, Math.abs(a - prev[0]) / 2, Math.abs(b - prev[1]) / 2);
        prev = [a, b];
      }
      return worst;
    };
    expect(steps(f)).toBeLessThanOrEqual(1);                                // proxy 1.0; dpr-2 render 1.0 (c2ec406 4.0)
    // POSITIVE CONTROL: c2ec406's ±0.1012 axis on c2ec406's stance shows a ledge. The legs are
    // built flush and their bones pushed out after the bind, so the 50/50 joint rings move only
    // half way: a smaller ledge than c2ec406's own (its dpr-2 render steps 4.0), and still caught.
    const old = createFigure(AUDITOR, mats) as PaperFigure;
    old.schedule(auditorMoves());
    old.rig.bones.thighL.position.x = 0.085 * 1.19; old.rig.bones.thighR.position.x = -0.085 * 1.19;
    old.setRest({
      ...AUDITOR_REST, rootPos: [AUDITOR_REST.rootPos[0], 0.03601, AUDITOR_REST.rootPos[2]],
      bones: {
        ...AUDITOR_REST.bones, pelvis: [0, -4, -5.724], spine: [-0.400, 3.980, 5.738],
        thighR: [1.312, 0, 5.632], footR: [-1.313, 4.129, 0.095], thighL: [-14.626, 0, 8.785], footL: [6.655, 1.785, -2.779],
      },
    });
    expect(steps(old)).toBeGreaterThan(1);                                  // 1.5
    old.dispose();
    f.dispose();
  });
});

// ---------------------------------------------------------------------------------------------
// fig5 — ERRATA 12-04 03:35 … 04:37: the merged body, the grip, the mug hand, the band, the legs.
// ---------------------------------------------------------------------------------------------

describe('ERRATA 12-04 04:37 — one body, one hull, per-vertex ink', () => {
  it('patches the InkPaper program onto vertex attributes, and refuses a program it cannot anchor', () => {
    const src = vertexInkShaders();
    expect(src).not.toBeNull();
    for (const u of ['uniform vec3  uLit;', 'uniform vec3  uShade;', 'uniform float uHasShade;', 'uniform float uBite;', 'uniform float uGrainK;']) {
      expect(INKPAPER_FRAG.split(u), u).toHaveLength(2);        // each anchor exists exactly once …
      expect(src!.frag.includes(u), u).toBe(false);             // … and is gone from the patch
    }
    for (const a of ['attribute vec3 aLit;', 'attribute vec3 aShade;', 'attribute vec3 aInk;']) {
      expect(src!.vert.split(a), a).toHaveLength(2);
    }
    expect(src!.frag).toContain('#define uBite vInkK.x');
    expect(VERTEX_INK_UNIFORMS).toEqual(['uLit', 'uShade', 'uHasShade', 'uBite', 'uGrainK']);
    // POSITIVE CONTROLS: a fragment with one anchor renamed, one with an anchor twice, and a
    // vertex shader without its hook each return null — the figure then draws its parts.
    expect(vertexInkShaders(INKPAPER_VERT, INKPAPER_FRAG.replace('uniform float uBite;', 'uniform float uBite2;'))).toBeNull();
    expect(vertexInkShaders(INKPAPER_VERT, `${INKPAPER_FRAG}\nuniform vec3  uLit;`)).toBeNull();
    expect(vertexInkShaders(INKPAPER_VERT.replace('#include <beginnormal_vertex>', ''), INKPAPER_FRAG)).toBeNull();
    expect(vertexInkShaders()).toBe(src);                        // and none of that poisoned the cache
  });

  it('draws each figure with four objects — body, hull, edges, score — and parks the parts on layer 31', () => {
    const cam = new THREE.PerspectiveCamera();
    for (const f of [caller(), auditor()]) {
      const drawn: string[] = []; const parked: string[] = [];
      f.root.traverse((o) => {
        const x = o as unknown as { isMesh?: boolean; isLineSegments2?: boolean };
        if (!x.isMesh && !x.isLineSegments2) return;
        (o.layers.test(cam.layers) ? drawn : parked).push(o.name);
      });
      const id = f.spec.id;
      expect(drawn.sort()).toEqual([`${id}.body`, `${id}.body.silhouette`, `${id}.edges`, `${id}.score`]);
      expect(parked).toHaveLength(13);
      expect(parked.sort()).toEqual(f.parts.map((p) => p.name).sort());
      for (const n of parked) expect(f.root.getObjectByName(n)!.layers.mask >>> 0, n).toBe((1 << PARTS_LAYER) >>> 0);
      expect(f.body!.name).toBe(`${id}.body`);
      expect((f.body!.material as THREE.ShaderMaterial).name).toBe('InkPaperVertexInk');
      f.dispose();
    }
  });

  it('bakes every part\'s own ink into the body\'s vertices: lit, shade, bite, hasShade, grain', () => {
    for (const f of [caller(), auditor()]) {
      const g = f.body!.geometry;
      const lit = g.getAttribute('aLit'); const shade = g.getAttribute('aShade'); const ink = g.getAttribute('aInk');
      const seen = new Set<string>();
      for (const p of f.parts) {
        const mesh = f.root.getObjectByName(p.name) as THREE.Mesh;
        const ms = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.ShaderMaterial[];
        const want = ms.map((m) => {
          const L = m.uniforms.uLit.value as THREE.Color; const S = m.uniforms.uShade.value as THREE.Color;
          return [L.r, L.g, L.b, S.r, S.g, S.b, m.uniforms.uBite.value, m.uniforms.uHasShade.value, m.uniforms.uGrainK.value]
            .map((v) => Math.fround(v as number).toFixed(6)).join(',');
        });
        for (let i = p.start; i < p.start + p.count; i += 1) {
          const got = [lit.getX(i), lit.getY(i), lit.getZ(i), shade.getX(i), shade.getY(i), shade.getZ(i), ink.getX(i), ink.getY(i), ink.getZ(i)]
            .map((v) => v.toFixed(6)).join(',');
          if (!want.includes(got)) throw new Error(`${p.name} vertex ${i}: ${got} is none of its materials`);
          seen.add(got);
        }
      }
      // POSITIVE CONTROL: the body is not one flat ink — the parts disagree, and the attribute
      // carries the disagreement (the Caller's 6 distinct inks, the Auditor's 7).
      expect(seen.size, f.spec.id).toBeGreaterThanOrEqual(5);
      f.dispose();
    }
  });

  it('skins the body exactly where the parts are, at a pose far from the bind', () => {
    const f = caller();
    f.setTime(40);                                                // turned, mug at her mouth
    f.root.updateMatrixWorld(true);
    f.body!.skeleton.update();
    const v = new THREE.Vector3(); const w = new THREE.Vector3();
    let worst = 0; let n = 0;
    for (const p of f.parts) {
      const mesh = f.root.getObjectByName(p.name) as THREE.Mesh;
      const sk = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? mesh as THREE.SkinnedMesh : null;
      if (sk) sk.skeleton.update();
      const P = mesh.geometry.getAttribute('position'); const idx = mesh.geometry.getIndex();
      const total = idx ? idx.count : P.count;
      // Same triangle soup, same order — except a mirrored rigid part, whose winding is turned.
      const flip = !sk && mesh.matrixWorld.determinant() < 0;
      for (let t = 0; t < total; t += 3) {
        const tri = flip ? [t + 2, t + 1, t] : [t, t + 1, t + 2];
        tri.forEach((j, c) => {
          const i = idx ? idx.getX(j) : j;
          if (sk) sk.getVertexPosition(i, v); else v.fromBufferAttribute(P, i);
          v.applyMatrix4(mesh.matrixWorld);
          f.body!.getVertexPosition(p.start + t + c, w).applyMatrix4(f.body!.matrixWorld);
          worst = Math.max(worst, v.distanceTo(w)); n += 1;
        });
      }
    }
    expect(n).toBe(f.triangles * 3);
    expect(worst).toBeLessThan(1e-5);                             // float32 round-off only
    // POSITIVE CONTROL: the bind pose is NOT this pose — the same vertices before `setTime` sat
    // elsewhere, so the agreement above is the skinning, not two copies of one static buffer.
    const arm = f.parts.find((p) => p.name === 'caller.armL')!;
    const snap = () => {
      f.root.updateMatrixWorld(true);
      f.body!.skeleton.update();
      const out: THREE.Vector3[] = [];
      for (let i = arm.start; i < arm.start + arm.count; i += 1) {
        out.push(f.body!.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(f.body!.matrixWorld));
      }
      return out;
    };
    const posed = snap();
    f.setTime(0);
    const rested = snap();
    expect(Math.max(...posed.map((q, i) => q.distanceTo(rested[i])))).toBeGreaterThan(0.1);
    f.dispose();
  });
});

describe('ERRATA 12-04 03:36 — the pen in a curled mitten', () => {
  it('rolls the writing wrist onto its edge: Y by 81°, then §2.6\'s X −20°', () => {
    expect([WRIST_ROLL_DEG, WRIST_X_DEG]).toEqual([81, -20]);
    expect(PEN_TIP_LOCAL).toEqual([0, -0.11, 0.10]);
    expect(SOCKET['handR.pen']).toEqual({ bone: 'handR', at: [0, -0.11, 0.10] });
    const want = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(81))
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(-20)));
    expect(wristQuat().angleTo(want)).toBeLessThan(1e-6);
    // POSITIVE CONTROL: the order matters — X first, then the roll, is a different wrist.
    const swapped = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(-20))
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(81)));
    expect(wristQuat().angleTo(swapped)).toBeGreaterThan(0.1);
    // At the write the palm faces across the pad, not down into it: its normal is within 35° of
    // level (measured 27.8° / 32.0° / 30.8° below at T 9.0 / 9.5 / 11.8) and the tip is on the
    // line. fig5 polish: the bound was 30° while the roll was 88° (24.8° / 28.8° / 27.3°); the
    // elbow floor's roll of 81° costs 3° of it — see `WRIST_ROLL_DEG`.
    const f = caller();
    for (const T of [9.0, 9.5, 11.8]) {
      f.setTime(T);
      f.root.updateMatrixWorld(true);
      const palm = new THREE.Vector3(0, 0, 1).transformDirection(f.rig.bones.handR.matrixWorld);
      expect(Math.abs(palm.y), `palm @${T}`).toBeLessThan(Math.sin(THREE.MathUtils.degToRad(35)));
      expect(Math.abs(palm.y), `palm @${T}`).toBeGreaterThan(Math.sin(THREE.MathUtils.degToRad(25)));
      expect(f.ikResidual, `residual @${T}`).toBeLessThan(1e-9);
    }
    // POSITIVE CONTROL: the resting LEFT hand, which is laid palm-down, reads the other way.
    const down = new THREE.Vector3(0, 0, 1).transformDirection(f.rig.bones.handL.matrixWorld);
    expect(Math.abs(down.y)).toBeGreaterThan(0.9);
    f.dispose();
  });

  it('curls only the Caller\'s writing mitten, 35° at its knuckle ring', () => {
    expect(MITTEN_CURL).toEqual({ bone: 'handR', t: 0.5, deg: 35 });
    expect([curlsMitten(CALLER, 'handR'), curlsMitten(CALLER, 'handL'), curlsMitten(AUDITOR, 'handR')]).toEqual([true, false, false]);
    const bend = (spec: typeof CALLER, chain: 'armL' | 'armR', bone: 'handL' | 'handR') => {
      const r = planRings(createRig(spec), spec, chain).filter((x) => x.bone === bone);
      const at = (t: number) => r.find((x) => x.t === t)!.center;
      return THREE.MathUtils.radToDeg(at(0.5).clone().sub(at(0)).angleTo(at(1).clone().sub(at(0.5))));
    };
    expect(bend(CALLER, 'armR', 'handR')).toBeCloseTo(35, 6);
    // POSITIVE CONTROLS: her other mitten and his writing-side mitten run straight.
    expect(bend(CALLER, 'armL', 'handL')).toBeCloseTo(0, 6);
    expect(bend(AUDITOR, 'armR', 'handR')).toBeCloseTo(0, 6);
  });

  it('brings the barrel out of the mitten\'s distal third, its back end clear of the cuff', () => {
    const f = caller();
    let tipMost = 0;
    for (const p of f.handPointsR) tipMost = Math.min(tipMost, p.y);     // the hand runs along −Y
    expect(tipMost).toBeCloseTo(-0.161, 3);
    // `PEN_EXIT` is where the barrel crosses the mitten's skin, between thumb and index edge.
    expect(PEN_EXIT[1] / tipMost).toBeGreaterThan(2 / 3);               // measured 0.892 of its length (0.764 before polish 2)
    const tip = new THREE.Vector3(...PEN_TIP_LOCAL);
    expect(tip.clone().sub(new THREE.Vector3(...PEN_EXIT)).normalize().distanceTo(PEN_AXIS)).toBeLessThan(1e-12);
    // 89 mm of the 140 are below the exit (in the grip and down to the paper), 51 mm above it;
    // the back end is 163 mm down the hand from the wrist (130 before polish 2) — nowhere near the cuff band at y 0.
    const back = tip.clone().sub(PEN_AXIS.clone().multiplyScalar(PEN.len));
    expect(tip.distanceTo(new THREE.Vector3(...PEN_EXIT))).toBeCloseTo(0.0892, 4);
    expect(back.y).toBeLessThan(-0.12);
    // POSITIVE CONTROL: fig4's barrel ended in the heel of the fist, hand-local y +0.059 — on
    // the forearm side of the wrist, inside the cuff band.
    const fig4Back = new THREE.Vector3(0.014, 0.059, 0.015);
    expect(fig4Back.y).toBeGreaterThan(0);
    f.dispose();
  });

  /**
   * fig5 polish 2: "about 45° to the pad" held over the WRITE, not one frame. Every pen-down sample
   * of T 7.4–12.02 (tip within 0.5 mm of the pad, 0.02 s apart): measured 137 samples, mean 45.36°,
   * min 44.6°, max 46.3°; 43.5° / 45.5° / 45.9° at T 9.0 / 9.5 / 11.8 (T 9.0 is between strokes,
   * nib up). The exit before polish 2 gave a mean of 49.91° (min 48.5°, max 51.2°) on the same
   * wrist. The pen test above (barrel px ≥ 18 at K1) is the guard that the turn did not shorten
   * the stub: 18.7 / 19.5 / 19.3 css px, against 18.1 / 18.7 / 18.6 before.
   */
  it('holds the barrel about 45° to the pad over the pen-down samples of the write', () => {
    const f = caller();
    f.setDrift(false);
    const sock = f.sockets['handR.pen'];
    const elevOf = (axis: THREE.Vector3) => THREE.MathUtils.radToDeg(Math.asin(axis.clone().negate().transformDirection(sock.matrixWorld).y));
    const tipLocal = new THREE.Vector3(...PEN_TIP_LOCAL);
    // POSITIVE CONTROL: the exit before polish 2, on the same 81° wrist.
    const OLD_AXIS = tipLocal.clone().sub(new THREE.Vector3(-0.030, -0.123, 0.017)).normalize();
    const now: number[] = []; const old: number[] = [];
    for (let k = 0; k <= 231; k += 1) {
      const T = 7.4 + k * 0.02;
      f.setTime(T);
      f.root.updateMatrixWorld(true);
      if (f.penTip().y - PAD_TOP_Y >= 0.0005) continue;
      now.push(elevOf(PEN_AXIS)); old.push(elevOf(OLD_AXIS));
    }
    const mean = (a: number[]) => a.reduce((p, q) => p + q, 0) / a.length;
    expect(now.length).toBeGreaterThan(120);                                  // measured 137
    expect(Math.abs(mean(now) - 45)).toBeLessThan(1);                         // measured 45.36
    expect(Math.min(...now)).toBeGreaterThan(43);                             // measured 44.6
    expect(Math.max(...now)).toBeLessThan(48);                                // measured 46.3
    expect(mean(old) - 45).toBeGreaterThan(3);                                // measured 49.91
    for (const [T, want] of [[9.0, 43.5], [9.5, 45.5], [11.8, 45.9]] as const) {
      f.setTime(T);
      f.root.updateMatrixWorld(true);
      expect(elevOf(PEN_AXIS), `@${T}`).toBeCloseTo(want, 0);
    }
    f.dispose();
  });
});

describe('ERRATA 12-04 03:39 — the mug hand', () => {
  const sipT = 38 + travelTime(22);
  const socketAt = (f: PaperFigure) => new THREE.Vector3().setFromMatrixPosition(f.sockets['handL.mug'].matrixWorld);

  it('holds the handL.mug socket on the sip point, upright, ≤ 0.50 m from the shoulder', () => {
    expect(SOCKET['handL.mug']).toEqual({ bone: 'handL', at: [0, -0.09, 0.022] });
    expect(MUG_LIFT_AT[1] - MUG_DOWN_AT[1]).toBeCloseTo(0.22, 12);
    expect(MUG_GRIP_YAW_DEG).toBe(27);
    const f = caller();
    const sip = new THREE.Vector3(...MUG_LIFT_AT); const down = new THREE.Vector3(...MUG_DOWN_AT);
    // fig6, ERRATA 12-04 18:10 ("the carried mug sits on socket handL.mug at the sip (T 41.2)"):
    // at 41.2 the socket is on `MUG_LIFT_AT`, (−7.996, 1.022, 8.925), 0.4913 m from her left
    // shoulder, hand +X straight up; `kit/desk.ts` hangs the mug's grip point on it at hold 1, which
    // puts the mug's base at (−7.947, 0.970, 8.970) (fig6 mug probe, desk.ts's own placement law).
    expect(sipT).toBeLessThan(41.2);
    for (const T of [sipT, 41.2, 41.9]) {
      f.setTime(T);
      f.root.updateMatrixWorld(true);
      expect(socketAt(f).distanceTo(sip), `socket @${T}`).toBeLessThan(1e-9);
      expect(socketAt(f).distanceTo(worldOf(f, 'upperArmL')), `reach @${T}`).toBeLessThanOrEqual(0.50);   // 0.4913
      // The mug stands on the hand's +X: upright all the way through the sip.
      const up = new THREE.Vector3(1, 0, 0).transformDirection(f.rig.bones.handL.matrixWorld);
      expect(up.y, `upright @${T}`).toBeGreaterThan(1 - 1e-9);
    }
    for (const T of [45.2, 46]) {
      f.setTime(T);
      f.root.updateMatrixWorld(true);
      expect(socketAt(f).distanceTo(down), `socket @${T}`).toBeLessThan(1e-9);
      expect(new THREE.Vector3(1, 0, 0).transformDirection(f.rig.bones.handL.matrixWorld).y).toBeGreaterThan(1 - 1e-9);
    }
    // POSITIVE CONTROL 1: the solve the lift used before (the pen-tip solve, a writing wrist)
    // leaves the socket 80.5 mm off the sip point and the mug 52° off upright.
    f.setTime(41.9);
    solveArmToTip(f.rig, 'L', sip);
    f.root.updateMatrixWorld(true);
    expect(socketAt(f).distanceTo(sip)).toBeGreaterThan(0.05);
    expect(new THREE.Vector3(1, 0, 0).transformDirection(f.rig.bones.handL.matrixWorld).y).toBeLessThan(0.8);
    // POSITIVE CONTROL 2: the grip solve reports a target it cannot reach — kitA's desk mug,
    // 0.738 m from the turned shoulder, is 130 mm short. (Reported: the hand cannot pick THAT up.)
    const local = SOCKET['handL.mug'].at;
    const far = solveArmToGrip(f.rig, 'L', new THREE.Vector3(-7.95, 0.80, 9.15), [local[0], local[1], local[2]], mugGripQuat());
    expect(far.residual).toBeGreaterThan(0.1);
    const near = solveArmToGrip(f.rig, 'L', sip, [local[0], local[1], local[2]], mugGripQuat());
    expect(near.residual).toBeLessThan(1e-9);
    f.dispose();
  });

  it('puts the mitten\'s palm within 10 mm of the handle point at the sip', () => {
    const f = caller();
    f.setTime(41.9);
    f.root.updateMatrixWorld(true);
    const arm = f.root.getObjectByName('caller.armL') as THREE.SkinnedMesh;
    arm.skeleton.update();
    const g = arm.geometry; const idx = g.getIndex()!;
    const si = g.getAttribute('skinIndex'); const sw = g.getAttribute('skinWeight');
    const bi = f.rig.boneIndex.handL;
    const onHand = (i: number) => {
      let x = 0;
      for (let k = 0; k < 4; k += 1) if (si.getComponent(i, k) === bi) x += sw.getComponent(i, k);
      return x >= 0.5;
    };
    const V = (i: number) => arm.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(arm.matrixWorld);
    const surface = (at: THREE.Vector3) => {
      const tri = new THREE.Triangle(); const c = new THREE.Vector3(); let best = Infinity;
      for (let t = 0; t < idx.count; t += 3) {
        const [a, b, d] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
        if (!onHand(a) && !onHand(b) && !onHand(d)) continue;
        tri.set(V(a), V(b), V(d));
        best = Math.min(best, tri.closestPointToPoint(at, c).distanceTo(at));
      }
      return best;
    };
    expect(surface(socketAt(f)) * 1000).toBeLessThanOrEqual(10);              // measured 8.93 mm
    expect(surface(socketAt(f)) * 1000).toBeGreaterThan(5);                   // and not inside it
    // POSITIVE CONTROL: the socket where it was (hand-local z +0.030) stood 16.9 mm off the palm.
    const was = new THREE.Vector3(0, -0.09, 0.03).applyMatrix4(f.rig.bones.handL.matrixWorld);
    expect(surface(was) * 1000).toBeGreaterThan(15);
    f.dispose();
  });
});

describe('ERRATA 12-04 03:40 (5) — the Auditor\'s legs read as two', () => {
  it('scores the inseam, front and back, from 12 % down the thigh to the hem at 94 % of the shin', () => {
    expect(SCORE.inseam).toBe(8);
    expect([INSEAM_FROM, INSEAM_TO]).toEqual([0.12, 0.94]);
    const a = auditor();
    const c = caller();
    // 2 strokes × (thigh + shin) × 8 segments, his only: she is seated behind a desk and keeps her
    // own count (fig7: 186, the profiled window sides).
    expect(a.scoreSegments - 206).toBe(4 * SCORE.inseam);
    expect(c.scoreSegments).toBe(186);
    a.dispose(); c.dispose();
  });

  it('lays each stroke where its key can see it: the forward thigh\'s front at K5, the rear thigh\'s back at K3', () => {
    const a = auditor();
    const n = a.scoreSegments;
    /** The figure's solid parts as static world-space meshes, at the current pose. */
    const solids = (): THREE.Mesh[] => {
      const out: THREE.Mesh[] = [];
      a.root.updateMatrixWorld(true);
      for (const p of a.parts) {
        const m = a.root.getObjectByName(p.name) as THREE.Mesh;
        const sk = m as THREE.SkinnedMesh;
        if (sk.isSkinnedMesh) sk.skeleton.update();
        const pos = m.geometry.getAttribute('position');
        const arr = new Float32Array(pos.count * 3);
        const v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i += 1) {
          if (sk.isSkinnedMesh) sk.getVertexPosition(i, v); else v.fromBufferAttribute(pos, i);
          v.applyMatrix4(m.matrixWorld).toArray(arr, i * 3);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
        if (m.geometry.index) g.setIndex(m.geometry.index);
        out.push(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
      }
      return out;
    };
    const rc = new THREE.Raycaster();
    /** How many of `mids` a key camera sees: nothing of the figure within 4 mm in front of them. */
    const seen = (key: KeyId, mids: THREE.Vector3[]) => {
      const cam = polishCam(key);
      const occ = solids();
      let k = 0;
      for (const p of mids) {
        const d = p.clone().sub(cam.position);
        rc.set(cam.position, d.clone().normalize());
        rc.far = d.length() - 0.004;
        if (rc.intersectObjects(occ, false).length === 0) k += 1;
      }
      for (const o of occ) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
      return k;
    };
    /** Segment midpoints `from … to` of the score line, as it is skinned NOW. */
    const drawn = (from: number, to: number) => {
      const g = (a.root.getObjectByName('auditor.score') as THREE.Mesh).geometry;
      const s = g.getAttribute('instanceStart'); const e = g.getAttribute('instanceEnd');
      const out: THREE.Vector3[] = [];
      for (let i = from; i < to; i += 1) {
        out.push(new THREE.Vector3(s.getX(i) + e.getX(i), s.getY(i) + e.getY(i), s.getZ(i) + e.getZ(i)).multiplyScalar(0.5));
      }
      return out;
    };
    /** The same stations ON THE THIGH'S AXIS — inside the tube, so no camera can see them. */
    const buried = (bone: 'thighL' | 'thighR') => {
      const out: THREE.Vector3[] = [];
      for (let i = 0; i < SCORE.inseam; i += 1) {
        const t = INSEAM_FROM + (1 - INSEAM_FROM) * ((i + 0.5) / SCORE.inseam);
        out.push(new THREE.Vector3(0, -a.rig.segment[bone].len * t, 0).applyMatrix4(a.rig.bones[bone].matrixWorld));
      }
      return out;
    };
    a.setTime(35.6);
    a.root.updateMatrixWorld(true);
    // The four strokes are the score's last 4 × 8 segments: thigh front, thigh back, shin front,
    // shin back.
    const S = SCORE.inseam;
    const front = drawn(n - 4 * S, n - 3 * S);
    // The front stroke rides the LEFT thigh (the forward one), on its inner side (his −X).
    const axisL = buried('thighL');
    front.forEach((p, i) => {
      expect(p.distanceTo(axisL[i]), `front ${i}`).toBeLessThan(1.05 * radiusAt(AUDITOR.rings.thighL!, 0) * 1.02);
      expect(p.distanceTo(axisL[i]), `front ${i}`).toBeGreaterThan(0.9 * radiusAt(AUDITOR.rings.thighL!, 1));
    });
    const frontK5 = seen('K5', front);
    const buriedK5 = seen('K5', axisL);
    // fig5 polish: the same stroke on down the forward SHIN, knee to hem. It is on the shin (its
    // stations within the shin's own radii of the shin's axis) and K5 sees all of it.
    const shinFront = drawn(n - 2 * S, n - S);
    const shinLen = a.rig.segment.shinL.len;
    const onShinAxis = (t: number) => new THREE.Vector3(0, -shinLen * t, 0).applyMatrix4(a.rig.bones.shinL.matrixWorld);
    shinFront.forEach((p, i) => {
      const onAxis = onShinAxis(INSEAM_TO * ((i + 0.5) / S));
      expect(p.distanceTo(onAxis), `shin front ${i}`).toBeLessThan(1.05 * radiusAt(AUDITOR.rings.shinL!, 0) * 1.02);
      expect(p.distanceTo(onAxis), `shin front ${i}`).toBeGreaterThan(0.9 * radiusAt(AUDITOR.rings.shinL!, 1));
    });
    const knee = new THREE.Vector3().setFromMatrixPosition(a.rig.bones.shinL.matrixWorld);
    const ankle = new THREE.Vector3().setFromMatrixPosition(a.rig.bones.footL.matrixWorld);
    expect(shinFront[0].y).toBeLessThan(knee.y);
    expect(shinFront[S - 1].y).toBeGreaterThan(ankle.y);
    expect(knee.y - shinFront[0].y).toBeLessThan(0.05);                 // it starts AT the knee
    expect(shinFront[S - 1].y - ankle.y).toBeLessThan(0.08);            // and ends at the hem
    const shinFrontK5 = seen('K5', shinFront);
    // POSITIVE CONTROL for `INSEAM_TO`: run to the ankle joint, the stroke's last station is behind
    // his own shoe from K5.
    const toAnkle = [onShinAxis(1 - 0.5 / S).add(shinFront[S - 1]).sub(onShinAxis(INSEAM_TO * (1 - 0.5 / S)))];
    const ankleK5 = seen('K5', toAnkle);
    a.setTime(27);
    a.root.updateMatrixWorld(true);
    const backK3 = seen('K3', drawn(n - 3 * S, n - 2 * S));
    const shinBackK3 = seen('K3', drawn(n - S, n));
    const buriedK3 = seen('K3', buried('thighR'));
    // Measured: all 8 segments of each stroke clear of the figure from its key.
    expect([frontK5, backK3]).toEqual([8, 8]);
    // And the shins' (rendered at K5 T 35.6, dpr 2, with and without the two shin strokes: 196
    // score px over 150 of the 153 shin rows on `/dev/figure`, 221 px over 140 rows on
    // `/dev/stage?world=road&figures=1`; 0 px over 0 rows without them).
    expect([shinFrontK5, shinBackK3]).toEqual([8, 8]);
    expect(ankleK5).toBe(0);
    // POSITIVE CONTROL for the instrument: the same stations on the thigh's own axis are behind
    // its skin from both keys. (The LITERAL inseam — the groove where the two inner faces meet —
    // is what this replaced: rendered with and without `?hide=score` it showed 20 px at K5 and
    // 0 px at K3, against 174 px and 138 px for these ridges.)
    expect([buriedK5, buriedK3]).toEqual([0, 0]);
    a.dispose();
  });
});

// ---- fig5 polish: the round-5 verifier's must-fix list ----------------------------------------
describe('fig5 polish — the round-5 verifier', () => {
  it('floors the writing elbow on the desk: 0 right-arm vertices in the top slab, T 0–51 at 1/20 s', () => {
    expect(HANDR_ELBOW_FLOOR).toBeCloseTo(TOP_Y + CALLER.rings.forearmR![0], 12);
    expect(HANDR_ELBOW_FLOOR).toBeCloseTo(0.788, 12);
    // The desk's top slab, from kitA's own constants: x [−9.05, −7.75], y (0.71, 0.75), z [8.675, 9.325].
    const slab = new THREE.Box3(
      new THREE.Vector3(DESK_C.x - TOP_W / 2, TOP_Y - TOP_T, DESK_C.z - TOP_D / 2),
      new THREE.Vector3(DESK_C.x + TOP_W / 2, TOP_Y, DESK_C.z + TOP_D / 2),
    );
    expect([...slab.min.toArray(), ...slab.max.toArray()].map((x) => +x.toFixed(4))).toEqual([-9.05, 0.71, 8.675, -7.75, 0.75, 9.325]);
    const run = (f: PaperFigure) => {
      f.setDrift(false);
      const arm = f.root.getObjectByName('caller.armR') as THREE.SkinnedMesh;
      const pos = arm.geometry.getAttribute('position');
      const v = new THREE.Vector3();
      const at = (b: 'upperArmR' | 'forearmR') => new THREE.Vector3().setFromMatrixPosition(f.rig.bones[b].matrixWorld);
      const out = { inside: 0, deepest: 0, minElbowPast: Infinity, maxElbowOverShoulder: -Infinity, maxResidual: 0 };
      for (let k = 0; k <= 51 * 20; k += 1) {
        const T = k / 20;
        f.setTime(T);
        f.root.updateMatrixWorld(true);
        for (let i = 0; i < pos.count; i += 1) {
          arm.getVertexPosition(i, v).applyMatrix4(arm.matrixWorld);
          if (v.x < slab.min.x || v.x > slab.max.x || v.z < slab.min.z || v.z > slab.max.z) continue;
          if (v.y <= slab.min.y || v.y >= slab.max.y) continue;
          out.inside += 1;
          out.deepest = Math.max(out.deepest, slab.max.y - v.y);
        }
        const e = at('forearmR');
        if (e.z > slab.min.z) out.minElbowPast = Math.min(out.minElbowPast, e.y);
        out.maxElbowOverShoulder = Math.max(out.maxElbowOverShoulder, e.y - at('upperArmR').y);
        if (T >= 7.4 && T <= 12.02) out.maxResidual = Math.max(out.maxResidual, f.ikResidual);
      }
      return out;
    };
    const f = caller();
    expect(f.elbowFloorY).toBe(HANDR_ELBOW_FLOOR);                       // `seatedRest` turns it on
    const on = run(f);
    expect(on.inside).toBe(0);
    expect(on.minElbowPast).toBeGreaterThanOrEqual(HANDR_ELBOW_FLOOR - 1e-6);   // measured 0.7880
    expect(on.maxResidual).toBeLessThan(1e-9);                           // the tip did not move: 2.6e-15 m
    // The elbow is not lifted into a wing: it stays under the shoulder (measured −0.135 m at most).
    expect(on.maxElbowOverShoulder).toBeLessThan(-0.10);
    // POSITIVE CONTROL: the same figure with the floor off hangs the joint in the slab — measured
    // 36,532 vertex-samples (18,212 forearm-led + 18,320 upper-arm-led), 40.0 mm deep, the joint
    // at 0.7345 (41f5546, before the roll changed: 13,020 + 19,124).
    f.setElbowFloor(null);
    const off = run(f);
    expect(off.inside).toBeGreaterThan(30000);
    expect(off.deepest * 1000).toBeGreaterThan(35);
    expect(off.minElbowPast).toBeLessThan(0.74);
    expect(off.maxResidual).toBeLessThan(1e-9);
    f.dispose();
  }, 60_000);

  it('laps a lock of the bob over each of the band\'s folds, mirrored: no band point without hair or a cup on the K1 camera line', () => {
    expect(LOCK).toEqual({ over: 0.0005, wide: 0.0006, up: 0.0022, down: 0.0032, root: 0.004, tail: 0.003 });
    // Each lock is 26 triangles of sleeve + 8 of tail, closed (the 20:25 block's `openEdges` reads
    // the same mesh). fig5 built it on her LEFT (+X) only; ERRATA 12-04 18:10 ("mirrors the crown
    // hair lock") puts its mirror on her right (−X): 34 triangles each side, vertex for vertex
    // x → −x.
    const withLock = hairMesh().geometry;
    const bare = hairMesh(HEAD_SIDES, false).geometry;
    const nBare = bare.getAttribute('position').count;
    expect((withLock.getAttribute('position').count - nBare) / 3).toBe(68);
    const wp = withLock.getAttribute('position');
    let maxOver = 0;
    const ridgeTop = Math.max(...bandPath(BAND.proud).map((p) => p.y));
    const side: Record<'L' | 'R', THREE.Vector3[]> = { L: [], R: [] };
    // The left lock is built first, then the right: 34 triangles each, every vertex on its own
    // side of the midline (the tails' tips and end caps sit on the apex, x = 0).
    for (let i = nBare; i < wp.count; i += 1) {
      const v = new THREE.Vector3().fromBufferAttribute(wp, i);
      maxOver = Math.max(maxOver, v.y - ridgeTop);
      side[i - nBare < 34 * 3 ? 'L' : 'R'].push(v);
    }
    expect(Math.min(...side.L.map((v) => v.x))).toBeGreaterThan(-1e-9);
    expect(Math.max(...side.R.map((v) => v.x))).toBeLessThan(1e-9);
    // Every vertex of the right lock is a left one mirrored (and back): the bob is symmetric.
    const mirrored = (from: THREE.Vector3[], to: THREE.Vector3[]) => Math.max(...from.map((v) => Math.min(...to.map((u) => u.distanceTo(new THREE.Vector3(-v.x, v.y, v.z))))));
    expect(mirrored(side.L, side.R)).toBeLessThan(1e-9);
    expect(mirrored(side.R, side.L)).toBeLessThan(1e-9);
    // POSITIVE CONTROL: the left lock is NOT its own mirror (so the check above can fail).
    expect(mirrored(side.L, side.L)).toBeGreaterThan(0.01);
    expect(maxOver).toBeLessThan(2 * LOCK.over);                         // nothing of it tops the band's apex by 1 mm
    // The grade's own geometry: every sample of the band's surface, on the line from the K1 camera,
    // has the bob or a cup somewhere on that line (so no band px can lie outside their silhouettes).
    const f = caller();
    f.setDrift(false);
    const mesh = (n: string) => f.root.getObjectByName(`caller.${n}`) as THREE.Mesh;
    const cam = new THREE.Vector3(...KEYS.K1.pos);
    const rc = new THREE.Raycaster();
    const dbl = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const unbacked = (hair: THREE.BufferGeometry, N: number) => {
      const occ = [hair, mesh('cupL').geometry, mesh('cupR').geometry].map((g, k) => {
        const m = new THREE.Mesh(g, dbl);
        m.matrixAutoUpdate = false;
        m.matrixWorld.copy(mesh(k === 0 ? 'hair' : k === 1 ? 'cupL' : 'cupR').matrixWorld);
        return m;
      });
      const band = mesh('band');
      const bp = band.geometry.getAttribute('position');
      const a = new THREE.Vector3(); const b = new THREE.Vector3(); const c = new THREE.Vector3(); const p = new THREE.Vector3();
      let n = 0; let total = 0;
      for (let t = 0; t < bp.count; t += 3) {
        a.fromBufferAttribute(bp, t).applyMatrix4(band.matrixWorld);
        b.fromBufferAttribute(bp, t + 1).applyMatrix4(band.matrixWorld);
        c.fromBufferAttribute(bp, t + 2).applyMatrix4(band.matrixWorld);
        for (let i = 0; i <= N; i += 1) for (let j = 0; j <= N - i; j += 1) {
          p.set(0, 0, 0).addScaledVector(a, i / N).addScaledVector(b, j / N).addScaledVector(c, 1 - (i + j) / N);
          total += 1;
          rc.set(cam, p.clone().sub(cam).normalize());
          if (rc.intersectObjects(occ, false).length === 0) n += 1;
        }
      }
      return { n, total };
    };
    for (const T of [9.0, 9.5, 11.8]) {
      f.setTime(T);
      f.root.updateMatrixWorld(true);
      const got = unbacked(mesh('hair').geometry, 12);
      expect(got.total).toBe(104 * 91);                                  // the band is its 104 triangles still
      expect(got.n, `unbacked @${T}`).toBe(0);                           // rendered: 0 band px outside, dpr 2
    }
    // POSITIVE CONTROL: the bob without its lock leaves the fold unbacked at T 9.5 (rendered: the
    // verifier's 7 device px at x 962–966, y 642–649).
    f.setTime(9.5);
    f.root.updateMatrixWorld(true);
    expect(unbacked(bare, 12).n).toBeGreaterThan(10);
    dbl.dispose();
    f.dispose();
  }, 60_000);
});

// ---------------------------------------------------------------------------------------------
// fig6 — ERRATA 12-04 18:10's figure items under cam4's keys, each with its positive control.
// (20:27 at K2: the 20:27 block. PEN_ROLL_DEG: the K1 pen block. The crown lock and the mug: the
// fig5 polish and 03:39 blocks. The rest point: the 23:34 → 18:10 block.)
// ---------------------------------------------------------------------------------------------

describe('fig6 — ERRATA 12-04 18:10, the Caller\'s hands', () => {
  /** The armR / armL vertices that are ≥ 0.5 on `bone`, skinned on the CPU at the current pose. */
  const skinnedOn = (f: PaperFigure, mesh: 'armR' | 'armL', bone: 'handR' | 'handL') => {
    const arm = f.root.getObjectByName(`caller.${mesh}`) as THREE.SkinnedMesh;
    const si = arm.geometry.getAttribute('skinIndex'); const sw = arm.geometry.getAttribute('skinWeight');
    const bi = f.rig.boneIndex[bone];
    const ids: number[] = [];
    for (let i = 0; i < si.count; i += 1) {
      let w = 0;
      for (let k = 0; k < 4; k += 1) if (si.getComponent(i, k) === bi) w += sw.getComponent(i, k);
      if (w >= 0.5) ids.push(i);
    }
    return { arm, ids };
  };

  it('lays the writing mitten ≤ 8 mm over the pad from her turn on (T ≥ 14.5), never through it', () => {
    expect(PEN_REST).toEqual([-12, -28, -5]);
    const sweep = (to?: Euler3) => {
      const f = createFigure(CALLER, mats) as PaperFigure;
      seatedRest(f, PAD);
      f.schedule(callerMoves(PAD).map((m) => (to && m.id === 'caller.penRest'
        ? { ...m, bones: { handR: { from: m.bones!.handR!.from, to } } } : m)));
      f.setDrift(false);
      const { arm, ids } = skinnedOn(f, 'armR', 'handR');
      let pre = Infinity; let postMin = Infinity; let postMax = -Infinity; let n = 0;
      const v = new THREE.Vector3();
      for (let i = 1200; i <= 5100; i += 5) {                            // T 12.00 – 51.00, 0.05 s
        const T = i / 100;
        f.setTime(T);
        f.root.updateMatrixWorld(true);
        arm.skeleton.update();
        let low = Infinity;
        for (const k of ids) low = Math.min(low, arm.getVertexPosition(k, v).applyMatrix4(arm.matrixWorld).y);
        const mm = (low - PAD_TOP_Y) * 1000;
        if (T < 14.5) pre = Math.min(pre, mm);
        else { postMin = Math.min(postMin, mm); postMax = Math.max(postMax, mm); n += 1; }
      }
      f.dispose();
      return { pre, postMin, postMax, n, verts: ids.length };
    };
    const now = sweep();
    expect(now.verts).toBeGreaterThan(100);                                // 126 mitten vertices
    expect(now.n).toBe(731);
    expect(now.postMax, 'hover after the turn, mm').toBeLessThanOrEqual(8); // measured 2.22
    expect(now.postMin).toBeGreaterThanOrEqual(-0.1);                       // on the hand floor
    expect(now.pre, 'T 12–14.5, mm').toBeGreaterThanOrEqual(-0.1);          // 0.49: the pen-rest never dips it in
    // POSITIVE CONTROL: fig5's pen rest, X −12 alone, leaves it hovering 30.1 mm up after the turn.
    const fig5 = sweep([PEN_REST[0], 0, 0]);
    expect(fig5.postMin).toBeGreaterThan(25);
  }, 60_000);

  it('pronates half the resting left hand\'s palm-down twist in the forearm: the wrist ring keeps ≥ 0.7 of itself, the hand\'s world pose unchanged', () => {
    expect(PRONATE_K).toBe(0.5);
    const f = caller();
    f.setDrift(false);
    const arm = f.root.getObjectByName('caller.armL') as THREE.SkinnedMesh;
    const si = arm.geometry.getAttribute('skinIndex'); const sw = arm.geometry.getAttribute('skinWeight');
    const bH = f.rig.boneIndex.handL; const bF = f.rig.boneIndex.forearmL;
    const on = (i: number, b: number) => {
      let w = 0;
      for (let k = 0; k < 4; k += 1) if (si.getComponent(i, k) === b) w += sw.getComponent(i, k);
      return w;
    };
    // The wrist ring: every vertex split 50/50 between forearm and hand.
    const ring: number[] = [];
    for (let i = 0; i < si.count; i += 1) if (Math.abs(on(i, bH) - 0.5) < 1e-6 && Math.abs(on(i, bF) - 0.5) < 1e-6) ring.push(i);
    expect(ring).toHaveLength(72);
    const bp = arm.geometry.getAttribute('position');
    const handBindInv = arm.skeleton.boneInverses[arm.skeleton.bones.findIndex((b) => b === f.rig.bones.handL)];
    const bindR = ring.map((i) => {
      const p = new THREE.Vector3().fromBufferAttribute(bp, i).applyMatrix4(arm.bindMatrix).applyMatrix4(handBindInv);
      return Math.hypot(p.x, p.z);
    });
    /** The skinned ring's least radius about the hand's own axis, as a share of its bind radius. */
    const shrink = () => {
      f.root.updateMatrixWorld(true);
      arm.skeleton.update();
      const toHand = new THREE.Matrix4().copy(f.rig.bones.handL.matrixWorld).invert();
      return Math.min(...ring.map((i, k) => {
        const p = arm.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(arm.matrixWorld).applyMatrix4(toHand);
        return Math.hypot(p.x, p.z) / bindR[k];
      }));
    };
    const twist = (q: THREE.Quaternion) => THREE.MathUtils.radToDeg(2 * Math.atan2(q.y, q.w));
    for (const T of [0, 9.0, 9.5, 11.8, 20, 37.9]) {
      f.setTime(T);
      const live = shrink();
      expect(live, `ring @${T}`).toBeGreaterThan(0.7);                    // measured 0.770 – 0.801
      expect(Math.abs(twist(f.rig.bones.handL.quaternion)), `hand twist @${T}`).toBeLessThan(75);   // 69.6 – 70.9°
      expect(Math.abs(twist(f.rig.bones.forearmL.quaternion)), `forearm twist @${T}`).toBeGreaterThan(65);
      // POSITIVE CONTROL (k 0, fig5's arm): the same frame re-solved and rolled palm-down with the
      // whole twist at the wrist — 137.6° – 142.0° — pinches the ring to 0.31 – 0.33 (the hook at K1).
      solveArmToWrist(f.rig, 'L', HANDL_REST_TARGET, HANDL_ELBOW_FLOOR);
      rollPalmDown(f.rig, 'L');
      f.root.updateMatrixWorld(true);
      expect(Math.abs(twist(f.rig.bones.handL.quaternion)), `k0 twist @${T}`).toBeGreaterThan(130);
      expect(shrink(), `k0 ring @${T}`).toBeLessThan(0.4);
      // The split itself moves nothing: the hand's world rotation and wrist point are the same
      // before and after it (it turns the forearm about its own axis, through the wrist).
      const q0 = f.rig.bones.handL.getWorldQuaternion(new THREE.Quaternion());
      const p0 = new THREE.Vector3().setFromMatrixPosition(f.rig.bones.handL.matrixWorld);
      const theta = pronateInForearm(f.rig, 'L', PRONATE_K);
      f.root.updateMatrixWorld(true);
      expect(Math.abs(theta)).toBeGreaterThan(130);
      expect(f.rig.bones.handL.getWorldQuaternion(new THREE.Quaternion()).angleTo(q0)).toBeLessThan(1e-6);
      expect(new THREE.Vector3().setFromMatrixPosition(f.rig.bones.handL.matrixWorld).distanceTo(p0)).toBeLessThan(1e-9);
      expect(shrink()).toBeGreaterThan(0.7);
    }
    f.dispose();
  }, 60_000);
});
