/**
 * src/intro/r18introF.test.ts — r18 (introF, the last Wave 4 pass): what a pure function or a
 * source read can pin. The frame strips and the stills sweeps carry the rest.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gsap } from 'gsap';
import { describe, expect, it } from 'vitest';
import { CANDLE_31_T, SNAP_DUR } from '@/stage/timeline/chapters';
import { createLadder, vOfT } from '@/stage/timeline/ladder';
import { PRINT_EASE, PRINT_OPEN, PRINT_ROWS, PRINT_SHUT, printMarkIn } from './printMark';
import { noteSchedule, pausePoints } from './autoplay';
import { B4_RESULT_DESKTOP, MOBILE_LADDER } from './bandSchedule';
import { B5, FAQ, FOOTER, TICKET } from './copy';
import { SHORT_LANDSCAPE_MQ } from './gate';
import { artboardStale } from './IntroRoot';
import { ROW_FIT_ATTR, ROW_WRAP_ATTR, fitRows } from './rowFit';

const read = (...p: string[]): string => readFileSync(join(process.cwd(), 'src', ...p), 'utf8');

describe('no stamp slams (ERRATA 2026-12-06 21:36): every DOM mark prints', () => {
  it('prints a raster row at a time: shut, six steps, open, over the window it is given', () => {
    expect(PRINT_ROWS).toBe(6);
    expect(PRINT_EASE).toBe('steps(6)');
    // shut: the bottom inset is past the box's own height, so nothing of it shows
    expect(PRINT_SHUT).toMatch(/^inset\(-\d+% -\d+% 1\d\d% -\d+%\)$/);
    expect(PRINT_OPEN).toMatch(/^inset\(-\d+% -\d+% -\d+% -\d+%\)$/);
    const el = { style: {} } as unknown as Element;
    const tl = gsap.timeline({ paused: true });
    printMarkIn(tl, el, 0.2, 0.012);
    expect(tl.duration()).toBeCloseTo(0.212, 9);
    const clip = () => String((el as unknown as { clipPath: string }).clipPath);
    tl.seek(0.2);
    expect(clip()).toBe(PRINT_SHUT);
    tl.seek(0.212);
    expect(clip()).toBe(PRINT_OPEN);
    // half way through the window, three of six rows are down: a step, not a fade or a scale
    tl.seek(0.206);
    expect(clip().replace(/\s/g, '')).toBe('inset(-15%-8%50%-8%)');
    expect((el as unknown as { opacity: number }).opacity).toBe(1);
    expect((el as unknown as { scale: number }).scale).toBe(1);
  });

  it('SIGNED, TARGET HIT, COPIED and OPENING take printMarkIn, at their old windows; none scales in', () => {
    expect(read('intro', 'ComposerCard.tsx')).toContain('printMarkIn(tl, stamp, sch.sign, sch.slamS);');
    expect(read('intro', 'ScorerSlip.tsx')).toContain('printMarkIn(tl, stamp, stampP, 0.012);');
    expect(read('intro', 'CopyTicket.tsx')).toContain('printMarkIn(tl, stamp, copyP, 0.012);');
    expect(read('intro', 'Handoff.tsx')).toContain('printMarkIn(tl, stamp, T.close, HANDOFF_STAMP_S);');
    for (const f of ['ComposerCard.tsx', 'ScorerSlip.tsx', 'CopyTicket.tsx', 'Handoff.tsx']) {
      const src = read('intro', f);
      expect(src, f).not.toMatch(/ease: '?slam'?/);
      expect(src, f).not.toMatch(/easeOf\('slam'\)/);
      expect(src, f).not.toMatch(/scale: 1\.[2-9]/);
    }
  });

  it('OPENING prints square, fitted into the label cell the lifted label left', () => {
    const src = read('intro', 'Handoff.tsx');
    expect(src).toContain('rotate: 0 });');
    expect(src).not.toContain('rotate: -6');
    expect(src).toContain("const seat = seatOpening(from, labels[0] ?? null);");
    expect(src).toContain('fitOpening(stamp, seat);');
  });

  it("the phone bands' marks print on a stepped clip, never on scale or the slam ease", () => {
    const band = read('intro', 'MobileBand.tsx');
    const css = band.slice(band.indexOf('const BAND_CSS = `'));
    expect(css).not.toMatch(/var\(--r-ease-slam\)/);
    expect(css).not.toMatch(/\bscale: 1\.35/);
    expect(css).toContain('.mb[data-open="1"] .mb-stamp {\n  opacity: 1;\n  clip-path: ${MB_PRINT_OPEN};');
    expect(css).toContain('clip-path 0.18s ${PRINT_CSS_STEPS} var(--d, 0s)');
    expect(css).toContain('clip-path 0.18s ${PRINT_CSS_STEPS} 0.5s');
    expect(css).toContain('.mb[data-frozen] .mb-stamp { opacity: 1 !important; clip-path: none !important; }');
    expect(css).toContain('.mb[data-motion="reduced"] .mb-stamp { opacity: 1; clip-path: none; }');
  });
});

describe('the stills on a short landscape phone and a sub-16:9 desktop (r18 MAJOR)', () => {
  const stills = read('intro', 'StillsFallback.tsx');
  it('frames K4, K5 and K6 under the HUD tape on the same media query the gate uses', () => {
    expect(stills).toContain('@media ${SHORT_LANDSCAPE_MQ} {\n  .sf[data-still="K4"] img { object-position: 50% calc(82px - 26.04vw); }');
    expect(stills).toContain('.sf[data-still="K5"] img { object-position: 50% calc(86px - 7.81vw); }');
    expect(stills).toContain('@media ${SHORT_LANDSCAPE_MQ} and (max-aspect-ratio: 185/100) {\n  .sf[data-still="K6"] img { object-position: 50% calc(88px - 9.9vw); }');
    // the picture moves inside its box, never the box (a moved box takes its object-fit clip along)
    expect(stills).not.toMatch(/\.sf\[data-still="K\d"\] img \{ translate/);
    // and the HUD straddles the hole's top edge on exactly that viewport
    expect(read('intro', 'intro.css')).toContain(`@media ${SHORT_LANDSCAPE_MQ} {\n  .r-hud { top: calc(var(--r-win-t) - 12px); }\n}`);
  });
  it('K4/K5/K6 subject maths: under the tape, above the band, and the still over the whole hole, 667–932 px', () => {
    // Width-fit: the still is 56.25vw tall and its top sits at the object-position offset.
    const cases = [[667, 375, 215], [740, 360, 195], [844, 390, 225], [932, 430, 246]] as const;
    for (const [w, , bandTop] of cases) {
      const hd = 0.5625 * w;
      const k4 = 82 - 0.2604 * w;
      expect(k4 + (500 / 1080) * hd, `${w} K4 chart top`).toBeGreaterThanOrEqual(81.5);
      expect(k4 + (690 / 1080) * hd, `${w} K4 candles' foot`).toBeLessThan(bandTop);
      expect(k4, `${w} K4 covers the hole top`).toBeLessThan(64);
      expect(k4 + hd, `${w} K4 covers the band edge`).toBeGreaterThan(bandTop);
      const k5 = 86 - 0.0781 * w;
      expect(k5 + (150 / 1080) * hd, `${w} K5 header`).toBeGreaterThanOrEqual(80);
      expect(k5, `${w} K5 covers the hole top`).toBeLessThan(64);
      expect(k5 + hd, `${w} K5 covers the band edge`).toBeGreaterThan(bandTop);
    }
    const k6 = 88 - 0.099 * 667;
    expect(k6 + (190 / 1080) * 0.5625 * 667).toBeGreaterThanOrEqual(80);
    expect(k6 + (680 / 1080) * 0.5625 * 667, 'the strip above the K6 band at 667').toBeLessThan(282);
  });
  it('K4 on a desktop narrower than 16 : 9 keeps x 740–1820 of the still inside the hole, and covers it', () => {
    for (const [w, h] of [[1280, 800], [1440, 900], [1240, 1000]] as const) {
      const s = h / 1080;
      const ox = (w - 1920 * s) / 2 + Math.min(0.15 * w - 0.3009 * h, 0.4667 * w - 0.7963 * h - 2);
      const holeL = w / 3;
      const holeR = w * (1 - 4 / 120);
      expect(ox + 1820 * s, `${w} ring`).toBeLessThanOrEqual(holeR);
      expect(ox + 1920 * s, `${w} right edge`).toBeGreaterThan(holeR);
      expect(ox, `${w} left edge`).toBeLessThan(holeL);
      if (w / h >= 1.6) expect(ox + 740 * s, `${w} left pole`).toBeGreaterThanOrEqual(holeL - 1);
    }
  });
  it('K4 on a landscape tablet: the chart between the tape and the band, the still over the hole', () => {
    const [w, h] = [1024, 768];
    const W = (1920 * h) / 1080;
    const ox = (w - W) / 2 + Math.max(-0.3009 * h, 0.5 * w - 0.8889 * h - 12);
    const oy = 52 - 0.3337 * h;
    const s = h / 1080;
    expect(ox + W).toBeGreaterThanOrEqual(w - 16);
    expect(ox + 740 * s).toBeGreaterThan(16);
    expect(ox + 1820 * s).toBeLessThan(w - 16);
    expect(oy + 500 * s).toBeGreaterThan(102);
    expect(oy + 835 * s).toBeLessThan(433);
    expect(oy + h).toBeGreaterThan(433);
  });
});

describe('the artboard crossing renews the visit (WK18-04)', () => {
  const webgl = (mode: 'desktop' | 'mobile') =>
    ({ gate: { path: 'webgl' }, start: { mode } }) as unknown as Parameters<typeof artboardStale>[0];
  it('renews a desktop visit narrowed under 1240 px, and a mobile visit widened past it', () => {
    expect(artboardStale(webgl('desktop'), true, false, false)).toBe(true);
    expect(artboardStale(webgl('mobile'), false, false, false)).toBe(true);
  });
  it('leaves a visit on its own artboard, a pinned ?mobile=1, a short landscape turn and the stills alone', () => {
    expect(artboardStale(webgl('desktop'), false, false, false)).toBe(false);
    expect(artboardStale(webgl('mobile'), true, false, false)).toBe(false);
    expect(artboardStale(webgl('mobile'), false, false, true)).toBe(false);
    expect(artboardStale(webgl('desktop'), true, true, false)).toBe(false);
    const stills = { gate: { path: 'stills' }, start: { mode: 'reduced' } } as unknown as Parameters<typeof artboardStale>[0];
    expect(artboardStale(stills, true, false, false)).toBe(false);
    expect(artboardStale(stills, false, false, false)).toBe(false);
  });
  it('listens on the 1240 px query and waits for the size to settle', () => {
    const src = read('intro', 'IntroRoot.tsx');
    expect(src).toContain("narrow.addEventListener('change', onCross);");
    expect(src).toContain('export const CROSS_SETTLE_MS = 300;');
    expect(src).toContain("renewIntroBoot(turnEntry('webgl', anchor));");
  });
});

describe('the loader opens to the artboard\'s own hero window (PERF18-F1)', () => {
  it('H opens to hero on the desktop ladder and to mobileHero on the mobile one', () => {
    expect(createLadder('desktop').chapters[0].window[0].to).toBe('hero');
    expect(createLadder('mobile').chapters[0].window[0].to).toBe('mobileHero');
  });
  it('the loader and the no-loader shot path both take it', () => {
    const ix = read('intro', 'IntroExperience.tsx');
    expect(ix).toContain("const heroWin: WindowState = ladder.chapters[0]?.window[0]?.to ?? 'hero';");
    expect(ix).toContain('hero={heroWin}');
    expect(ix).toContain('engine.set(heroWin);');
    expect(read('intro', 'Loader.tsx')).toContain('paper?.tweenTo(cues.current.hero,');
    // F5: the stage chunk loads beside the first poll
    expect(ix.indexOf("const modP = import('@/intro/fx/stageBoot');")).toBeLessThan(ix.indexOf('await firstPoll()'));
  });
  it('--r-vh is one viewport before hydration, and the scan head runs on transform (F2, F8)', () => {
    const css = read('intro', 'intro.css');
    expect(css).toContain('html:root { --r-vh: 100vh; }');
    expect(css).toMatch(/@keyframes r-loader-scan \{ from \{ transform: translateX\(0\); \}/);
    expect(css).not.toMatch(/@keyframes r-loader-scan \{ from \{ left/);
  });
});

describe('mobile 4b rests on the landed candle (a18-m4-pause-midsnap)', () => {
  it('pauses after the snap has finished, still on the hold', () => {
    const c = MOBILE_LADDER.chapters.find((x) => x.id === '4b')!;
    const v = pausePoints(MOBILE_LADDER.chapters, noteSchedule('mobile')).find((p) => p.chapter === '4b')!.v;
    expect(v).toBeGreaterThan(vOfT(MOBILE_LADDER, CANDLE_31_T + SNAP_DUR));
    expect(v).toBeLessThan(c.v1);
  });
});

describe('B4 holds BAR with RESULT until the snap (a18-4b-bar-spoiler)', () => {
  it('holds row 0 too, and types both rows in order inside typeP', () => {
    expect(B4_RESULT_DESKTOP.line).toBe(1);
    expect(B4_RESULT_DESKTOP.also).toBe(0);
    const src = read('intro', 'BeatCard.tsx');
    expect(src).toContain('held={result?.line === 0 || result?.also === 0}');
    expect(src).toContain("box.querySelectorAll<HTMLElement>('.r-bc-row[data-held] .r-bc-val')");
  });
});

describe('copy that says only what is true (H18-01, H18-04, H18-05)', () => {
  it('the fee reaches a REGISTERED caller, on the band, the ticket and the read-aloud ticket', () => {
    expect(B5.lines[1].value).toBe('5 BPS → REGISTERED CALLER');
    expect(TICKET.rows[1]).toBe('BUILDER FEE · 5 BPS → REGISTERED CALLER');
    const band = read('intro', 'MobileBand.tsx');
    expect(band).toContain('feeBps = FEE.bps,');
    expect(band).toContain('bps to the caller, when registered as a Phoenix Flight builder.');
  });
  it('the longer fee row fits: condensed where it would clip, wrapped only where the block may grow', () => {
    // a row whose width depends on the box's attributes, as the condensed cut and the wrap make it
    const box = (normal: number, cond: number, wrapped: number, measure: number) => {
      const attrs = new Set<string>();
      const row = {
        get scrollWidth() { return attrs.has(ROW_WRAP_ATTR) ? wrapped : attrs.has(ROW_FIT_ATTR) ? cond : normal; },
        clientWidth: measure,
      };
      const el = {
        attrs,
        removeAttribute: (a: string) => { attrs.delete(a); },
        setAttribute: (a: string) => { attrs.add(a); },
        querySelectorAll: () => [row],
      };
      return el;
    };
    const fits = box(380, 350, 300, 384); // 1440: whole at the normal width
    expect(fitRows(fits as unknown as HTMLElement, '.r')).toBe('fit');
    expect(fits.attrs.size).toBe(0);
    const card = box(361, 331, 300, 331); // 1240: the card's row, whole once condensed
    expect(fitRows(card as unknown as HTMLElement, '.r')).toBe('cond');
    expect([...card.attrs]).toEqual([ROW_FIT_ATTR]);
    const scrubbed = box(400, 363, 300, 310); // a scrubbed card never wraps, even if still over
    expect(fitRows(scrubbed as unknown as HTMLElement, '.r')).toBe('cond');
    const doc = box(400, 363, 300, 310); // 390, the stills document: condensed, then wrapped
    expect(fitRows(doc as unknown as HTMLElement, '.r', true)).toBe('wrap');
    expect([...doc.attrs].sort()).toEqual([ROW_FIT_ATTR, ROW_WRAP_ATTR].sort());
    // and a refit from wider starts clean
    doc.attrs.clear();
    expect(fitRows(box(300, 280, 260, 384) as unknown as HTMLElement, '.r', true)).toBe('fit');
    const bc = read('intro', 'BeatCard.tsx');
    expect(bc).toContain("useRowFit(linesRef, '.r-bc-row');");
    expect(bc).toContain('.r-bc-lines[data-cond]{font-variation-settings:"wdth" 81.25}');
    const doc2 = read('intro', 'fx', 'IntroDoc.tsx');
    expect(doc2).toContain("useRowFit(linesRef, '.r-rd-row', true);");
    expect(doc2).toContain('.r-rd-lines[data-wrap] .r-rd-row{flex-wrap:wrap}');
  });
  it("the band's ticket: the choices on one row, the fee alone under the rule, COPIED beside the title", () => {
    const band = read('intro', 'MobileBand.tsx');
    const tk = band.slice(band.indexOf('export function MobileTicket('), band.indexOf('// styles —'));
    const pick = tk.indexOf('className="mb-pick"');
    const sum = tk.indexOf('className="mb-sum"');
    expect(pick).toBeGreaterThan(0);
    expect(tk.indexOf('className="mb-chips"')).toBeGreaterThan(pick);
    expect(tk.indexOf('className="mb-lev"')).toBeGreaterThan(pick);
    expect(tk.indexOf('className="mb-lev"')).toBeLessThan(sum);
    expect(tk.indexOf('className="mb-fee"')).toBeGreaterThan(sum);
    expect(tk).not.toContain('StampMark');
    expect(band).toContain("export const COPIED_MARK: BandMark = { label: TICKET.stamp, seed: 'mobile-b5-5376', at: TYPE_AT_S + MOBILE_TYPE_S + 0.1 };");
    expect(band).toContain('.mb-fee { font-variation-settings: "wdth" 87.5; }');
    expect(read('intro', 'IntroExperience.tsx')).toContain("openAt={B5_WINDOW} mark={COPIED_MARK}");
  });
  it('the footer names the Lean ledger only where its program is set', () => {
    const want = process.env.NEXT_PUBLIC_RECEIPTS_PROGRAM_ID ? 'ledger in Lean 4 via lean-svm' : 'Lean 4 ledger not deployed here';
    expect(FOOTER.smallPrint[2]).toContain(want);
  });
  it('the FAQ does not call the deposit simulated, nor the mark a price everyone can check', () => {
    const all = FAQ.map((f) => f.a).join(' ');
    expect(all).not.toContain('built and simulated');
    expect(all).not.toContain('one price everyone can check');
    expect(all).toContain('simulate all but the first Phoenix deposit');
  });
});

describe('names and headings (A18-01, A18-15, a18-k7-stills-numeral)', () => {
  it('the hero h1 is one string before and after play; the burn and the loader header are aria-hidden ink', () => {
    const hero = read('intro', 'Hero.tsx');
    expect(hero).toContain('<span className="r-sr">{`${copy.title} ${copy.line2}`}</span>');
    expect(hero).toMatch(/<span aria-hidden="true">\s*\{play \? \(\s*<Burn/);
    const loader = read('intro', 'Loader.tsx');
    expect(loader).toContain('<span aria-hidden="true"><Burn className="r-loader-title"');
    expect(loader).toContain('<span className="r-sr">{copy.header}</span>');
  });
  it('each ply is a section labelled by its stub, an h2', () => {
    const plies = read('intro', 'Plies.tsx');
    expect(plies).toContain('<h2 className="r-ply-stub-text r-gcut" id={id}>');
    expect(plies).toContain('aria-labelledby={`${uid}-stub-${i + 1}`}');
    expect(plies).not.toContain('aria-label={stubs[i]}');
  });
  it('the K7 still prints the circled ⑥ beside its phrase', () => {
    const doc = read('intro', 'fx', 'IntroDoc.tsx');
    expect(doc).toContain('const SPIKE_EYEBROW = `⑥ ${SPIKE.eyebrow}`;');
    expect(doc).toContain('eyebrow={SPIKE_EYEBROW}');
  });
});

describe('the phone menu and band on small screens (WK18-02, -05, -06, -09)', () => {
  it('the scrim closes on its click, not its press', () => {
    const nav = read('intro', 'NavCard.tsx');
    expect(nav).toContain('onPointerDown={(e) => { e.preventDefault(); }}');
    expect(nav).toContain('onClick={() => setMenuOpen(false)}');
    expect(nav).not.toContain('onPointerDown={(e) => { e.preventDefault(); setMenuOpen(false); }}');
  });
  it('a band over its cap drops every eyebrow and measures again', () => {
    const band = read('intro', 'MobileBand.tsx');
    expect(band).toContain('.mb[data-tight] .mb-eyebrow { display: none; }');
    expect(band).toMatch(/if \(over\) \{\s*for \(const el of mounted\) el\.setAttribute\('data-tight', ''\);/);
  });
  it('the menu sizes to the visible viewport, after a vh fallback', () => {
    const css = read('intro', 'intro.css');
    expect(css).toMatch(/height: 100vh;\s*\/\*[^*]*\*\/\s*height: 100dvh;/);
    expect(css).toContain('max-height: calc(100vh - 48px);\n    max-height: calc(100dvh - 48px);');
  });
  it('every linear() feed has a fallback a browser without it keeps', () => {
    expect(read('intro', 'intro.css')).toContain('@supports not (transition-timing-function: linear(0, 1)) {\n  :root { --r-ease-feed-3: cubic-bezier(0.12, 0.55, 0.25, 1); }');
    const band = read('intro', 'MobileBand.tsx');
    for (const [fb, lin] of [['FEED_OUT_FB', 'FEED_OUT'], ['FEED_IN_FB', 'FEED_IN']]) {
      expect(band).toMatch(new RegExp(`transform \\$\\{\\w+\\}s \\$\\{${fb}\\} [^;]+;\\s*transition:\\s*transform \\$\\{\\w+\\}s \\$\\{${lin}\\}`));
    }
  });
});
