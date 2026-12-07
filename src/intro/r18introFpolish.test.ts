/**
 * src/intro/r18introFpolish.test.ts — introF r18, polish round 1 (the introFc critic's POLISH list).
 * Owner `introF`.
 *
 *   footer      a line of " · " clauses wraps only between clauses: each clause, its "·" bound to
 *               it, is one inline-block (`.r-foot-cl`), so 'Lean 4 ledger not deployed here' never
 *               breaks inside itself (it left a lone 'here ·' at 1440, 1920 and 390)
 *   B5 COPIED   with no body between the title and the ticket, B5's mark sits 4 px higher (its
 *               −7° corner overprinted the ticket's perforated edge by ~2 px at 375 × 553)
 *   OPENING     the hand-off's mark leaves with its button: clipped with a card, fed down with a
 *               band, faded with the hero (`markLeaves`)
 *   5b pause    on a phone the pause holds until the band's mark has printed, not only its note
 *               (`bandHandWriting`, `markPrinted`): COPIED landed after the 5b rest had ended
 *   loader      the loader's skip link is outside the status region and the pointer's only
 *
 * The measured halves (frames, rects, the autoplay rests) are the lane's harness's
 * (scr/out/introF); this file pins the pure halves and the source contracts.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { bandHandWriting, markPrinted } from './autoplay';
import { FOOTER } from './copy';
import { HO_BAND_FEED, HO_FADED, HO_SWALLOWED, markLeaves } from './Handoff';
import { IntroFooter } from './IntroFooter';

const read = (...p: string[]): string => readFileSync(join(process.cwd(), 'src', ...p), 'utf8');

describe('the footer\'s small print wraps between clauses, never inside one', () => {
  const html = renderToString(createElement(IntroFooter, { copy: FOOTER }));
  const lines = [...html.matchAll(/<p>(.*?)<\/p>/g)].map((m) => m[1]);
  const text = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');

  it('prints each " · " clause of the third line as one inline-block, its "·" bound to it', () => {
    expect(lines).toHaveLength(4);
    const cl = [...lines[2].matchAll(/<span class="r-foot-cl">(.*?)<\/span>(?=\s|$)/g)].map((m) => text(m[1]));
    const parts = FOOTER.smallPrint[2].split(' · ');
    expect(cl).toHaveLength(parts.length);
    expect(cl).toEqual(parts.map((p, i) => (i < parts.length - 1 ? `${p} ·` : p)));
    // the ledger clause is one unit whatever the branch
    expect(cl[2]).toMatch(/^(Lean 4 ledger not deployed here|ledger in Lean 4 via lean-svm) ·$/);
  });

  it('keeps the text a reader gets: the same words, a no-break space before each "·"', () => {
    expect(text(lines[2])).toBe(FOOTER.smallPrint[2].replace(/ · /g, ' · '));
    for (const i of [0, 1, 3]) {
      expect(lines[i]).not.toContain('r-foot-cl');
      expect(text(lines[i])).toBe(FOOTER.smallPrint[i]);
    }
  });

  it('sets a clause as an inline-block, so one wider than the line still wraps inside itself', () => {
    expect(read('intro', 'IntroFooter.tsx')).toContain('.r-foot-cl { display: inline-block; }');
  });
});

describe('B5\'s COPIED clears the ticket where the band prints no body', () => {
  const band = read('intro', 'MobileBand.tsx');
  it('rides 4 px higher with data-nobody, data-tight, and in the ≤ 700 px tier', () => {
    expect(band).toContain('.mb[data-beat="5"][data-nobody] .mb-outcome,\n.mb[data-beat="5"][data-tight] .mb-outcome { bottom: calc(0.08em + 4px); }');
    const tier = band.slice(band.indexOf('@media (max-height: 700px) {'));
    expect(tier.slice(0, tier.indexOf('}\n}') + 3)).toContain('.mb[data-beat="5"] .mb-outcome { bottom: calc(0.08em + 4px); }');
    // B4's outcome keeps its seat
    expect(band).toMatch(/\.mb-outcome \{\n {2}position: absolute;\n {2}right: 0;\n {2}bottom: 0\.08em;/);
  });
});

describe('the hand-off\'s OPENING leaves with its button (markLeaves)', () => {
  /** A fake element whose `closest` answers for the selectors in `hits`. */
  const el = (hits: Record<string, unknown>) => {
    const self = {
      ownerDocument: { body: null },
      closest: (q: string) => (q in hits ? hits[q] : null),
    };
    return self as unknown as HTMLElement;
  };
  it('names the layer the pressed button leaves with', () => {
    const band = { tag: 'band' };
    const card = { tag: 'card' };
    const hero = { tag: 'hero' };
    expect(markLeaves(el({ '.r-intro .mb': band, [HO_SWALLOWED]: card }))).toEqual({ kind: 'band', el: band });
    expect(markLeaves(el({ [HO_SWALLOWED]: card }))).toEqual({ kind: 'card', el: card });
    expect(markLeaves(el({ [HO_FADED]: hero }))).toEqual({ kind: 'hero', el: hero });
    // the nav card, the plies, the footer and a document link stay seated: the mark stays with them
    expect(markLeaves(el({}))).toBeNull();
    const body = { closest: () => null } as unknown as HTMLElement & { ownerDocument: unknown };
    (body as { ownerDocument: unknown }).ownerDocument = { body };
    expect(markLeaves(body)).toBeNull();
  });
  it('swallows, feeds and fades on the page\'s own selectors and curve', () => {
    const exp = read('intro', 'IntroExperience.tsx');
    expect(exp).toContain(`html[data-r-ho] .r-intro :is(${HO_SWALLOWED.replace(/, /g, ', ')}) { clip-path:`);
    expect(exp).toContain('transition: ${HO_BAND_FEED} !important; }');
    expect(exp).toContain(`html[data-r-ho] .r-intro :is(${HO_FADED}) { opacity: 0 !important; transition: opacity .3s linear; }`);
    expect(HO_BAND_FEED).toBe('transform .45s cubic-bezier(.7,0,.84,.3)');
    const ho = read('intro', 'Handoff.tsx');
    // the stamp prints inside its own full-viewport layer, which takes the card's computed clip
    expect(ho).toMatch(/<div ref=\{markRef\} className="r-ho-mark" style=\{MARK_LAYER\} aria-hidden="true">\n\s+<div\n\s+ref=\{stampRef\}/);
    expect(ho).toContain("const MARK_LAYER: CSSProperties = { position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 2 };");
    expect(ho).toContain('mark.style.clipPath = getComputedStyle(leaves.el).clipPath;');
  });
});

