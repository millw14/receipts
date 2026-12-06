/**
 * src/stage/camera/keys.ts — the sixteen camera keys. Owner `core`.
 *
 * DESIGN §3.1 (lens model, positions, lookAts, holes, verified anchors) and §3.4 (far planes,
 * shadow AABBs, shadow texel sizes). Every number here is DESIGN v1.1's, EXCEPT the `pos` and
 * `look` of K0 and K7, which DESIGN §3.1:704 opened to a bounded re-solve on 2026-12-03 and
 * which `cam` re-derived and wrote back (K7 again under ERRATA 18:10), and the `look` of K3 and
 * K4, which took §3.1's look-only nudge (see each row's note). `cam`'s `tools/solve.mjs`
 * re-verifies the anchor fractions before the 12-04 12:00 framing lock and may nudge `look`
 * only — never `f`, and never `pos.y` below 1.35.
 *
 * THE EYE-LINE RULE (DESIGN §3.0). Every key that frames a human keeps `pos.y >= 1.35 m`. K1
 * is the one key the rule moved: its derived position had `pos.y 1.23` / `look.y 1.11` at
 * d = 5.25, so holding its −1.31° pitch at `pos.y 1.40` gives `look.y 1.28`. K1 is therefore
 * exactly (−11.82, 1.40, 12.90) → (−8.07, 1.28, 9.23). `ladder.test.ts` asserts the floor.
 *
 * `camera.filmGauge = 35`; `setFocalLength(f)` fixes the HORIZONTAL fov on a landscape
 * viewport and the VERTICAL fov in portrait, which is why the mobile keys carry their own f.
 */
import type { CameraKey, HoleName, KeyId, Keys, Vec3 } from '../types';

export const FILM_GAUGE = 35;

/** DESIGN §3.1: near = max(0.05, 0.02 × distance-to-lookAt), on every key. */
export function nearFor(distance: number): number {
  return Math.max(0.05, 0.02 * distance);
}

export function distanceOf(k: CameraKey): number {
  const dx = k.pos[0] - k.look[0];
  const dy = k.pos[1] - k.look[1];
  const dz = k.pos[2] - k.look[2];
  return Math.hypot(dx, dy, dz);
}

