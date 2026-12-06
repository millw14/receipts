#!/usr/bin/env node
/**
 * scripts/make-stills.mjs — the 32 reduced-motion / low-end stills. Owner `stills` (was `mobile`).
 * DESIGN §9.2, ERRATA 2026-12-05 05:15: `public/intro/stills/{K0..K7,M0..M7}-{d,m}.webp`.
 *
 * ONE COMMAND (re-run at freeze, BUILD-PLAN §5 "Stills regeneration"):
 *
 *   PGLITE_DATA_DIR=$PWD/.pglite NEXT_PUBLIC_DEV_PAGES=1 ./node_modules/.bin/next dev -p 3329 &
 *   SK=/path/to/shotkit/shot.mjs node scripts/make-stills.mjs --base http://localhost:3329
 *
 * Both lines run from ONE checkout, $PWD: the server serves that tree, and the script reads its
 * ladder and its payoff guard from that tree's own `ladder.ts` and `chapters.ts` (it cannot read
 * the served tree's). A script from one checkout against a server from another judges the wrong
 * file, so a local --base is checked before the first capture (THE SERVED TREE, under GUARDS).
 *
 * It captures all 32, one browser at a time, checks each against the page's own probe, encodes
 * WebP at q78 and exits 1 on any failure. ~25 s a still (about 14 min for all 32). Options:
 *   --base URL        the running server (default http://localhost:$PORT or :3000)
 *   --keys K3,M3      a subset (default all 16)     --density d,m   (default both)
 *   --out DIR         default public/intro/stills   --tmp DIR       PNG scratch (default os tmp)
 *   --keep            keep each capture PNG in --tmp (default: deleted once its WebP is written)
 *   --quality 78      --max-kb 220                  --wait 6000     ms after load and after scroll
 *   --at K2=20.5      override a key's payoff T for one run (exploration; never committed)
 *   --sk PATH         shotkit's shot.mjs (or env SK)
 *
 *   d  desktop density, 1920 × 1080, q78 (≈ 160 kB)
 *   m  mobile density,  780 × 1688,  q78
 *   every file ≤ 220 kB = 220 000 B, decimal (a still over the cap at q78 gets its flat-area grain quieted
 *   only as far as the cap needs, edges kept;
 *   see THE SIZE CAP below); the old proof still `P.webp` is deleted. `smartSubsample` keeps chroma at
 *   full resolution, so the 1-device-px violet hairlines and the paper speckle do not smear into
 *   the paper at 4:2:0. Quality stays q78 — that number is §9.2's.
 *
 * WHAT IS CAPTURED: THE LIVE INTRO'S OWN CANVAS. Each still is a shotkit capture of
 * `/?shot=1&tier=high[&mobile=1]` — the real intro, on its `?shot=1` pinned data — scrolled to
 * the key's payoff and with every DOM element hidden (`visibility`), so the PNG is the one
 * full-viewport stage canvas and nothing else: no PaperWindow, no cards, no HUD. That is the
 * world StillsFallback stands in for, built exactly as the intro builds it (`stageBoot.ts`:
 * `exampleStory()`, `exampleData(data)`, so the board says EXAMPLE · ENTRY MARK and the tape's
 * time ticks print the example call's clock).
 *   WHY NOT `/dev/stage` (DESIGN §9.2's URL). Two reasons were measured on 2026-12-05; both are
 *   history now, and the live page stays the source because it is the frame StillsFallback stands in for:
 *   (1) The 32 files that run replaced were Wave 1b block-outs: they were rendered on
 *       2026-12-03 18:23 (c9c3063), when `_worlds/road.ts` still delegated to the STUB RoadWorld;
 *       the real one landed at 31fe743 (12-04 02:10) and the script was never re-run.
 *   (2) `/dev/stage` then built its world on `storyFrom(…)`'s seeded walk, not the intro's
 *       `exampleStory()`, so at K4 T 32.2 the two frames differed in 401 px of 2 073 600, every one
 *       of them in the printed time ticks. Since the re-pin (REPIN.md, ERRATA 2026-12-06 17:00)
 *       `/dev/stage` builds on `exampleStory()` too, so both build the same story; the example's numbers
 *       live in `src/stage/exampleCall.ts` alone, and none is written here (the one-source guard
 *       in `src/stage/exampleCall.test.ts` scans scripts/).
 *   Capturing `/` keeps it so: anything the intro later changes in how it boots the world (data,
 *   story, dolly) is in the next run of this script for free.
 *
 * WHICH FRAME: EACH BEAT'S PAYOFF (ERRATA 2026-12-05 05:15; §9.2 "figures sit in each beat's end
 * pose, baked into the stills"). Path time T advances THROUGH a hold — the camera sits on the
 * key, the world keeps playing — and several holds open before their beat lands (K2's hold opens
 * at T 17.7, the slam is at 18.9; K4's at 28.2, candle 31 snaps at 31.3). So each key names a T
 * inside its hold chapter (PAYOFF below, with the reason), the same T for K and M: both ladders
 * give every hold the same T window. The scroll px is V(T) × innerHeight, with V(T) from
 * `src/stage/timeline/ladder.ts`'s own rows (read from the source, so a re-timed ladder moves the
 * stills with it), and after each capture the page's `__rcpt.probe()` must report that chapter,
 * that key and |T − target| ≤ 0.02 — so a drifted ladder fails loudly instead of shipping a
 * wrong frame.
 *
 * WHICH ARTBOARD. The intro picks its ladder from the viewport (`< 1240` px → mobile) or `mobile=1`:
 *   K*-d  1920 × 1080 @1                        desktop ladder         (SERVED: landscape)
 *   K*-m  1560 × 3376 @0.5 → 780 × 1688        desktop ladder, portrait
 *   M*-d  1920 × 1080 @1, `mobile=1`           mobile ladder, landscape
 *   M*-m   390 ×  844 @2 → 780 × 1688, mobile  mobile ladder          (SERVED: portrait)
 * StillsFallback SERVES two of the four sets, chosen by aspect on either artboard (ERRATA
 * 2026-12-03 19:02): K*-d in landscape (w > h), M*-m in portrait. K*-m and M*-d are still made,
 * because §9.2 and BUILD-PLAN count 32 files.
 *
 * WHY `tier=high`. A still is a picture, not a frame budget: §9.3's tier table turns the shadow
 * stipple and MSAA off and caps DPR at 1.5 on the mobile tier for speed, which a pre-rendered
 * image does not need. Pinning the tier also makes the run independent of the capturing machine
 * (a host reporting deviceMemory ≤ 4 would otherwise render the LOW tier: no springs, 1024 px
 * shadows). The world, the camera and the ladder are the same at every tier.
 *
 * GUARDS. A capture is rejected and retried once (with twice the wait) if it is blank (every
 * channel's σ < 4), if the stage canvas is not the one canvas on the page (the intro's frame gate
 * can tear WebGL down for the stills path — never capture the stills themselves), or if the probe
 * disagrees with the plan. Before any capture, every plan is checked, and the run exits 1 if a
 * key's payoff T precedes a reveal it must show (PAYOFF `after`, read from chapters.ts: K3 after
 * ENTRY_T1, K4 after RESULT_T1). r10 shipped K4 from a tree whose RESULT_T0 was still 32.7, so the
 * still's tape had no TARGET HIT while the DOM RESULT row beside it read TARGET HIT +8.00%.
 *   THE SERVED TREE. That guard reads chapters.ts, and V(T) reads ladder.ts, from this checkout
 * (ROOT, the script's own tree), never from the tree the server at --base serves. If the two
 * differ the guard judges the wrong chapters.ts: a patched checkout against an unpatched server
 * passes a K4 whose tape has no TARGET HIT, and the reverse refuses a correct one. So for a local
 * --base (localhost, 127.0.0.1, ::1, *.localhost) the run exits 1 before the first capture unless
 * the working directory of every process listening on --base's port (lsof) is ROOT. A remote
 * --base, a host without lsof or a port with no listener lsof can see is not checked: the script
 * says so on stderr and goes on (a dead server fails at the first capture anyway).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? dflt : args[i + 1];
};
const optAll = (name) => args.flatMap((a, i) => (a === `--${name}` && args[i + 1] ? [args[i + 1]] : []));

const ALL_KEYS = ['K0', 'K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7', 'M0', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7'];

/**
 * Each beat's payoff: its hold chapter and the path T inside it (DESIGN §3.2's world schedule,
 * `timeline/chapters.ts`, `figure/moves.ts`, `kit/stamp.ts`). Shared by K and M.
 */
