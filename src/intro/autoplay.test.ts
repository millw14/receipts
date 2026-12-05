/**
 * src/intro/autoplay.test.ts — owner `auto`. DESIGN §4.16's `?autoplay=1` schedule, the reduced
 * run, and the hand-back: the pause points, the pace, the total, and stop-on-input.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLadder } from '@/stage/timeline/ladder';
import { createLoadRegistry } from '@/stage/loadRegistry';
import { INTRO_SHOT } from '@/stage/types';
import { MANIFESTO_REDUCED_P } from '@/intro/ManifestoTape';
import { firstPoll } from '@/intro/fx/introBoot';
import {
  AUTOPLAY, AUTOPLAY_CSS, HIDE_ATTR, INPUT_EVENTS, PAUSE_CHAPTERS, STILLS_7B, autoplayPx, autoplayRequested,
  autoplayVelocity, createAutoplay, createStillsAutoplay, describeData, isHandoverInput, pausePoints, planAutoplay,
  planStills, standInBehindClock, standsIn, startWhenSettled, stillIndexAt, type AutoplayPhase,
} from './autoplay';
import {
  INITIAL_FEED, getIntroFeed, getIntroFeedRaw, resetIntroFeed, setIntroStandIn, standInFeed, startIntroFeed,
  type IntroFeed,
} from './useIntroData';

const desktop = createLadder('desktop');
const mobile = createLadder('mobile');
const reduced = createLadder('reduced');

/** The measured document limits at 7b7290a (`/?shot=1`, the `end` stop's scrollY). */
const D1440 = { rvhPx: 900, maxPx: 17826 };
const M390 = { rvhPx: 844, maxPx: 17208 };

const planD = planAutoplay({ chapters: desktop.chapters, totalV: desktop.totalV, ...D1440 });
const planM = planAutoplay({ chapters: mobile.chapters, totalV: mobile.totalV, ...M390 });

/** Sample a plan at `dt` and return [t, px][]. */
function sample(plan: ReturnType<typeof planAutoplay>, dt = 1 / 240): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let t = 0; t <= plan.total + dt; t += dt) out.push([t, autoplayPx(plan, t)]);
  return out;
}

describe('the flag', () => {
  it('is on only for autoplay=1 on /', () => {
    expect(autoplayRequested({ pathname: '/', search: '?autoplay=1' })).toBe(true);
    expect(autoplayRequested({ pathname: '/', search: '?dev=1&autoplay=1' })).toBe(true);
    for (const search of ['', '?autoplay', '?autoplay=0', '?autoplay=true', '?autoplay=11', '?shot=1', '?Autoplay=1']) {
      expect(autoplayRequested({ pathname: '/', search })).toBe(false);
    }
    for (const pathname of ['/app', '/app/c/abc', '/c/abc', '/api/og', '/leaderboard', '/x']) {
      expect(autoplayRequested({ pathname, search: '?autoplay=1' })).toBe(false);
    }
    expect(autoplayRequested(null)).toBe(false);
  });
});

describe('pause points: the midpoints of the five beat holds and the aerial hold', () => {
  it('desktop', () => {
    expect(PAUSE_CHAPTERS).toEqual(['1b', '2b', '3b', '4b', '5b', '6h']);
    expect(pausePoints(desktop.chapters)).toEqual([
      { chapter: '1b', v: 3.6 }, { chapter: '2b', v: 6.4 }, { chapter: '3b', v: 8.5 },
      { chapter: '4b', v: 10.1 }, { chapter: '5b', v: 11.8 }, { chapter: '6h', v: 14.7 },
    ]);
  });
  it('mobile (the 15.65 V ladder)', () => {
    expect(pausePoints(mobile.chapters).map((p) => p.v)).toEqual([3.15, 5.7, 7.7, 9.1, 10.6, 13.85]);
  });
  it('every pause sits on a hold: no camera move, no cut', () => {
    for (const l of [desktop, mobile]) {
      for (const p of pausePoints(l.chapters)) {
        const c = l.chapters.find((x) => x.id === p.chapter)!;
        expect(c.from).toBeUndefined();
        expect(c.cut).toBeFalsy();
        expect(l.at(p.v).chapter).toBe(p.chapter);
      }
    }
  });
});

