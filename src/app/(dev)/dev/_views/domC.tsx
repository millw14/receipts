'use client';
/**
 * src/app/(dev)/dev/_views/domC.tsx — `domC`'s dev view. Owner `domC`.
 *
 * Served at `/dev/_views/domC?section=spike|spike-flow|manifesto|plies|footer`. BUILD-PLAN §5's domC row
 * names `/dev/window?section=…`, but `dev/window/page.tsx` is `core`'s and renders
 * `<ViewSlot owner="domA" />`, so that URL shows domA's window and none of this. The accept is
 * run here and the substitution is reported (REQUESTS).
 *
 * WHAT IS REAL AND WHAT IS A STAND-IN, said once so no shot is mistaken for the integrated
 * intro:
 *   - the SPIKE is real: `kitB`'s `_worlds/kitb.ts` (the shipped `createSpike`, its springs,
 *     its public `flick`, and `anchors.set('spikeTop', spike.slipTop)`), on the real `Stage`,
 *     driven by the real ladder and the real `Director` on the stage's one rAF;
 *   - the camera is whatever `kitb`'s rig gives at the ladder's T. K7 is under `cam`'s
 *     re-solve (ERRATA 16:05), so the spike's framing here is not graded by this view;
 *   - the PAPER WINDOW is a stand-in (domA owns `PaperWindow`): four `--r-paper` panels around
 *     the `textL` hole from `HOLE_CELLS`, and `stage.setHole()` set to the same rect, so
 *     `project('spikeTop').visible` means "inside the hole" exactly as it will in the intro;
 *   - the COPY is DESIGN §4.11 / §4.12 / §4.13 / §4.14 verbatim, passed as props, because
 *     `intro/copy.ts` is `domB`'s file and does not exist on this branch;
 *   - the LEADERBOARD rows on `section=plies` are SYNTHETIC rows that exist only in this file;
 *     `?empty=1` shows the empty state the intro ships when `top5` is empty.
 *
 * `window.__domC` exposes the measurements the row asks for, computed IN PAGE:
 *   tip()          the leader's drawn tip vs `__rcpt.project('spikeTop')`, in px
 *   flick(i?)      a HITTING public flick (ray from the camera through slip 24), 6 steps,
 *                  then the tip after the Director has redrawn
 *   literal()      the row's literal `flick(new THREE.Ray(), 4.5)` eval, for the dispute
 *   hidden()       hole moved off the anchor → group opacity; hole restored → opacity
 *   setV(v)        pin the ladder V (default 16.744 = `7b` p 0.84, the hold after the leader)
 */
import ScrollTrigger from 'gsap/ScrollTrigger';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type * as THREE from 'three';
import { installDebug, uninstallDebug } from '@/stage/debug';
import { readFlags } from '@/stage/quality';
import { disposeStage, getStage } from '@/stage/Stage';
import { createCameraRig, disposeDirector, getDirector } from '@/stage/stub';
import { createLoadRegistry } from '@/stage/loadRegistry';
import { storyFrom } from '@/stage/story';
import { createLadder } from '@/stage/timeline/ladder';
import { HOLE_CELLS } from '@/stage/camera/keys';
import { INTRO_SHOT } from '@/stage/types';
import type { World } from '@/stage/types';
import { LEDGER_LEAN_PATH } from '@/design/tokens';
import { SpikeCard, type SpikeCardCopy } from '@/intro/SpikeCard';
import { IntroFooter, type IntroFooterCopy } from '@/intro/IntroFooter';
import { ManifestoTape } from '@/intro/ManifestoTape';
import { Plies, type PliesCopy } from '@/intro/Plies';
import type { FaqItem } from '@/intro/Faq';
import { ProofExplorer } from '@/components/home/ProofExplorer';
import { SPIKE_SLIP_NAMES } from '@/stage/kit/spike';
import type { LeaderRow } from '@/stage/types';

// ---------------------------------------------------------------------------
// DESIGN §4 copy, verbatim
// ---------------------------------------------------------------------------

