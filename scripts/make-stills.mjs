#!/usr/bin/env node
/**
 * scripts/make-stills.mjs — the 32 reduced-motion / low-end stills. Owner `mobile`.
 * DESIGN §9.2: `public/intro/stills/{K0..K7,M0..M7}-{d,m}.webp`.
 *
 *   d  desktop density, 1920 × 1080, q78 (≈ 160 kB)
 *   m  mobile density,  780 × 1688,  q78
 *   every file ≤ 220 kB, and the old proof still `P.webp` is deleted.
 *   `smartSubsample` keeps chroma at full resolution where it matters, so the 1-device-px
 *   violet hairlines and the paper speckle do not smear into the paper at 4:2:0. Quality
 *   stays q78 — that number is §9.2's.
 *
 * HOW. Each still is a shotkit capture of `/dev/stage?world=road&still=<key>&chapter=<hold>&shot=1`
 * on a running dev server (`NEXT_PUBLIC_DEV_PAGES=1`), encoded to WebP with sharp. Run them
 * one at a time — this script never runs two browsers at once.
 *
 * WHY `chapter=` AS WELL AS `still=`. On `/dev/stage`, `still=<key>` moves the page's OWN
 * `createCameraRig` and redraws once; the world renders through the WORLD's camera, and
 * the page's per-frame scroll handler sets it from `scrollY` on the very next frame. So
 * `still=` alone yields the V 0 frame for every key (measured: `still=M3`, `still=M7` and
 * `still=M3&T=25.5` give byte-identical PNGs; filed REQUESTS [to-core]). `chapter=<hold>`
 * scrolls to the key's hold chapter, where the camera sits exactly on the key for the whole
 * chapter (measured: the 3b start and the 3b midpoint give byte-identical PNGs), so the
 * world camera is AT the key. `still=` is kept so the URL is still the one BUILD-PLAN names.
 *
 * WHICH ARTBOARD. The page picks its ladder from the viewport (`< 1240` px → mobile):
 *   K*-d  1920 × 1080 @1                        desktop ladder
 *   K*-m  1560 × 3376 @0.5 → 780 × 1688        desktop ladder (≥ 1240 wide), portrait
 *   M*-d  1920 × 1080 @1, `mobile=1`           mobile ladder, landscape
 *   M*-m   390 ×  844 @2 → 780 × 1688, mobile  mobile ladder
 * StillsFallback SERVES two of the four sets, chosen by aspect on either artboard (ERRATA
 * 2026-12-03 19:02): K*-d in landscape (w > h), M*-m in portrait. K*-m and M*-d are still
 * made, because §9.2 and BUILD-PLAN count 32 files.
 *
 * usage
 *   SK=/path/to/shot.mjs node scripts/make-stills.mjs [--base http://localhost:3000]
 *        [--keys K3,M3] [--density d,m] [--out public/intro/stills] [--tmp DIR]
 *        [--quality 78] [--max-kb 220] [--wait 3500] [--sk /path/to/shot.mjs]
 * Exits 1 if any still failed, came back blank twice, or is over the size cap.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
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

const ALL_KEYS = ['K0', 'K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7', 'M0', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7'];
/** The hold chapter of each key: the camera sits on the key for the whole chapter. */
const HOLD = { 0: 'H', 1: '1b', 2: '2b', 3: '3b', 4: '4b', 5: '5b', 6: '6h', 7: '7b' };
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
const wait = String(Number(opt('wait', 3500)));
const SK = opt('sk', process.env.SK);

const HIDE = "document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');"
  + "s.textContent='[data-rcpt-hud],nextjs-portal{display:none!important}';document.head.appendChild(s)});";

function fail(msg) {
  console.error(`make-stills: ${msg}`);
  process.exit(1);
}

for (const k of keys) if (!ALL_KEYS.includes(k)) fail(`unknown key '${k}'`);
for (const d of densities) if (!(d in DENSITY)) fail(`unknown density '${d}' (d or m)`);
if (!SK || !existsSync(SK)) fail('set SK (or --sk) to shotkit\'s shot.mjs');

/** URL + shotkit viewport args for one still. */
function plan(key, density) {
  const mobileKey = key.startsWith('M');
  const q = new URLSearchParams({ world: 'road', still: key, chapter: HOLD[key[1]], shot: '1' });
  if (mobileKey) q.set('mobile', '1');
  let vp;
  if (density === 'd') vp = ['--w', '1920', '--h', '1080', '--dpr', '1'];
  else if (mobileKey) vp = ['--w', '390', '--h', '844', '--dpr', '2', '--mobile'];
  else vp = ['--w', '1560', '--h', '3376', '--dpr', '0.5'];
  return { url: `${base}/dev/stage?${q}`, vp };
}

/** A frame with no structure: every channel's standard deviation under 4 (of 255). */
async function isBlank(file) {
  const st = await sharp(file).stats();
  return st.channels.slice(0, 3).every((c) => c.stdev < 4);
}

function capture(url, vp, png) {
  const r = spawnSync(process.execPath, [SK, url, png, ...vp, '--wait', wait, '--inject', HIDE], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return { ok: r.status === 0 && existsSync(png), log: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() };
}

mkdirSync(outDir, { recursive: true });
mkdirSync(tmpDir, { recursive: true });

const rows = [];
let bad = 0;
for (const key of keys) {
  for (const density of densities) {
    const { url, vp } = plan(key, density);
    const png = path.join(tmpDir, `${key}-${density}.png`);
    const webp = path.join(outDir, `${key}-${density}.webp`);
    const target = DENSITY[density];
    let note = '';
    let shot = capture(url, vp, png);
    if (shot.ok && await isBlank(png)) {
      note = 'blank once, retried';
      shot = capture(url, vp, png);
    }
    if (!shot.ok) {
      bad += 1;
      rows.push({ file: path.basename(webp), status: 'FAIL', note: shot.log.split('\n').slice(-3).join(' | ') });
      continue;
    }
    if (await isBlank(png)) {
      bad += 1;
      rows.push({ file: path.basename(webp), status: 'BLANK', note: 'blank twice' });
      continue;
    }
    const meta = await sharp(png).metadata();
    let img = sharp(png);
    if (meta.width !== target.w || meta.height !== target.h) {
      img = img.resize(target.w, target.h, { fit: 'cover' });
      note = `${note ? `${note}; ` : ''}resized ${meta.width}×${meta.height}`;
    }
    await img.webp({ quality, effort: 6, smartSubsample: true }).toFile(webp);
    const kb = statSync(webp).size / 1024;
    const over = kb > maxKB;
    if (over) bad += 1;
    rows.push({ file: path.basename(webp), status: over ? 'OVER' : 'ok', size: `${target.w}×${target.h}`, kB: kb.toFixed(1), note });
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
console.log(`make-stills: ${count} .webp in ${path.relative(ROOT, outDir)}; ${bad} problem(s)`);
process.exit(bad ? 1 : 0);