describe('the full-motion schedule', () => {
  it('total is <= 77.7 s and 75 ± 4 on both artboards: 17.0 / 0.38 + 6 × 1.6 + flow + one ramp on desktop', () => {
    // DESIGN §4.16: 44.7 s of ladder + 9.6 s of pauses + 22 s of plies-and-footer autoscroll; ERRATA
    // 2026-12-05 15:40 "Autoplay length": the ramps are folded into the pauses, planned <= 77.7 s.
    expect(AUTOPLAY.flowS).toBe(22);
    expect(AUTOPLAY.pauseS).toBe(1.6);
    expect(AUTOPLAY.rampS).toBe(0.3);
    const expected = 17.0 / 0.38 + 6 * AUTOPLAY.pauseS + AUTOPLAY.flowS + AUTOPLAY.rampS;
    expect(planD.total).toBeCloseTo(expected, 6);
    expect(planD.total).toBeCloseTo(76.637, 2);
    expect(planD.total).toBeLessThanOrEqual(77.7);
    expect(planM.total).toBeLessThanOrEqual(77.7);
    expect(Math.abs(planD.total - 75)).toBeLessThanOrEqual(4);
    expect(Math.abs(planM.total - 75)).toBeLessThanOrEqual(4);
    // the headroom under 75 + 4 a loaded machine's clamped frames may spend
    expect(79 - planD.total).toBeGreaterThan(2.3);
    // the run does not depend on the viewport height on the desktop artboard (V is the unit)
    const p1080 = planAutoplay({ chapters: desktop.chapters, totalV: desktop.totalV, rvhPx: 1080, maxPx: 21000 });
    expect(p1080.total).toBeCloseTo(planD.total, 9);
  });

  it('starts at 0 at rest, ends on the document foot at rest, and never goes back', () => {
    const s = sample(planD);
    expect(autoplayPx(planD, 0)).toBe(0);
    expect(autoplayVelocity(planD, 0)).toBe(0);
    expect(autoplayPx(planD, planD.total)).toBe(D1440.maxPx);
    expect(autoplayPx(planD, planD.total + 5)).toBe(D1440.maxPx);
    for (let i = 1; i < s.length; i += 1) expect(s[i][1]).toBeGreaterThanOrEqual(s[i - 1][1] - 1e-9);
  });

  it('rests EXACTLY on each pause px for pauseS − rampS (1.3 s), at the planned times', () => {
    const dt = 1 / 1000;
    for (const plan of [planD, planM]) {
      expect(plan.pauses).toHaveLength(6);
      for (const p of plan.pauses) {
        expect(p.t1 - p.t0).toBeCloseTo(AUTOPLAY.pauseS - AUTOPLAY.rampS, 9);
        // inside: exactly on the px
        for (let t = p.t0; t <= p.t1; t += dt) expect(autoplayPx(plan, t)).toBeCloseTo(p.px, 6);
        // just outside: not yet / no longer there (so the rest is not longer than planned)
        expect(p.px - autoplayPx(plan, p.t0 - 0.02)).toBeGreaterThan(0);
        expect(autoplayPx(plan, p.t1 + 0.02) - p.px).toBeGreaterThan(0);
        // it eases in over one ramp: rampS before the rest, the scroll still moves, at under cruise
        const v0 = autoplayVelocity(plan, p.t0 - AUTOPLAY.rampS / 2);
        expect(v0).toBeGreaterThan(0);
        expect(v0).toBeLessThan(AUTOPLAY.speedV * (plan === planD ? D1440.rvhPx : M390.rvhPx));
      }
    }
  });

  it('each pause costs exactly pauseS of run time (the ramps folded in), as §4.16 counts 6 × 1.6 s', () => {
    for (const [l, d] of [[desktop, D1440], [mobile, M390]] as const) {
      const none = planAutoplay({ chapters: l.chapters, totalV: l.totalV, ...d, pauseS: AUTOPLAY.rampS });
      const full = planAutoplay({ chapters: l.chapters, totalV: l.totalV, ...d });
      // a pause as short as its own ramp has no rest at all: the difference is the 6 pauses' time
      expect(full.total - none.total).toBeCloseTo(6 * (AUTOPLAY.pauseS - AUTOPLAY.rampS), 9);
      const travel = l.totalV / AUTOPLAY.speedV;
      expect(full.total).toBeCloseTo(travel + 6 * AUTOPLAY.pauseS + AUTOPLAY.flowS + AUTOPLAY.rampS, 9);
    }
  });

  it('cruises at 0.38 V/s through the ladder and changes pace only through 0.3 s ramps', () => {
    const rvh = D1440.rvhPx;
    // mid-leg between 1b and 2b: full cruise
    const mid = (planD.pauses[0].t1 + planD.pauses[1].t0) / 2;
    expect(autoplayVelocity(planD, mid) / rvh).toBeCloseTo(AUTOPLAY.speedV, 9);
    // velocity is continuous: its largest change between 1 ms samples is the ramp's slope
    const slope = (AUTOPLAY.speedV * rvh) / AUTOPLAY.rampS;
    let maxJump = 0;
    let maxV = 0;
    for (let t = 0.0005; t < planD.total; t += 0.001) {
      const a = autoplayVelocity(planD, t);
      const b = autoplayVelocity(planD, t + 0.001);
      maxJump = Math.max(maxJump, Math.abs(b - a));
      maxV = Math.max(maxV, a);
    }
    expect(maxJump).toBeLessThanOrEqual(slope * 0.001 * 1.0001);
    expect(maxV / rvh).toBeLessThanOrEqual(AUTOPLAY.speedV + 1e-9);
  });

  it('reaches V 17.0 then takes the plies and the footer in ~flowS', () => {
    // within the ramp: the average straddles the change of pace (0.38 V/s → the flow's)
    expect(Math.abs(autoplayPx(planD, planD.ladderEndT) / D1440.rvhPx - 17.0)).toBeLessThan(0.02);
    expect(autoplayPx(planD, planD.ladderEndT + AUTOPLAY.rampS) / D1440.rvhPx).toBeGreaterThan(17.0);
    expect(planD.total - planD.ladderEndT).toBeCloseTo(AUTOPLAY.flowS + AUTOPLAY.rampS / 2, 9);
    // the ladder part's length is the spec's 44.7 s of travel plus six 1.6 s pauses
    expect(planD.ladderEndT - AUTOPLAY.rampS / 2).toBeCloseTo(17.0 / 0.38 + 6 * AUTOPLAY.pauseS, 9);
  });

  it('keeps the same V at the same time when --r-vh changes (a resize keeps the reader on the story)', () => {
    const a = planAutoplay({ chapters: desktop.chapters, totalV: desktop.totalV, rvhPx: 900, maxPx: 17826 });
    const b = planAutoplay({ chapters: desktop.chapters, totalV: desktop.totalV, rvhPx: 1080, maxPx: 21000 });
    for (const t of [3, 9.9, 20, 33.3, 47, 54]) expect(autoplayPx(a, t) / 900).toBeCloseTo(autoplayPx(b, t) / 1080, 9);
  });
});

