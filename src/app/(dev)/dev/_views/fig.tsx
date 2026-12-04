'use client';
/**
 * src/app/(dev)/dev/_views/fig.tsx — owner `fig`'s harness, at `/dev/figure` and
 * `/dev/_views/fig`.
 *
 * THE ONE FILE `fig` ADDS TO THE DEV HARNESS (BUILD-PLAN §3: "each W1 owner adds **only**
 * `src/app/(dev)/dev/_views/<owner>.tsx`"). `core`'s `/dev/figure/page.tsx` parses `?who` and
 * `?T` into `window.__rcptFigure` and renders this through `ViewSlot`; everything else in the
 * query is read here.
 *
 *   ?who=caller|auditor|both   which figure(s) to build (the page defaults to caller)
 *   ?T=8.5                     path seconds, §2.5's own clock
 *   ?key=K1|K3|K5|M5|…         a DESIGN §3.1 camera key, parked (default: the key that frames
 *                              the chosen figure — K1 for the Caller, K5 for the Auditor)
 *   ?shot=1                    a STILL: no rAF, no wall clock, drift off. §2.4 rule 7's drift
 *                              is a wall-clock effect, so a still has none BY CONSTRUCTION
 *                              rather than by a timer that happens not to have ticked.
 *   ?park=1                    translate the figure so its chest sits on the key's own lookAt
 *                              point, keeping the key's distance and focal length. This is how
 *                              the Caller is read at K3/K5/M5 and the Auditor at K1: those
 *                              keys frame the other end of the road, and the accept is about
 *                              the figure's legibility at a key's FRAMING, not about who
 *                              happens to stand in that part of the world.
 *   ?close=1.6                 fig6: an INSPECTION camera, not a graded frame — the key's own
 *                              line of sight onto the chosen figure's chest, from this many
 *                              metres instead of the key's distance, same focal length. A 9 px
 *                              forearm at K2 is a 300 px forearm here, seen from the same side.
 *   ?focus=head&orbit=90       fig7: with `?close`, look at the head's centre (or `handL` /
 *                              `handR`'s origin, the wrist) instead of the chest, and swing the
 *                              key's line of sight about world up by `orbit` degrees (the
 *                              profile, the ear side). Inspection only.
 *   ?drift=1                   turn §2.4 rule 7's head drift ON even under `?shot` — the
 *                              POSITIVE CONTROL for the drift measurement, nothing else.
 *   ?grid=1                    draw a 1 cm reference grid on the pad plane.
 *   ?ids=1                     fig5's PART MASK: every figure part drawn flat in its own colour
 *                              (R = 16 + 8·part, G = 16 + 8·dominant bone, B = 255 Caller / 247
 *                              Auditor, see `ID_PARTS` and `rig.ts` `ALL_BONES`), no antialias,
 *                              no outline, no scaffolding, black behind. Pixel-aligned with the
 *                              same key's stage frame, so ERRATA 12-04 03:35 / 03:36 / 03:42's
 *                              "px of the head silhouette", "barrel px", "band px" are counted
 *                              against real masks instead of hand-drawn boxes.
 *   ?hide=band,pen             with `?ids=1`: leave the named parts out of the mask. Two masks,
 *                              one with a part and one without, give what that part covers and
 *                              what is BEHIND it — "band px outside the union of the hair and
 *                              cup silhouettes" is the first mask's band px that are black in
 *                              the second. Without `?ids`, it hides a DRAWN object instead
 *                              (`score`, `edges`, `body.silhouette`): the control for a layer.
 *
 * WHY THIS HARNESS AND NOT `/dev/stage?world=…`. `/dev/stage`'s worlds are owned by `kitA`,
 * `kitB` and `road`, none of which build a figure (rule 2 forbids me their files), and the
 * stage page renders a STILL and never ticks — measured: `--shots 3 --interval 300` against it
 * returns three byte-identical files. A drift measurement needs a clock I can step, so this
 * view owns one: `__rcptFig.step(ms)` advances the figure's wall clock by hand, which is both
 * deterministic and independent of whether the page is animating.
 *
 * ONE rAF. There is exactly one `requestAnimationFrame` here, it is not installed at all under
 * `?shot`, and nothing in this file touches `gsap.ticker` or `lenis.raf` (BUILD-PLAN §1
 * rule 9). The scene is scaffolding, not a deliverable: the ground plane, the desk slab and the
 * pad slab stand in for `road`'s ground and `kitA`'s desk so the figure has a floor to stand on
 * and a surface to write on.
 */
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { KEYS, FILM_GAUGE, distanceOf, nearFor } from '@/stage/camera/keys';
import type { CameraKey, KeyId } from '@/stage/types';
import {
  BITE, GRAIN, attachInkTextures, createMats, setStippleEnabled, sunDirFrom, syncSun,
} from '@/stage/materials/InkPaperMaterial';
import { setLineResolution } from '@/stage/materials/EdgeLines';
import { TIER_SHADOW_RES } from '@/stage/quality';
import { SHADOW_BIAS, SHADOW_NORMAL_BIAS, SUN_COLOR, SUN_INTENSITY, sunAt } from '@/stage/camera/light';
import {
  DESK_C, PAD_C, PAD_L, PAD_T, PAD_TOP_Y, PAD_W, PAD_YAW, TOP_D, TOP_T, TOP_W, TOP_Y,
} from '@/stage/kit/desk';
import { createFigure, seatedRest } from '@/stage/figure/buildPaper';
import type { PaperFigure } from '@/stage/figure/buildPaper';
import { AUDITOR, CALLER } from '@/stage/figure/cast';
import { auditorMoves, callerMoves } from '@/stage/figure/moves';
import { padLines, padToWorld, penTrack } from '@/stage/figure/pen';
import { PEN, PEN_AXIS } from '@/stage/figure/accessories';
import { ALL_BONES } from '@/stage/figure/rig';