const SPIKE_COPY: SpikeCardCopy = {
  eyebrow: "don't trust. verify.",
  title: ['Proven, not', 'promised.'],
  body: [
    'Memos already prove what you said and when. The optional ledger can keep your calls in an append-only Solana program written in Lean 4 and compiled to sBPF with lean-svm: 25 machine-checked theorems, zero ',
    { code: 'sorry' },
    '. ',
    { strong: 'Not deployed yet; tested end to end on a local validator.' },
  ],
  lines: [
    { label: 'THEOREMS', value: 25 },
    { label: 'SORRY', value: 0 },
  ],
  cta: 'Read Ledger.lean',
  marginalia: "ok. that's actually checkable.",
};

const FOOTER_COPY: IntroFooterCopy = {
  title: 'Make the call.',
  cta: 'Open the app',
  smallPrint: [
    'RETURN POLICY: NONE. ALL CALLS ARE FINAL.',
    'People make the calls. The chain keeps them.',
    'Built on Phoenix perps · stamped on Solana · ledger in Lean 4 via lean-svm · Solana Foundation Perps & Prediction Markets Hackathon, Dec 2026.',
    'Calls are opinions, not financial advice. Copies are your own trades on Phoenix, which is not offered to US persons.',
  ],
};

const MANIFESTO_LINES: readonly string[] = [
  'RECEIPTS',
  '================================',
  'EVERYONE CALLED THE BOTTOM.',
  'NOBODY CAN PROVE IT.',
  '--------------------------------',
  'Screenshots get cropped.',
  'Posts get deleted.',
  "Wins get remembered. Losses don't.",
  '--------------------------------',
  'SIGNED .............. by the caller',
  'TIMED ............... by Solana',
  'PRICED .............. by Phoenix',
  'SCORED .............. by the candles',
  'KEPT ................ for good',
  '--------------------------------',
  'ITEMS 1 · EDITS 0 · DELETES 0',
  "If you were right, you'll have the receipt.",
  "If you weren't, so will everyone else.",
  '================================',
  "RECEIPTS, OR IT DIDN'T HAPPEN.",
  'x ________________',
];

const FAQ: readonly FaqItem[] = [
  { q: 'Do you hold my funds?', a: ['No. Every transaction is built and simulated for you, and you sign it in your own wallet. A copy is an order on your own Phoenix account. ', { strong: "Works in Solflare's in-app browser on mobile." }] },
  { q: 'Do I have to trade to post a call?', a: ['No. A call is one signed memo. Trading is optional.'] },
  { q: 'What happens when my call loses?', a: ["It stays on your scorecard. That's the point."] },
  { q: 'Can a caller delete a bad call?', a: ['No. The memo stays on Solana and scorecards include every call; ', { code: '/api/verify' }, ' rebuilds any scorecard from the chain.'] },
  { q: "Can't someone just use ten wallets?", a: [{ strong: "Each wallet's record is complete, losers included. Tying wallets to one human is the next step, and World ID is the way we'd do it. It isn't built yet." }] },
  { q: "Why Phoenix's mark and not my fill?", a: ["It's one price everyone can check: the mark at your slot is the entry for you and every reader."] },
  { q: 'How is a call scored?', a: ['Against Phoenix one-minute candles after the call. First touch of target or stop settles it; if one candle hits both, the stop wins. Returns are unlevered.'] },
  { q: 'What do callers earn?', a: ['Register as a Phoenix Flight builder on your scorecard, and copies of your calls pay you the builder fee, 5 bps by default.'] },
];

/**
 * PROOFS rows. DESIGN §4.13 prints ONE row's plain English (`post_append_only`), verbatim
 * below; the other 24 are DEV PLACEHOLDERS paraphrased from each theorem's own docstring in
 * `programs/receipts-ledger/Receipts/Ledger.lean` (`ledgerSize_eq` has none: its statement is
 * read literally). domB's `copy.ts` owns the shipped strings. The ORDER is not ours either:
 * it is `SPIKE_SLIP_NAMES`, the same file order the spike's slips carry.
 */