describe('the reduced run (stills path): one jump per stop, no scrubbed entries', () => {
  const plan = planStills({ reduced: reduced.chapters, desktop: desktop.chapters });
  it('stops on every reduced chapter, twice on 7b, then the three plies and the foot', () => {
    expect(plan.stops.map((s) => s.label)).toEqual([
      'H', '1b', '2b', '3b', '4b', '5b', '6h', '7b manifesto', '7b proof', 'ply 1', 'ply 2', 'ply 3', 'foot',
    ]);
    for (const s of plan.stops) {
      if (s.at.kind !== 'v') continue;
      const ch = reduced.at(s.at.v).chapter;
      expect(s.label.startsWith(ch)).toBe(true);
    }
  });
  it('7b stops inside the reduced tape span, then after it', () => {
    const c = reduced.chapters.find((x) => x.id === '7b')!;
    expect(STILLS_7B.manifestoP).toBeGreaterThan(MANIFESTO_REDUCED_P[0]);
    expect(STILLS_7B.manifestoP).toBeLessThan(MANIFESTO_REDUCED_P[1]);
    expect(STILLS_7B.proofP).toBeGreaterThan(MANIFESTO_REDUCED_P[1]);
    expect(reduced.at(c.v0 + STILLS_7B.proofP * (c.v1 - c.v0)).chapter).toBe('7b');
  });
  it('each still holds as long as its hold plays in full motion; shorter than the full run', () => {
    const d = (id: string) => desktop.chapters.find((c) => c.id === id)!;
    const by = new Map(plan.stops.map((s) => [s.label, s.dwell]));
    expect(by.get('1b')).toBeCloseTo((d('1b').v1 - d('1b').v0) / 0.38 + 1.6, 3);
    expect(by.get('6h')).toBeCloseTo((d('6h').v1 - d('6h').v0) / 0.38 + 1.6, 3);
    expect(by.get('H')).toBeCloseTo((d('H').v1 - d('H').v0) / 0.38, 3);
    expect(by.get('7b manifesto')! + by.get('7b proof')!).toBeCloseTo((d('7b').v1 - d('7b').v0) / 0.38, 3);
    expect(plan.total).toBeCloseTo(54.79, 1);
    expect(plan.total).toBeLessThan(planD.total);
  });
  it('stillIndexAt walks the stops in order', () => {
    expect(stillIndexAt(plan, 0)).toBe(0);
    expect(stillIndexAt(plan, plan.stops[3].t0 + 0.01)).toBe(3);
    expect(stillIndexAt(plan, plan.total + 10)).toBe(plan.stops.length - 1);
  });
});

// ---------------------------------------------------------------------------
// the hand-back
// ---------------------------------------------------------------------------