describe('the phone\'s pause waits for the band\'s mark as well as its note', () => {
  it('markPrinted: fully inked and still is printed; held, delayed or mid-print is not', () => {
    expect(markPrinted('1', false)).toBe(true);
    expect(markPrinted('0', false)).toBe(false); // data-pend, or not yet opened
    expect(markPrinted('1', true)).toBe(false); // the clip's six rows still printing
    expect(markPrinted('0', true)).toBe(false); // in its delay (COPIED_MARK.at)
    expect(markPrinted('', false)).toBe(true);
  });

  function page(o: { written?: boolean; mark?: { opacity: string; running: boolean } | null; hand?: boolean }) {
    const anims = (running: boolean) => (running ? [{ playState: 'running' }] : []);
    const wipe = { tag: 'wipe', getAnimations: () => [] };
    const mark = o.mark ? { tag: 'mark', getAnimations: () => anims(o.mark!.running) } : null;
    const band = {
      getBoundingClientRect: () => ({ height: 240 }),
      querySelector: (q: string) => (q === '.mb-hand .r-hand-wipe' ? (o.hand === false ? null : wipe) : q === '.mb-outcome' ? mark : null),
    };
    const root = { querySelector: (q: string) => (q === '[data-r-mobile-band][data-open="1"][data-beat="5"]' ? band : null) };
    const clip = () => (o.written === false ? 'inset(-8.1px 100% -8.1px -8.1px)' : 'inset(-8.1px)');
    const opacity = (e: Element) => ((e as unknown as { tag: string }).tag === 'mark' ? o.mark!.opacity : '1');
    return (ch: '5b' | '6h' = '5b') => bandHandWriting(ch, root as never, clip, opacity);
  }

  it('holds while the note writes, then while the mark has not printed, and lets go once both have', () => {
    expect(page({ written: false, mark: { opacity: '1', running: false } })()).toBe(true);
    expect(page({ written: true, mark: { opacity: '0', running: true } })()).toBe(true); // COPIED in its delay
    expect(page({ written: true, mark: { opacity: '1', running: true } })()).toBe(true); // mid-print
    expect(page({ written: true, mark: { opacity: '1', running: false } })()).toBe(false);
    // a band with a mark and no note still waits on its mark; a band with neither waits on nothing
    expect(page({ hand: false, mark: { opacity: '0', running: true } })()).toBe(true);
    expect(page({ hand: false, mark: null })()).toBe(false);
    expect(page({ written: true, mark: null })()).toBe(false);
    // the aerial hold is not a beat's
    expect(page({ written: false, mark: { opacity: '0', running: true } })('6h')).toBe(false);
  });
});

describe('the loader\'s skip link is the pointer\'s, outside the status region', () => {
  const loader = read('intro', 'Loader.tsx');
  it('carries role=status on the machine, not on the root that holds the link', () => {
    expect(loader).toContain('<div className="r-loader-machine" role="status" aria-label={copy.status} aria-busy={phase === \'print\'}>');
    const root = loader.slice(loader.indexOf('ref={rootRef}'), loader.indexOf('<div className="r-loader-machine"'));
    expect(root).not.toContain('role="status"');
    expect(root).toContain('<div className="r-loader-skip" aria-hidden="true" ref={pointerOnly}>');
  });
  it('takes the link out of the tab order (the SkipLink is the keyboard\'s)', () => {
    expect(loader).toContain("el?.querySelector('a')?.setAttribute('tabindex', '-1');");
    // the page-level SkipLink is drawn over the loader when focused
    expect(read('intro', 'fx', 'IntroDoc.tsx')).toMatch(/\.r-skip\{position:fixed;left:16px;top:12px;z-index:90;/);
    expect(read('intro', 'intro.css')).toContain('--r-z-loader: 30;');
  });
});