const PAYOFF = {
  0: { hold: 'H', T: 0, why: 'the hero as the page opens: the hold has no event, print front held at 6 m' },
  1: { hold: '1b', T: 12.05, why: 'the call written: all three pad lines done (write ends 12.03), pen still down, before the pen-rest lift at 12.1' },
  2: { hold: '2b', T: 20.5, why: 'after the slam: ON RECORD at full (19.7), stamp lifted clear (20.4), before the imprint fade (20.7)' },
  3: { hold: '3b', T: 26.6, after: ['ENTRY_T1'], why: 'LOCKED: digits locked (24.9), plumb hung (25.6), ENTRY printed (26.2), before the fold (27.0)' },
  4: { hold: '4b', T: 32.2, after: ['RESULT_T1'], why: 'target hit: candle 31 snapped the target (31.3-31.9), all 40 candles up (31.98), before the cut (32.4); the tape\'s own TARGET HIT prints over the snap, RESULT_T0 = CANDLE_31_T → RESULT_T1 = + SNAP_DUR (ERRATA 2026-12-05 10:40 "4b road tape"), so the DOM RESULT row beside the still and the stamp in it agree' },
  5: { hold: '5b', T: 36.2, why: 'copied: the tap done (35.96), the Auditor settled over the phone (36.2), before he looks up (36.3)' },
  6: { hold: '6h', T: 43.3, why: 'the aerial: every road and outcome ink on; the hold has no event (T 44.9 differs in 5 px, the mug)' },
  7: { hold: '7b', T: 46.3, why: 'the spike: every slip on the pin; the hold has no event (T 50.5 is byte-identical)' },
};