function fakeBus() {
  const subs: Array<{ fn: (p: { t: number; dt: number; norm: number }) => void; pr: number }> = [];
  return {
    on(_e: 'raf', fn: (p: { t: number; dt: number; norm: number }) => void, pr = 0) {
      const s = { fn, pr };
      subs.push(s);
      return () => { const i = subs.indexOf(s); if (i >= 0) subs.splice(i, 1); };
    },
    tick(t: number) { for (const s of [...subs]) s.fn({ t, dt: 1 / 60, norm: 1 }); },
    get size() { return subs.length; },
  };
}

function fakeLenis(limit = D1440.maxPx) {
  return {
    scroll: 0,
    limit,
    calls: 0,
    scrollTo(px: number) { this.scroll = Math.min(Math.max(px, 0), this.limit); this.calls += 1; },
  };
}

function rig(opts: { keepParked?: boolean } = {}) {
  const bus = fakeBus();
  const lenis = fakeLenis();
  const target = new EventTarget();
  const parallax: boolean[] = [];
  const phases: AutoplayPhase[] = [];
  const attrs = new Map<string, string>();
  const ctl = createAutoplay({
    bus: bus as never, lenis, chapters: desktop.chapters, totalV: desktop.totalV, rvh: { px: () => 900 },
    parallax: (on) => parallax.push(on), keepParked: opts.keepParked, target,
    html: { setAttribute: (n, v) => attrs.set(n, v), removeAttribute: (n) => attrs.delete(n) },
    onPhase: (p) => phases.push(p),
  });
  const run = (from: number, to: number) => { for (let t = from; t <= to + 1e-9; t += 1 / 60) bus.tick(t); };
  return { bus, lenis, target, parallax, phases, attrs, ctl, run };
}

const keyEvent = (key: string, mods: { metaKey?: boolean; ctrlKey?: boolean } = {}) =>
  Object.assign(new Event('keydown'), { key, metaKey: false, ctrlKey: false, ...mods });

describe('stop on input', () => {
  it('arms with the pointer parked and drives nothing until start (the loader unlock)', () => {
    const r = rig();
    expect(r.ctl.phase).toBe('armed');
    expect(r.parallax).toEqual([false]);
    expect(r.attrs.get('data-r-autoplay')).toBe('armed');
    r.run(0, 1);
    expect(r.lenis.calls).toBe(0);
    expect(r.bus.size).toBe(0);
  });

  it('drives Lenis on the rAF once started, on the plan', () => {
    const r = rig();
    r.ctl.start();
    r.run(100, 100 + 12);
    expect(r.ctl.phase).toBe('running');
    expect(r.lenis.scroll / 900).toBeCloseTo(autoplayPx(planD, r.ctl.elapsed) / 900, 6);
    expect(r.ctl.elapsed).toBeCloseTo(12, 1);
  });

  for (const type of INPUT_EVENTS) {
    it(`a ${type} stops it at once, unhooks the rAF, and gives the pointer back`, () => {
      const r = rig();
      r.ctl.start();
      r.run(0, 5);
      const at = r.lenis.scroll;
      r.target.dispatchEvent(type === 'keydown' ? keyEvent(' ') : new Event(type));
      expect(r.ctl.phase).toBe('stopped');
      expect(r.ctl.reason).toBe(`input:${type}`);
      expect(r.bus.size).toBe(0);
      expect(r.parallax).toEqual([false, true]);
      r.run(5, 10);
      expect(r.lenis.scroll).toBe(at); // nothing drives it any more
      // the reader's own scroll is not fought
      r.lenis.scrollTo(at + 600);
      r.run(10, 11);
      expect(r.lenis.scroll).toBe(at + 600);
      // and nothing restarts it
      r.ctl.start();
      expect(r.ctl.phase).toBe('stopped');
    });
  }

  it('input before the unlock (the loader) is ignored: a click to focus the window cannot cancel the take', () => {
    const r = rig();
    r.target.dispatchEvent(new Event('pointerdown'));
    r.target.dispatchEvent(new Event('wheel'));
    r.target.dispatchEvent(keyEvent(' '));
    expect(r.ctl.phase).toBe('armed');
    expect(r.ctl.reason).toBeNull();
    r.ctl.start();
    r.run(0, 3);
    expect(r.ctl.phase).toBe('running');
    expect(r.lenis.calls).toBeGreaterThan(0);
    // positive control on the same rig: once it moves, the same click hands the scroll back
    r.target.dispatchEvent(new Event('pointerdown'));
    expect(r.ctl.phase).toBe('stopped');
    expect(r.ctl.reason).toBe('input:pointerdown');
  });

  it('a pointer move, a bare modifier or a Cmd/Ctrl chord (the recorder shortcut) does not stop it', () => {
    const r = rig();
    r.ctl.start();
    r.run(0, 2);
    r.target.dispatchEvent(new Event('pointermove'));
    r.target.dispatchEvent(new Event('mousemove'));
    for (const k of ['Shift', 'Meta', 'Control', 'Alt']) r.target.dispatchEvent(keyEvent(k));
    r.target.dispatchEvent(keyEvent('5', { metaKey: true }));
    r.target.dispatchEvent(keyEvent('r', { ctrlKey: true }));
    expect(r.ctl.phase).toBe('running');
    // positive control on the same instrument: a plain key does stop it
    r.target.dispatchEvent(keyEvent('ArrowDown'));
    expect(r.ctl.phase).toBe('stopped');
  });

  it('isHandoverInput', () => {
    expect(isHandoverInput({ type: 'wheel' })).toBe(true);
    expect(isHandoverInput({ type: 'touchstart' })).toBe(true);
    expect(isHandoverInput({ type: 'pointerdown' })).toBe(true);
    expect(isHandoverInput({ type: 'keydown', key: 'Escape' })).toBe(true);
    expect(isHandoverInput({ type: 'keydown', key: 'Shift' })).toBe(false);
    expect(isHandoverInput({ type: 'keydown', key: 'c', metaKey: true })).toBe(false);
    expect(isHandoverInput({ type: 'pointermove' })).toBe(false);
  });

  it('runs to done at the foot, unhooks, and keeps parallax off under __parkPointer', () => {
    const r = rig({ keepParked: true });
    r.ctl.start();
    r.run(0, planD.total + 0.5);
    expect(r.ctl.phase).toBe('done');
    expect(r.lenis.scroll).toBe(D1440.maxPx);
    expect(r.bus.size).toBe(0);
    expect(r.parallax).toEqual([false]);
    expect(r.phases).toEqual(['armed', 'running', 'done']);
  });

  it('a long stall advances the schedule by at most maxStepS (a hidden tab does not skip the story)', () => {
    const r = rig();
    r.ctl.start();
    r.bus.tick(0);
    r.bus.tick(30);
    expect(r.ctl.elapsed).toBeCloseTo(AUTOPLAY.maxStepS, 9);
  });

  it('dispose stops, unhooks the input and removes the attribute', () => {
    const r = rig();
    r.ctl.start();
    r.run(0, 1);
    r.ctl.dispose();
    expect(r.ctl.phase).toBe('stopped');
    expect(r.ctl.reason).toBe('dispose');
    expect(r.bus.size).toBe(0);
    expect(r.attrs.has('data-r-autoplay')).toBe(false);
    r.target.dispatchEvent(new Event('wheel'));
    expect(r.ctl.reason).toBe('dispose');
  });
});