const PROOF_PLAIN: Record<string, string> = {
  init_ok: 'a successful init passed every one of its checks',
  init_writes_header: 'init writes a fresh, empty ledger',
  init_frame: 'init touches only the 72-byte header',
  init_rejects_reinit: 'init never overwrites a ledger',
  init_rejects_unsigned: 'init fails unless the authority signed',
  init_rejects_wrong_owner: "init fails on an account the program doesn't own",
  init_rejects_wrong_size: 'init fails on an account of the wrong size',
  post_ok: 'a successful post passed every one of its checks',
  post_count: 'a post appends exactly one call',
  post_stamps_clock: "a post is stamped with Solana's Clock sysvar",
  post_copies_call: 'a post records exactly the call that was signed',
  post_frame: 'a post writes nothing else',
  post_append_only: 'a call can be added, never edited or removed',
  post_keeps_header: 'a post leaves the header alone, except the count',
  post_rejects_unsigned: 'a post fails unless the authority signed',
  post_rejects_not_authority: "a post fails when the signer isn't the authority",
  post_rejects_full: 'a ledger never holds more than 64 calls',
  post_rejects_wrong_owner: "a post fails on an account the program doesn't own",
  post_rejects_wrong_size: 'a post fails on an account of the wrong size',
  post_rejects_uninitialized: 'a post fails on a ledger never initialized',
  post_rejects_fake_clock: "the time can't be faked",
  read_write_far: "two 8-byte slots 8 bytes apart don't overlap",
  mem_write_far: 'a byte 8 past an 8-byte write is untouched',
  ledgerSize_eq: '5704 bytes: a 72-byte header and 64 entries of 88',
  entrypoint_ok: 'every successful run is one init or one post',
};

const PLIES_COPY: PliesCopy = {
  leaderboard: {
    stub: 'LEADERBOARD',
    aside: 'every call counts. losers too.',
    // Reused from the app's own table head (`components/leaderboard/LeaderTable.tsx`).
    columns: ['#', 'Caller', 'Calls', 'Win rate', 'Avg / call'],
    empty: 'No settled calls yet. Be the first.',
    emptyHref: '/new',
    cta: 'Full leaderboard',
    ctaHref: '/leaderboard',
  },
  proofs: {
    stub: 'PROOFS',
    title: [{ num: 25 }, ' theorems. Zero ', { code: 'sorry' }, '.'],
    rows: SPIKE_SLIP_NAMES.map((name) => ({ name, plain: PROOF_PLAIN[name] ?? name })),
    foot: "25 THEOREMS · 0 SORRY · LEAN'S 3 STANDARD AXIOMS",
    source: 'Read the source',
    sourceHref: LEDGER_LEAN_PATH,
    sheetTitle: 'Ledger.lean',
  },
  questions: { stub: 'QUESTIONS', aside: 'still unsure?', faq: FAQ },
};

/** SYNTHETIC rows for this dev view only. They never ship; `?empty=1` shows the empty state. */
const DEV_TOP5: LeaderRow[] = [
  { rank: 1, wallet: '7Hq3dKfP2mWbX9vRzT4nLc8sYeJ1aQ6uGt5oNpBiZrMx', calls: 48, winRate: 0.6875, avgReturn: 0.0412, last10: ['W', 'W', 'L', 'W', 'W', 'W', 'L', 'W', 'W', 'W'] },
  { rank: 2, wallet: 'Bv9sQe2LmT7xRk4hUa1ZcN8pWd3yFj6oGi5tKqEnHrSx', calls: 31, winRate: 0.6129, avgReturn: 0.0237, last10: ['W', 'L', 'W', 'W', 'L', 'W', 'W', 'L', 'W', 'W'] },
  { rank: 3, wallet: 'Fk2pXz8WcR5mTq1vYb7nLh4sGe9aJd3uKo6iNtEyHrQw', calls: 57, winRate: 0.5439, avgReturn: 0.0118, last10: ['L', 'W', 'W', 'L', 'W', 'L', 'W', 'W', 'L', 'W'] },
  { rank: 4, wallet: 'Qm6tHn3RsW9xLc2vBk8pZe5yUa1jFd7oGi4qNtEwKrPs', calls: 22, winRate: 0.5, avgReturn: -0.0064, last10: ['W', 'L', 'L', 'W', 'W', 'L', 'W', 'L', 'L', 'W'] },
  { rank: 5, wallet: 'Zr4yKd8NaP1wTq6mXc3vLh9sBe2uGj7oFi5tWkEnHsQa', calls: 64, winRate: 0.4531, avgReturn: -0.0187, last10: ['L', 'L', 'W', 'L', 'W', 'L', 'L', 'W', 'L', 'L'] },
];

// ---------------------------------------------------------------------------
// The textL hole, from HOLE_CELLS (cell = 100vw/120, or /150 above 1920)
// ---------------------------------------------------------------------------