const DENSITY = {
  d: { w: 1920, h: 1080 },
  m: { w: 780, h: 1688 },
};

const base = opt('base', `http://localhost:${process.env.PORT ?? 3000}`);
const keys = (opt('keys', ALL_KEYS.join(',')) ?? '').split(',').filter(Boolean);
const densities = (opt('density', 'd,m') ?? '').split(',').filter(Boolean);
const outDir = path.resolve(ROOT, opt('out', 'public/intro/stills'));
const tmpDir = path.resolve(opt('tmp', path.join(os.tmpdir(), 'rcpt-stills')));
const quality = Number(opt('quality', 78));
const maxKB = Number(opt('max-kb', 220));
/** The cap in BYTES: §9.2's kB are decimal, so 220 kB is 220 000 B (not 225 280 B = 220 KiB). */
const maxBytes = maxKB * 1000;
const keep = args.includes('--keep');
const wait = Number(opt('wait', 6000));
const SK = opt('sk', process.env.SK);
const atOverride = Object.fromEntries(optAll('at').map((s) => {
  const [k, t] = s.split('=');
  return [k, Number(t)];
}));

/** Hide every DOM node but the stage canvas; the dev overlay and the dev HUD go too. */
const HIDE = "document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');"
  + "s.textContent='body *{visibility:hidden!important}canvas[data-rcpt-stage]{visibility:visible!important}"
  + "nextjs-portal,[data-rcpt-hud]{display:none!important}';document.head.appendChild(s)});";