type Who = 'caller' | 'auditor';

/** `?ids=1`: the part order of the mask's red channel. A part not listed here is index 31. */
export const ID_PARTS = [
  'torso', 'armL', 'armR', 'legL', 'legR', 'thumbL', 'thumbR',
  'hair', 'cupL', 'cupR', 'band', 'pen', 'penClip', 'visor', 'nose', 'garterL', 'garterR', 'pencil',
] as const;

/**
 * fig6 (ERRATA 2026-12-04 18:10, item 8): the sun is `camera/light.ts`'s, read, never copied. This
 * view used to carry §1.6's drift as written (az −18 → −137, elevation 10 → 37, one bezier), which
 * ERRATA 12-04 01:13 moved to kitC's start (`AZ_0` −15.4, `ELEV_0` 8.2) and 03:43 c pinned across
 * K3 (`AZ_PIN`): a crop taken here was lit by a sun the world no longer has. `sunAt`, the colour,
 * the intensity and both biases now come from the light rig itself.
 */
/** §1.3's ground: lit `#BDB5AE` at the ground bite. Scaffolding — `road` owns the real one. */
const GROUND_LIT = 0xbdb5ae;
/** The key that frames each figure in the world as §2.2 places it. */
const HOME_KEY: Record<Who, KeyId> = { caller: 'K1', auditor: 'K5' };

interface FigQuery {
  who: Who | 'both';
  T: number;
  key: KeyId | null;
  shot: boolean;
  park: boolean;
  drift: boolean;
  grid: boolean;
  ids: boolean;
  /** `?hide=band,pen`: parts left out of the `?ids=1` mask (an unoccluded silhouette). */
  hide: string[];
  /** `?close=1.6`: the key's own view of the figure, from this many metres (see `closeIn`). */
  close: number;
  /** fig7 `?focus=head|handL|handR`: with `?close`, inspect that bone instead of the chest. */
  focus: 'chest' | 'head' | 'handL' | 'handR';
  /** fig7 `?orbit=90`: with `?close`, swing the line of sight this many degrees about world up. */
  orbit: number;
}