interface Rect { x: number; y: number; w: number; h: number }

function textLHole(vw: number, vh: number): Rect {
  const cell = vw > 1920 ? vw / 150 : vw / 120;
  const c = HOLE_CELLS.textL;
  const top = (c.top ?? 7) * cell;
  const bottom = (c.bottom ?? 2) * cell;
  return { x: c.left * cell, y: top, w: vw - (c.left + c.right) * cell, h: vh - top - bottom };
}

/**
 * A STAND-IN K7 station for this view only. K7 is under `cam`'s re-solve (ERRATA 16:05): the
 * printed (6.40, 7.20, 112.00) puts the spike's top above the frame, so `spikeTop` is off-hole
 * and the card would correctly hide its leader. This keeps K7's azimuth, height and f 70, frames
 * the `textL` hole as the camera's frame (a view offset), and solves only the distance and the
 * pitch so §3.1's two end anchors land: base disc fy .96 and pin top fy .07. With the look
 * point on the pin axis every pin point sits at fx .50. Slip 24 then lands near fy .34, not
 * .17 — the affine case ERRATA 16:05 derives — which is exactly why K7 is `cam`'s to solve.
 * `?key=stock` turns this off and shows the rig's own camera.
 */
function fitStandInK7(cam: THREE.PerspectiveCamera, hole: Rect, vw: number, vh: number): { R: number; pitchDeg: number } {
  const aspect = hole.w / hole.h;
  const filmH = 35 / Math.max(aspect, 1);
  const vfov = 2 * Math.atan(filmH / (2 * 70));
  const t = Math.tan(vfov / 2);
  const h = 7.2;
  const yb = 0.15;
  const yt = 15.0;
  const aTop = Math.atan((0.5 - 0.07) * 2 * t);
  const aBot = Math.atan((0.5 - 0.96) * 2 * t);
  let lo = 1;
  let hi = 600;
  for (let i = 0; i < 80; i += 1) {
    const R = (lo + hi) / 2;
    const d = Math.atan((yt - h) / R) - Math.atan((yb - h) / R) - (aTop - aBot);
    if (d > 0) lo = R; else hi = R;
  }
  const R = (lo + hi) / 2;
  const pitch = Math.atan((yt - h) / R) - aTop;
  const ax = 6.4;
  const az = 112 - 92;
  const n = Math.hypot(ax, az);
  cam.up.set(0, 1, 0);
  cam.position.set((ax / n) * R, h, 92 + (az / n) * R);
  cam.lookAt(0, h + R * Math.tan(pitch), 92);
  cam.fov = (vfov * 180) / Math.PI;
  cam.aspect = aspect;
  cam.setViewOffset(hole.w, hole.h, -hole.x, -hole.y, vw, vh);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
  return { R, pitchDeg: (pitch * 180) / Math.PI };
}

/** Default V: `7b` p 0.84 on the desktop ladder — the hold, after the leader has drawn. */
const DEFAULT_V = 16.744;

// ---------------------------------------------------------------------------
// Measurement handle
// ---------------------------------------------------------------------------

interface Pt { x: number; y: number }

/**
 * The leader's drawn tip, where it is RENDERED: the end of the curve subpath in the path's own
 * user units, mapped through `getScreenCTM()` into viewport px. Reading the `d` numbers alone
 * would not see a transform on the SVG or any ancestor (the polish verifier translated the
 * leader by (60, 30) and the old reading still said 0.003 px); this one moves with it.
 */
function drawnTip(): Pt | null {
  const path = document.querySelector<SVGPathElement>('.r-spike-leader-path');
  const d = path?.getAttribute('d') ?? '';
  const curve = /C[^M]*/.exec(d)?.[0];
  if (!path || !curve) return null;
  const nums = curve.slice(1).trim().split(/[\s,]+/).map(Number);
  if (nums.length < 6) return null;
  const ctm = path.getScreenCTM();
  if (!ctm) return null;
  const p = new DOMPoint(nums[nums.length - 2], nums[nums.length - 1]).matrixTransform(ctm);
  return { x: p.x, y: p.y };
}

const frames = (n: number) => new Promise<void>((resolve) => {
  let k = 0;
  const step = () => { k += 1; if (k >= n) resolve(); else requestAnimationFrame(step); };
  requestAnimationFrame(step);
});