/** Read at capture time, right after the screenshot. */
const PROBE = '(()=>{const p=window.__rcpt&&window.__rcpt.probe();const s=window.__rcpt&&window.__rcpt.stage;'
  + 'return {V:p&&p.V,T:p&&p.T,chapter:p&&p.chapter,key:p&&p.key,calls:p&&p.info.calls,'
  + "canvases:document.querySelectorAll('canvas').length,stage:document.querySelectorAll('canvas[data-rcpt-stage]').length,"
  + "stills:document.querySelectorAll('[data-r-stills]').length,tier:s&&s.tier,dpr:s&&s.dpr,"
  + 'w:innerWidth,h:innerHeight,scrollY}})()';

function fail(msg) {
  console.error(`make-stills: ${msg}`);
  process.exit(1);
}

for (const k of keys) if (!ALL_KEYS.includes(k)) fail(`unknown key '${k}'`);
for (const d of densities) if (!(d in DENSITY)) fail(`unknown density '${d}' (d or m)`);
for (const k of Object.keys(atOverride)) if (!ALL_KEYS.includes(k) || !Number.isFinite(atOverride[k])) fail(`bad --at '${k}'`);
if (!SK || !existsSync(SK)) fail('set SK (or --sk) to shotkit\'s shot.mjs');

/** THE SERVED TREE (header, GUARDS): the server at a local --base must run from ROOT. */
function checkServedTree() {
  let u;
  try { u = new URL(base); } catch { fail(`--base '${base}' is not a URL`); }
  const here = realpathSync(ROOT);
  const skip = (why) => console.error(`make-stills: served tree not checked (${why}); ladder.ts and chapters.ts are read from ${here}`);
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!['localhost', '127.0.0.1', '::1'].includes(host) && !host.endsWith('.localhost')) return skip(`${u.hostname} is not local`);
  const port = u.port || (u.protocol === 'https:' ? '443' : '80');
  const ls = spawnSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' });
  if (ls.error) return skip(`lsof: ${ls.error.code ?? ls.error.message}`);
  const pids = [...new Set((ls.stdout ?? '').split(/\s+/).filter(Boolean))];
  if (!pids.length) return skip(`lsof sees no listener on port ${port}`);
  const served = new Set();
  for (const pid of pids) {
    const cwd = spawnSync('lsof', ['-a', '-p', pid, '-d', 'cwd', '-Fn'], { encoding: 'utf8' });
    const n = (cwd.stdout ?? '').split('\n').find((l) => l.startsWith('n'));
    if (!n) continue;
    try { served.add(realpathSync(n.slice(1))); } catch { served.add(n.slice(1)); }
  }
  if (!served.size) return skip(`no working directory for pid ${pids.join(', ')}`);
  const other = [...served].filter((d) => d !== here);
  if (other.length) {
    fail(`--base ${base} is served from ${other.join(', ')}, but ladder.ts and chapters.ts are read from ${here}: `
      + 'start the server and run this script from one checkout (header, ONE COMMAND)');
  }
  console.log(`make-stills: --base ${base} serves ${here} (pid ${pids.join(', ')})`);
}
checkServedTree();

/**
 * The hold rows of `ladder.ts`'s DESKTOP and MOBILE tables, read from the source so this script
 * cannot drift from the ladder. Each row: { id, v0, v1, t0, t1 }.
 */
function readLadder() {
  const src = readFileSync(path.join(ROOT, 'src/stage/timeline/ladder.ts'), 'utf8');
  const table = (name) => {
    const m = src.match(new RegExp(`const ${name}: Row\\[\\] = \\[([\\s\\S]*?)\\n\\];`));
    if (!m) fail(`ladder.ts: no ${name} table`);
    const rows = {};
    for (const r of m[1].matchAll(/id: '(\w+)',\s*v0: ([\d.]+),\s*v1: ([\d.]+),\s*t0: ([\d.]+),\s*t1: ([\d.]+)/g)) {
      rows[r[1]] = { v0: Number(r[2]), v1: Number(r[3]), t0: Number(r[4]), t1: Number(r[5]) };
    }
    return rows;
  };
  return { desktop: table('DESKTOP'), mobile: table('MOBILE') };
}
const LADDER = readLadder();