describe('the reduced controller', () => {
  function stills() {
    const plan = planStills({ reduced: reduced.chapters, desktop: desktop.chapters });
    let now = 0;
    const timers: Array<{ at: number; fn: () => void; id: number }> = [];
    let id = 0;
    const jumps: number[] = [];
    const target = new EventTarget();
    const ctl = createStillsAutoplay({
      plan,
      resolve: (at) => (at.kind === 'v' ? Math.round(at.v * 900) : at.kind === 'end' ? 9999 : 5000 + at.n),
      jump: (px) => jumps.push(px),
      target,
      now: () => now,
      setTimer: (fn, ms) => { id += 1; timers.push({ at: now + ms, fn, id }); return id; },
      clearTimer: (h) => { const i = timers.findIndex((x) => x.id === h); if (i >= 0) timers.splice(i, 1); },
    });
    const advance = (ms: number) => {
      const end = now + ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        const next = timers[0];
        if (!next || next.at > end) break;
        timers.shift();
        now = next.at;
        next.fn();
      }
      now = end;
    };
    return { plan, ctl, jumps, target, advance, timers };
  }

  it('jumps once per stop on a drift-free clock and ends at the foot', () => {
    const s = stills();
    s.ctl.start();
    s.advance(s.plan.total * 1000 + 50);
    expect(s.ctl.phase).toBe('done');
    expect(s.jumps).toHaveLength(s.plan.stops.length);
    expect(s.jumps[s.jumps.length - 1]).toBe(9999);
    for (const [i, j] of s.ctl.jumps.entries()) expect(j[0]).toBeCloseTo(s.plan.stops[i].t0, 3);
  });

  it('input before start is ignored; once running it stops', () => {
    const s = stills();
    s.target.dispatchEvent(new Event('wheel'));
    expect(s.ctl.phase).toBe('armed');
    s.ctl.start();
    expect(s.ctl.phase).toBe('running');
    s.target.dispatchEvent(new Event('wheel'));
    expect(s.ctl.phase).toBe('stopped');
  });

  it('any input stops it; nothing jumps after', () => {
    const s = stills();
    s.ctl.start();
    s.advance(8000);
    const n = s.jumps.length;
    s.target.dispatchEvent(new Event('touchstart'));
    expect(s.ctl.phase).toBe('stopped');
    s.advance(60000);
    expect(s.jumps).toHaveLength(n);
    expect(s.timers).toHaveLength(0);
  });
});