export const KEYS: Keys = {
  // ---- Desktop: DESIGN §3.1's "Desktop keys" table, §3.4's far and AABB columns ----
  // SHADOW BOXES, every K and M key — cam5, 2026-12-04 (ERRATA 18:10, 03:43 d: "fit the shadow
  // box to the visible set at each K and M key"). Each box is the world AABB of the key's
  // VISIBLE SET over its hold (7 path times across the hold chapter, the shipped rig's drawn
  // pose — refinements on — at 1440×900 and 1920×1080 for K, 390×844 for M): every point seen
  // through the key's hole that lies in shadow (ground y = 0 and every receiving kit surface;
  // the figures do not receive), plus every caster surface point on the sun ray (light.ts
  // `sunDirectionAt(T)`) that shadows it; rigid meshes ray-cast to the triangle, a figure's
  // skinned verts boxed by dominant bone, RoadWorld's draw rules (gate / board drawn from 13.3 /
  // 20.7, raises, candles from 28.4). Padded 0.5 m and rounded out to 0.5 m; the floor stays
  // y 0. What moved and why, against the hand-set boxes: K1 / M1 reach back to z −16.5 / −13,
  // because the printer's shadow lies across the ground seen behind the desk (the old boxes
  // stopped at z −2, so that shadow was cut at the box edge); K3 / M3 reach the printer and the
  // desk behind the Auditor; K6 / M6 shrink from 130 m wide to 30 (nothing seen east of x 21
  // is shadowed); K7 reaches the tape and the Auditor's contact shadow seen beyond the spike
  // (0.8 → 3.9 cm texels: the cost of not cutting them); M4's set is the spike's shadow alone
  // (the candles do not cast); M7's is the spike's own shaded flank. Lab and log:
  // $SCR/out/cam5/lab/shadowfit2.mjs + shadowbox.mjs, $SCR/out/cam5/shadowbox.log. mat5 owns
  // the filtering and the map resolution.
  // cam6, 2026-12-04, ERRATA 22:20 "Shadow lumps": "fit the M1 and K1 shadow boxes to about half
  // today's texel where the visible shadowed set allows; TIER_SHADOW_RES.mobile stays 2048". M1
  // [[-10, 0, -13], [2, 8, 10]] -> [[-9, 0, -12.5], [-6, 8, 10]]: the light-space fit 23.946 ->
  // 16.703 m, the texel 1.169 -> 0.816 cm at 2048 (70 % of it, not half: the visible shadowed
  // set's own light-space footprint is 16.19 m, a 0.79 cm floor). The M1 ink mask XOR against an
  // 8192 control at the M1 hold (ink = L* < 55): 0.913 % -> 0.589 %. K1 keeps its box: a tighter fit
  // drops shadows seen through the nav hole during 2a ($SCR/out/cam6/lab/shadowfit3.mjs, sfit.mjs,
  // xor.mjs).
  // K0 RE-SOLVED 2026-12-03 under DESIGN §3.1:704's bounded exception (orchestrator ruling
  // 16:05). `f` 75 and `pos.y` 2.70 are unchanged; `pos` and `look` move. Against the HERO
  // hole at 1440×900 the printed key missed `base L/R` fy by 0.0339 — 1.69 × DESIGN's ±0.02 —
  // with every fx already inside 0.0125 (the ruling: "K0's fx are now CORRECT and the
  // remaining miss is in fy"). This station reads slot (.4992, .3177), apex (.5213, .1227),
  // baseL (.3385, .7908), baseR (.6594, .7928): worst |err| 0.01771822, inside ±0.02.
  // The distance lands at 103.14905040765038 m and the `1a` dive audits 3.5998125345484513
  // doublings/V and 27.79975973263639 deg/V, so `ladder.test.ts:260`'s 3.60 ± 0.01 /
  // 27.8 ± 0.1 stay green. CORRECTED at the Wave 1b-b merge: this comment said "held at
  // 103.1491" and "still audits 3.599943 / 27.799760". The row is not UNCHANGED and the
  // distance was not HELD — before the re-solve they were 103.29284437946319 m,
  // 3.601496338963919 dbl/V and 27.82843621352234 deg/V (measured by replaying d4680ef's own
  // K0/K7 rows through `auditLadder`). The move is 0.14379 m, 0.00168 dbl/V and 0.0287 deg/V:
  // well inside the test's tolerance, which is the true claim, and 3.599943 was never a value
  // this ladder produced. DESIGN §3.1:719-720 still prints the old pair and its 51.4296°
  // quaternion figure; both are filed for the orchestrator.
  K0: { id: 'K0', pos: [10.10, 2.70, 103.26], look: [0.18, 10.29, 0.87], f: 75, hole: 'hero',  far: 420, shadowBox: [[-10, 0, -20], [21.5, 15, 61.5]] },
  // K1: LOOK-ONLY re-aim by the `cam2` polisher, 2026-12-03 (art-direction MAJOR: "the held
  // subject sits below centre under an empty field"). pos, f and the distance to the lookAt
  // (5.248409) are DESIGN's; the aim pitches 2.88° further down and 0.13° right. Graded on the
  // shipped desk and the fig Caller at T 10.8, 1440×900: pad (.4908, .6091), Caller head
  // (.4394, .4616), phone (.6628, .5888) — was (.4955, .7537) / (.4447, .6054) / (.6682, .7333).
  // That is the minimax of the three against §3.1's (.50, .66) / (.43, .41) / (.67, .64):
  // 0.0516, head fy against pad fy, the floor of any look-only aim (it was 0.1954). The fourth
  // anchor, the hanging face at (.36, .13), is NOT reachable from this station by any aim: it
  // sits ~16.6° above the axis against an 11.3° half-angle, so meeting it would lift the pad off
  // the bottom of the hole. It now reads fy −.548 (was −.389); filed as design-level.
  // Previous look: (−8.07, 1.28, 9.23).
  // cam4, 2026-12-04 (ERRATA 03:43 / fig4: aim the POSED Caller's head, not the three-anchor
  // minimax above): LOOK-ONLY again, pos / f / the 5.248409 m look distance held. Head (.4300,
  // .4100) at 1440×900 and 1280×800, (.4487, .4100) at the two 16:9 boards. The fig Caller's head
  // (−8.4000, 1.0045, 8.6606 at T 10.8) sits lower over the desk than DESIGN drew it, so the pad
  // and phone rows now read (.4817, .5575) / (.6537, .5371): worst 0.1029 (phone fy), FILED.
  // Aim sensitivity at 1440×900 per +0.01 m of head: z → fx +.00290, y → fy −.00526, x → fx
  // +.00358 (1920×1080: +.00273 / −.00557 / +.00336). Previous look: (−8.0708, 1.0163, 9.2474).
  // cam5, 2026-12-04 (ERRATA 18:10; 03:43 a on fig5's MERGED Caller): her head moved to (−8.4000,
  // 1.0892, 8.5947) at T 10.8 (it was 1.0045 m high, 8.6606 deep), and the shipped look read it at
  // (.4106, .3640). LOOK-ONLY again, pos / f / the 5.2484 m look distance held: cam4's provisional
  // re-aim, re-solved by Newton on the head at 1440×900 to the same look within 1e-4 m. Head
  // (.4300, .4100) at 1440×900 and 1280×800, (.4487, .4101) at 1920×1080 and 1366×768 (16:9 dfy
  // −0.0242 kept: it re-solves to −0.0243); pad (.5006, .6034) and phone (.6725, .5832) — worst
  // 0.0568 at 1440×900 and 0.0465 at 16:9 (phone fy), down from 0.1029 / 0.0953.
  // Previous look (cam4): (−8.0628, 0.9216, 9.2668).
  K1: { id: 'K1', pos: [-11.82, 1.40, 12.90], look: [-8.0857, 1.006, 9.2332], f: 55, hole: 'textR', far: 160, shadowBox: [[-10, 0, -16.5], [4, 8, 10.5]] },
  // K2 RE-SOLVED by `cam3`, 2026-12-03, under ERRATA 21:17 (the POSITION lever reopened):
  // pos.x >= −6.0 so the gate's left leg and the slot counter clear every RECEIPTS glyph; the
  // beam >= 3 % inside the hole top or cropped off by >= 3 %; the right leg >= 12 px off every
  // silo. Measured (tools/lib/cam/sil.mjs, convex hulls of the shipped meshes, T 19.2, at the
  // key and at the 2b pan's +1° end): leg/glyph gap >= 106 px, counter/glyph >= 72.8 px, beam
  // CROPPED (its top at fy −.128 … −.177), right leg >= 52.9 px off the nearest silo, at
  // 1440×900 and 1920×1080. pos.x sits ON the −6.0 bound: §3.1's five anchors cannot all be
  // met from x >= −6 — the bearing gaps printer-top → stamp → Auditor run about 1 : 2.1 from
  // any station there, against DESIGN's 1 : 1 (.21 / .42 / .63). This station is the minimax
  // of a 40-start search with x >= −6 (anchor-only and shape-constrained optima coincide):
  // worst 0.0388 at 1440×900 (stamp.rest fy .4012) and 0.0581 at 1920×1080 (stamp.contact fy
  // .6981) — both over tolerance, filed in the hand-off. Previous station: pos (−16.06, 9.19,
  // 74.18), look (−4.6895, 5.5067, 23.9489), which reads 0.0348 / 0.0539 under today's lens.
  // cam4, 2026-12-04, ERRATA 01:16 (c): K2 is graded over the WHOLE 2b hold (T 17.7–20.7), and
  // from cam3's x −6.0 the falling stamp crossed RECEIPTS / TRADE CALL (−17 … −24 px at T 17.7).
  // The station moves left of the gate's left leg line and down to 2.4 m so the header reads in
  // the gap between the leg and the stamp for the whole hold: stamp ↔ words >= 12.7 px (1440),
  // 15.9 (1920), 11.3 (1366 / 1280), minimum at T 20.7; left leg ↔ glyphs >= 4.2 px (T 17.7);
  // slot counter ↔ glyphs >= 10.8 px; beam cropped. Anchors at 1440×900: stamp rest (.4195,
  // .4067), contact (.4205, .6742), Auditor (.6926, .5961), printer top (.1652, .2685) — worst
  // 0.0626 (Auditor fx). NOT MET, FILED: 21:17's literal "pos.x >= −6.0" (it contradicts 01:16 c
  // at 38 mm), the right leg >= 12 px off every silo (−15 … −46 px: a silo stands behind it), and
  // §3.1's anchors. Previous (cam3): pos (−6.0, 4.4899, 64.2915), look (−3.0556, 4.3287, 30.3949).
  K2: { id: 'K2', pos: [-12.15, 2.4, 64.5], look: [-3.523, 4.3826, 24.904], f: 38, hole: 'textL', far: 300, shadowBox: [[-10, 0, -19.5], [40, 16.5, 34]] },
  // K3 RE-SOLVED by `cam3` under ERRATA 21:17: DESIGN's station orbited +5.974° in azimuth
  // about the old look (toward +x, the board's right: the stamp stands clear of the printer),
  // then a look-only re-aim. Measured at T 26.4 (key and 3b's −6° tilt end, 1440×900 and
  // 1920×1080): plumb/desk gap .0450 / .0423 of hole width (>= .03), board's left end
  // (panel + post silhouette) fx .0600 / .1013 and `board.L` .1099 / .1481 (>= .06), stamp
  // value break 104.5 / 130.9 px from the nearest ink (the printer). NOT MET: the board's right
  // post and the Auditor sit .0022 … .0041 fx apart (>= .05 asked) — he stands 1.3 m in front of it at x 4.77
  // against the post's 4.45–4.75, and no orbit separates them (+12° gives .024); it needs his
  // K3 mark moved (fig / kitB). The Auditor anchor stays (.82, .70) and reads (.797, .717).
  // Anchors after the orbit: worst 0.0387 (blocks.entry fx .4187) at 1440×900, 0.0581 at
  // 1920×1080 — the orbit's parallax moves ENTRY off board-centre's column; filed.
  // Previous: pos (10.06, 1.42, 43.25), look (2.3239, 3.9413, 26.4042).
  // cam4, 2026-12-04, ERRATA 01:16 (d) + 03:43 (a): the Auditor >= 40 px clear of the Caller and
  // the desk, his head at (.82, .70) ± .02, on the POSED figure (head 4.7441, 1.6934, 30.1642 at
  // T 26.4). cam4's first station (47.5° of azimuth about him at 11.4 m: pos (13.1491, 1.42,
  // 37.8659), look (4.4309, 2.9381, 30.5502)) met 03:43 (a)'s 260 px shin cut and put the board
  // panel's top ABOVE the hole top, so the HUD tape sat on the hero price. Polish round, same
  // day: THE PRICE IS THE BEAT. The station is from behind again, 21.5° of azimuth about him at
  // 14.6 m, eye on the 1.35 floor, look distance 18.7 m (DESIGN's, so 3b's −6° tilt lowers the
  // board and not the figure): the panel top is >= 13.3 px under the HUD tape's bottom edge and
  // the price ink (lock bracket included) >= 25.6 px, for T 24.0–27.0 with the tilt, on
  // 1440×900, 1920×1080, 1366×768 and 1280×800 (worst: 1366×768 before the tilt). Head (.8120,
  // .7195) / (.8074, .7250) at 16:9; Caller 137 px and desk 112 px clear; figure.test.ts's
  // "K3 from behind" left-arm pin holds (min gap 9 / 9.5 / 9 px, control 5.5). §3.1's anchors
  // read worst 0.0217 at 1440×900 (plumb.bob fy .9083) and 0.0276 at 16:9 (blocks.entry fx).
  // NOT MET, FILED — each needs a ruling or a kit / fig move, see solve.mjs §K3: 03:43 (a)'s
  // "head-to-shin >= 260 px, cut at the shin" (238.6 px, uncut: the shin cut needs the eye
  // <= 12.2 m from him and the chip row needs more than 14.4 m, because he stands 1.36 m in front of
  // the board's RIGHT end, where the price is, under the right tape); the stamp's value break
  // (it rests behind the board: −166.9 px); the right post ↔ Auditor gap (overlapping, −.042;
  // >= .05 needs 55° of azimuth); 21:17's "+4° to +6°" orbit (26°–38° puts the Caller and the
  // desk behind him); plumb ↔ desk .014 of hole width (>= .03); the board's left end at fx
  // −.018 (>= .06). Previous (cam3): pos (11.7713, 1.42, 42.3533), look (2.5167, 3.7833, 27.3233).
  // cam5, 2026-12-04 (integration round), ERRATA 18:10 K3, in its priority order. (1) The
  // Auditor's head at fy .70 ± .02 through T 25.2 and <= .76 to the end of 3b (through the −6°
  // tilt), wholly in the hole: cam4's look sat 18.7 m out, so 3b's tilt — an orbit about the look
  // point — dropped the camera's view of HIM (head .7183 → .7799 at 1440×900, .7237 → .7890 at
  // 1920×1080). The look point moves IN along the aim to 16.8 m (the tilt's pivot nearer him, so
  // his head drifts .03 instead of .06), and the station orbits +3.1° of azimuth about him and
  // steps .16 m back (24.5° at 14.7 m, eye on the 1.35 floor): head (.8094, .7100) at 1440×900 and
  // (.8050, .7150) at 1920×1080 held (16:9 dfy −0.0371 unchanged), .7397 / .7464 / .7467 at the
  // tilt's end (1440 / 1920 / 1366), >= 131.9 px inside the hole. (2) No RECEIPTS glyph clipped at
  // the hole's edges: at 21.4° the R straddled the hole's left edge (−19.0 / −4.9 / −3.5 px); at
  // 24.5° the whole word stands outside it, >= 59.6 / 55.1 / 39.2 px clear on 1440 / 1920 / 1366
  // for T 24.0–27.0 (TRADE CALL clipped 0). What these trade against, all still held: the price
  // row (panel top >= 8 px under the HUD tape, cam4's REGRESSION) >= 10.9 px (1366×768) — it is
  // why the head sits .01–.015 under .70's centre and why the station cannot come nearer; price
  // ink >= 23.4 px; Caller 75.3 px and desk 53.9 px clear (>= 40); figure.test.ts's "K3 from
  // behind" left-arm gap 10 / 9.5 / 9 px at T 24 / 25.6 / 27 (>= 9; 14.9 m reads 8.5). (3) NOT
  // MET, FILED: the stamp >= 8 px clear of the board panel (−166.6 / −208.5 / −148.4 px). Its
  // foot (y 5.50, z <= 27.1) hangs behind the panel (y 4.10–6.30, x ±4.5, front z 28.97): from
  // this eye the foot's rays cross the panel's front plane at y <= 4.96, x −0.77–4.22, inside it,
  // so no look, f or lens shift parts them. On the 1.35 m line (sampled x ±40, z 30–90) only eyes
  // 78.7°–88.3° off the board's normal do (this one is 36.4°); at this (x, z) the eye must rise to
  // 12.76 m to part them at T 24 and to 13.49–13.80 m for 8 px. The kit's rest is the lever: its lowest point >= 7.66–7.69 m
  // passes (solve.mjs's positive control; lab $SCR/out/cam5/p2/). Advisory rows that moved (filed,
  // solve.mjs §K3): §3.1's worst 0.0328 at 1440×900 (plumb.bob fy .8972; was .0217 at head .7195) and
  // 0.0501 at 16:9 (blocks.entry fx .4301; was .0276); the board's left end now passes (fx .0815
  // / .1215 against >= .06; was −.046). Lab: $SCR/out/cam5/lab/k3fin.mjs.
  // Previous (cam4): pos (10.095, 1.35, 43.7483), look (2.6364, 3.9772, 26.8026).
  K3: { id: 'K3', pos: [10.8832, 1.35, 43.5868], look: [3.3903, 3.6437, 28.7262], f: 42, hole: 'textR', far: 240, shadowBox: [[-10, 0, -1], [7, 11.5, 33]] },
  // K4 RE-SOLVED by `cam3` under ERRATA 21:17: raised to y 42.2 at pitch −8.97°, 85 mm, so the
  // candles stand against the ground, the road reads 27.3 px at z 55 (1440×900; 25.7 px at
  // 1920×1080 scaled to 1440) and the horizon is off the top of the hole (fy −.235) far above
  // the target ribbon (fy .356). Chart c0 → c39 at fx .1145 → .9159 (1440×900), .1236 → .8761
  // (1920×1080); candle 31 top fy .386 / .397. The result block would straddle the hole's right
  // edge at 1440×900 (fx .930 → 1.028), so the RESULT PRINT LEAVES 4b (chapters.ts: it prints
  // inside the 5c cut) and is first seen at K6. Previous: pos (−175, 9.40, 55), look (0.0525,
  // 12.2713, 43.5609).
  // cam4, 2026-12-04, ERRATA 01:16 (b): "K4 restores DESIGN's rows (c0 fy .60, c39 fy .46,
  // c31top fx .79, Auditor (.00, .72)), with no gate or board pixels in the hole". At 1440×900:
  // c0 (.0889, .5880), c39 (.9667, .4450), c31top (.7907, .4115), Auditor head (.0072, .7016) —
  // worst 0.0189; the chart spans fx .078 → .980 inside the hole; road 29.8 px at z 55; horizon
  // off the top (fy −.139) above the ribbon (.396). The gate and the board are folded flat and
  // HIDDEN at every T of 4b (RoadWorld: `visible = !(cleared && raise <= 0)`). NOT MET, FILED:
  // at 16:9 the chart is .056 narrow on the right (c39 fx .9237, c31top .7585 — the textL k of
  // 21:16 is per HOLE, and K4 wants its own); pitch is −7.76° against 21:17's "about −10°"
  // (the 25–30 px road and DESIGN's span fix it). Previous (cam3): pos (−200.7194, 42.2246,
  // 80.4297), look (−5.9259, 10.9156, 43.3651).
  // cam6, 2026-12-04, ERRATA 22:20 (4): "K4: no empty upper third (tilt up 3–4° or bring the
  // ridge up; no hard sky step at fy .26)". cam6's first cut tilted K4 up 4.00° about its look
  // (pos (−181.8549, 24.4805, 22.3422)): the ridges stood in the upper third, but the eye fell to
  // 24.48 m against 21:17's "about 40 ± 5" and the road at z 55 to 19.8 px against 01:16 (b)'s
  // 25 – 30. POLISH r1 (the verifier's option b): back on cam4's station, so 21:17 and 01:16 (b)
  // hold again, with far 520 kept (at 420 the far plane cut the ground at hole fy .26). The upper
  // third is the RIDGE's to fill (kitA6, horizon.ts: the silhouette raised above the hole's old
  // horizon to fy <= .30 at 1440 / 1920 / 1366, its skirt in groundFar, no seam at fy .39) —
  // FILED in solve.mjs until it lands. Previous (cam6 r0): pos (−181.8549, 24.4805, 22.3422).
  // scene10 (r17), 2026-12-06, POLISH K4: the look rises +0.38 m in y (12.4682 -> 12.848; pos,
  // f, hole and timing unchanged) so c0, c39 AND c31top all sit on DESIGN §3.1's K4 rows (± .02)
  // at both desktop gauges, with the Auditor on his: 1440×900 c0 (.0889, .5876), c39 (.9669,
  // .4437), c31top (.7907, .4165), Auditor (.0073, .7107); 1920×1080 c0 (.0995, .5981), c39
  // (.9240, .4457), c31top (.7585, .4168), Auditor (.0229, .7285). (The build's +0.83 m lift,
  // 13.2982, put c31top at .427 / .428 and the Auditor at .74 at 1920: scene10 check.) K4snap
  // reads the same pose and keeps its crossing: c31's body spans 415.9 – 421.9 px at 1440 with the
  // printed target line at 416.6 – 418.9 (ERRATA 2026-12-06 18:06). horizon.ts's SPUR_EYE follows.
  K4: { id: 'K4', pos: [-180.579, 37.2135, 22.4827], look: [0, 12.848, 42.3719], f: 85, hole: 'textL', far: 520, shadowBox: [[-1, 0, 28.5], [23, 16, 93]] },
  // K5 RE-SOLVED by `cam3` under ERRATA 21:18 (the printer cropped decisively; the figure and
  // the phone are the subject). Head (.26, .42) exactly at 1440×900 and 1920×1080; figure 463 px
  // tall at 1440×900; apex out of the hole by >= 8 % of its height; RECEIPTS out of frame;
  // spindles >= .44 hole width off the head; no prop crosses the head; phone at (.24, .54). An
  // eye-height station cannot hold head .42 AND the RECEIPTS face >= 24 px inside the hole:
  // a 704-station grid at y 1.35–1.9 found none (best 31.6 px with the figure at 262 px), so
  // the eye rises to 3.0 m and the face leaves the frame. Previous: pos (11.26, 1.40, 41.97),
  // look (4.82, 2.56, 30.16).
  // cam4, 2026-12-04, ERRATA 01:16 (e) + 03:43 (a): no prop may cross the head with EVERY prop
  // in the list (cam3's 3.0 m eye put the b2 blocks and the note behind it), and the head sits at
  // (.26 ± .02, .42 ± .02). Back to eye height, 25° of azimuth about the Auditor at 14.9 m:
  // head (.2600, .4380) at 1440×900 and (.2602, .4380) at 1920×1080; figure 301 px; apex out of
  // the hole by 14.7 % of its height; nearest spindle .118 hole widths off the head; no prop of
  // blocks / gate / board / stamp / plumb / finishTapes crosses it; phone (.2536, .4856);
  // RECEIPTS inside the hole with 47 / 35 px to spare at the key. The azimuth is CAPPED BY THE
  // CRANE: move 6 audits 85.29 deg/V from here and 93.00 from the 42.4° station where every row
  // passes. NOT MET, FILED: at 5b's end (3 % dolly, 0.8° tilt) RECEIPTS keeps only 22.4 / 3.7 /
  // 2.6 / 19.9 px of the 24 asked. Previous (cam3): pos (8.0, 3.0, 39.0), look (5.0128, 1.5903,
  // 30.7395).
  // cam4 polish, same day (verifier: at 25° RECEIPTS sat UNDER the right HUD tape and the tape
  // covered the top of the letters from mid-hold on the 16:9 boards; first cam4 station pos
  // (11.1273, 1.40, 43.7999), look (4.8464, 1.5621, 30.2857)). The station comes round to 16° of
  // azimuth at 14.8 m, eye on the 1.35 floor, so the headline stands BETWEEN the two tapes, over
  // his shoulder: >= 26.9 px clear of either tape sideways for the whole 5b hold on 1440×900,
  // 1920×1080, 1366×768 and 1280×800, and never under one. Head (.2600, .4395) / (.2602, .4395)
  // at 16:9; figure 303 px; apex out by 12.0 % of the hole's height; nearest spindle .51 hole
  // widths off the head; no prop crosses it; phone (.2597, .4873); the crane audits 81.49 deg/V
  // (85.29 from 25°). NOT MET, FILED — it cannot be from any station (solve.mjs §K5): "ink top
  // >= 24 px below the tape's bottom for the whole hold" (−47.0 px here; −46 … −114 px across
  // 15° … 42°: f 55, the 300 px figure and head fy .42 fix the headline's height in the hole,
  // and 5b's 0.8° tilt raises it 25–31 px more), and "or framed out entirely" needs more than
  // 40° of azimuth, where the crane leaves the 90 cap (93.00 deg/V measured from 42.4°). 21:18's
  // own ">= 24 px inside the hole"
  // holds at the key on all four boards (62.7 / 54.0 / 38.4 / 55.7 px) and at 5b's end reads
  // 37.8 / 23.0 / 16.2 / 33.6 px.
  K5: { id: 'K5', pos: [8.9097, 1.35, 44.5226], look: [4.8214, 1.5721, 30.1961], f: 55, hole: 'textL', far: 260, shadowBox: [[-8, 0, -32], [11.5, 15, 33]] },
  K6: { id: 'K6', pos: [0, 152, 33], look: [7.18, -0.98, 41.19], f: 35, up: [1, 0, 0], hole: 'nav', far: 520, shadowBox: [[-9.5, 0, -32], [20.5, 15.5, 93]] },
  // K7 RE-SOLVED by `cam3` under ERRATA 21:17: the slips must show their faces — >= 12 of the
  // 25 decals at |n·v| >= 0.35 — with ERRATA 18:10's graded span kept (base fy .96, pin top
  // fy .07, band midpoint fx .50). A raised eye, 21.2 m above the lookAt at pitch −18.7°: 16 of
  // 25 decals face at >= .35 (cam2's station had 0; it was edge-on at |n·v| <= .19). Anchors:
  // base .9497, pin top .0803 (worst 0.0103) at 1440×900; worst 0.0155 at 1920×1080.
  // Previous: pos (−60.8458, 8.40, 92.00), look (−0.1701, 8.4566, 87.4536).
  // cam6, 2026-12-04, ERRATA 22:20 (3): "K7 unlocked: dolly back or lower the aim so the spike
  // base and the slip pile clear the hole bottom by >= 24 px at 1440x900, 1920x1080 and
  // 1366x768". Dollied back 66.07 -> 71.69 m from the look, the look lowered .36 m, and the
  // 16:9 dfy −0.0305 -> −0.0400. Lowest projected point of every spike / slip mesh (the art
  // pass's metric, geometry bounding boxes through matrixWorld) clears the hole bottom by 49.5 /
  // 43.9 / 31.0 px (1440 / 1920 / 1366; 1280 44.0), the page agreeing to 0.1 px; it was −31.1 px
  // at 1920 (the art pass's 26–31 px cut). spike.base fy .8892 / .9019 against §3.1's .95 (filed
  // as moved by the ruling); pin top .0958 / .0614. The 24/25 slip grading and the spike as the
  // closing image hold. Previous (cam3): pos (11.6231, 27.4011, 146.0507), look (−6.4096, 6.2430,
  // 86.1096).
  K7: { id: 'K7', pos: [13.1559, 29.1995, 151.1457], look: [-6.3747, 5.8877, 86.2256], f: 70, hole: 'textL', far: 260, shadowBox: [[-2, 0, 14], [10.5, 15.5, 93.5]] },

  // ---- Mobile: DESIGN §3.1's "Mobile keys" table (390 × 844) ----
  // DESIGN tabulates no `far` or shadow AABB for the mobile keys, because each M-key frames
  // the SAME subject and the same shadow casters as its desktop twin from a portrait station
  // point. Each therefore inherited its twin's box and far plane (the boxes are now fitted per
  // key, cam5 — see the shadow-box note at the top of KEYS). The one far-plane exception is M6:
  // K6's 520 m far leaves 366 m of depth beyond its 153.4 m lookAt distance, and M6 stands at
  // 253.0 m, so 253 + 366 = 619 -> 620.
  // RE-SOLVED by `cam3`, 2026-12-03, against the LIVE mobile band (ERRATA 19:05: 322 px =
  // 38.2 % at 390 × 844; hole 358 × 458 from y 64; the hero hole from 42 %), ± .04, on the
  // posed figures (tools/lib/cam/mobile.mjs). LOOK-ONLY where the key sits on a continuous move
  // and look reaches ± .04: M2 (.1498 → .0333), M5 (.1395 → .0304), M6 (.0268 → .0156, both
  // road ends graded on the centre column). POSITION too where look cannot: M4 (1.7978 →
  // .0118) and M7 (.4500 → .0000, band .371 → .629 reported) sit between feed
  // cuts, so no audited move reaches them; M0 (.1914 → .0368) and M3 (.0543 → .0108) moved
  // < 4.7 m and the mobile audit stays inside both caps (solve.mjs §1). M0 is solved WITH
  // horizon.test.ts's art-direction rule as a hard constraint — no cloud cut by the frame edge
  // at T 0 (wholly out, or ≥ 24 px inside), held with 10 px to spare and at T 2.4 too: the
  // anchor-only optimum (.0346) left cloud 1 straddling the left edge by 5 px ($SCR/cam3/
  // m0cloud.mjs). M1 FAILS (.2894 → .3995 on all three; pad + head .0813): look-only on
  // pad + Caller head floors at .0813 (a position solve on all three with the 1.35 floor: .1173) and the hanging face (.68, .10) reads fy −.30 — K1's
  // ruling (ERRATA 21:19) found the same face out of reach from the twin station.
  // Previous looks: M0 (0, 11.80, −0.19) from (0, 3.7, 66); M1 (−8.52, 0.58, 8.99); M2 (−0.17,
  // −3.54, 27.29); M3 (−1.07, −0.60, 27.90) from (10.52, 2.52, 36.42); M4 (1.19, −1.79, 70.2)
  // from (−10, 9.5, 30.5); M5 (5.11, 1.03, 30.14); M6 (0, 2.37, 84.90); M7 (0, 6, 92) from
  // (4.80, 6.60, 108).
  // cam4, 2026-12-04, ERRATA 01:16 (a): "The M0, M3, M4 and M7 positions revert; M keys stay
  // look-only." Every M position below is 8dc6722's again and only the looks are solved (± .04
  // on the live band, tools/lib/cam/mobile.mjs): M0 .0464 (printer.baseR fy) and M3 .0411
  // (Auditor fx) sit a hair OVER; M5 .0362, M2 .0340 and M6 .0156 pass; M1 is cam3's (.3995).
  // M4 and M7 cannot be reached by look alone: M4 fits c39 (.7097, .4061) and c31top (.6303,
  // .3306) and leaves c0 off the left (fx −1.44; the three-anchor minimax is .6266 and puts the
  // other two out of frame instead); M7 holds the pin on the centre column but the spike spans
  // fy −.30 → 1.31 (.3642) and only 2 of 25 slips face it at |n·v| >= .35 (01:16 i). All FILED.
  // cam5, integration round (ERRATA 18:10 "fix M4 and M1 if a key change reaches them"): it
  // does not, so both stay and are FILED with the merged tree's numbers. M1 look-only minimax
  // .1903 on all three (Δyaw −6.53°, Δpitch +5.27°: pad and head given up for the hanging face)
  // and .0610 without the face (Δyaw −0.59°, Δpitch +0.73°) against the shipped .0813; M4
  // .6218 (Δyaw +19.00°, Δpitch +3.63°, c39 and c31top thrown out at fx 1.31 / 1.22). With
  // kitB4's fanned slips M7 now faces 23 of 25 at |n·v| >= .35 (12th .4818): 01:16 (i) passes.
  // cam6, 2026-12-04, ERRATA 22:20 (2): "M6: the printer and the start of the tape fill the upper
  // 60 % of the hole" (the caption takes the lower 40 %). Look-only, (−1.7921, 2.0155, 83.1467) ->
  // (0, 2.0155, 68.3923): in the page's hole (top 64 px to the viewport's bottom; the band is down
  // through 6h) the printer spans fy .111 → .200 and the tape's printed end sits at .514 at 390×844
  // (.087 → .179, .501 at 360×640), the span centred on the upper 60 % (.3127 / .2943 against .30);
  // the old look sat inside it too but jammed the printer 38 / 13 px under the hole's top (centre
  // .2546 / .2346). §3.1's M6 rows (printer back .07, tape end .80, in the band hole) now read
  // .1220 — no look meets both (minimax .0476, $SCR/out/cam6/lab/m6scan.mjs): FILED. The audit's
  // move 6 goes 3.95 / 42.4 -> 3.94 / 41.0 (ladder.test.ts).
  M0: { id: 'M0', pos: [0, 3.7, 66], look: [0.4337, 16.2823, 0.5155], f: 40, hole: 'mobileHero', far: 420, shadowBox: [[-10, 0, -20], [13, 14.5, 44]] },
  M1: { id: 'M1', pos: [-10.42, 1.38, 11.52], look: [-8.6544, 0.4319, 8.9442], f: 30, hole: 'mobile',     far: 160, shadowBox: [[-9, 0, -12.5], [-6, 8, 10]] },
  M2: { id: 'M2', pos: [-4, 9, 56],           look: [0.2513, -1.6648, 26.5998], f: 24, hole: 'mobile',  far: 300, shadowBox: [[-9.5, 0, -19.5], [28.5, 16.5, 41.5]] },
  M3: { id: 'M3', pos: [10.52, 2.52, 36.42], look: [-1.1589, 0.1749, 27.7738], f: 22, hole: 'mobile', far: 240, shadowBox: [[-9.5, 0, 8.5], [7, 13, 34]] },
  // scene10 (r17), 2026-12-06, MAJOR M4 re-aim (this round's task supersedes 01:16 (a)'s "M keys
  // stay look-only" for M4 alone; f 24, hole and timing unchanged): from (−10, 9.5, 30.5) looking
  // at (3.7662, 0.1111, 69.8841) the opening climb c0 – c10 sat OFF the left edge (11 of 40
  // candles outside the hole at 390×844) and the near red slabs c5 / c9 / c10 crossed it. The new
  // station stands back and left of the chart so all 40 candles are inside: at 390×844 c0
  // (.1062, .6542), c39 (.8673, .3155), c31top (.7959, .2852), the chart fx .060 – .884 and fy
  // .284 – .700 (the slot's middle band); at 360×640 fx .144 – .811, fy .245 – .673. The eye
  // (y 14.46) is level with the target plane (14.2), so the printed line reads edge-on through
  // c31's body (191.4 – 195.3 px, line at 193.5 at 390). The shadow box grows to take the climb
  // (was [[−1.5, 0, 78], [17, 15.5, 93]]); horizon.ts gates its spur to K4's eye because this
  // pose reaches its θ 55° end at 1024×768. Cut jumps: ladder.test.ts's mobile 4c / 5c rows.
  M4: { id: 'M4', pos: [-16.8297, 14.4582, 14.8132], look: [0.1306, -0.408, 47.8487], f: 24, hole: 'mobile', far: 420, shadowBox: [[-5, 0, 28.5], [17, 15.5, 93]] },
  M5: { id: 'M5', pos: [6.42, 1.54, 35.12], look: [5.1479, 0.7297, 30.1701], f: 30, hole: 'mobile',  far: 260, shadowBox: [[-9.5, 0, -1.5], [7, 10.5, 31.5]] },
  // cam7 polish r2, 2026-12-05, ERRATA 05:15 "M6, re-rules DESIGN §3.1's M6 row" + the r1
  // verifier ("a lens between 30 and 78 mm that keeps the printer at >= .25 with at least half of
  // the outcome stamps in the hole, so the 6h legend still describes the frame"). No straight-down
  // M6 does both: the three stamps that can share a frame with the printer (TARGET HIT x −26 /
  // z 33, STOPPED OUT x 41 / z 22, TARGET HIT x 35 / z −14; EXPIRED, ON RECORD and the second
  // STOPPED OUT lie past the tape's end at z 98–100) need ~77 m of ground across the hole, and an
  // eye within 15 m of the centreline holds the printer under .25 of 360's hole whenever it keeps
  // the three. So the crane ends WEST of the plain, looking east and down 56.4° (up stays −z, so
  // the road still runs down the hole): the printer, nearest, leads the frame at .317 / .256 of
  // the hole's width (mesh box fy .187 → .367 / .169 → .363 at 390×844 / 360×640), three stamps
  // wholly inside (>= 8.0 / 38.3 px) and upright within 14° (kitA's 15° row), the other three
  // wholly outside, and the hole's bottom-centre lands on the tape (z 72.2 / 66.9). Move 6 goes
  // 3.94 / 41.0 -> 3.86 / 43.8 and cut 7c 3.906 / 94.71 -> 3.783 / 100.66 (DESIGN §3.0 / §3.5,
  // re-ruled); the crane's level hold costs 0.763 %. $SCR/out/cam7p2/lab/m6opt2.mjs (DMAX 240,
  // VISM 0, GMAX 14, WMIN .256). Previous (cam6): pos (0, 250, 33), look (0, 2.0155, 68.3923), f 30.
  M6: { id: 'M6', pos: [-124.339, 193.772, 2.188], look: [1.349, 2.0155, 22.153], f: 52.505, up: [0, 0, -1], hole: 'mobile',  far: 620, shadowBox: [[-9, 0, -31.5], [19.5, 15.5, 93]] },
  M7: { id: 'M7', pos: [4.80, 6.60, 108], look: [0.012, 5.2755, 92.04], f: 34, hole: 'mobile', far: 260, shadowBox: [[-0.5, 0, 91], [1, 13, 93]] },
};