/**
 * The numeric `export const NAME = <expr>;` lines of `chapters.ts`, evaluated in order: an expr of
 * numbers, + − × ÷, parentheses and names already read (RESULT_T1 = CANDLE_31_T + SNAP_DUR). A
 * line naming anything else (STAGGER.candle, Math.ceil, …) is skipped.
 */
function readChapters() {
  const src = readFileSync(path.join(ROOT, 'src/stage/timeline/chapters.ts'), 'utf8');
  const vals = {};
  for (const m of src.matchAll(/^export const (\w+) = ([^;\n]+);/gm)) {
    const expr = m[2].replace(/\b[A-Z_][A-Z0-9_]*\b/g, (n) => (n in vals ? `(${vals[n]})` : '#'));
    if (!/^[\d.\s+\-*/()]+$/.test(expr)) continue;
    const v = Function(`"use strict"; return (${expr});`)();
    if (Number.isFinite(v)) vals[m[1]] = v;
  }
  return vals;
}
const CHAPTERS = readChapters();

/** URL, viewport and scroll for one still. */
function plan(key, density) {
  const mobileKey = key.startsWith('M');
  const pay = PAYOFF[key[1]];
  const T = atOverride[key] ?? pay.T;
  const row = LADDER[mobileKey ? 'mobile' : 'desktop'][pay.hold];
  if (!row) fail(`ladder.ts has no '${pay.hold}' row`);
  if (!(T >= row.t0 && T <= row.t1)) fail(`${key}: T ${T} is outside ${pay.hold} (T ${row.t0}–${row.t1})`);
  // The payoff must follow the reveal it shows (K4: the tape's TARGET HIT, RESULT_T1). A tree whose
  // chapters.ts runs that reveal after the hold fails here instead of shipping a still whose tape
  // contradicts the DOM row beside it. `--at` is exploration and is not held to it.
  for (const name of key in atOverride ? [] : pay.after ?? []) {
    const t = CHAPTERS[name];
    if (!Number.isFinite(t)) fail(`chapters.ts: cannot read ${name}`);
    if (T < t - 1e-9) fail(`${key}: payoff T ${T} precedes chapters.ts ${name} ${Number(t.toFixed(4))}: the beat's payoff is not on screen yet`);
  }
  const V = row.v0 + ((T - row.t0) / (row.t1 - row.t0)) * (row.v1 - row.v0);
  const q = new URLSearchParams({ shot: '1', tier: 'high' });
  if (mobileKey) q.set('mobile', '1');
  let vp;
  let cssH;
  if (density === 'd') { vp = ['--w', '1920', '--h', '1080', '--dpr', '1']; cssH = 1080; }
  else if (mobileKey) { vp = ['--w', '390', '--h', '844', '--dpr', '2', '--mobile']; cssH = 844; }
  else { vp = ['--w', '1560', '--h', '3376', '--dpr', '0.5']; cssH = 3376; }
  return { url: `${base}/?${q}`, vp, px: Math.round(V * cssH), V, T, hold: pay.hold };
}