describe('the stills path waits for the first poll (startWhenSettled)', () => {
  function waiting() {
    const plan = planStills({ reduced: reduced.chapters, desktop: desktop.chapters });
    let now = 0;
    const timers: Array<{ at: number; fn: () => void; id: number }> = [];
    let id = 0;
    const jumps: number[] = [];
    const target = new EventTarget();
    const ctl = createStillsAutoplay({
      plan,
      resolve: (at) => (at.kind === 'v' ? Math.round(at.v * 900) : at.kind === 'end' ? 9999 : 5000 + at.n),
      jump: (px) => jumps.push(px),
      target,
      now: () => now,
      setTimer: (fn, ms) => { id += 1; timers.push({ at: now + ms, fn, id }); return id; },
      clearTimer: (h) => { const i = timers.findIndex((x) => x.id === h); if (i >= 0) timers.splice(i, 1); },
    });
    const advance = (ms: number) => {
      const end = now + ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        const next = timers[0];
        if (!next || next.at > end) break;
        timers.shift();
        now = next.at;
        next.fn();
      }
      now = end;
    };
    let settle: () => void = () => {};
    const settled = new Promise<void>((r) => { settle = r; });
    let started = 0;
    const cancel = startWhenSettled(ctl, settled, target, () => { started += 1; });
    const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
    return { plan, ctl, jumps, target, advance, settle, flush, cancel, started: () => started, timers };
  }

  it('nothing moves before the first poll settles; the plan\'s clock starts at the settle', async () => {
    const s = waiting();
    s.advance(3200); // the first poll takes 3.2 s
    await s.flush();
    expect(s.ctl.phase).toBe('armed');
    expect(s.jumps).toHaveLength(0);
    s.settle();
    await s.flush();
    expect(s.started()).toBe(1);
    expect(s.ctl.phase).toBe('running');
    expect(s.jumps).toHaveLength(1); // the first still, at the settle
    s.advance(s.plan.total * 1000 + 50);
    expect(s.ctl.phase).toBe('done');
    // every jump on the plan's own clock, counted from the settle (not from the page load)
    for (const [i, j] of s.ctl.jumps.entries()) expect(j[0]).toBeCloseTo(s.plan.stops[i].t0, 3);
  });

  it('a reader\'s hand during the wait hands the page back: it never starts, nothing jumps', async () => {
    const s = waiting();
    s.advance(1000);
    s.target.dispatchEvent(new Event('wheel'));
    expect(s.ctl.phase).toBe('stopped');
    expect(s.ctl.reason).toBe('input:wheel');
    s.settle();
    await s.flush();
    expect(s.started()).toBe(0);
    s.advance(60_000);
    expect(s.jumps).toHaveLength(0);
    expect(s.timers).toHaveLength(0);
  });

  it('a bare modifier or the recorder\'s Cmd chord during the wait does not; it starts on the settle', async () => {
    const s = waiting();
    s.target.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Shift' }));
    s.target.dispatchEvent(Object.assign(new Event('keydown'), { key: 'r', metaKey: true }));
    expect(s.ctl.phase).toBe('armed');
    s.settle();
    await s.flush();
    expect(s.ctl.phase).toBe('running');
  });

  it('positive control: the controller alone ignores input while armed (the wait\'s listener is what stops it)', () => {
    const s = waiting();
    s.cancel(); // unhook the wait's listener
    s.target.dispatchEvent(new Event('wheel'));
    expect(s.ctl.phase).toBe('armed');
  });

  it('a teardown during the wait: the settle starts nothing', async () => {
    const s = waiting();
    s.cancel();
    s.settle();
    await s.flush();
    expect(s.ctl.phase).toBe('armed');
    expect(s.jumps).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// the data: the live feed, the pinned ?shot values standing in per field (ERRATA 2026-12-05 15:40)
// ---------------------------------------------------------------------------

const liveFeed = (over: Partial<IntroFeed> = {}): IntroFeed => ({
  data: { slot: 477_900_000, solMark: 56.67, at: '2026-12-05T21:00:00.000Z', source: 'live', featuredId: null, top5: [], ridge: [1, 2] },
  phase: 'live', okAt: 1, failures: 0, polls: 1, liveMark: 56.67, board: 'answered', boardMisses: 0, ...over,
});

describe('what the run reports it prints (describeData)', () => {
  it('a live feed: the live mark and slot, no stand-in', () => {
    const f = liveFeed();
    expect(describeData(standInFeed(f, INTRO_SHOT), f)).toEqual({
      phase: 'live', slot: 477_900_000, mark: 56.67, markState: 'live', standIn: { slot: false, all: false },
    });
  });
  it('/api/intro unreachable: every pinned value stands in, FALLBACK, the dash for the mark', () => {
    const raw: IntroFeed = { ...INITIAL_FEED, phase: 'error', failures: 3, polls: 3, board: 'pending' };
    const seen = standInFeed(raw, INTRO_SHOT);
    expect(describeData(seen, raw)).toEqual({
      phase: 'fallback', slot: INTRO_SHOT.slot, mark: null, markState: 'absent', standIn: { slot: true, all: true },
    });
  });
  it('positive control: without a stand-in the same outage reads OFFLINE with no slot', () => {
    const raw: IntroFeed = { ...INITIAL_FEED, phase: 'error', failures: 3, polls: 3, board: 'pending' };
    expect(describeData(raw, raw)).toEqual({
      phase: 'error', slot: 0, mark: null, markState: 'absent', standIn: { slot: false, all: false },
    });
  });
});

describe('the loader\'s CLOCK line under the stand-in (standInBehindClock, auto2 checker r1)', () => {
  // introBoot's CLOCK line exactly as `open()` composes it: `rejectOnError(firstPoll())`, which asks
  // the feed once, at the first settle, whether /api/intro was reached.
  const clockLine = () => firstPoll().then(() => { if (getIntroFeed().phase === 'error') throw new Error('offline'); });
  const failing = (_u: string, signal: AbortSignal) => new Promise<unknown>((_r, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')));
    setTimeout(() => reject(new Error('HTTP 502')), 50);
  });
  const answering = (_u: string, signal: AbortSignal) => new Promise<unknown>((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')));
    setTimeout(() => resolve({
      slot: 477_941_881, solMark: 57.01, at: '2026-12-05T21:00:00.000Z', source: 'live', featuredId: null, top5: [], ridge: [], fill: true,
    }), 300);
  });
  let release: (() => void) | null = null;
  beforeEach(() => {
    vi.useFakeTimers({ now: 0 });
    vi.stubGlobal('window', { location: { search: '?autoplay=1' }, setTimeout, clearTimeout });
    vi.stubGlobal('document', { hidden: false, addEventListener() {}, removeEventListener() {} });
    resetIntroFeed();
  });
  afterEach(() => {
    release?.(); release = null;
    resetIntroFeed();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  const verdict = (r: ReturnType<typeof createLoadRegistry>) => r.settled().find((x) => x.line === 'CLOCK')?.label;

  // IntroExperience's story capture, as it boots the stage: `await firstPoll(), getIntroFeed().data`
  // (the 2b SLOT row prints its slot). Registered after introBoot's line, as on the page.
  const storyCapture = () => firstPoll().then(() => getIntroFeed().data.slot);

  it('/api/intro unreachable: CLOCK reads FALLBACK; the HUD and the 2b story both take the pinned slot', async () => {
    const reg = createLoadRegistry();
    reg.add('CLOCK', clockLine());
    const off = standInBehindClock(reg, setIntroStandIn, INTRO_SHOT);
    release = startIntroFeed({ fetcher: failing, shot: false });
    const story = storyCapture();
    expect(getIntroFeed().phase).toBe('loading'); // nothing shows before the read has failed
    await vi.advanceTimersByTimeAsync(200);
    expect(verdict(reg)).toBe('FALLBACK');
    expect(getIntroFeedRaw().phase).toBe('error');
    expect(getIntroFeed().phase).toBe('fallback'); // relabelled after the verdict: the FALLBACK chip
    expect(getIntroFeed().data.slot).toBe(INTRO_SHOT.slot);
    expect(await story).toBe(INTRO_SHOT.slot); // the 2b row prints the HUD's pinned slot
    off();
  });

  it('positive control: standing the values in only after the verdict leaves the 2b story the dashes', async () => {
    const reg = createLoadRegistry();
    reg.add('CLOCK', clockLine());
    reg.onSettle((line) => { if (line === 'CLOCK') setIntroStandIn(INTRO_SHOT); });
    release = startIntroFeed({ fetcher: failing, shot: false });
    const story = storyCapture();
    await vi.advanceTimersByTimeAsync(200);
    expect(verdict(reg)).toBe('FALLBACK');
    expect(getIntroFeed().data.slot).toBe(INTRO_SHOT.slot); // the HUD: pinned
    expect(await story).toBe(0); // the 2b row: dashes, out of step with the HUD
  });

  it('the stand-in held unlabelled: the pinned values under the poll\'s own error phase until the verdict', () => {
    resetIntroFeed();
    setIntroStandIn(INTRO_SHOT, { relabel: false });
    const raw: IntroFeed = { ...INITIAL_FEED, phase: 'error', failures: 1, polls: 1, board: 'pending' };
    const held = standInFeed(raw, INTRO_SHOT, false);
    expect(held.phase).toBe('error');
    expect(held.data.slot).toBe(INTRO_SHOT.slot);
    expect(standInFeed(raw, INTRO_SHOT).phase).toBe('fallback');
  });

  it('positive control: a stand-in in place before the verdict makes CLOCK read OK for a clock never reached', async () => {
    const reg = createLoadRegistry();
    reg.add('CLOCK', clockLine());
    setIntroStandIn(INTRO_SHOT); // the r1 order: installed at the layout effect
    release = startIntroFeed({ fetcher: failing, shot: false });
    await vi.advanceTimersByTimeAsync(200);
    expect(getIntroFeedRaw().phase).toBe('error');
    expect(verdict(reg)).toBe('OK');
  });

  it('the network up: CLOCK reads OK and nothing stands in over the live read', async () => {
    const reg = createLoadRegistry();
    reg.add('CLOCK', clockLine());
    const off = standInBehindClock(reg, setIntroStandIn, INTRO_SHOT);
    release = startIntroFeed({ fetcher: answering, shot: false });
    await vi.advanceTimersByTimeAsync(400);
    expect(verdict(reg)).toBe('OK');
    expect(getIntroFeed().phase).toBe('live');
    expect(getIntroFeed()).toBe(getIntroFeedRaw());
    expect(getIntroFeed().data.slot).toBe(477_941_881);
    off();
  });

  it('a first answer slower than the line\'s 2.0 s: CLOCK times out to FALLBACK, the stand-in waits harmlessly', async () => {
    const slow = (_u: string, signal: AbortSignal) => new Promise<unknown>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')));
      setTimeout(() => resolve({
        slot: 477_941_881, solMark: 57.01, at: '2026-12-05T21:00:00.000Z', source: 'live', featuredId: null, top5: [], ridge: [], fill: true,
      }), 2020);
    });
    const reg = createLoadRegistry();
    reg.add('CLOCK', clockLine());
    const off = standInBehindClock(reg, setIntroStandIn, INTRO_SHOT);
    release = startIntroFeed({ fetcher: slow, shot: false });
    await vi.advanceTimersByTimeAsync(2010);
    expect(verdict(reg)).toBe('FALLBACK'); // the race the RECORDING PROCEDURE's step 3 catches
    expect(getIntroFeed().phase).toBe('loading'); // the stand-in leaves a loading feed alone
    await vi.advanceTimersByTimeAsync(100);
    expect(getIntroFeed().phase).toBe('live');
    expect(getIntroFeed()).toBe(getIntroFeedRaw());
    off();
  });

  it('stands the values in unlabelled at once; a verdict already given relabels at once (replay)', async () => {
    const reg = createLoadRegistry();
    reg.add('CLOCK', Promise.reject(new Error('offline')));
    await vi.advanceTimersByTimeAsync(0);
    const set = vi.fn();
    const off = standInBehindClock(reg, set, INTRO_SHOT);
    expect(set.mock.calls).toEqual([[INTRO_SHOT, { relabel: false }], [INTRO_SHOT]]);
    off();
    const reg2 = createLoadRegistry();
    const set2 = vi.fn();
    const off2 = standInBehindClock(reg2, set2, INTRO_SHOT);
    expect(set2.mock.calls).toEqual([[INTRO_SHOT, { relabel: false }]]); // no verdict yet
    off2();
  });
});

describe('the stand-ins and the hidden pointer', () => {
  it('stand in only under the flag, on a cold entry', () => {
    expect(standsIn(true, 'cold')).toBe(true);
    for (const k of ['hash', 'return', null, undefined]) expect(standsIn(true, k)).toBe(false);
    expect(standsIn(false, 'cold')).toBe(false);
  });
  it('the run\'s stylesheet hides the cursor, the crosshair hairlines and the T · P readout', () => {
    expect(AUTOPLAY_CSS).toContain(`html[${HIDE_ATTR}] .r-xhair { display: none !important; }`);
    expect(AUTOPLAY_CSS).toContain(`html[${HIDE_ATTR}] .r-xhair-read { opacity: 0 !important;`);
    expect(AUTOPLAY_CSS).toContain('cursor: none !important');
    // the readout keeps its box: the left tape lays out as on a manual visit
    expect(AUTOPLAY_CSS).not.toMatch(/r-xhair-read \{ display/);
  });
});