function readQuery(): FigQuery {
  const handle = typeof window === 'undefined' ? undefined : window.__rcptFigure;
  const q = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
  const raw = q.get('who');
  const who: FigQuery['who'] = raw === 'both' ? 'both' : raw === 'auditor' ? 'auditor' : (handle?.who ?? 'caller');
  const tRaw = Number(q.get('T') ?? handle?.T ?? 0);
  const k = q.get('key');
  return {
    who,
    T: Number.isFinite(tRaw) ? tRaw : 0,
    key: k && k in KEYS ? (k as KeyId) : null,
    shot: q.has('shot'),
    park: q.get('park') === '1',
    drift: q.get('drift') === '1',
    grid: q.get('grid') === '1',
    ids: q.get('ids') === '1',
    hide: (q.get('hide') ?? '').split(',').filter(Boolean),
    close: Math.max(0, Number(q.get('close') ?? 0) || 0),
    focus: (['head', 'handL', 'handR'] as const).find((b) => b === q.get('focus')) ?? 'chest',
    orbit: Number(q.get('orbit') ?? 0) || 0,
  };
}

/** The joints DESIGN §2.7's accept (b) names, per side, as bone names. */
const JOINTS = [
  'chest', 'neck', 'head',
  'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'wristL', 'wristR',
  'hipL', 'hipR', 'kneeL', 'kneeR', 'ankleL', 'ankleR',
] as const;
const JOINT_BONE: Record<(typeof JOINTS)[number], string> = {
  chest: 'chest', neck: 'neck', head: 'head',
  shoulderL: 'upperArmL', shoulderR: 'upperArmR',
  elbowL: 'forearmL', elbowR: 'forearmR',
  wristL: 'handL', wristR: 'handR',
  hipL: 'thighL', hipR: 'thighR',
  kneeL: 'shinL', kneeR: 'shinR',
  ankleL: 'footL', ankleR: 'footR',
};

export interface FigProbe {
  who: FigQuery['who'];
  T: number;
  keyId: KeyId;
  /** Draw one frame. A still never draws any other way. */
  render(): void;
  /** §2.5's clock. Pure: the same T gives the same pose. */
  setT(T: number): void;
  /** Advance the WALL clock by `ms` and redraw — the only way this page animates. */
  step(ms: number): void;
  /** §2.4 rule 7's head drift. */
  drift(on: boolean): void;
  /** The inverted hull, for accept (d)'s with/without comparison. */
  hull(on: boolean): void;
  /** Break the hull's BackSide + renderOrder −1 — accept (d)'s positive control. */
  zfight(on: boolean): void;
  /** Hide the figure(s), leaving the scaffolding: the background plate a mask differences. */
  show(on: boolean): void;
  /** The score lines, same reason. */
  score(on: boolean): void;
  lod(level: 0 | 1 | 2): void;
  info(): { triangles: number; calls: number; w: number; h: number; dpr: number; programs: number };
  /** Per-figure triangle counts, hull excluded and included. */
  tris(): Record<string, { own: number; withHull: number; score: number; edges: number }>;
  /** The pen tip in world metres, and its height over the pad plane in mm. */
  pen(): { tip: [number, number, number]; abovePadMm: number; toTargetMm: number; down: boolean };
  /** The head bone's world origin in mm, and three probe points on the skull. */
  head(): { origin: [number, number, number]; crown: [number, number, number]; nose: [number, number, number] };
  /** `head()` differenced against the last `mark()`, in mm — the drift instrument. */
  mark(): void;
  headDeltaMm(): { origin: number; crown: number; nose: number; max: number };
  driftDeg(): [number, number];
  /** The figure's projected box in DEVICE pixels, padded by its own ring radius. */
  box(who?: Who): { x: number; y: number; w: number; h: number };
  /** Every joint of accept (b), in DEVICE pixels. */
  joints(who?: Who): Record<string, [number, number]>;
  /**
   * fig2: the accessory landmarks the 1b-b art pass's checks name, each as
   * `[px, py, wx, wy, wz]` (device pixels, then world metres): the head centre, the cup
   * centres, the crown, the nose and visor-brim tips (their most-forward vertex in head
   * space), and the pen's tip and back end. Absent ones are omitted.
   */
  acc(who?: Who): Record<string, [number, number, number, number, number]>;
  activeAt(T: number): string[];
}

