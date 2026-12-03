/**
 * src/stage/kit/gate.ts — THE STAMP GATE. Owner `kitB`. DESIGN §1.3, §4.6, §4.8.
 *
 * ```
 * Legs    0.7 × 15.0 × 0.7 at x ±6.9, z 26
 * Beam    14.8 × 0.9 × 0.9 at y 15.0–15.9
 * Flat    hinged at its base, lying toward +Z; 4 cm die-cut card in `stub`, uBite 0.74,
 *         NO cast shadow, "so the 0.7 m beam does not read as a dark wall across the hero
 *         foreground"
 * Raise   T 13.6–15.4 (beat 2's approach); folds flat again at T 27.0–27.6 behind feed
 *         cut `4c`'s shut window, so no gate pixels appear at K4 or M4
 * Counter P1 split-flap slot counter on the LEFT leg, 2.4 × 1.4 at y 6.0–7.4
 * ```
 *
 * TWO STATES, TWO MESHES, AND THAT IS THE POINT. §1.3 does not ask for the solid gate tinted
 * differently while it lies down — it asks for a different OBJECT: 4 cm of die-cut card, not
 * a 0.7 m beam seen end-on. One mesh with a swapped `uBite` would still be a 0.7 m slab lying
 * across the road at z 26, which at K0 is 26 m from the lens and squarely in the hero hole.
 * So `setRaise(0)` shows the card and nothing else, and any k > 0 shows the solid gate.
 *
 * THE HINGE SIGN. §1.3 says "rotated −90° about X toward +Z". Those two clauses disagree:
 * a right-handed rotation of −90° about +X takes (0, 15, 0) to (0, 0, −15), toward −Z. The
 * DIRECTION is the load-bearing half — the gate must lie down the road, away from the
 * printer, or it folds into the hero frame — so the hinge turns +90° and the sign in the
 * prose is read as a typo. Stated here rather than silently fixed.
 */
import * as THREE from 'three';
import { BITE, GRAIN } from '../materials/InkPaperMaterial';
import { OUTLINE_HEX, THRESHOLD_PROP_DEG, WIDTH, outlineMaterial } from '../materials/EdgeLines';
import { LineSegments2 } from '../materials/lines/LineSegments2';
import { LineSegmentsGeometry } from '../materials/lines/LineSegmentsGeometry';
import { PRINT_INK, canvasFont, ensureCanvasFonts } from '../textures/canvasText';
import type { CreateGate, GateProp, Mats } from '../types';

/** DESIGN §1.3: legs 0.7 × 15.0 × 0.7 at x ±6.9; beam 14.8 × 0.9 × 0.9 at y 15.0–15.9. */
export const GATE_Z = 26;
export const LEG_X = 6.9;
export const LEG_W = 0.7;
export const LEG_H = 15.0;
export const BEAM_W = 14.8;
export const BEAM_H = 0.9;
export const BEAM_D = 0.9;
/** DESIGN §1.3: "4 cm die-cut card" while flat. */
export const CARD_T = 0.04;
/** DESIGN §1.3: P1 split-flap counter, 2.4 × 1.4 at y 6.0–7.4 on the left leg. */
export const COUNTER_W = 2.4;
export const COUNTER_H = 1.4;
export const COUNTER_Y = 6.7;

/** DESIGN §1.8: `printer` `#D8D3CC` — §1.7's row "printer body, gate, stamp body, board". */
const SOLID_LIT = '#D8D3CC';
/** DESIGN §1.8: `stub` `#E6E1EC`, the die-cut card's albedo. */
const CARD_LIT = '#E6E1EC';

export interface KitBGateProp extends GateProp {
  /** What `setRaise` last applied, for the acceptance read-out. */
  state(): { raise: number; flat: boolean; solidVisible: boolean; cardVisible: boolean; castsShadow: boolean; hingeDeg: number };
}

/**
 * `satisfies CreateGate` rather than `: CreateGate`: the frozen contract type is checked in
 * full, and the richer return type survives for the dev harness and the acceptance
 * read-outs. Annotating the const would widen every caller back to the contract.
 */