/**
 * THE SIZE CAP, MET AT q78. The world's paper and ground carry a per-device-px grain (σ_Y 3–8,
 * DESIGN §1.7), and WebP spends most of its bits on it: at q78 the aerial and the spike came out
 * at 351 and 377 kB. Quality stays §9.2's 78, so a still over the cap is re-encoded from a copy
 * whose grain is QUIETED in flat areas only, and only as far as the cap needs:
 *   - FLAT vs EDGE: a pixel more than ±EDGE from its σ 1.5 local mean is an edge (ink lines, type,
 *     silhouettes, die-cut edges); it and its 8 neighbours keep their captured value exactly.
 *   - Every other pixel moves a fraction `a` of the way to a σ `s` Gaussian of itself.
 *   - The ladder QUIET is walked in order and the FIRST step that fits is used and reported: `a`
 *     rises 0.1 → 1 at s 0.6, then s 0.7 / 0.8 / 1.0 at a 1. A still under the cap is never touched.
 * Why partial (r10): the r8 script took the full σ 0.6 blur at once, which halved the paper tooth
 * on K1, K5, K6 and K7 only (stillsv: median flat-tile residual σ K1 7.5 → 3.2 beside K2's 8.6), so
 * the reduced path switched between smooth and grained stills chapter to chapter. Quieting only
 * to the cap keeps each still as close to the live render as its bytes allow.
 */
const QUIET = [
  ...[0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map((a) => ({ s: 0.6, a })),
  { s: 0.7, a: 1 }, { s: 0.8, a: 1 }, { s: 1.0, a: 1 },
];
const EDGE = 28;
const readRaw = (img) => img.removeAlpha().raw().toBuffer({ resolveWithObject: true });

/** The captured pixels and the flat-area mask (1 = edge or next to one: never touched). */
async function grainPlan(file) {
  const [a, mean] = await Promise.all([readRaw(sharp(file)), readRaw(sharp(file).blur(1.5))]);
  const { width: w, height: h } = a.info;
  const edge = new Uint8Array(w * h);
  for (let p = 0, i = 0; p < w * h; p += 1, i += 3) {
    const d = Math.max(
      Math.abs(a.data[i] - mean.data[i]), Math.abs(a.data[i + 1] - mean.data[i + 1]), Math.abs(a.data[i + 2] - mean.data[i + 2]));
    if (d > EDGE) edge[p] = 1;
  }
  const keep = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let k = 0;
      for (let dy = -1; dy <= 1 && !k; dy += 1) {
        for (let dx = -1; dx <= 1 && !k; dx += 1) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy >= 0 && yy < h && xx >= 0 && xx < w && edge[yy * w + xx]) k = 1;
        }
      }
      keep[y * w + x] = k;
    }
  }
  return { file, a, keep, w, h, soft: new Map() };
}

/** The capture with its flat-area grain moved a fraction `a` toward a σ `s` blur. */
async function quietGrain(g, { s, a }) {
  if (!g.soft.has(s)) g.soft.set(s, (await readRaw(sharp(g.file).blur(s))).data);
  const soft = g.soft.get(s);
  const out = Buffer.from(g.a.data);
  for (let p = 0; p < g.w * g.h; p += 1) {
    if (g.keep[p]) continue;
    for (let i = p * 3; i < p * 3 + 3; i += 1) out[i] = Math.round(g.a.data[i] + a * (soft[i] - g.a.data[i]));
  }
  return sharp(out, { raw: { width: g.w, height: g.h, channels: 3 } });
}

/** Encode at q78; over the cap, re-encode with the least grain quieting that fits. */
async function encode(file, target, webp) {
  const fit = (img) => img.resize(target.w, target.h, { fit: 'cover' })
    .webp({ quality, effort: 6, smartSubsample: true }).toBuffer();
  let buf = await fit(sharp(file));
  let quiet = null;
  let g = null;
  for (const step of QUIET) {
    if (buf.length <= maxBytes) break;
    g ??= await grainPlan(file);
    buf = await fit(await quietGrain(g, step));
    quiet = step;
  }
  await sharp(buf).toFile(webp);
  return quiet;
}

/** A frame with no structure: every channel's standard deviation under 4 (of 255). */
async function isBlank(file) {
  const st = await sharp(file).stats();
  return st.channels.slice(0, 3).every((c) => c.stdev < 4);
}

