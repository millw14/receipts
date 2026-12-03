/**
 * src/stage/kit/stamp.ts — THE STAMP. Owner `kitB`. DESIGN §1.3, §4.6.
 *
 * ```
 * Body    5.4 × 3.0 × 1.8, `printer`, uBite 0.94
 * Knob    r 1.1
 * Die     5.0 × 0.35 × 1.6, face carries `ON RECORD` IN MIRROR
 * Rod     telescoping, r 0.25, from the gate's beam at (0, 15.0, 26) down to the body
 * Rest    die bottom at y 5.5          Contact  die bottom at y 0.06
 * Slam    T 18.9, 0.30 path-s on `--r-ease-slam`; squash 0.94 for 0.06 path-s at contact
 * Lift    T 19.5–20.4 on `--r-ease-pen`
 * ```
 *
 * `setDrop(k)` is PURE in k, which is the whole reason the easing is not in here: the slam's
 * `cubic-bezier(.6,0,.95,.45)` and the lift's `pen` are `cam`'s `timeline/chapters.ts`, and a
 * prop that eased its own k would ease it twice.
 *
 * THE SQUASH CONSERVES VOLUME. `setSquash(0.94)` scales the body and die by 0.94 in y and by
 * 1/√0.94 in x and z, so the die spreads as it is pressed instead of simply getting shorter —
 * and so the die's printed face still covers the 5.0 × 1.6 imprint `kitA` reveals under it.
 * The y scale is applied about the DIE'S BOTTOM, not the group's origin, or a 6 % squash
 * would lift the die 0.33 m off the tape on the frame it is supposed to be touching it.
 */
import * as THREE from 'three';
import { BITE, GRAIN } from '../materials/InkPaperMaterial';
import { OUTLINE_HEX, THRESHOLD_PROP_DEG, WIDTH, outlineMaterial } from '../materials/EdgeLines';
import { LineSegments2 } from '../materials/lines/LineSegments2';
import { LineSegmentsGeometry } from '../materials/lines/LineSegmentsGeometry';
import { PRINT_INK, canvasFont, ensureCanvasFonts } from '../textures/canvasText';
import type { CreateStamp, Mats, StampProp } from '../types';

export const STAMP_Z = 26;
export const BODY_W = 5.4;
export const BODY_H = 3.0;
export const BODY_D = 1.8;
export const KNOB_R = 1.1;
export const DIE_W = 5.0;
export const DIE_H = 0.35;
export const DIE_D = 1.6;
export const ROD_R = 0.25;
/** DESIGN §1.3: rest has the DIE BOTTOM at y 5.5; contact puts it at y 0.06. */
export const REST_Y = 5.5;
export const CONTACT_Y = 0.06;
/** The gate's beam underside — where the telescoping rod hangs from (DESIGN §1.3). */
export const BEAM_Y = 15.0;
/** DESIGN §4.6: "squashes to 0.94 for 0.06 s". */
export const SQUASH = 0.94;

const SOLID_LIT = '#D8D3CC';

export interface KitBStampProp extends StampProp {
  /** The measured state BUILD-PLAN §5's "stamp die at y 0.06, squash .94" reads. */
  state(): { drop: number; dieBottomY: number; squash: number; rodLength: number };
}

/**
 * `satisfies CreateStamp` rather than `: CreateStamp`: the frozen contract type is checked in
 * full, and the richer return type survives for the dev harness and the acceptance
 * read-outs. Annotating the const would widen every caller back to the contract.
 */
