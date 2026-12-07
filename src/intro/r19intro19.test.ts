/**
 * src/intro/r19intro19.test.ts — intro19 r19, the recording-safe punch round. Owner `intro19`.
 *
 *   skip        "Skip intro → Open the app" ends the loader at any phase and lands focus on a
 *               VISIBLE #open-app (DESIGN §9.4 / §4.16: the target is #open-app; during the print
 *               it was `visibility: hidden`, so the press did nothing)
 *   toolbar     the paper window keeps the layout it was measured in through an iOS toolbar
 *               change (`toolbarOnly`), and the band's 40 % guard is a share of the held `--r-vh`
 *   boot        PERF18-F6: the boot yields between its long steps, and the stage's programs
 *               compile through `compileAsync` before the prewarm draws
 *   narrow      320 × 568 band notes, the footer title on short phones, the small print's sides
 *   polish      (round 1) the tape stops at a skip; SLOT holds its line time before the tear; the
 *               pointer's link takes presses until the nav cue; the landing does not prefetch;
 *               the textures upload before the warm draw; the nav ring, 320 CTA and hero cue
 *
 * The measured halves (focus, rects, long tasks, frames) are the lane's harness's
 * (scr/out/intro19); this file pins the pure halves and the source contracts.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RVH_MIN_DH } from './fx/scroll';
import { HANDOFF_ATTR } from './Handoff';
import { toolbarOnly } from './paperWindow';

const read = (...p: string[]): string => readFileSync(join(process.cwd(), 'src', ...p), 'utf8');

describe('the skip link ends the loader at any phase', () => {
  const loader = read('intro', 'Loader.tsx');
  const exp = read('intro', 'IntroExperience.tsx');
  const doc = read('intro', 'fx', 'IntroDoc.tsx');

  it('reads the hand-off attribute the hand-off writes (a copy, not an import)', () => {
    const m = loader.match(/const HANDOFF_ATTR = '([^']+)';/);
    expect(m?.[1]).toBe(HANDOFF_ATTR);
  });

  it('runs an exit the reader asked for faster, and never slower', () => {
    const m = loader.match(/export const EXIT_FAST = ([0-9.]+);/);
    const k = Number(m?.[1]);
    expect(k).toBeGreaterThan(0);
    expect(k).toBeLessThan(1);
  });

  it('starts the exit on `end` without waiting for the print, and lifts the pointer link at once', () => {
    expect(loader).toContain("if (hold || !(printed || end) || exitStarted.current) return undefined;");
    expect(loader).toContain("data-ended={end && !hold ? '1' : undefined}");
    expect(read('intro', 'intro.css')).toContain('.r-loader[data-ended] .r-loader-skip { opacity: 0; pointer-events: none; transition-duration: 0.2s; }');
  });

  it('brings the nav in and lands focus on the press, with one skip handler for both links', () => {
    expect(exp).toMatch(/const onSkip = useCallback\(\(\) => \{\s+setEnded\(true\);\s+setNavIn\(true\);/);
    expect(exp).toContain('landing.current = landOnOpenApp();');
    expect(exp).toContain('<SkipLink onSkip={onSkip} />');
    expect(exp).toMatch(/onSkip=\{onSkip\}\s+end=\{ended\}/);
  });

  it('keeps the stills document\'s skip link a plain focus move', () => {
    expect(read('intro', 'IntroRoot.tsx')).toContain('<SkipLink />');
    expect(doc).toContain("if (!onSkip) { focusOpenApp(e); return; }");
  });
});

describe('landOnOpenApp lands only on a button the reader can see', () => {
  type Fake = { focus: ReturnType<typeof vi.fn>; closest: () => null; getBoundingClientRect: () => DOMRect; vis: string };
  const g = globalThis as Record<string, unknown>;
  const saved = { document: g.document, window: g.window, getComputedStyle: g.getComputedStyle, requestAnimationFrame: g.requestAnimationFrame, cancelAnimationFrame: g.cancelAnimationFrame };
  afterEach(() => { Object.assign(g, saved); });

  function setup(vis: string, top = 10) {
    const btn: Fake = {
      focus: vi.fn(),
      closest: () => null,
      getBoundingClientRect: () => ({ width: 100, height: 40, top, bottom: top + 40, left: 10, right: 110 } as DOMRect),
      vis,
    };
    const frames: Array<() => void> = [];
    const body = {};
    const attrs = new Set<string>();
    const html = { setAttribute: (n: string) => { attrs.add(n); }, removeAttribute: (n: string) => { attrs.delete(n); }, hasAttribute: (n: string) => attrs.has(n) };
    const doc = { activeElement: body, body, documentElement: html, querySelector: () => btn };
    Object.assign(g, {
      document: doc,
      window: { innerWidth: 390, innerHeight: 844 },
      getComputedStyle: (el: Fake) => ({ visibility: el.vis }),
      requestAnimationFrame: (fn: () => void) => { frames.push(fn); return frames.length; },
      cancelAnimationFrame: () => {},
    });
    return { btn, frames, doc, attrs };
  }

  it('focuses a visible button at once, with the ring drawn', async () => {
    const { landOnOpenApp } = await import('./fx/IntroDoc');
    const { btn, frames } = setup('visible');
    landOnOpenApp();
    expect(btn.focus).toHaveBeenCalledWith({ preventScroll: true, focusVisible: true });
    expect(frames).toHaveLength(0);
  });

  it('marks <html> for the focus move only (Handoff lets that focus pass its prefetch)', async () => {
    const { landOnOpenApp, LANDING_ATTR } = await import('./fx/IntroDoc');
    const { btn, attrs } = setup('visible');
    const during: boolean[] = [];
    btn.focus.mockImplementation(() => { during.push(attrs.has(LANDING_ATTR)); });
    landOnOpenApp();
    expect(during).toEqual([true]);
    expect(attrs.has(LANDING_ATTR)).toBe(false);
  });

  it('waits for a hidden button and lands on the first frame it shows', async () => {
    const { landOnOpenApp } = await import('./fx/IntroDoc');
    const { btn, frames } = setup('hidden');
    landOnOpenApp();
    expect(btn.focus).not.toHaveBeenCalled();
    expect(frames).toHaveLength(1);
    btn.vis = 'visible';
    frames.shift()?.();
    expect(btn.focus).toHaveBeenCalledTimes(1);
  });

  it('leaves focus where the reader moved it while waiting', async () => {
    const { landOnOpenApp } = await import('./fx/IntroDoc');
    const { btn, frames, doc } = setup('hidden');
    landOnOpenApp();
    (doc as { activeElement: unknown }).activeElement = { other: true };
    btn.vis = 'visible';
    frames.shift()?.();
    expect(btn.focus).not.toHaveBeenCalled();
    expect(frames).toHaveLength(0);
  });

  it('does not count a button above the screen as shown', async () => {
    const { shownForFocus } = await import('./fx/IntroDoc');
    const { btn } = setup('visible', -75);
    expect(shownForFocus(btn as unknown as HTMLElement)).toBe(false);
  });
});

describe('the toolbar is not a resize', () => {
  const held = { w: 390, ch: 664, ih: 664 };

  it('holds through innerHeight alone, under RVH_MIN_DH', () => {
    expect(toolbarOnly(held, { w: 390, ch: 664, ih: 746 })).toBe(true);
    expect(toolbarOnly(held, { w: 390, ch: 664, ih: 664 + RVH_MIN_DH - 1 })).toBe(true);
  });

  it('measures again for anything else', () => {
    expect(toolbarOnly(null, { w: 390, ch: 664, ih: 746 })).toBe(false);
    expect(toolbarOnly(held, { w: 390, ch: 664, ih: 664 })).toBe(false);
    expect(toolbarOnly(held, { w: 390, ch: 664, ih: 664 + RVH_MIN_DH })).toBe(false);
    expect(toolbarOnly(held, { w: 390, ch: 746, ih: 746 })).toBe(false); // a desktop window: the layout moved
    expect(toolbarOnly(held, { w: 844, ch: 390, ih: 390 })).toBe(false);
  });

  it('caps the band at 40 % of the held height, never of more than is visible', () => {
    const band = read('intro', 'MobileBand.tsx');
    expect(band).toContain('--mb-cap: min(40dvh, calc(0.4 * var(--r-vh, 100vh)));');
    expect(band).toContain('max-height: var(--mb-cap);');
    expect(band).toContain('calc(var(--mb-cap, 40dvh) - 4px)');
    expect(band).not.toMatch(/max-height: 40dvh;/);
  });
});

describe('PERF18-F6: the boot gives the main thread back between its long steps', () => {
  const boot = read('intro', 'fx', 'stageBoot.ts');
  const stage = read('stage', 'Stage.ts');

  it('yields before the textures, before the world, before and after its build', () => {
    const at = (s: string) => boot.indexOf(s);
    const world = at('const world = createRoadWorld(');
    expect(world).toBeGreaterThan(0);
    const before = boot.slice(0, world);
    expect(before.match(/await yieldToMain\(\);/g)?.length).toBeGreaterThanOrEqual(3);
    expect(at('sharedGrainTexture()')).toBeLessThan(world);
    expect(at('sharedWorleyTexture()')).toBeLessThan(world);
    const build = boot.indexOf('world.build(', world);
    expect(build).toBeGreaterThan(world);
    expect(boot.slice(world, build)).toContain('await yieldToMain();');
    expect(boot.slice(build)).toContain('await yieldToMain();');
  });

  it('yields through the scheduler where there is one, else a message task', async () => {
    const { yieldToMain } = await import('./fx/stageBoot');
    await expect(yieldToMain()).resolves.toBeUndefined();
  });

  it('compiles the programs through compileAsync, capped, and holds the loop until the prewarm', () => {
    expect(stage).toContain('renderer.compileAsync(');
    expect(stage).toMatch(/export const COMPILE_CAP_MS = \d+;/);
    expect(stage).toContain('await compileOffThread(renderer, world);');
    expect(stage).toContain('!warming');
  });
});

describe('narrow layouts', () => {
  const band = read('intro', 'MobileBand.tsx');
  const foot = read('intro', 'IntroFooter.tsx');

  it('writes the Auditor closer at ≤ 340 px, on every beat alike', () => {
    const block = band.slice(band.indexOf('@media (max-width: 340px) {'));
    expect(block.slice(0, block.indexOf('\n}'))).toContain('.mb .r-hand.mb-hand { letter-spacing: -0.02em; word-spacing: -0.08em; }');
  });

  it('gives the footer title the phone\'s own measure, and closes the column up again under 600 px', () => {
    expect(foot).toContain('.r-foot-col { width: max(var(--r-content-w), min(100% - 32px, 358px)); }');
    expect(foot).toContain('@media (max-width: 1239.98px) and (max-height: 600px) {');
  });

  it('tucks the small print\'s knock-out sides in, so a line never runs past its column', () => {
    expect(foot).toContain("el.style.setProperty('--kl', `${tuck(left, -1).toFixed(2)}px`);");
    expect(foot).toContain("el.style.setProperty('--kr', `${tuck(right, 1).toFixed(2)}px`);");
  });
});

describe('polish (round 1)', () => {
  const loader = read('intro', 'Loader.tsx');
  const css = read('intro', 'intro.css');

  it('stops the tape where it is at a skip, its print head with it', () => {
    expect(loader).toContain('if (busy || closed || ended.current) return;');
    expect(css).toContain('.r-loader[data-ended] .r-loader-head { animation-play-state: paused; }');
  });

  it('holds the exit until SLOT has stayed its line time on the tape', () => {
    expect(loader).toContain("if (next.k === 'foot') setFootHeld(true);");
    expect(loader).toContain("const printed = (short || footHeld) && rows.some((r) => r.k === 'foot');");
  });

  it('keeps the pointer\'s skip link pressable through the visible tear, until it has faded to 5 % or the nav card\'s cue', () => {
    expect(css).toContain('.r-loader[data-phase="exit"] .r-loader-skip { opacity: 0; transition-duration: 0.8s; }');
    // r21: hidden to hit-testing after 0.5 s of the 0.8 s fade (the link at 5 % ink), not at data-nav
    expect(css).toContain('.r-loader[data-phase="exit"] .r-loader-skip { visibility: hidden; transition-duration: 0.8s, 0.5s; }');
    expect(css).toContain('.r-loader[data-nav] .r-loader-skip { pointer-events: none; }');
    expect(css).not.toContain('.r-loader[data-phase="exit"] .r-loader-skip { opacity: 0; pointer-events: none; }');
    // both nav cues (the exit's, and a skip's during the exit) mark the root
    expect(loader.match(/cueNav\(rootRef\.current, cues\.current\.onCue\)/g)?.length).toBe(2);
    expect(loader).not.toMatch(/onCue\?\.\('nav'\)(?![^\n]*\n\})/);
  });

  it('lets a skip\'s landing focus and the first Tab stop pass Handoff\'s intent prefetch', async () => {
    const doc = read('intro', 'fx', 'IntroDoc.tsx');
    const ho = read('intro', 'Handoff.tsx');
    const { LANDING_ATTR } = await import('./fx/IntroDoc');
    expect(LANDING_ATTR).toBe('data-r-landing');
    expect(doc).toMatch(/html\.setAttribute\(LANDING_ATTR, ''\);\s+try \{\s+btn\.focus\(/);
    expect(doc).toContain('html.removeAttribute(LANDING_ATTR);');
    // passes without `off()`: the reader's own intent later still prefetches
    expect(ho).toMatch(/if \(e\.type === 'focusin' && \(document\.documentElement\.hasAttribute\(LANDING_ATTR\) \|\| t\.closest\('\.r-skip'\)\)\) return;\s+off\(\);/);
  });

  it('uploads the warm draw\'s textures in their own tasks before it', () => {
    const stage = read('stage', 'Stage.ts');
    const i = stage.indexOf('await uploadTextures(renderer, world, () => disposed);');
    const j = stage.indexOf('for (const world of worlds) warm.push(prewarm(renderer, world));');
    expect(i).toBeGreaterThan(0);
    expect(j).toBeGreaterThan(i);
    expect(stage).toMatch(/if \(performance\.now\(\) - t0 > UPLOAD_SLICE_MS\) \{\s+await nextTask\(\);/);
  });

  it('sets the phone nav CTA\'s ring inside its own border, and drops its arrow cell below 360', () => {
    expect(css).toContain('.r-navcard-cta .btn:focus-visible { outline-offset: -5px; }');
    expect(css).toMatch(/@media \(max-width: 359\.98px\) \{\s+\.r-navcard-cta \.btn-ico \{ display: none; \}\s+\}/);
  });

  it('drops the hero cue where the band cannot hold it (320 × 568), never at 390 × 844', () => {
    const q = '@media (max-width: 339.98px) and (max-height: 599.98px), (max-width: 430px) and (max-height: 551.98px) {';
    expect(css).toContain(`${q}\n  .r-hero-cue { display: none; }`);
  });
});
