/**
 * src/stage/debug.test.ts — `probe().window`'s span reader. Owner `core`.
 *
 * The feed cut's shut gap is the one place the window state is not inside any authored span,
 * and the first `windowAt` reported it as the DESTINATION — fully open exactly where the hole
 * is most shut. DESIGN §3.5's "hole height < 2 px" check reads this field.
 */
import { describe, expect, it } from 'vitest';
import { probeAnchor, probeAnchors, renderCensus, renderNow, windowAt } from './debug';
import { createLadder } from './timeline/ladder';
import type { AnchorPoint, ChapterId, Mode, World } from './types';
import { ANCHOR_ALIASES } from './types';

const CUTS: Array<[Mode, ChapterId]> = [
  ['desktop', '4c'], ['desktop', '5c'], ['desktop', '7c'],
  ['mobile', '4c'], ['mobile', '5c'], ['mobile', '7c'],
];

describe('windowAt — the feed cut\'s shut gap', () => {
  for (const [mode, id] of CUTS) {
    it(`${mode} ${id}: p .45–.55 reads slot, and the open ends read their authored states`, () => {
      const ladder = createLadder(mode);
      const ch = ladder.chapters.find((c) => c.id === id);
      expect(ch, `${mode} ${id} exists`).toBeDefined();
      if (!ch) return;
      const [close, open] = ch.window;
      const at = (p: number) => windowAt(ladder, ladder.vOf(id, p));

      // Inside the gap: neither span covers V, and the hole is shut.
      for (const p of [0.46, 0.47, 0.5, 0.53, 0.54]) {
        expect(at(p), `${mode} ${id} p ${p}`).toBe('slot');
      }
      // The two spans still read exactly as before.
      expect(at(0.01)).toBe(close.from);
      expect(at(0.99)).toBe(open.to);
      expect(close.to).toBe('slot');
      expect(open.from).toBe('slot');
    });
  }

  it('a V with no ladder is closed', () => {
    expect(windowAt(null, 3)).toBe('closed');
  });

  it('the shipped 1b-b reading at V 9.18778 (desktop 4c, p 0.469) is slot, not textL', () => {
    const ladder = createLadder('desktop');
    expect(ladder.at(8269 / 900).chapter).toBe('4c');
    expect(windowAt(ladder, 8269 / 900)).toBe('slot');
  });
});

/**
 * `renderNow` — what every `patch()` read draws (ERRATA 2026-12-03 18:24). `Stage.ts` runs
 * with `autoClear` false and `shadowMap.autoUpdate` false, so a read that skips either line
 * censuses the PREVIOUS frame: printer hidden, printer still there (inkPct 79.0232 both), or
 * printer gone and its shadow left behind (78.2762). The in-page eval proved it once; this
 * pins it, so a later edit cannot quietly bring the stale census back.
 */
describe('renderNow — a clean frame, every time', () => {
  function fakeStage(withWorld = true) {
    const log: string[] = [];
    const renderer = {
      shadowMap: { needsUpdate: false },
      clear: (c?: boolean, d?: boolean, st?: boolean) => { log.push(`clear ${c} ${d} ${st}`); },
    };
    const world = {
      render: (r: typeof renderer) => {
        log.push(`render shadow=${r.shadowMap.needsUpdate}`);
        r.shadowMap.needsUpdate = false;   // what three does once the map is drawn
      },
    } as unknown as World;
    const stage = { active: withWorld ? world : null, renderer } as unknown as Parameters<typeof renderNow>[0];
    return { log, stage, world };
  }

  it('refreshes the shadow map and clears colour, depth AND stencil before the world draws', () => {
    const { log, stage, world } = fakeStage();
    expect(renderNow(stage)).toBe(world);
    expect(log).toEqual(['clear true true true', 'render shadow=true']);
  });

  it('does it again on the second read in the same task — the case that composited', () => {
    const { log, stage } = fakeStage();
    renderNow(stage);
    renderNow(stage);
    expect(log).toEqual([
      'clear true true true', 'render shadow=true',
      'clear true true true', 'render shadow=true',
    ]);
  });

  it('draws nothing and clears nothing with no active world', () => {
    const { log, stage } = fakeStage(false);
    expect(renderNow(stage)).toBeNull();
    expect(log).toEqual([]);
  });
});

/**
 * `renderCensus` — every `patch()` read, with `/dev/stage?figures=1`'s figures taken out of the
 * frame and any figure of the world's own it superseded put back (ERRATA 2026-12-03 20:31: the
 * mounted figures stay out of every census rect).
 */