export const createStamp = ((m: Mats): KitBStampProp => {
  const root = new THREE.Object3D();
  root.name = 'stamp';
  root.position.set(0, 0, STAMP_Z);

  const mat = m.make({ lit: SOLID_LIT, bite: BITE.structure, grain: GRAIN.clean });

  /**
   * `head` is translated so that its ORIGIN is the die's bottom face. Everything inside is
   * authored upward from 0, which is what makes both the drop (`head.position.y`) and the
   * squash (`head.scale.y` about the same origin) read directly off DESIGN's numbers.
   */
  const head = new THREE.Object3D();
  head.name = 'stamp.head';
  root.add(head);

  const meshes: THREE.Mesh[] = [];
  const box = (w: number, h: number, d: number, y: number, name: string): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.name = name;
    mesh.position.set(0, y, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    head.add(mesh);
    meshes.push(mesh);
    return mesh;
  };

  const die = box(DIE_W, DIE_H, DIE_D, DIE_H / 2, 'stamp.die');
  const body = box(BODY_W, BODY_H, BODY_D, DIE_H + BODY_H / 2, 'stamp.body');

  const knob = new THREE.Mesh(new THREE.SphereGeometry(KNOB_R, 16, 10), mat);
  knob.name = 'stamp.knob';
  knob.position.set(0, DIE_H + BODY_H + KNOB_R * 0.6, 0);
  knob.castShadow = true;
  knob.receiveShadow = true;
  head.add(knob);

  // ---- the die's printed face: `ON RECORD`, mirrored ----------------------------------
  const face = document.createElement('canvas');
  face.width = 512;
  face.height = 160;
  const faceTex = new THREE.CanvasTexture(face);
  faceTex.name = 'stamp.dieFace';
  faceTex.colorSpace = THREE.SRGBColorSpace;
  const faceFront = { value: 1 };
  const faceMat = m.make({
    lit: SOLID_LIT,
    bite: BITE.structure,
    grain: GRAIN.clean,
    decal: { map: faceTex, printFront: faceFront, s0: -1, s1: 0 },
  });

  function drawFace(): void {
    const ctx = face.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, face.width, face.height);
    ctx.save();
    // IN MIRROR. A stamp die reads backwards; the imprint `kitA` reveals on the tape reads
    // forwards. `ctx.scale(-1, 1)` about the canvas centre is the mirror.
    ctx.translate(face.width, 0);
    ctx.scale(-1, 1);
    ctx.fillStyle = PRINT_INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = canvasFont('stencil', 800, 64);
    ctx.fillText('ON RECORD', face.width / 2, face.height / 2);
    ctx.restore();
    faceTex.needsUpdate = true;
  }
  drawFace();
  void ensureCanvasFonts().then(drawFace);

  // A separate quad just under the die, so the face carries the decal and the die's other
  // five faces do not. 2 triangles.
  const faceQuad = new THREE.Mesh(new THREE.PlaneGeometry(DIE_W * 0.96, DIE_D * 0.96), faceMat);
  faceQuad.name = 'stamp.dieFaceQuad';
  faceQuad.rotation.x = Math.PI / 2;        // face DOWN, toward the tape
  faceQuad.position.set(0, -0.002, 0);
  faceQuad.castShadow = false;
  faceQuad.receiveShadow = false;
  head.add(faceQuad);

  // ---- the telescoping rod -------------------------------------------------------------
  // Authored as a unit cylinder from y 0..1 and scaled in y, so one geometry carries every
  // extension. It hangs from the beam, so it lives on the ROOT and not on the head.
  const rodGeo = new THREE.CylinderGeometry(ROD_R, ROD_R, 1, 12, 1, true);
  rodGeo.translate(0, 0.5, 0);
  const rod = new THREE.Mesh(rodGeo, mat);
  rod.name = 'stamp.rod';
  rod.castShadow = true;
  rod.receiveShadow = true;
  root.add(rod);

  // ---- outline --------------------------------------------------------------------------
  const pts: number[] = [];
  const v = new THREE.Vector3();
  for (const mesh of [die, body]) {
    const edges = new THREE.EdgesGeometry(mesh.geometry, THRESHOLD_PROP_DEG);
    const a = edges.attributes.position;
    for (let i = 0; i < a.count; i += 1) {
      v.fromBufferAttribute(a, i).add(mesh.position);
      pts.push(v.x, v.y, v.z);
    }
    edges.dispose();
  }
  const lineGeo = new LineSegmentsGeometry().setPositions(pts);
  const lines = new LineSegments2(lineGeo, outlineMaterial(WIDTH.prop, OUTLINE_HEX));
  lines.name = 'stamp.outline';
  lines.renderOrder = 1;
  head.add(lines);

  // ---- anchors --------------------------------------------------------------------------
  const anchorAt = (name: string, parent: THREE.Object3D, at: [number, number, number]) => {
    const o = new THREE.Object3D();
    o.name = `stamp.${name}`;
    o.position.set(at[0], at[1], at[2]);
    parent.add(o);
    return o;
  };
  // `mid` rides the head (the die's own mid-height); `rest` and `contact` are fixed marks.
  const mid = anchorAt('mid', head, [0, DIE_H + BODY_H / 2, 0]);
  const rest = anchorAt('rest', root, [0, REST_Y, 0]);
  const contact = anchorAt('contact', root, [0, CONTACT_Y, 0]);

  // ---- state ----------------------------------------------------------------------------
  let drop = 0;
  let squash = 1;

  function apply(): void {
    const y = THREE.MathUtils.lerp(REST_Y, CONTACT_Y, drop);
    head.position.y = y;
    head.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
    head.updateMatrix();
    // The rod spans the beam's underside down to the top of the squashed head.
    const headTop = y + (DIE_H + BODY_H) * squash;
    rod.position.y = headTop;
    rod.scale.set(1, Math.max(BEAM_Y - headTop, 0.001), 1);
    rod.updateMatrix();
  }

  const prop: KitBStampProp = {
    root,
    anchors: { mid, rest, contact },
    outlines: lines,
    setDrop(k: number) {
      drop = THREE.MathUtils.clamp(k, 0, 1);
      apply();
    },
    setSquash(s: number) {
      squash = THREE.MathUtils.clamp(s, 0.5, 1);
      apply();
    },
    state() {
      return {
        drop,
        dieBottomY: head.position.y,
        squash,
        rodLength: rod.scale.y,
      };
    },
    dispose() {
      for (const mesh of meshes) mesh.geometry.dispose();
      knob.geometry.dispose();
      faceQuad.geometry.dispose();
      rodGeo.dispose();
      lineGeo.dispose();
      faceTex.dispose();
      root.clear();
    },
  };

  apply();
  return prop;
}) satisfies CreateStamp;