declare global {
  interface Window {
    __domC?: Record<string, (...a: never[]) => unknown>;
  }
}

// ---------------------------------------------------------------------------
// The spike section: a live stage behind a stand-in paper window
// ---------------------------------------------------------------------------

function StageSection({ defaultV, label, children }: { defaultV: number; label: string; children: ReactNode }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [hole, setHoleState] = useState<Rect | null>(null);
  const [status, setStatus] = useState('booting');

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const q = new URLSearchParams(window.location.search);
    const flags = readFlags();
    const stage = getStage({ mode: 'desktop', tier: flags.tier ?? undefined, shot: flags.shot });
    const ladder = createLadder('desktop');
    const rig = createCameraRig(ladder);
    const qV = Number(q.get('V'));
    const qp = Number(q.get('p'));
    const ch7b = ladder.chapters.find((c) => c.id === '7b');
    let pinnedV: number | null = q.has('scroll') ? null
      : q.has('p') && Number.isFinite(qp) && ch7b ? ch7b.v0 + qp * (ch7b.v1 - ch7b.v0)
        : q.has('V') && Number.isFinite(qV) ? qV : defaultV;

    const standIn = q.get('key') !== 'stock';
    let station: { R: number; pitchDeg: number } | null = null;
    let cancelled = false;
    let world: World | null = null;
    let off: (() => void) | null = null;
    let lastV = Number.NaN;

    const applyHole = () => {
      const r = textLHole(window.innerWidth, window.innerHeight);
      stage.setHole(r);
      setHoleState(r);
      return r;
    };
    applyHole();
    const onResize = () => { applyHole(); lastV = Number.NaN; };
    window.addEventListener('resize', onResize);

    const onFrame = () => {
      if (!world) return;
      const V = pinnedV ?? 15.0 + window.scrollY / Math.max(window.innerHeight, 1);
      if (V === lastV) return;
      lastV = V;
      const s = ladder.at(V);
      stage.setT(s.T);
      world.setTime(s.T);
      if (standIn) station = fitStandInK7(world.camera as THREE.PerspectiveCamera, textLHole(window.innerWidth, window.innerHeight), window.innerWidth, window.innerHeight);
      stage.bus.emit('progress', s);
      stage.requestFrame();
    };

    void (async () => {
      const mod = (await import('../_worlds/kitb')) as { default: (o: { tier: typeof stage.tier; mobile: boolean }) => World };
      if (cancelled) return;
      world = mod.default({ tier: stage.tier, mobile: false });
      await world.build({
        registry: createLoadRegistry(),
        story: storyFrom(142.31, Date.UTC(2026, 11, 3)),
        data: INTRO_SHOT,
        tier: stage.tier,
        mode: 'desktop',
        seed: 1,
      });
      if (cancelled) return;
      stage.addWorld(world);
      stage.setActive(world.id);
      stage.mount(host);
      await stage.compileAll();
      if (cancelled) return;

      // The Director attaches to the mounted stage's bus; the cards subscribed before it existed.
      const director = getDirector();
      installDebug({ ladder, rig, director }, '?dev');
      off = stage.bus.on('raf', onFrame, 0);
      stage.requestFrame();
      await stage.firstRender;
      if (cancelled) return;
      setStatus(`kitb · desktop · ${stage.tier} · dpr ${stage.dpr}`);
    })();

    // ---- in-page measurements ------------------------------------------------------------
    const spikeOf = () => (window as unknown as { __kitb?: { flickTop(i?: number): { hit: boolean; slip: number }; step(n: number, dt?: number): boolean; spike(): { slipTopWorld: [number, number, number] } } }).__kitb;
    const project = () => stage.project('spikeTop');

    const tip = () => {
      const p = project();
      const t = drawnTip();
      const err = p && t ? Math.hypot(t.x - p.x, t.y - p.y) : null;
      return { anchor: p, tip: t, errPx: err };
    };

    window.__domC = {
      tip,
      async flick(impulse = 4.5) {
        const k = spikeOf();
        if (!k) return { error: 'no __kitb' };
        const before = project();
        const worldBefore = k.spike().slipTopWorld;
        const r = k.flickTop(impulse);
        k.step(6, 1 / 60);
        const after = project();
        const worldAfter = k.spike().slipTopWorld;
        stage.requestFrame();
        await frames(3);
        const t = tip();
        return {
          hit: r.hit,
          slip: r.slip,
          before,
          after,
          movedPx: before && after ? Math.hypot(after.x - before.x, after.y - before.y) : null,
          movedM: Math.hypot(worldAfter[0] - worldBefore[0], worldAfter[1] - worldBefore[1], worldAfter[2] - worldBefore[2]),
          tipAfterRedraw: t,
        };
      },
      literal() {
        const T = (globalThis as { THREE?: typeof import('three') }).THREE;
        const spike = (world?.parts as { spike?: { flick(r: unknown, i: number): boolean; step(dt: number): boolean } } | undefined)?.spike;
        if (!T || !spike) return { error: 'no THREE or spike' };
        const a = project();
        const hit = spike.flick(new T.Ray(), 4.5);
        for (let i = 0; i < 6; i += 1) spike.step(1 / 60);
        const b = project();
        return { hit, a, b, identical: !!a && !!b && a.x === b.x && a.y === b.y };
      },
      async hidden() {
        const p = project();
        const group = document.querySelector<HTMLElement>('.r-spike-margin');
        const leader = document.querySelector<SVGElement>('.r-spike-leader');
        const read = () => ({
          visible: project()?.visible ?? null,
          marginOpacity: group ? getComputedStyle(group).opacity : null,
          leaderOpacity: leader ? getComputedStyle(leader).opacity : null,
          off: document.querySelector('.r-spike')?.hasAttribute('data-anchor-off') ?? null,
        });
        await frames(2);
        const shown = read();
        // Move the hole to a 1 px rect in the top-left corner: the anchor is now off-hole.
        stage.setHole({ x: 0, y: 0, w: 1, h: 1 });
        stage.requestFrame();
        await frames(3);
        const hiddenState = read();
        applyHole();
        stage.requestFrame();
        await frames(3);
        const restored = read();
        return { anchor: p, shown, hidden: hiddenState, restored };
      },
      station: () => station,
      /** The tape at the current frame: rows shown, the drop's rotation and y, the signature. */
      mf() {
        const tape = document.querySelector<HTMLElement>('.r-mf-tape');
        const drop = document.querySelector<HTMLElement>('.r-mf-drop');
        const paths = Array.from(document.querySelectorAll<SVGPathElement>('.r-mf-sig-mark path'));
        if (!tape || !drop) return null;
        const m = new DOMMatrixReadOnly(getComputedStyle(drop).transform === 'none' ? undefined : getComputedStyle(drop).transform);
        return {
          shown: Number(getComputedStyle(tape).getPropertyValue('--m-shown')),
          heightPx: tape.getBoundingClientRect().height,
          rotDeg: (Math.atan2(m.b, m.a) * 180) / Math.PI,
          yPx: m.f,
          sigOffset: paths.map((p) => Number(getComputedStyle(p).strokeDashoffset.replace('px', ''))),
          rows: Array.from(document.querySelectorAll('.r-mf-row')).map((r) => r.textContent ?? ''),
        };
      },
      /**
       * Sample, every frame for `ms`, the drawn tip against the projection of the same frame.
       * The Director resolves anchors at priority 1 and `world.update` steps the springs at 3,
       * so while a slip swings the drawn tip is the PREVIOUS frame's point: `maxErrPx` is
       * bounded by `maxStepPx`, the anchor's largest per-frame move.
       */
      track(ms = 3000) {
        return new Promise((resolve) => {
          const t0 = performance.now();
          let n = 0;
          let maxErr = 0;
          let sumErr = 0;
          let maxStep = 0;
          let moved = 0;
          let prev: Pt | null = null;
          const first = project();
          const offT = stage.bus.on('raf', () => {
            const a = project();
            const t = drawnTip();
            if (a && t) {
              const e = Math.hypot(t.x - a.x, t.y - a.y);
              n += 1;
              sumErr += e;
              maxErr = Math.max(maxErr, e);
              if (prev) maxStep = Math.max(maxStep, Math.hypot(a.x - prev.x, a.y - prev.y));
              if (first) moved = Math.max(moved, Math.hypot(a.x - first.x, a.y - first.y));
              prev = { x: a.x, y: a.y };
            }
            if (performance.now() - t0 >= ms) {
              offT();
              resolve({ samples: n, maxErrPx: maxErr, meanErrPx: n ? sumErr / n : null, maxStepPx: maxStep, maxAnchorTravelPx: moved, end: tip() });
            }
          }, 99);
        });
      },
      setV(v: number) { pinnedV = v; lastV = Number.NaN; stage.requestFrame(); return v; },
      setP(p: number) {
        if (!ch7b) return null;
        pinnedV = ch7b.v0 + p * (ch7b.v1 - ch7b.v0);
        lastV = Number.NaN;
        stage.requestFrame();
        return pinnedV;
      },
    };

    return () => {
      cancelled = true;
      window.removeEventListener('resize', onResize);
      off?.();
      delete window.__domC;
      uninstallDebug();
      disposeDirector();
      stage.unmount();
      disposeStage();
    };
  }, [defaultV]);

  return (
    <>
      <div ref={hostRef} data-rcpt-host="" />
      {hole ? <PaperWindowStandIn hole={hole} /> : null}
      {children}
      <DevTag>{`domC · ${label} · PaperWindow stand-in · ${status}`}</DevTag>
      <div style={{ height: '340vh' }} />
    </>
  );
}

