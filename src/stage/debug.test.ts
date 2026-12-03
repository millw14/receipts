/**
 * src/stage/debug.test.ts — `probe().window`'s span reader. Owner `core`.
 *
 * The feed cut's shut gap is the one place the window state is not inside any authored span,
 * and the first `windowAt` reported it as the DESTINATION — fully open exactly where the hole
 * is most shut. DESIGN §3.5's "hole height < 2 px" check reads this field.
 */
import { describe, expect, it } from 'vitest';
import { renderNow, windowAt } from './debug';
import { createLadder } from './timeline/ladder';
import type { ChapterId, Mode, World } from './types';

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