export const KEY_IDS: readonly KeyId[] = Object.keys(KEYS) as KeyId[];
export const DESKTOP_KEY_IDS = ['K0', 'K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7'] as const;
export const MOBILE_KEY_IDS = ['M0', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7'] as const;

/** The default `up` when a key does not state one. K6 carries (1,0,0) and M6 (0,0,−1). */
export const UP_DEFAULT: Vec3 = [0, 1, 0];
export function upOf(k: CameraKey): Vec3 {
  return k.up ?? UP_DEFAULT;
}

/**
 * The keys that frame a human, and therefore carry the §3.0 eye-line floor.
 * K2 is included: it is not a human HOLD, but the Auditor is in frame as a >= 58 px scale
 * figure, so the floor applies.
 */
export const HUMAN_KEYS: readonly KeyId[] = ['K0', 'K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'M0', 'M1', 'M2', 'M3', 'M4', 'M5'];

/** DESIGN §3.0's floor, in metres. */
export const EYE_LINE_MIN_Y = 1.35;

/** DESIGN §3.1's lens table, for the dev panel and for `cam`'s solve check. hFOV = 2·atan(17.5/f). */
export function hFovDeg(f: number): number {
  return (2 * Math.atan(FILM_GAUGE / 2 / f) * 180) / Math.PI;
}

/**
 * HOW MANY HOLE CELLS FIT ACROSS THE VIEWPORT — 120, or 150 only ABOVE 1920 px.
 *
 * ERRATA 2026-12-03 18:14: "the hole cell at exactly 1920 px is `100vw / 120` (16 px);
 * `100vw / 150` starts at 1921 px". DESIGN §3.1 ("at 1920 it is 16 px") and §9.1's reference
 * table (1920 → 16.00 px) were right and `tokens.css`'s `min-width: 1920px` was the outlier;
 * the 1b-c integrator moves the CSS to `min-width: 1921px`. 1920 × 1080 is a REFERENCE
 * artboard, so this boundary decides every anchor fraction graded on it.
 *
 * WITHOUT A WIDTH it answers 120: a caller that cannot see the viewport is, by construction,
 * not on an ultrawide it could have measured.
 */
export function holeCellsPerWidth(viewportW?: number): number {
  return viewportW !== undefined && viewportW > 1920 ? 150 : 120;
}

/**
 * The hole's top edge and height as FRACTIONS OF THE FRAME HEIGHT, for the four cell-built
 * holes (`hero`, `nav`, `textL`, `textR`) and `full`. `null` for `slot`, `mobile` and
 * `mobileHero`, whose vertical edges are not cell counts.
 */
export function holeFracY(hole: HoleName, w: number, h: number): { top: number; height: number } | null {
  const c = HOLE_CELLS[hole];
  if (c.top === null || c.bottom === null) return null;
  const cell = w / holeCellsPerWidth(w);
  return { top: (c.top * cell) / h, height: 1 - ((c.top + c.bottom) * cell) / h };
}

// ---------------------------------------------------------------------------
// DESIGN §3.1 — Aspect adaptation (ERRATA 2026-12-03 18:12)
// ---------------------------------------------------------------------------

/** h/w at the two desktop reference ends: 16:10 (1440 × 900, 1280 × 800) and 16:9 (1920 × 1080). */
export const HW_16_10 = 0.625;
export const HW_16_9 = 0.5625;

/**
 * THE TWO 16:9-END VALUES, solved by `cam2` as ONE minimax over the desktop keys' graded
 * anchors at 1920 × 1080 and 1366 × 768, with 1440 × 900 held at its ±0.02 wherever a key meets
 * it today ($SCR/cam2/joint2.mjs → finalize.mjs; graded by `tools/solve.mjs`).
 *
 * THE ACCEPT IS NOT REACHABLE WITH THESE LEVERS, AND THIS IS THE MEASUREMENT. The keys need
 * different k: with every other freedom ERRATA 18:12 allows (a look-only nudge and a per-key Δfy),
 * K0 — on the `hero` hole, whose fy spreads grow ×1.19 to 16:9, not ×1.09 — meets ±0.03 only for
 * k ∈ [1.15, 1.19], while K4 meets it only for k ≤ 1.07 and K6 for k ≤ 1.11 ($SCR/cam2/ksweep.mjs).
 * The intervals do not meet. The minimax over K0/K3/K4/K6/K7 is 1.479 × tol: worst |err| 0.0444
 * at 16:9 (K0 `printer.top`/`baseR` fy against K4 `candles.c39` fx). Over all eight keys it
 * is dominated by K1/K5, which miss ±0.02 at 1440 × 900 by 0.52 / 0.23 before any aspect enters.
 * k 1.095 restores fy spreads on the text holes (×1.0947) and trades fx for the hero's.
 * A per-HOLE k would close K0, K4, K6 and K7 on the shipped keys ($SCR/cam2/perhole.mjs, each key
 * with its own dfy): K0 (hero) meets ±0.03 for k 1.145–1.170, K4 (textL) for 1.000–1.070, K7
 * (textL) for 1.060–1.145, K6 (nav) for 1.000–1.110; K3 (textR) for none (best 0.0309 at 1.065).
 * So hero 1.155 and the text holes 1.065: filed, not shipped, because the errata asks for ONE
 * global correction.
 *
 * Previous value: { dfy: 0, k: 1 } (the identity — "the keys hold as verified", VOID).
 *
 *   dfy  a vertical aim offset in FRACTIONS OF THE KEY'S HOLE (+ = content moves DOWN, since
 *        `fy` counts down from the hole's top), applied as a principal-point shift — an exact,
 *        uniform `fy` offset that rotates nothing and moves no `pos`;
 *   k    a vertical film scale: the camera's film height × k, i.e. an effective focal length
 *        f / k applied AFTER the key's authored f and never written into `KEYS`. three.js keeps
 *        the frame's aspect, so this is a uniform zoom of 1 / k (`camera.zoom`).
 *
 * WHY BOTH. three.js derives the vertical film as `filmGauge / aspect`, so at a fixed f the
 * HORIZONTAL angle is constant and the vertical one shrinks as the frame widens: from 16:10 to
 * 16:9 every NDC y grows by 1.1111, and the cell-built hole (a fixed count of `w / 120` cells)
 * loses height besides. Every `fx` is invariant; every `fy` spread grows. `dfy` re-centres,
 * `k` re-scales — and costs `fx` in proportion to an anchor's distance from the frame centre,
 * which is what the minimax trades.
 */
export const ASPECT_END_16_9 = { dfy: 0.0322, k: 1.095 } as const;

/**
 * PER-HOLE k AT THE 16:9 END — ERRATA 2026-12-03 21:16: "k is per HOLE at the 16:9 end: hero
 * 1.155, text holes 1.065, nav unchanged". One k could not serve both: the hero hole's fy
 * spreads grow ×1.19 from 16:10 to 16:9 and the text holes' ×1.09 (cam2's `perhole.mjs`), so
 * the single 1.095 left K0's crown .044 short at 1920 × 1080. `nav` has no entry and keeps
 * `ASPECT_END_16_9.k` (1.095), which is what "unchanged" means. The lens reads the CURRENT
 * key's hole, and the rig lerps the whole lens (zoom and shift) across a move on the same
 * remapped t as the shadow box, so a 16:9 viewport never sees k jump at a chapter boundary.
 */
export const HOLE_K_16_9: Partial<Record<HoleName, number>> = { hero: 1.155, textL: 1.065, textR: 1.065 };

/**
 * PER-KEY `dfy` at the 16:9 end, added to the global one — ERRATA 18:12 permits these ONLY
 * where the global pair cannot reach ± 0.03, and each one is reported in the hand-off. Under
 * ERRATA 21:16's per-hole k (cam3, 2026-12-03) every entry was re-solved:
 *   K0 +0.0115   0.0375 → 0.0268 (midpoint of the 0.0110–0.0120 optimum). Crown (printer.top) fy
 *                .1140 / .1227 / .1142 at 1366, 1440 and 1920 — inside 21:16's .12 ± .03 — but
 *                .2208 at 2560 × 1440: above 1920 px the hole cell is w / 150 (ERRATA 18:14), the
 *                hero hole's top moves .3852 → .3081 of the frame, and a lens that is a function
 *                of h/w ONLY (18:12) puts the crown at one frame y for both 16:9 boards. Filed.
 *   K1 −0.0315   0.0496 → 0.0478 (K1 is 0.0516 at 1440×900 before any aspect: look-only floor)
 *   K2 −0.0209, K3 −0.0129, K4 −0.0124, K5 −0.0248, K7 −0.0305 — solved jointly with each
 *                key's re-solved station (ERRATA 21:17 / 21:18), see the key comments
 *   K6 −0.0303   0.0332 → 0.0239 (nav keeps k 1.095; unchanged)
 * cam4, 2026-12-04: re-solved with the 01:16 / 03:43 stations so each key's HELD row reads the
 * same fy at 16:9 as at 1440×900 — K1 −0.0242 (Caller head fy .4100), K2 −0.0320 (stamp fall
 * mid fy .5400), K3 −0.0415 (Auditor head fy .7000), K4 −0.0243 (Auditor head fy .7188 against
 * .72), K5 −0.0259 (Auditor head fy .4380). K0, K6 and K7 are unchanged.
 * cam4 polish, same day: K3 −0.0371 (Auditor head fy .7250 from the station behind him, where
 * the HUD tape clears the board panel) and K5 −0.0260 (head fy .4395 from 16° of azimuth).
 * cam5, integration round (ERRATA 18:10): K3 stays −0.0371 — from cam5's station it reads the
 * Auditor's head at fy .7150 at 1920×1080 against .7100 at 1440×900.
 * cam6 (ERRATA 22:20 (3), K7 unlocked): K7 −0.0305 -> −0.0400 with the dollied-back station, so
 * the slip pile clears the hole bottom by 43.9 px at 1920×1080 and 31.0 px at 1366×768 (>= 24).
 */
export const KEY_DFY_16_9: Partial<Record<KeyId, number>> = {
  K0: 0.0115, K1: -0.0242, K2: -0.0320, K3: -0.0371, K4: -0.0243, K5: -0.0260, K6: -0.0303, K7: -0.0400,
};

export interface AspectAdaptation {
  /** Hole-fraction aim offset (+ = content down). */
  dfy: number;
  /** Vertical film scale; the lens is f / k. */
  k: number;
}

/**
 * §3.1's adaptation as a function of h/w ONLY — the identity at 16:10.
 *
 *   taller than 16:10   dfy = −0.06 × (h/w − 0.625) / 0.175,            k = 1
 *   16:10 → 16:9        dfy, k linear in h/w from (0, 1) to the 16:9 end
 *   wider than 16:9     dfy = end.dfy + 0.04 × (0.5625 − h/w) / 0.0715,  k = end.k
 *
 * The two outer branches "continue from the 16:9 and 16:10 ends" (ERRATA 18:12). `id` adds that
 * key's `KEY_DFY_16_9` entry on the same ramp.
 */
export function aspectAdaptation(
  hOverW: number,
  id?: KeyId,
  end: AspectAdaptation = ASPECT_END_16_9,
  perKey: Partial<Record<KeyId, number>> = KEY_DFY_16_9,
  holeK: Partial<Record<HoleName, number>> = HOLE_K_16_9,
): AspectAdaptation {
  const r = hOverW;
  const extra = id ? perKey[id] ?? 0 : 0;
  // ERRATA 21:16: the 16:9-end k is the KEY'S HOLE's; a hole with no entry keeps `end.k`.
  const kEnd = id ? holeK[KEYS[id].hole] ?? end.k : end.k;
  if (r >= HW_16_10) return { dfy: (-0.06 * (r - HW_16_10)) / 0.175, k: 1 };
  if (r >= HW_16_9) {
    const t = (HW_16_10 - r) / (HW_16_10 - HW_16_9);
    return { dfy: (end.dfy + extra) * t, k: 1 + (kEnd - 1) * t };
  }
  return { dfy: end.dfy + extra + (0.04 * (HW_16_9 - r)) / 0.0715, k: kEnd };
}

/**
 * What the rig writes to a landscape camera for one key at a w × h viewport:
 *   zoom     `camera.zoom` (= 1 / k);
 *   shiftY   `setViewOffset(aspect, 1, 0, shiftY, aspect, 1)`'s offsetY (rig.ts's
 *            `applyAspectLens`) — the frustum moves by this FRACTION OF THE FRAME HEIGHT, so
 *            content moves the opposite way. `shiftY = −dfy × holeH / h`, the hole fraction
 *            converted to the frame. (A unit full frame `(1, 1, …)` would also set the camera's
 *            aspect to 1 — three.js's `setViewOffset` writes it — and is wrong.)
 * Portrait viewports and non-cell holes get the identity: §3.1's mobile branch is "the same keys;
 * hFOV follows aspect". Mobile keys on a LANDSCAPE viewport (the mobile artboard on a tablet held
 * sideways) get `mobileLandscapeLens`.
 */
export function aspectLens(
  id: KeyId,
  w: number,
  h: number,
  end: AspectAdaptation = ASPECT_END_16_9,
  perKey: Partial<Record<KeyId, number>> = KEY_DFY_16_9,
  holeK: Partial<Record<HoleName, number>> = HOLE_K_16_9,
): { zoom: number; shiftY: number } {
  if (!(w > 0 && h > 0)) return { zoom: 1, shiftY: 0 };
  if (h > w) return id[0] === 'K' ? { zoom: 1, shiftY: 0 } : mobilePortraitLens(id, w, h);
  if (id[0] !== 'K') return mobileLandscapeLens(id, w, h);
  const hole = holeFracY(KEYS[id].hole, w, h);
  if (!hole || hole.height <= 0) return { zoom: 1, shiftY: 0 };
  const a = aspectAdaptation(h / w, id, end, perKey, holeK);
  return { zoom: 1 / a.k, shiftY: -a.dfy * hole.height };
}

/**
 * THE LANDSCAPE TABLET (cam7, ERRATA 2026-12-05 05:15: "at 1024x768 (mobile artboard, hole aspect
 * ≈ 2.85) M3 keeps the board's top dot row and M7 keeps the spike's top slip and pin inside the
 * hole"). Landscape fixes the HORIZONTAL field (`setFocalLength`), so a 1024 × 768 frame sees 37 %
 * less height than the 390 × 844 portrait the M keys were solved on, and the mobile hole starts 64
 * px down: M3's board face topped out 60 px above the hole and M7's top slip 38 px above it. The
 * fix is a LENS, like §3.1's desktop adaptation (no pos, no rotation: the §3.0 audit and the
 * eye-line floor cannot see it): `zoom` (camera.zoom, < 1 widens) and `shiftY` (frame heights,
 * < 0 moves content down), at full strength from w / h ≥ 4 / 3 and eased to the identity at a
 * square (smoothstep), so 768 × 1024 and every phone are untouched. Moves lerp it with the key's
 * other lens terms (`lensOnLadder`); the cuts 4c and 7c switch it behind the shut window.
 *
 * WIDER THAN 4 : 3 (cam7 polish r1, the verifier's 1180 × 820 / 1194 × 834 / 1133 × 744 rows): the
 * horizontal field stays fixed, so the vertical one shrinks as 1 / (w / h), and a fixed 0.8 let
 * M3's board top climb out of the hole again (−4.7 / −1.9 / −28.7 px; the bezel −15.1 / −12.4 /
 * −38.7). Past 4 : 3 the zoom is scaled by (4 / 3) / (w / h), which holds 4 : 3's VERTICAL field,
 * up to `MOBILE_LANDSCAPE_ASPECT_MAX` (1.6 in polish r1, past every tablet the mobile artboard serves
 * landscape: 1133 × 744 is 1.52; 1.8 since polish r2, for desktop windows under 1240 px); a
 * landscape PHONE (844 × 390, 2.16) is past it and not served by this lens.
 * M3's 4 : 3 zoom is 0.72 (was 0.8): its bezel sat 6.6 px under the hole top with the Auditor's
 * feet 17.8 px over the hole's bottom, and the wider field gives both ends room.
 *
 * M2, M5 AND M6 (cam7 polish r2, the r1 verifier's NIT: the solver's M-key audit REPORTed M2's
 * gate.beamR, M5's printer.slot and M6's printer.back leaving the hole at 1024 × 768, 1133 × 744,
 * 1180 × 820 and 1194 × 834 — the gate's posts ran out of the hole's top with no beam, the slot
 * was over it, and the aerial's printer was cut by it). Same lens, same vertical hold:
 *   M2  zoom 0.75, shiftY −0.04 (content 4 % of the frame down: the band hole's bottom had the
 *       room, 143 px under the Auditor's head at 1024): both beam ends 17–37 px under the hole top
 *       at all four (was −109 to −166 px), as §3.1's M2 row sets them at 390 (fy .02 / .04);
 *   M5  zoom 0.86: the slot 34–43 px under the hole top (was −11 to −58 px);
 *   M6  zoom 0.86: the printer's back 36–47 px under it (was −8 to −55 px), the tape's end
 *       232–272 px over the hole's bottom.
 *
 * M5'S HORIZONTAL FIELD (cam8, ERRATA 2026-12-05 10:40 "no gate or board post inside the M5 hole's
 * left 3 %"): the post cam7 saw there is the finish-tape pole at (4.4, 0, 33.5) (kit/finishTapes.ts;
 * the gate and the board are not drawn at M5, T 35.4), 2.6 m from M5's eye. The vertical hold
 * widens the horizontal field as 1 / zoom, and past 4 : 3 it brought the pole in: 0 – 4.6 % of the
 * hole at 1133 × 744, 0 – 10.1 % at 1200 × 700. `minZoom` caps the field at 4 : 3's (M5 keeps 0.86
 * on every landscape tablet); what that costs the VERTICAL field is taken off the hole's bottom, not
 * its top: `shiftY` pins the content at the mobile hole's top edge (`MOBILE_HOLE_TOP_PX`), so the
 * printer's slot keeps its 4 : 3 inset and the Auditor's head moves down the frame.
 *
 * M4 (scene10 polish, on the pose ERRATA 2026-12-06 20:45 pins): zoom 1.2, shiftY −0.12. The new
 * station's identity lens put c31top hard on the 1024 × 768 hole's top (fy .097) and the Auditor's
 * head on its bottom edge (fy .98); the lens moves the content down and in, so c31top sits at .186
 * (.185 at 1133 × 744, .160 at 1200 × 700), the chart at fy .18 – .86, all 40 candles inside, and
 * the Auditor wholly under the hole (fy 1.16 – 1.27). Measured: scr/out/scene10/p1 chart-t2-*.json.
 */
export interface MobileLandscapeLens { zoom: number; shiftY: number; minZoom?: number }
/** The page's mobile hole top in CSS px (the 48 px header + 16): what `minZoom`'s pin holds. */
export const MOBILE_HOLE_TOP_PX = 64;
export const MOBILE_LANDSCAPE_LENS: Partial<Record<KeyId, MobileLandscapeLens>> = {
  M2: { zoom: 0.75, shiftY: -0.04 },
  M3: { zoom: 0.72, shiftY: 0 },
  M4: { zoom: 1.2, shiftY: -0.12 },
  M5: { zoom: 0.86, shiftY: 0, minZoom: 0.86 },
  M6: { zoom: 0.86, shiftY: 0 },
  M7: { zoom: 0.8, shiftY: 0 },
};
/**
 * The widest landscape aspect whose vertical field `mobileLandscapeLens` holds (see above).
 * 1.8 since cam7 polish r2 (was 1.6, every tablet): the mobile artboard also serves DESKTOP
 * windows under 1240 px wide, and those run past 1.6 (the r1 verifier's 1200 × 700, 1.71: M3's
 * board top 10.6 px under the hole top, M7's top slip 6.2 px, its pin 23.8 px; held to 1.8: 28.9 /
 * 24.8 / 41.3 px, the Auditor's feet 51.4 px over the hole's bottom). 1239 × 688 is 1.8. A
 * landscape PHONE (844 × 390, 2.16) is still past it and waits on a ruling (its own lens, or
 * "rotate your phone").
 */
export const MOBILE_LANDSCAPE_ASPECT_MAX = 1.8;
/**
 * `aspectMax` and `table` default to the shipped MOBILE_LANDSCAPE_ASPECT_MAX and
 * MOBILE_LANDSCAPE_LENS; they are parameters so a test can run THIS function as an earlier
 * revision (6d0e775's fixed zoom is `aspectMax` 4 / 3: no vertical hold past 4 : 3).
 */
export function mobileLandscapeLens(
  id: KeyId,
  w: number,
  h: number,
  aspectMax: number = MOBILE_LANDSCAPE_ASPECT_MAX,
  table: Partial<Record<KeyId, MobileLandscapeLens>> = MOBILE_LANDSCAPE_LENS,
): { zoom: number; shiftY: number } {
  const L = table[id];
  if (!L || !(w > h)) return { zoom: 1, shiftY: 0 };
  const a = w / h;
  const x = Math.min(Math.max((a - 1) / (4 / 3 - 1), 0), 1);
  const k = x * x * (3 - 2 * x);
  const vertical = a > 4 / 3 ? 4 / 3 / Math.min(a, aspectMax) : 1;
  const zv = (1 + (L.zoom - 1) * k) * vertical;
  if (L.minZoom === undefined || zv >= L.minZoom) return { zoom: zv, shiftY: L.shiftY * k };
  // The horizontal cap: zoom held at `minZoom`, the hole's top row pinned (content moves down by
  // rTop × (1 − z / zv) frame heights; `shiftY` < 0 moves content down).
  const rTop = MOBILE_HOLE_TOP_PX / h - 0.5;
  return { zoom: L.minZoom, shiftY: L.shiftY * k - rTop * (1 - L.minZoom / zv) };
}

/**
 * THE PORTRAIT TABLET (cam8, ERRATA 2026-12-05 10:40 (0): "M6 at 390, 360 and 768 … printer >= .25
 * of the hole width"). Portrait fixes the VERTICAL field (`setFocalLength`), so C6's printer is the
 * same .1345 of the FRAME HEIGHT on every portrait board, and its share of the hole's width falls
 * as the frame widens: .317 at 390 × 844, .256 at 360 × 640, but .189 of 768 × 1024's 729 px hole.
 * For the keys listed here the lens holds the HORIZONTAL field of `aspect` (w / h) from there up:
 * zoom = (w / h) / aspect, so the printer keeps its phone share on every portrait tablet (768 × 1024,
 * 810 × 1080, 820 × 1180, 834 × 1194 are 0.70 – 0.75), and is eased back to the identity between 3 : 4
 * and a square (smoothstep), where `mobileLandscapeLens` takes over from its own identity: no jump
 * when a window is resized across the square. Phones (w / h <= `aspect`) are untouched.
 *   M6  aspect 0.55: a hair under 360 × 640's 0.5625, since 768's hole keeps 19 px margins to the
 *       phone's 12 — the printer .258 of the hole at 768 × 1024 (zoom 1.364), the phone's .256.
 * Moves lerp it like the other lens terms (`lensOnLadder`): the crane (6) zooms 1 → 1.364 at 768;
 * the 7c cut switches it behind the shut window.
 *
 * `pinY` (cam8 polish, r8 cam8v visual note "M6 at 768x1024: the printer sits .068 of the hole from
 * its top edge, and its violet cast shadow is cut by the hole's top edge"): the zoom is taken about
 * the FRAME ROW `pinY` (a fraction of the frame height from its top), not the frame's centre, so that
 * row stays where the identity lens draws it and the extra field is cropped off the hole's bottom —
 * the tape's far end, which the phones crop too. shiftY = (pinY − 0.5) × (zoom − 1) frame heights.
 *   M6  pinY 0.22: C6's printer top (its roll bulge) on the identity lens at 768 × 1024 is .219 of the
 *       frame — .196 of the hole, against 390 × 844's .187 and 360 × 640's .159 — and stays there.
 *
 * M4 (scene10 polish): aspect 0.61, pinY 0.3. On the identity lens the Auditor's head peeked in at
 * the hole's bottom-left (fy .94 at 768 × 1024). Held to 0.61's horizontal field about frame row
 * 0.3 (zoom 1.23 at 768 × 1024, 1.12 at 834 × 1194) he is wholly out — (−.041, 1.061) and (−.044,
 * 1.017) — with c31top at .268 / .291 and the chart at fx .18 – .78. Phones (w / h <= 0.61) untouched.
 */
export interface MobilePortraitLens { aspect: number; pinY?: number }
export const MOBILE_PORTRAIT_LENS: Partial<Record<KeyId, MobilePortraitLens>> = {
  M4: { aspect: 0.61, pinY: 0.3 },
  M6: { aspect: 0.55, pinY: 0.22 },
};
/** The portrait aspect from which `mobilePortraitLens` eases back to the identity (3 : 4). */
export const MOBILE_PORTRAIT_HOLD_MAX = 0.75;
export function mobilePortraitLens(
  id: KeyId,
  w: number,
  h: number,
  table: Partial<Record<KeyId, MobilePortraitLens>> = MOBILE_PORTRAIT_LENS,
): { zoom: number; shiftY: number } {
  const L = table[id];
  if (!L || !(h > w) || !(w > 0)) return { zoom: 1, shiftY: 0 };
  const a = w / h;
  const hold = Math.max(1, Math.min(a, MOBILE_PORTRAIT_HOLD_MAX) / L.aspect);
  const x = Math.min(Math.max((1 - a) / (1 - MOBILE_PORTRAIT_HOLD_MAX), 0), 1);
  const k = x * x * (3 - 2 * x);
  const zoom = 1 + (hold - 1) * k;
  // `+ 0` folds the −0 an unpinned or identity lens would give into 0.
  return { zoom, shiftY: L.pinY === undefined ? 0 : (L.pinY - 0.5) * (zoom - 1) + 0 };
}

/** DESIGN §3.4's measured shadow texel sizes at 2048², in centimetres. */
export const TEXEL_2048_CM: Record<string, number> = {
  // K2 3.1: ERRATA 21:20 extends its AABB to z −19 so the printer casts at K2 (63 m / 2048).
  // cam5 (ERRATA 2026-12-04 18:10, 03:43 d): re-measured on the visible-set boxes — K0 3.98,
  // K1 1.32, K2 2.61, K3 1.66, K4 3.15, K5 3.17, K6 6.10, K7 3.88 (was 6.1 / 0.9 / 3.1 / 1.2 /
  // 2.7 / 3.0 / 6.8 / 0.8). All stay <= 7 cm.
  K0: 4.0, K1: 1.3, K2: 2.6, K3: 1.7, K4: 3.2, K5: 3.2, K6: 6.1, K7: 3.9,
};

/** The AABB's largest world extent, in metres. */
export function boxExtent(k: CameraKey): number {
  const [lo, hi] = k.shadowBox;
  return Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
}

/**
 * Shadow texel size in centimetres at `res`, which is the AABB's largest extent over the map
 * resolution. The light-space ortho box is this box's bounds in light space snapped to whole
 * texels (DESIGN §3.4), which is what stops the shadow edge crawling as the box lerps.
 */
export function texelCm(k: CameraKey, res = 2048): number {
  return (boxExtent(k) / res) * 100;
}

/**
 * DESIGN §3.1's hole table, in CELLS. A cell is `100vw / 120`, or `100vw / 150` above 1920 px
 * wide. `right`/`left` of 4 is DESIGN's "2 + 2": two cells of paper plus the two-cell tractor
 * strip that carries the feed holes (§4.0).
 *
 * `null` means the edge is NOT a cell count, and the note says what it is instead. `domA`'s
 * `PaperWindow` resolves them; this table is the one source of the numbers.
 */
export const HOLE_CELLS: Record<HoleName, { top: number | null; right: number; bottom: number | null; left: number; note?: string }> = {
  hero: { top: 26, right: 4, bottom: 2, left: 4 },
  nav: { top: 7, right: 4, bottom: 2, left: 4 },
  textL: { top: 7, right: 4, bottom: 2, left: 40 },
  textR: { top: 7, right: 40, bottom: 2, left: 4 },
  slot: { top: null, right: 4, bottom: null, left: 4, note: 'both horizontal edges converge on 50 % of the height — the shut window of a feed cut and of the shutter blink' },
  full: { top: 0, right: 0, bottom: 0, left: 0 },
  mobile: { top: null, right: 1, bottom: null, left: 1, note: 'top = 48 (nav) + 16 = 64 px; bottom = the live MobileBand height read each frame; 1 cell is one MOBILE cell, 16u_m (§9.1), not the desktop hole cell' },
  mobileHero: { top: null, right: 1, bottom: 1, left: 1, note: 'top = 42 % of the viewport height' },
};
