/**
 * src/stage/quality.ts — tier, mode and DPR. Owner `core`.
 *
 * DESIGN §9.1 (artboard breakpoint 1240 CSS px, Tier Mobile), §9.2 (the reduced trigger and
 * the low-end gate) and §9.3 (the per-tier DPR caps and shadow resolutions).
 */
import type { Mode, Tier } from './types';

/** DESIGN §9.1: the desktop artboard applies at >= 1240 CSS px, the mobile artboard below it. */
export const ARTBOARD_BREAKPOINT = 1240;

/** DESIGN §9.3: High caps DPR 2 at 4.2 MP; Mid 1.5; Low 1.25; Mobile 1.5. */
export const TIER_DPR: Record<Tier, number> = { high: 2, mid: 1.5, low: 1.25, mobile: 1.5 };

/**
 * DESIGN §9.3 mechanism 6: 2048 on High and Mid, 1024 on Low; Mobile RAISED to 2048 by ERRATA
 * 2026-12-04 18:10 item 2 ("only if the mobile frame budget holds"). Measured headless (so
 * advisory, §9.3) on the real intro under --mobile (390 × 844, stage DPR 1.5) at M1 and M5, with
 * the 9-tap PCF: __rcpt.fps median 59.9 / p5 ≥ 59.5 at both 1024 and 2048 (§9.3's floor: 45 / 35;
 * the probe's control, 20 ms of main-thread work per frame, reads p5 29.9), and a forced
 * shadow-plus-frame render 2.1–2.9 ms at 1024 against 1.7–3.6 ms at 2048 (8192: 5.9 ms). At 1024
 * the M1 shadow texel is 2.56 cm, and the desk and Auditor shadows drew as lumpy blobs.
 *
 * 2048 IS NOT ENOUGH AT M1 (mat5 polish r2, sent for a ruling: cam's box fit or a 4096 cap). On
 * /dev/stage?world=road&figures=1 --mobile 390 × 844 dpr 2 at scroll 2659 the box is 26.25 m, the
 * texel 1.282 cm, and the trestle's diagonal-leg and stretcher shadows step in rounded notches
 * where the 8192 control draws straight bars. Ink-mask XOR against that control over
 * [0,900,780,1300]: 2048 4.8 %, 4096 2.2 % (control vs itself 0). The forced shadow-plus-frame
 * render on /?shot=1 at the same stop: 2.87 / 2.98 ms at 2048, 4.30 / 4.30 ms at 4096 (first
 * runs 3.97 / 4.96; fps 59.9 at both, headless, advisory). The filter cannot recover it: see
 * SHADOW_PCF_TAPS.
 */
export const TIER_SHADOW_RES: Record<Tier, number> = { high: 2048, mid: 2048, low: 1024, mobile: 2048 };

/** DESIGN §9.3: High is capped at 4.2 MP of backing store. */
export const MAX_PIXELS = 4.2e6;

/** DESIGN §9.2's low-end gate: a median frame over 33 ms across the first 90 frames. */
export const GATE = { frames: 90, medianMs: 33 } as const;

interface QueryFlags {
  shot: boolean;
  dev: boolean;
  stats: boolean;
  tier: Tier | null;
  gateLow: boolean;
  mobile: boolean;
  reduced: boolean;
}

function isTier(v: string | null): v is Tier {
  return v === 'high' || v === 'mid' || v === 'low' || v === 'mobile';
}

/**
 * BUILD-PLAN §1 rule 7's flags. `__rcpt` and `__rcptLeak` exist only under `?dev`, `?shot` or
 * `?stats` — in the QUERY STRING. A URL with only a hash (`/#proof`) does not set them.
 */
export function readFlags(search?: string): QueryFlags {
  const raw = search ?? (typeof window === 'undefined' ? '' : window.location.search);
  const q = new URLSearchParams(raw);
  const t = q.get('tier');
  return {
    shot: q.has('shot'),
    dev: q.has('dev'),
    stats: q.has('stats'),
    tier: isTier(t) ? t : null,
    gateLow: q.get('gate') === 'low',
    mobile: q.get('mobile') === '1',
    reduced: q.get('reduced') === '1',
  };
}

/** True when `window.__rcpt` / `window.__rcptLeak` should be installed. */
export function debugEnabled(search?: string): boolean {
  const f = readFlags(search);
  return f.dev || f.shot || f.stats;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** A WebGL context this page lost and did not get back (Stage.ts, viewport.ts `createContextWatch`). */
let webglLost = false;
/**
 * Record that the stage's context was lost for good (sceneF r18, WK18-03). Sticky for the page's
 * life: every later `lowEndGate` reads true, so the renewed visit takes the stills path. A reload
 * tries WebGL again.
 */
export function markWebglLost(): void { webglLost = true; }
/** For tests: forget a recorded loss. */
export function resetWebglLost(): void { webglLost = false; }

/** DESIGN §9.2's trigger: no WebGL2, or deviceMemory <= 2. The frame-median half of the gate
 *  is measured at runtime by `mobile`'s `intro/gate.ts` and arrives here as `?gate=low`. A
 *  context the page lost and never got back (`markWebglLost`) counts as none. */
export function lowEndGate(): boolean {
  if (webglLost) return true;
  if (typeof window === 'undefined') return false;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (typeof mem === 'number' && mem <= 2) return true;
  try {
    const c = document.createElement('canvas');
    if (!c.getContext('webgl2')) return true;
  } catch {
    return true;
  }
  return false;
}

export function detectMode(search?: string): Mode {
  const f = readFlags(search);
  if (f.reduced || f.gateLow) return 'reduced';
  if (prefersReducedMotion() || lowEndGate()) return 'reduced';
  if (f.mobile) return 'mobile';
  if (typeof window === 'undefined') return 'desktop';
  return window.innerWidth < ARTBOARD_BREAKPOINT ? 'mobile' : 'desktop';
}

export function detectTier(mode: Mode, search?: string): Tier {
  const f = readFlags(search);
  if (f.tier) return f.tier;
  if (mode === 'mobile') return 'mobile';
  if (typeof window === 'undefined') return 'high';
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (typeof mem === 'number' && mem <= 4) return 'low';
  return (window.devicePixelRatio ?? 1) >= 2 ? 'high' : 'mid';
}

/** The DPR actually used: the tier cap, then the 4.2 MP backing-store cap. */
export function resolveDpr(tier: Tier, w: number, h: number, deviceDpr?: number): number {
  const device = deviceDpr ?? (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);
  let dpr = Math.min(device, TIER_DPR[tier]);
  const area = w * h;
  if (area > 0 && area * dpr * dpr > MAX_PIXELS) dpr = Math.sqrt(MAX_PIXELS / area);
  return Math.max(1, Math.round(dpr * 100) / 100);
}