export const createGate = ((m: Mats): KitBGateProp => {
  const root = new THREE.Object3D();
  root.name = 'gate';
  root.position.set(0, 0, GATE_Z);

  // The hinge: everything below is authored STANDING, in a frame rotated down while flat.
  const hinge = new THREE.Object3D();
  hinge.name = 'gate.hinge';
  root.add(hinge);

  const solid = new THREE.Object3D();
  solid.name = 'gate.solid';
  hinge.add(solid);
  const card = new THREE.Object3D();
  card.name = 'gate.card';
  hinge.add(card);

  const solidMat = m.make({ lit: SOLID_LIT, bite: BITE.structure, grain: GRAIN.clean });
  // RULED 2026-12-03 (ERRATA): the flat gate is `BITE.diecut` 0.74, which is the bite that
  // reproduces §1.8's tabled `stub` shade `#544C8B` / L* 35.8.
  const cardMat = m.make({ lit: CARD_LIT, bite: BITE.diecut, grain: GRAIN.paper });

  const box = (
    w: number, h: number, d: number, at: [number, number, number], parent: THREE.Object3D,
    mat: THREE.Material, name: string,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.name = name;
    mesh.position.set(at[0], at[1], at[2]);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // ---- the standing gate --------------------------------------------------------------
  const solidMeshes = [
    box(LEG_W, LEG_H, LEG_W, [-LEG_X, LEG_H / 2, 0], solid, solidMat, 'gate.legL'),
    box(LEG_W, LEG_H, LEG_W, [LEG_X, LEG_H / 2, 0], solid, solidMat, 'gate.legR'),
    box(BEAM_W, BEAM_H, BEAM_D, [0, LEG_H + BEAM_H / 2, 0], solid, solidMat, 'gate.beam'),
  ];

  /**
   * The card. Under the hinge's +90° the frame's local −z is world +y, so a plate that is to
   * be 4 cm thick in WORLD y is 4 cm thick in LOCAL z, sitting at local z −0.02 so it lies
   * ON the road rather than 4 cm under it.
   */
  const cardMeshes = [
    box(LEG_W, LEG_H, CARD_T, [-LEG_X, LEG_H / 2, -CARD_T / 2], card, cardMat, 'gate.cardLegL'),
    box(LEG_W, LEG_H, CARD_T, [LEG_X, LEG_H / 2, -CARD_T / 2], card, cardMat, 'gate.cardLegR'),
    box(BEAM_W, BEAM_H, CARD_T, [0, LEG_H + BEAM_H / 2, -CARD_T / 2], card, cardMat, 'gate.cardBeam'),
  ];

  // ---- P1: the split-flap slot counter ------------------------------------------------
  const flap = document.createElement('canvas');
  flap.width = 256;
  flap.height = 128;
  const flapTex = new THREE.CanvasTexture(flap);
  flapTex.name = 'gate.counter';
  flapTex.colorSpace = THREE.SRGBColorSpace;
  const flapFront = { value: 1 };
  const counterMat = m.make({
    lit: CARD_LIT,
    bite: BITE.paper,
    grain: GRAIN.paper,
    decal: { map: flapTex, printFront: flapFront, s0: -1, s1: 0 },
  });
  // The plate sits proud of the leg's +Z face, facing the camera coming down the road.
  const counter = box(COUNTER_W, COUNTER_H, 0.08, [-LEG_X, COUNTER_Y, LEG_W / 2 + 0.04], solid, counterMat, 'gate.counterPlate');

  let counterDigits = '000';
  let counterK = 1;

  function drawFlap(): void {
    const ctx = flap.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, flap.width, flap.height);
    ctx.fillStyle = PRINT_INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = canvasFont('mono', 600, 48);
    // The flap's travel: the digits slide in from above and land as `k` reaches 1.
    const slide = (1 - THREE.MathUtils.clamp(counterK, 0, 1)) * (flap.height * 0.5);
    ctx.fillText(counterDigits, flap.width / 2, flap.height / 2 - slide);
    ctx.strokeStyle = PRINT_INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(8, flap.height / 2);
    ctx.lineTo(flap.width - 8, flap.height / 2);
    ctx.stroke();
    flapTex.needsUpdate = true;
  }
  drawFlap();
  void ensureCanvasFonts().then(drawFlap);

  // ---- outlines: one merged object per state -------------------------------------------
  function mergedOutline(meshes: THREE.Mesh[], parent: THREE.Object3D, name: string, width: number): LineSegments2 {
    const pts: number[] = [];
    const v = new THREE.Vector3();
    for (const mesh of meshes) {
      const edges = new THREE.EdgesGeometry(mesh.geometry, THRESHOLD_PROP_DEG);
      const a = edges.attributes.position;
      for (let i = 0; i < a.count; i += 1) {
        v.fromBufferAttribute(a, i).add(mesh.position);
        pts.push(v.x, v.y, v.z);
      }
      edges.dispose();
    }
    const geo = new LineSegmentsGeometry().setPositions(pts);
    const lines = new LineSegments2(geo, outlineMaterial(width, OUTLINE_HEX));
    lines.name = name;
    lines.renderOrder = 1;
    parent.add(lines);
    return lines;
  }

  const solidLines = mergedOutline(solidMeshes, solid, 'gate.outline.solid', WIDTH.prop);
  const cardLines = mergedOutline(cardMeshes, card, 'gate.outline.card', WIDTH.prop);

  // ---- anchors -------------------------------------------------------------------------
  const anchorAt = (name: string, parent: THREE.Object3D, at: [number, number, number]) => {
    const o = new THREE.Object3D();
    o.name = `gate.${name}`;
    o.position.set(at[0], at[1], at[2]);
    parent.add(o);
    return o;
  };
  const beamL = anchorAt('beamL', hinge, [-LEG_X, LEG_H + BEAM_H / 2, 0]);
  const beamR = anchorAt('beamR', hinge, [LEG_X, LEG_H + BEAM_H / 2, 0]);
  const legFootR = anchorAt('legFootR', hinge, [LEG_X, 0, 0]);
  const counterA = anchorAt('counter', hinge, [-LEG_X, COUNTER_Y, LEG_W / 2]);

  // ---- state ---------------------------------------------------------------------------
  let raise = 0;

  const setRaise = (k: number): void => {
    raise = THREE.MathUtils.clamp(k, 0, 1);
    const flat = raise <= 0;
    hinge.rotation.x = (1 - raise) * (Math.PI / 2);
    hinge.updateMatrix();
    solid.visible = !flat;
    card.visible = flat;
    // §1.3: no cast shadow while flat. The solid gate casts from the first frame it stands.
    for (const mesh of solidMeshes) mesh.castShadow = !flat;
    for (const mesh of cardMeshes) mesh.castShadow = false;
    counter.castShadow = false;
  };
  setRaise(0);

  const prop: KitBGateProp = {
    root,
    anchors: { beamL, beamR, legFootR, counter: counterA },
    outlines: solidLines,
    setRaise,
    setCounter(slot: number, k: number) {
      const next = String(Math.max(0, Math.floor(slot))).padStart(3, '0').slice(-3);
      counterK = k;
      if (next !== counterDigits || k < 1) {
        counterDigits = next;
        drawFlap();
      }
    },
    state() {
      return {
        raise,
        flat: raise <= 0,
        solidVisible: solid.visible,
        cardVisible: card.visible,
        castsShadow: solidMeshes[0].castShadow && solid.visible,
        hingeDeg: THREE.MathUtils.radToDeg(hinge.rotation.x),
      };
    },
    dispose() {
      for (const mesh of [...solidMeshes, ...cardMeshes, counter]) mesh.geometry.dispose();
      solidLines.geometry.dispose();
      cardLines.geometry.dispose();
      flapTex.dispose();
      root.clear();
    },
  };
  return prop;
}) satisfies CreateGate;