/**
 * Four `--r-paper` panels around the hole, the 2-cell tractor strips with their punched holes
 * (8u at 16u pitch, 14u from the outer edge) and a hairline on the hole edge. A stand-in for
 * domA's `PaperWindow`; nothing here ships.
 */
function PaperWindowStandIn({ hole }: { hole: Rect }) {
  const paper: CSSProperties = {
    position: 'fixed',
    background: 'var(--r-paper)',
    backgroundImage: 'radial-gradient(circle, var(--r-dot) calc(1 * var(--r-u)), transparent calc(1.2 * var(--r-u)))',
    backgroundSize: 'calc(16 * var(--r-u)) calc(16 * var(--r-u))',
    backgroundPosition: 'calc(8 * var(--r-u)) calc(8 * var(--r-u))',
  };
  const tractor = (side: 'left' | 'right'): CSSProperties => ({
    position: 'fixed',
    top: 0,
    bottom: 0,
    [side]: 0,
    width: 'calc(32 * var(--r-u))',
    background: 'var(--r-paper)',
    backgroundImage: 'radial-gradient(circle at 50% 50%, var(--r-paper-lo) calc(4 * var(--r-u) - 0.5px), var(--r-hair-2) calc(4 * var(--r-u) - 0.5px) calc(4 * var(--r-u) + 0.5px), transparent calc(4 * var(--r-u) + 0.5px))',
    backgroundSize: 'calc(32 * var(--r-u)) calc(16 * var(--r-u))',
    backgroundRepeat: 'repeat-y',
    backgroundPosition: side === 'left' ? 'calc(2 * var(--r-u)) 0' : 'calc(-2 * var(--r-u)) 0',
    [side === 'left' ? 'borderRight' : 'borderLeft']: '1px dashed var(--r-rule)',
  });
  return (
    <div aria-hidden="true" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 1 }}>
      <div style={{ ...paper, left: 0, top: 0, right: 0, height: hole.y }} />
      <div style={{ ...paper, left: 0, top: hole.y, width: hole.x, height: hole.h }} />
      <div style={{ ...paper, left: hole.x + hole.w, top: hole.y, right: 0, height: hole.h }} />
      <div style={{ ...paper, left: 0, top: hole.y + hole.h, right: 0, bottom: 0 }} />
      <div style={tractor('left')} />
      <div style={tractor('right')} />
      <div
        style={{
          position: 'fixed', left: hole.x, top: hole.y, width: hole.w, height: hole.h,
          boxShadow: '0 0 0 1px var(--r-hair-2), inset 0 0 0 1px rgb(34 29 43 / .06)',
        }}
      />
    </div>
  );
}