function capture(p, png, ms) {
  // shotkit writes `<stem>-<px>.png` for a scroll position.
  const stem = png.slice(0, -'.png'.length);
  const written = `${stem}-${p.px}.png`;
  rmSync(written, { force: true });
  const r = spawnSync(process.execPath, [SK, p.url, png, ...p.vp, '--wait', String(ms), '--scroll', String(p.px),
    '--inject', HIDE, '--eval-each', PROBE], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const log = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
  const line = log.split('\n').find((l) => l.startsWith(`eval[${p.px}]:`));
  let probe = null;
  try { probe = line ? JSON.parse(line.slice(line.indexOf(':') + 1)) : null; } catch { probe = null; }
  return { ok: r.status === 0 && existsSync(written), file: written, probe, log };
}

/** Why a capture does not match its plan, or null. */
function mismatch(key, p, probe) {
  if (!probe) return 'no probe';
  if (probe.stage !== 1 || probe.canvases !== 1) return `canvases ${probe.canvases}, stage ${probe.stage}`;
  if (probe.stills) return 'the page took the stills path';
  if (probe.chapter !== p.hold) return `chapter ${probe.chapter}, want ${p.hold}`;
  if (probe.key !== key) return `key ${probe.key}, want ${key}`;
  if (!(Math.abs(probe.T - p.T) <= 0.02)) return `T ${probe.T}, want ${p.T}`;
  if (probe.tier !== 'high') return `tier ${probe.tier}`;
  return null;
}

// Every plan is checked before the first capture: a bad key fails in a second, not 14 minutes in.
for (const key of keys) for (const density of densities) plan(key, density);

mkdirSync(outDir, { recursive: true });
mkdirSync(tmpDir, { recursive: true });

const rows = [];
let bad = 0;
for (const key of keys) {
  for (const density of densities) {
    const p = plan(key, density);
    const png = path.join(tmpDir, `${key}-${density}.png`);
    const webp = path.join(outDir, `${key}-${density}.webp`);
    const target = DENSITY[density];
    let note = '';
    let shot = null;
    let why = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      shot = capture(p, png, attempt ? wait * 2 : wait);
      why = !shot.ok ? `shotkit: ${shot.log.split('\n').slice(-2).join(' | ')}`
        : (await isBlank(shot.file)) ? 'blank'
          : mismatch(key, p, shot.probe);
      if (!why) break;
      note = `retried (${why})`;
    }
    if (why) {
      bad += 1;
      rows.push({ file: path.basename(webp), status: 'FAIL', T: p.T, note: why });
      continue;
    }
    const meta = await sharp(shot.file).metadata();
    if (meta.width !== target.w || meta.height !== target.h) {
      note = `${note ? `${note}; ` : ''}resized ${meta.width}×${meta.height}`;
    }
    const quiet = await encode(shot.file, target, webp);
    if (quiet !== null) note = `${note ? `${note}; ` : ''}grain quieted σ ${quiet.s} × ${quiet.a}`;
    const bytes = statSync(webp).size;
    const kb = bytes / 1000;
    const over = bytes > maxBytes;
    if (!keep) rmSync(shot.file, { force: true });
    if (over) bad += 1;
    rows.push({
      file: path.basename(webp), status: over ? 'OVER' : 'ok', size: `${target.w}×${target.h}`, kB: kb.toFixed(1),
      chapter: shot.probe.chapter, T: Number(shot.probe.T.toFixed(3)), V: Number(shot.probe.V.toFixed(4)),
      calls: shot.probe.calls, dpr: shot.probe.dpr, note,
    });
  }
}

// §9.2: the old proof still is deleted.
for (const f of existsSync(outDir) ? readdirSync(outDir) : []) {
  if (/^P(-[dm])?\.webp$/.test(f)) {
    rmSync(path.join(outDir, f));
    rows.push({ file: f, status: 'deleted', note: 'old proof still (§9.2)' });
  }
}

console.table(rows);
const count = readdirSync(outDir).filter((f) => f.endsWith('.webp')).length;
console.log(`make-stills: ${count} .webp in ${path.relative(ROOT, outDir) || outDir}; ${bad} problem(s)`);
process.exit(bad ? 1 : 0);