declare global {
  var __rcptFig: FigProbe | undefined;
}

export default function FigView() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const q = readQuery();
    const keyId = q.key ?? HOME_KEY[q.who === 'both' ? 'caller' : q.who];
    const key: CameraKey = KEYS[keyId];

    // ---- renderer -------------------------------------------------------
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: !q.ids, alpha: false });
    renderer.setPixelRatio(dpr);
    const size = () => ({ w: window.innerWidth, h: window.innerHeight });
    let { w, h } = size();
    renderer.setSize(w, h, false);
    renderer.shadowMap.enabled = true;
    // three 0.187 removed PCFSoftShadowMap; PCFShadowMap is what it falls back to anyway.
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setClearColor(0xeceae4, 1);
    setLineResolution(w, h, dpr);

    const scene = new THREE.Scene();
    scene.name = 'figView';
    const mats = createMats();
    attachInkTextures();
    setStippleEnabled(true);

    // ---- camera: §3.1's key, parked -------------------------------------
    const camera = new THREE.PerspectiveCamera(50, w / h, 0.05, key.far);
    camera.filmGauge = FILM_GAUGE;
    if (key.up) camera.up.set(key.up[0], key.up[1], key.up[2]);
    camera.position.set(key.pos[0], key.pos[1], key.pos[2]);
    camera.near = nearFor(distanceOf(key));
    camera.setFocalLength(key.f);
    camera.lookAt(key.look[0], key.look[1], key.look[2]);
    camera.updateMatrixWorld(true);

    // ---- the sun --------------------------------------------------------
    const light = new THREE.DirectionalLight(SUN_COLOR, SUN_INTENSITY);
    light.castShadow = true;
    light.shadow.bias = SHADOW_BIAS;
    light.shadow.normalBias = SHADOW_NORMAL_BIAS;
    light.shadow.mapSize.set(TIER_SHADOW_RES.high, TIER_SHADOW_RES.high);
    scene.add(light, light.target);

    /** `?close`: the inspected chest, which also centres the sun's shadow box. */
    let closeFocus: THREE.Vector3 | null = null;
    const placeSun = (T: number) => {
      const { azDeg, elevDeg } = sunAt(T);
      const dir = sunDirFrom(azDeg, elevDeg);
      const focus = closeFocus ?? new THREE.Vector3(key.look[0], key.look[1], key.look[2]);
      light.target.position.copy(focus);
      light.position.copy(focus).addScaledVector(dir, 40);
      light.target.updateMatrixWorld(true);
      light.updateMatrixWorld(true);
      const cam = light.shadow.camera;
      cam.left = -3; cam.right = 3; cam.bottom = -3; cam.top = 3;
      cam.near = 0.5; cam.far = 80;
      cam.updateProjectionMatrix();
      syncSun(light);
    };

    // ---- scaffolding: ground, desk, pad ---------------------------------
    const scaffold: THREE.Mesh[] = [];
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(600, 600),
      mats.make({ lit: GROUND_LIT, bite: BITE.ground, grain: GRAIN.paper }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    scaffold.push(ground);

    const deskTop = new THREE.Mesh(
      new THREE.BoxGeometry(TOP_W, TOP_T, TOP_D),
      mats.make({ lit: 0xcfc7bd, bite: BITE.structure, grain: GRAIN.paper }),
    );
    deskTop.position.set(DESK_C.x, TOP_Y - TOP_T / 2, DESK_C.z);
    deskTop.receiveShadow = true;
    scene.add(deskTop);
    scaffold.push(deskTop);

    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(PAD_W, PAD_T, PAD_L),
      mats.make({ lit: 0xf4f1e8, bite: BITE.paper, grain: GRAIN.paper }),
    );
    pad.position.set(PAD_C.x, PAD_TOP_Y - PAD_T / 2, PAD_C.z);
    pad.rotation.y = PAD_YAW;
    pad.receiveShadow = true;
    scene.add(pad);
    scaffold.push(pad);

    // §2.6 writes on the pad's TOP surface, so the pad plane is PAD_TOP_Y.
    const padMatrix = padToWorld({ ...PAD_C, y: PAD_TOP_Y }, PAD_YAW, PAD_W, PAD_L);
    const track = penTrack(padLines(), 7.4, padMatrix);

    let grid: THREE.LineSegments | null = null;
    if (q.grid) {
      const pts: number[] = [];
      for (let i = 0; i <= 21; i += 1) {
        const u = i * 0.01;
        pts.push(u, 0.0005, 0, u, 0.0005, -0.30);
      }
      for (let j = 0; j <= 30; j += 1) {
        const v = j * 0.01;
        pts.push(0, 0.0005, -v, 0.21, 0.0005, -v);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      grid = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xb8b2c6 }));
      grid.applyMatrix4(padMatrix);
      scene.add(grid);
    }

    // ---- the figures ----------------------------------------------------
    const figures = new Map<Who, PaperFigure>();
    const build = (who: Who) => {
      const f = createFigure(who === 'caller' ? CALLER : AUDITOR, mats) as PaperFigure;
      if (who === 'caller') {
        seatedRest(f, padMatrix);
        f.schedule(callerMoves(padMatrix));
      } else {
        f.schedule(auditorMoves());
      }
      f.setDrift(q.drift);
      scene.add(f.root);
      figures.set(who, f);
    };
    if (q.who === 'both') { build('caller'); build('auditor'); } else build(q.who);
    const primary: Who = q.who === 'auditor' ? 'auditor' : 'caller';

    /**
     * `?park=1`: slide the figure along the ground so its chest lands on the key's lookAt
     * point. The figure's own pose, scale and yaw are untouched — only `root.position` moves,
     * so the distance to the camera and the key's focal length are exactly the key's own.
     */
    const park = () => {
      if (!q.park) return;
      for (const [, f] of figures) {
        f.bones.chest.updateWorldMatrix(true, false);
        const chest = new THREE.Vector3().setFromMatrixPosition(f.bones.chest.matrixWorld);
        const want = new THREE.Vector3(key.look[0], chest.y, key.look[2]);
        f.root.position.add(want.sub(chest));
        f.root.updateMatrixWorld(true);
      }
    };

    /**
     * `?close=<m>`: put the camera on the line from the primary figure's chest to the key's own
     * position, `close` metres out, looking at the chest. The figure is seen from exactly the
     * key's side (the angle a forearm projects at is the key's, to the parallax of the shorter
     * throw), large enough to see a seam. Nothing graded is read from it.
     */
    const closeIn = () => {
      if (q.close <= 0) return;
      const f = figures.get(primary);
      if (!f) return;
      // fig7: `?focus=head` looks at the head's ovoid centre (bone-local y 0.11, §2.2) and
      // `?orbit=<deg>` swings the key's line of sight about world up — the face's profile and
      // the ear side, seen from where no key stands. Inspection only, like `?close` itself.
      const bone = f.bones[q.focus];
      bone.updateWorldMatrix(true, false);
      const chest = q.focus === 'head'
        ? new THREE.Vector3(0, 0.11, 0).applyMatrix4(bone.matrixWorld)
        : new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld);
      const dir = new THREE.Vector3(key.pos[0], key.pos[1], key.pos[2]).sub(chest).normalize();
      if (q.orbit) dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(q.orbit));
      camera.position.copy(chest).addScaledVector(dir, q.close);
      camera.near = 0.05;
      camera.lookAt(chest);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      closeFocus = chest;
    };

    const apply = (T: number) => {
      for (const [, f] of figures) f.setTime(T);
      park();
      closeIn();
      placeSun(T);
    };

    let T = q.T;
    apply(T);

    /**
     * `?ids=1`. The authoring parts (`buildPaper.ts`: still in the graph, on `PARTS_LAYER`) are
     * the mask: each becomes a non-indexed copy of itself with ONE flat colour per triangle (its
     * first vertex's dominant bone), drawn unlit and unconverted; everything else is hidden.
     */
    const idDisposables: Array<{ dispose(): void }> = [];
    const enterIds = () => {
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.shadowMap.enabled = false;
      renderer.setClearColor(0x000000, 1);
      for (const s of scaffold) s.visible = false;
      if (grid) grid.visible = false;
      const idMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false });
      idDisposables.push(idMat);
      for (const [who, f] of figures) {
        const prefix = `${f.spec.id}.`;
        f.root.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh && !(o as THREE.Line).isLine) return;
          const part = o.name.startsWith(prefix) ? o.name.slice(prefix.length) : o.name;
          const isPart = mesh.isMesh && !part.includes('.') && part !== 'body'
            && !(mesh.material as THREE.ShaderMaterial | undefined)?.uniforms?.uWidthPx
            && mesh.geometry.getAttribute('position') !== undefined
            && !(mesh.geometry as THREE.BufferGeometry & { isLineSegmentsGeometry?: boolean }).isLineSegmentsGeometry;
          if (!isPart || q.hide.includes(part)) { o.visible = false; return; }
          const pi = (ID_PARTS as readonly string[]).indexOf(part);
          const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
          g.clearGroups();
          const n = g.getAttribute('position').count;
          const col = new Uint8Array(n * 3);
          const si = g.getAttribute('skinIndex'); const sw = g.getAttribute('skinWeight');
          const sk = (mesh as THREE.SkinnedMesh).skeleton;
          for (let t = 0; t < n; t += 3) {
            let bi = 0;
            if (si && sw && sk) {
              let best = -1;
              for (let k = 0; k < 4; k += 1) {
                const wgt = sw.getComponent(t, k);
                if (wgt > best) { best = wgt; bi = si.getComponent(t, k); }
              }
              const bn = sk.bones[bi]?.name ?? '';
              bi = Math.max(0, (ALL_BONES as string[]).indexOf(bn.startsWith(prefix) ? bn.slice(prefix.length) : bn));
            }
            for (let k = 0; k < 3; k += 1) {
              col[(t + k) * 3] = 16 + 8 * (pi < 0 ? 31 : pi);
              col[(t + k) * 3 + 1] = 16 + 8 * bi;
              col[(t + k) * 3 + 2] = who === 'caller' ? 255 : 247;
            }
          }
          g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
          idDisposables.push(g);
          mesh.geometry = g;
          mesh.material = idMat;
          mesh.layers.set(0);
          mesh.visible = true;
        });
      }
    };
    if (q.ids) enterIds();
    else if (q.hide.length > 0) {
      // Outside the mask, `?hide=` takes a DRAWN object out of the frame: `score`, `edges`,
      // `body`, `body.silhouette`. A frame with and one without is a layer's positive control.
      for (const [, f] of figures) {
        for (const h of q.hide) {
          const o = f.root.getObjectByName(`${f.spec.id}.${h}`);
          if (o) o.visible = false;
        }
      }
    }

    // ---- the probe ------------------------------------------------------
    const v = new THREE.Vector3();
    const toPx = (p: THREE.Vector3): [number, number] => {
      const n = p.clone().project(camera);
      return [(n.x * 0.5 + 0.5) * w * dpr, (1 - (n.y * 0.5 + 0.5)) * h * dpr];
    };
    const headPoints = (f: PaperFigure) => {
      f.bones.head.updateWorldMatrix(true, false);
      const m = f.bones.head.matrixWorld;
      const hh = f.spec.headHeight;
      return {
        origin: new THREE.Vector3(0, 0, 0).applyMatrix4(m),
        crown: new THREE.Vector3(0, hh, 0).applyMatrix4(m),
        nose: new THREE.Vector3(0, hh * 0.45, hh * 0.52).applyMatrix4(m),
      };
    };
    const mm = (p: THREE.Vector3): [number, number, number] => [p.x * 1000, p.y * 1000, p.z * 1000];
    let marked: ReturnType<typeof headPoints> | null = null;

    const draw = () => { renderer.render(scene, camera); };

    const probe: FigProbe = {
      who: q.who,
      T,
      keyId,
      render: draw,
      setT(next) { T = next; probe.T = next; apply(next); draw(); },
      step(ms) {
        for (const [, f] of figures) f.update(ms / 1000);
        draw();
      },
      drift(on) { for (const [, f] of figures) f.setDrift(on); },
      hull(on) {
        for (const [, f] of figures) {
          f.root.traverse((o) => {
            const mat = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
            if (mat && !Array.isArray(mat) && mat.uniforms?.uWidthPx && (o as THREE.Mesh).isMesh) {
              o.visible = on;
            }
          });
        }
        draw();
      },
      show(on) {
        for (const [, f] of figures) f.root.visible = on;
        draw();
      },
      zfight(on) {
        // THE POSITIVE CONTROL for accept (d). `mat`'s Silhouette.ts draws the hull BackSide at
        // renderOrder −1 precisely so it cannot fight the mesh; this breaks exactly those two
        // properties on the live material, so the instrument can be shown to catch the defect
        // it reports absent. It touches no file of `mat`'s — only the instance in this page.
        for (const [, f] of figures) {
          f.root.traverse((o) => {
            const mat = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
            if (!mat || Array.isArray(mat) || !mat.uniforms?.uWidthPx) return;
            mat.side = on ? THREE.FrontSide : THREE.BackSide;
            mat.needsUpdate = true;
            o.renderOrder = on ? 0 : -1;
            // A LATERAL screen offset (which is all uWidthPx does) leaves the depths exactly
            // equal, and equal depths resolve deterministically — no fight. 2e-4 of scale
            // (0.36 mm on a 1.8 m figure) is not a fight either: it puts the hull cleanly in
            // FRONT and paints the figure solid ink. Real z-fighting needs the two surfaces
            // WITHIN the depth buffer's own precision, so the control is 2e-6 — 3.6 µm, far
            // below the ~0.3 mm a 24-bit buffer resolves at these distances.
            o.scale.setScalar(on ? 1.000002 : 1);
          });
        }
        draw();
      },
      score(on) {
        for (const [, f] of figures) {
          f.root.traverse((o) => { if (o.name.endsWith('.score')) o.visible = on; });
        }
        draw();
      },
      lod(level) { for (const [, f] of figures) f.setLod(level); draw(); },
      info() {
        const i = renderer.info;
        return {
          triangles: i.render.triangles,
          calls: i.render.calls,
          w, h, dpr,
          programs: i.programs?.length ?? 0,
        };
      },
      tris() {
        const out: Record<string, { own: number; withHull: number; score: number; edges: number }> = {};
        for (const [who, f] of figures) {
          out[who] = {
            own: f.triangles, withHull: f.trianglesWithHull, score: f.scoreSegments, edges: f.edgeSegments,
          };
        }
        return out;
      },
      pen() {
        const f = figures.get('caller');
        if (!f) return { tip: [0, 0, 0], abovePadMm: 0, toTargetMm: 0, down: false };
        const tip = f.penTip(v.clone());
        const p = track.progress(T);
        return {
          tip: [tip.x, tip.y, tip.z],
          abovePadMm: (tip.y - PAD_TOP_Y) * 1000,
          toTargetMm: tip.distanceTo(track.target(T)) * 1000,
          down: p.down,
        };
      },
      head() {
        const f = figures.get(primary)!;
        const p = headPoints(f);
        return { origin: mm(p.origin), crown: mm(p.crown), nose: mm(p.nose) };
      },
      mark() { marked = headPoints(figures.get(primary)!); },
      headDeltaMm() {
        const f = figures.get(primary)!;
        const now = headPoints(f);
        if (!marked) return { origin: 0, crown: 0, nose: 0, max: 0 };
        const d = {
          origin: now.origin.distanceTo(marked.origin) * 1000,
          crown: now.crown.distanceTo(marked.crown) * 1000,
          nose: now.nose.distanceTo(marked.nose) * 1000,
        };
        return { ...d, max: Math.max(d.origin, d.crown, d.nose) };
      },
      driftDeg() { return figures.get(primary)!.driftOffset(); },
      box(which) {
        const f = figures.get(which ?? primary)!;
        let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
        const pad2 = 0.12;   // the largest ring radius plus the hair/visor profile
        for (const name of Object.keys(f.bones)) {
          const b = f.bones[name as keyof typeof f.bones];
          b.updateWorldMatrix(true, false);
          const c = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
          for (const dx of [-pad2, pad2]) {
            for (const dy of [-pad2, pad2]) {
              for (const dz of [-pad2, pad2]) {
                const [px, py] = toPx(new THREE.Vector3(c.x + dx, c.y + dy, c.z + dz));
                x0 = Math.min(x0, px); x1 = Math.max(x1, px);
                y0 = Math.min(y0, py); y1 = Math.max(y1, py);
              }
            }
          }
        }
        return { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
      },
      joints(which) {
        const f = figures.get(which ?? primary)!;
        const out: Record<string, [number, number]> = {};
        for (const j of JOINTS) {
          const b = f.bones[JOINT_BONE[j] as keyof typeof f.bones];
          if (!b) continue;
          b.updateWorldMatrix(true, false);
          out[j] = toPx(new THREE.Vector3().setFromMatrixPosition(b.matrixWorld));
        }
        return out;
      },
      acc(which) {
        const f = figures.get(which ?? primary)!;
        const id = f.spec.id;
        const out: Record<string, [number, number, number, number, number]> = {};
        const put = (k: string, p: THREE.Vector3) => { out[k] = [...toPx(p), p.x, p.y, p.z]; };
        const named = (n: string) => f.root.getObjectByName(`${id}.${n}`) as THREE.Mesh | undefined;
        f.root.updateMatrixWorld(true);
        const hc = f.root.getObjectByName(`${id}.headCentre`);
        if (hc) put('headCentre', new THREE.Vector3().setFromMatrixPosition(hc.matrixWorld));
        put('crown', new THREE.Vector3().setFromMatrixPosition(f.sockets['head.top'].matrixWorld));
        const centre = (m: THREE.Mesh) => {
          m.geometry.computeBoundingBox();
          return m.geometry.boundingBox!.getCenter(new THREE.Vector3()).applyMatrix4(m.matrixWorld);
        };
        const front = (m: THREE.Mesh) => {
          const pos = m.geometry.getAttribute('position');
          let best = -Infinity; const p = new THREE.Vector3(); const q = new THREE.Vector3();
          for (let i = 0; i < pos.count; i += 1) {
            q.fromBufferAttribute(pos, i);
            if (q.z > best) { best = q.z; p.copy(q); }
          }
          return p.applyMatrix4(m.matrixWorld);
        };
        for (const n of ['cupL', 'cupR']) { const m = named(n); if (m) put(n, centre(m)); }
        const nose = named('nose'); if (nose) put('noseTip', front(nose));
        const visor = named('visor'); if (visor) put('brimTip', front(visor));
        const pen = named('pen');
        if (pen) {
          put('penTip', new THREE.Vector3().setFromMatrixPosition(pen.matrixWorld));
          put('penBack', PEN_AXIS.clone().multiplyScalar(-PEN.len).applyMatrix4(pen.matrixWorld));
        }
        return out;
      },
      activeAt(at) { return figures.get(primary)!.activeAt(at); },
    };
    window.__rcptFig = probe;

    // ---- the one rAF, and not even that under `?shot` -------------------
    let raf = 0;
    let last = 0;
    if (!q.shot) {
      const tick = (now: number) => {
        const dt = last ? (now - last) / 1000 : 0;
        last = now;
        for (const [, f] of figures) f.update(dt);
        draw();
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    } else {
      draw();
    }

    const onResize = () => {
      ({ w, h } = size());
      renderer.setSize(w, h, false);
      camera.aspect = h > 0 ? w / h : 1;
      camera.setFocalLength(key.f);
      camera.updateProjectionMatrix();
      setLineResolution(w, h, dpr);
      draw();
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      if (raf) cancelAnimationFrame(raf);
      delete window.__rcptFig;
      for (const [, f] of figures) f.dispose();
      for (const s of scaffold) s.geometry.dispose();
      for (const d of idDisposables) d.dispose();
      grid?.geometry.dispose();
      renderer.dispose();
      scene.clear();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', display: 'block' }}
    />
  );
}