function DevTag({ children }: { children: ReactNode }) {
  return (
    <div
      data-rcpt-hud=""
      style={{
        position: 'fixed', right: 'calc(40 * var(--r-u))', bottom: 'calc(6 * var(--r-u))', zIndex: 5,
        font: '500 10px/1.2 var(--r-ff-mono), ui-monospace, monospace', letterSpacing: '0.06em',
        color: 'var(--r-ink-3)', textTransform: 'uppercase', pointerEvents: 'none',
      }}
    >
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The flow sections: plies + footer (each owns its ScrollTriggers)
// ---------------------------------------------------------------------------

function FlowSection({ toEnd }: { toEnd: boolean }) {
  const empty = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('empty');
  useEffect(() => {
    installDebug({}, '?dev');
    // The flow triggers as ScrollTrigger holds them: id, start/end in px, progress, and the
    // document's max scroll, so a "board at rest" claim is checkable against the numbers.
    (window as unknown as { __domCFlow?: unknown }).__domCFlow = {
      triggers: () => ScrollTrigger.getAll().map((t) => ({ id: t.vars.id, start: t.start, end: t.end, progress: t.progress })),
      maxScroll: () => ScrollTrigger.maxScroll(window),
    };
    if (toEnd) {
      // The footer is the end of the document: show it where a reader finishes.
      requestAnimationFrame(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
      });
    }
    return () => {
      uninstallDebug();
      delete (window as unknown as { __domCFlow?: unknown }).__domCFlow;
    };
  }, [toEnd]);
  const explorer = (
    <ProofExplorer
      items={PLIES_COPY.proofs.rows.map((r) => ({ name: r.name, plain: r.plain, source: null }))}
      file="programs/receipts-ledger/Receipts/Ledger.lean"
    />
  );
  return (
    <div className="domc-flow">
      <div className="domc-ladder-end" aria-hidden="true">
        <span>{'ladder ends · V 17.0 · plies in flow below'}</span>
      </div>
      <Plies
        leaderboard={empty ? [] : DEV_TOP5}
        copy={PLIES_COPY}
        proofExplorer={explorer}
        sheetHost={() => document.querySelector('[data-rcpt-dev]')}
      />
      <IntroFooter copy={FOOTER_COPY} href="/app" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// The view
// ---------------------------------------------------------------------------

export default function DomCView() {
  // ViewSlot imports this file inside an effect, so it never renders on the server.
  const [section] = useState<string | null>(() => (
    typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('section') ?? 'spike'
  ));

  return (
    <div data-domc-section={section ?? ''} style={{ fontFamily: 'var(--r-ff-news), Georgia, serif', color: 'var(--r-ink)' }}>
      <style href="rcpt-domc-dev" precedence="rcpt-dev">{DEV_CSS}</style>
      {section === 'spike' ? (
        <StageSection defaultV={DEFAULT_V} label="spike">
          <SpikeCard featuredId={null} leanPath={LEDGER_LEAN_PATH} copy={SPIKE_COPY} />
        </StageSection>
      ) : null}
      {section === 'manifesto' ? (
        <StageSection defaultV={16.32} label="manifesto">
          <SpikeCard featuredId={null} leanPath={LEDGER_LEAN_PATH} copy={SPIKE_COPY} />
          <ManifestoTape lines={MANIFESTO_LINES} />
        </StageSection>
      ) : null}
      {section === 'spike-flow' ? (
        // §9.1's mobile artboard: the proof card as a still sheet in normal flow, no stage.
        <div className="domc-flow" style={{ minHeight: '100vh' }}>
          <SpikeCard featuredId={null} leanPath={LEDGER_LEAN_PATH} copy={SPIKE_COPY} flow />
        </div>
      ) : null}
      {section === 'plies' ? <FlowSection toEnd={false} /> : null}
      {section === 'footer' ? <FlowSection toEnd /> : null}
    </div>
  );
}

const DEV_CSS = String.raw`
[data-rcpt-dev] { font-family: var(--r-ff-mono), ui-monospace, monospace; }
/* The Next dev-mode indicator is not part of any surface; keep it out of the stills. */
nextjs-portal { display: none !important; }
.domc-flow { background: var(--r-paper); padding-top: 1px; }
.domc-ladder-end {
  height: max(calc(160 * var(--r-u)), 96px);
  display: flex; align-items: flex-end; justify-content: center; padding-bottom: calc(72 * var(--r-u));
  font: 500 10px/1.2 var(--r-ff-mono), ui-monospace, monospace; letter-spacing: .08em; text-transform: uppercase; color: var(--r-ink-3);
  background-image: radial-gradient(circle, var(--r-dot) calc(1 * var(--r-u)), transparent calc(1.2 * var(--r-u)));
  background-size: calc(16 * var(--r-u)) calc(16 * var(--r-u));
}
`;