describe('renderCensus — the census reads the world as its owner built it', () => {
  function fakeStage(withWorld = true) {
    const log: string[] = [];
    const mounted = { visible: true };          // `?figures=1`'s Caller
    const own = { visible: false };             // the world's own Caller, superseded by the page
    const renderer = {
      shadowMap: { needsUpdate: false },
      clear: () => { log.push('clear'); },
    };
    const world = {
      render: () => { log.push(`render mounted=${mounted.visible} own=${own.visible}`); },
    } as unknown as World;
    const stage = {
      active: withWorld ? world : null,
      renderer,
      requestShadow: () => { log.push('requestShadow'); },
    } as unknown as Parameters<typeof renderCensus>[0];
    return { log, stage, mounted, own };
  }

  it('applies the view while the world draws and is read, then restores each object as it was', () => {
    const { log, stage, mounted, own } = fakeStage();
    const got = renderCensus(stage, [[mounted, false], [own, true]], () => {
      log.push(`read mounted=${mounted.visible} own=${own.visible}`);
      return 42;
    });
    expect(got).toBe(42);
    expect(log).toEqual([
      'clear', 'render mounted=false own=true', 'read mounted=false own=true', 'requestShadow',
    ]);
    expect(mounted.visible).toBe(true);
    expect(own.visible).toBe(false);
  });

  it('POSITIVE CONTROL: with an empty view the mounted figure is IN the frame, and no shadow redraw is asked for', () => {
    const { log, stage } = fakeStage();
    renderCensus(stage, [], () => 0);
    expect(log).toEqual(['clear', 'render mounted=true own=false']);
  });

  it('a view that changes nothing asks for no shadow redraw', () => {
    const { log, stage, mounted } = fakeStage();
    renderCensus(stage, [[mounted, true]], () => 0);
    expect(log).toEqual(['clear', 'render mounted=true own=false']);
  });

  it('restores visibility when the read throws', () => {
    const { stage, mounted, own } = fakeStage();
    expect(() => renderCensus(stage, [[mounted, false], [own, true]], () => { throw new Error('gl lost'); }))
      .toThrow('gl lost');
    expect(mounted.visible).toBe(true);
    expect(own.visible).toBe(false);
  });

  it('reads nothing and restores everything with no active world', () => {
    const { log, stage, mounted } = fakeStage(false);
    expect(renderCensus(stage, [[mounted, false]], () => 1)).toBeNull();
    expect(mounted.visible).toBe(true);
    expect(log).toEqual(['requestShadow']);
  });
});

/**
 * `probeAnchor` / `probeAnchors` — ERRATA 2026-12-03 21:19: probe() reports every anchor with a
 * `visible` flag that is false when the point projects outside the viewport.
 */
describe('probe anchors — visible is false outside the viewport', () => {
  const VW = 1440;
  const VH = 900;
  const pt = (x: number, y: number, visible = true): AnchorPoint => ({ x, y, visible });

  it('passes an on-screen, in-front point through unchanged', () => {
    expect(probeAnchor(pt(720, 450), VW, VH)).toEqual(pt(720, 450));
    expect(probeAnchor(pt(0, 0), VW, VH)).toEqual(pt(0, 0));
    expect(probeAnchor(pt(VW, VH), VW, VH)).toEqual(pt(VW, VH));
  });

  it('clears visible past each of the four edges, and keeps x/y so the overshoot is readable', () => {
    expect(probeAnchor(pt(700, -152.4), VW, VH)).toEqual(pt(700, -152.4, false));
    expect(probeAnchor(pt(700, VH + 1), VW, VH)?.visible).toBe(false);
    expect(probeAnchor(pt(-0.5, 400), VW, VH)?.visible).toBe(false);
    expect(probeAnchor(pt(VW + 0.5, 400), VW, VH)?.visible).toBe(false);
  });

  it('never makes a point visible that Stage.project hid (behind the camera, outside the hole)', () => {
    expect(probeAnchor(pt(720, 450, false), VW, VH)?.visible).toBe(false);
  });

  it('a non-finite projection is not visible', () => {
    expect(probeAnchor(pt(Number.NaN, 450), VW, VH)?.visible).toBe(false);
    expect(probeAnchor(pt(720, Number.POSITIVE_INFINITY), VW, VH)?.visible).toBe(false);
  });

  it('an anchor the world does not register stays null', () => {
    expect(probeAnchor(null, VW, VH)).toBeNull();
  });

  /**
   * The stage as it is after a resize, or with a hole set wider than the screen: its own
   * `project()` says `visible: true` for K1's `printer.hangFace` above the top edge. That is
   * the POSITIVE CONTROL — the input really is wrong — and `probeAnchors` reports it false.
   */
  it('POSITIVE CONTROL: a stale hole says visible:true above the top edge; probe says false', () => {
    const raw: Record<string, AnchorPoint> = {
      'printer.hangFace': pt(731.2, -152.4, true),
      'desk.pad': pt(705.0, 610.3, true),
    };
    const names = Object.values(ANCHOR_ALIASES) as string[];
    const stage = {
      active: { anchors: new Map(Object.keys(raw).map((k) => [k, {}])) },
      project: (n: string) => {
        const name = n in ANCHOR_ALIASES ? ANCHOR_ALIASES[n as keyof typeof ANCHOR_ALIASES] : n;
        return raw[name] ?? raw[n] ?? null;
      },
    } as unknown as Parameters<typeof probeAnchors>[0];
    expect(stage?.project('printer.hangFace')?.visible).toBe(true);   // the stale input

    const a = probeAnchors(stage, VW, VH);
    expect(a['printer.hangFace']).toEqual(pt(731.2, -152.4, false));
    expect(a['desk.pad']).toEqual(pt(705.0, 610.3, true));
    expect(a.pad).toEqual(pt(705.0, 610.3, true));                    // the alias, same point
    // Every alias is reported: a point for the registered one, null for the rest.
    for (const alias of Object.keys(ANCHOR_ALIASES)) expect(alias in a).toBe(true);
    expect(a.callerHead).toBeNull();
    expect(names.length).toBe(7);
  });
});
