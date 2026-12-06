/**
 * src/intro/intro10.test.ts — lane intro10, round r17.
 *
 *   17:26 (frame pacing)  the window's edges reach the cascade only through WIN_HOSTS: every rule in
 *                         src/ that reads `var(--r-win-*)` sits on a host or under one, `:root`'s
 *                         copy is pinned `!important` (the <html> write SkyDome reads never
 *                         restyles the document), and the ladder's tick reads no layout for the
 *                         plies' cover flag.
 *   leaderboard ply       below 1240 every row's stamp line keeps the DEMO tag's 20 px.
 *   18:06 (domB, mobile)  the dev views build their cards and bands through `beatProps`, as / does.
 *   console               /app is prefetched on intent (pointer, touch or focus on an opener) or
 *                         press, never on an idle timer, so a full scroll preloads nothing unused.
 *   a11y                  the DEMO tag clears 4.5:1; the "last 10" header has a name; each HUD
 *                         tape is a named complementary landmark.
 *   1b (item 4c)          the Sign button settles to the spent look after SIGNED; the wallet line
 *                         has 6-8 px under the dashed rule.
 *   polish r1             one <main> on both paths; the HUD tapes' landmark names; a focused doc
 *                         CTA seats on its card's own button (desktop); --r-band-b on its hosts;
 *                         the --r-win-* reader scan covers .ts modules too.
 *
 * It reads source text and runs no DOM.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SPENT_OPACITY } from './ComposerCard';
import { COPY } from './copy';
import { DOC_CSS, SEAT_MQ, SEAT_WAIT_MS, seatOf } from './fx/IntroDoc';
import { shortWallet } from './Plies';
import { WIN_HANDOFF_ATTR, WIN_HOSTS, WIN_HOSTS_HANDOFF } from './paperWindow';

const SRC = join(process.cwd(), 'src');
const read = (...p: string[]): string => readFileSync(join(SRC, ...p), 'utf8');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const f = join(dir, n);
    if (statSync(f).isDirectory()) return files(f);
    return /\.(css|tsx?)$/.test(n) && !n.includes('.test.') ? [f] : [];
  });
}

/** Every CSS rule in src/ (stylesheets and inline style strings) that reads an edge: file → selector. */
function readers(): string[] {
  const out = new Set<string>();
  for (const f of files(SRC)) {
    // A .ts module can carry CSS in a template string too (r17 polish: the scan read .css and .tsx
    // only, so such a reader would have fallen back to :root's static default unseen). Its block
    // comments are dropped first: they name the variables (paperWindow.ts) without reading them.
    const raw = readFileSync(f, 'utf8');
    const s = f.endsWith('.ts') ? raw.replace(/\/\*[\s\S]*?\*\//g, '') : raw;
    for (const m of s.matchAll(/var\(--r-win-/g)) {
      const i = m.index ?? 0;
      const open = s.lastIndexOf('{', i);
      const prev = Math.max(s.lastIndexOf('}', open - 1), s.lastIndexOf('{', open - 1), s.lastIndexOf('*/', open - 1) + 1, s.lastIndexOf('`', open - 1));
      out.add(`${relative(SRC, f)} :: ${s.slice(prev + 1, open).replace(/\s+/g, ' ').trim()}`);
    }
  }
  return [...out].sort();
}

/** Each reader and the host it sits on or under (PaperWindow.tsx, Hero.tsx, HudTape.tsx, …). */
const READER_HOST: Record<string, string> = {
  'intro/IntroExperience.tsx :: html[data-r-ho] .r-intro :is(.r-bc, .r-spike, .r-mf)': 'handoff',
  'intro/ManifestoTape.tsx :: .r-mf-col': '.r-mf-col',
  'intro/SpikeCard.tsx :: .r-spike-col': '.r-spike-col',
  'intro/fx/IntroDoc.tsx :: .r-doc-cta a:focus-visible': '.r-doc-cta',
  'intro/fx/IntroDoc.tsx :: .r-rd-aerial': '.r-rd-aerial',
  'intro/intro.css :: .r-hero': '.r-hero',
  'intro/intro.css :: .r-hero-ride, .r-hero-over-ride': '.r-hero-over',
  'intro/intro.css :: .r-hero-strap': '.r-hero-strap',
  'intro/intro.css :: .r-hud': '.r-hud',
  'intro/intro.css :: .r-hud[data-side="L"]': '.r-hud',
  'intro/intro.css :: .r-hud[data-side="R"]': '.r-hud',
  'intro/intro.css :: .r-pw-hole': '.r-pw-hole',
  'intro/intro.css :: .r-pw-panel[data-edge="b"]': '.r-pw',
  'intro/intro.css :: .r-pw-panel[data-edge="l"]': '.r-pw',
  'intro/intro.css :: .r-pw-panel[data-edge="r"]': '.r-pw',
  'intro/intro.css :: .r-pw-panel[data-edge="t"]': '.r-pw',
  'intro/intro.css :: .r-pw-teeth': '.r-pw',
  'intro/intro.css :: .r-pw-teeth::after': '.r-pw',
  'intro/intro.css :: .r-slit': '.r-slit',
  'intro/intro.css :: .r-xhair': '.r-xhair',
};

describe('ERRATA 2026-12-06 17:26 — the edges restyle their readers, not the document', () => {
  it('every reader of --r-win-* in src/ is on the table, and its host is a WIN_HOST', () => {
    expect(readers()).toEqual(Object.keys(READER_HOST).sort());
    const hosts = new Set<string>(WIN_HOSTS);
    for (const [reader, host] of Object.entries(READER_HOST)) {
      if (host === 'handoff') expect(WIN_HOSTS_HANDOFF.map((h) => h.split(' ').pop())).toEqual(['.r-bc', '.r-spike', '.r-mf']);
      else expect([reader, hosts.has(host)]).toEqual([reader, true]);
    }
    expect(read('intro', 'Handoff.tsx')).toContain(`export const HANDOFF_ATTR = '${WIN_HANDOFF_ATTR}';`);
  });

  it('the nested readers sit under their hosts in the markup', () => {
    const pw = read('intro', 'PaperWindow.tsx');
    const root = pw.indexOf('className="r-pw"');
    expect(root).toBeGreaterThan(0);
    expect(pw.indexOf('className="r-pw-panel"')).toBeGreaterThan(root);
    expect(pw.indexOf('className="r-pw-teeth"')).toBeGreaterThan(root);
    const hero = read('intro', 'Hero.tsx');
    expect(hero.indexOf('className="r-hero-ride"')).toBeGreaterThan(hero.indexOf('className="r-hero"'));
    expect(hero.indexOf('r-hero-over-ride')).toBeGreaterThan(hero.indexOf('className="r-hero-over"'));
  });

  it(":root's edges are !important on both artboards, so the <html> copy never reaches the cascade", () => {
    const css = read('intro', 'intro.css');
    for (const k of ['t', 'r', 'b', 'l']) {
      const decl = [...css.matchAll(new RegExp(`--r-win-${k}: [^;]+;`, 'g'))].map((m) => m[0]);
      expect(decl).toHaveLength(2);
      for (const d of decl) expect(d).toMatch(/ !important;$/);
    }
    expect(css).toContain('--r-win-open: 1 !important;');
  });

  it('the engine writes each edge on <html> (SkyDome) and on the hosts', () => {
    const pw = read('intro', 'paperWindow.ts');
    expect(pw).toContain('html.style.setProperty(keys[k], next[k]);');
    expect(pw).toContain('el.style.setProperty(HOST_KEYS[k], vals[k]);');
    expect(pw).toContain('if (moved || opened || this.hostsDirty) this.syncHosts();');
  });

  it("the ladder's tick reads no layout for the cover flag; a marginal note reads its tilt once", () => {
    const l = read('intro', 'useLadder.ts');
    expect(l).not.toContain('w.flow.getBoundingClientRect().top < window.innerHeight');
    expect(l).toContain('const next = flowTop - (lenis.scroll || 0) < viewH;');
    const m = read('intro', 'Marginalia.tsx');
    expect(m).toContain('if (Number.isNaN(tilt)) tilt = parseFloat(getComputedStyle(note).rotate) || 0;');
  });
});

describe('the loader lines on a cold visit (r17 item 4b)', () => {
  it('CLOCK and MARK wait 2.6 s on a cold visit, 4.5 s under ?autoplay=1, the registry line on a re-entry', () => {
    const boot = read('intro', 'fx', 'introBoot.ts');
    expect(boot).toContain('export const COLD_LINE_MS = 2600;');
    expect(boot).toContain('const line = autoplay ? { timeoutMs: AUTOPLAY_LINE_MS } : short ? undefined : { timeoutMs: COLD_LINE_MS };');
  });
});

describe('LEADERBOARD ply below 1240 (r17)', () => {
  it("every row's stamp line keeps the DEMO tag's 20 px: live rows, examples, skeleton and reserve", () => {
    const p = read('intro', 'Plies.tsx');
    expect(p).toContain('@media (max-width:1239.98px){.r-ply-row>.r-ply-c5{min-height:20px}}');
    expect(p).not.toContain('.r-ply-sk>.r-ply-c5{min-height:20px}');
  });
});

describe('LEADERBOARD wallet cell: one ellipsis at any width (r17 POLISH)', () => {
  it('prints four and four; the glyphs a narrow cell sheds are their own spans; joined, the parts are the 4+4 form', () => {
    const w = 'AbcdEFGHjkmnPQRSTuvwxyzWXYZ';
    const s = shortWallet(w);
    expect(typeof s).toBe('object');
    if (typeof s === 'string') return;
    expect(`${s.head}${s.dropHead}…${s.dropTail}${s.tail}`).toBe(`${w.slice(0, 4)}…${w.slice(-4)}`);
    expect(`${s.head}…${s.tail}`).toBe(`${w.slice(0, 3)}…${w.slice(-3)}`);
    expect(shortWallet('short')).toBe('short');
    const p = read('intro', 'Plies.tsx');
    expect(p).toContain('.r-ply-c1 { gap: calc(12 * var(--p-u)); container-type: inline-size; }');
    expect(p).toMatch(/@container \(max-width: [\d.]+px\) \{ \.r-ply-addr-d1 \{ display: none; \} \}/);
    expect(p).toMatch(/@container \(max-width: [\d.]+px\) \{ \.r-ply-addr-d2 \{ display: none; \} \}/);
  });
});

describe('ERRATA 2026-12-06 18:06 — the dev views take the page’s own props path', () => {
  it('domB builds its cards with beatProps; the mobile view builds its bands as bandProps does', () => {
    expect(read('app', '(dev)', 'dev', '_views', 'domB.tsx')).toContain('return beatProps(b, side, chapterIn, chapterHold,');
    const mob = read('app', '(dev)', 'dev', '_views', 'mobile.tsx');
    expect(mob).toContain('const p = beatProps(b, side, chapterIn, chapterHold, VALUES, INTRO_SHOT.featuredId);');
    expect(mob).toContain('const note = noteOf(b, caption !== undefined || VALUES.src === EXAMPLE_SOURCE);');
    expect(mob).not.toContain('fill(b.lines[1].value, VALUES)');
  });
});

describe('console: /app is prefetched on intent, not on an idle timer (r17 item 3)', () => {
  it('the idle effect only cuts grain; an opener under the pointer, finger or focus prefetches once', () => {
    const h = read('intro', 'Handoff.tsx');
    expect(h).toContain(`export const APP_OPENERS = '#open-app, .r-skip, a[href="/app"]';`);
    expect(h).toContain('t.closest(APP_OPENERS)');
    for (const ev of ['pointerover', 'touchstart', 'focusin']) expect(h).toContain(`'${ev}'`);
    // one prefetch site per trigger: intent and press; none scheduled on idle
    expect(h.match(/router\.prefetch\('\/app'\)/g)?.length).toBe(2);
  });
});

describe('intro a11y (r17 item 5)', () => {
  it("the DEMO tag is violet at 80 %, the stamp column's header is named, each HUD tape is a named landmark", () => {
    const p = read('intro', 'Plies.tsx');
    expect(p).toContain('color-mix(in srgb,var(--r-violet) 80%,transparent)');
    expect(p).not.toContain('color-mix(in srgb,var(--r-violet) 30%,transparent)');
    expect(p).toMatch(/role="columnheader" className="r-ply-c r-ply-c5"><span className="sr-only">[^<]+<\/span>/);
    const hud = read('intro', 'HudTape.tsx');
    expect(hud).toContain('role="complementary"');
    expect(hud).toContain("aria-label={side === 'L' ? (copy.slotRegion ?? copy.slot) : (copy.markRegion ?? copy.mark)}");
  });
});

describe('1b: the Sign button settles after SIGNED; the wallet line has air (r17 item 4c)', () => {
  it("the spent opacity is the design system's disabled opacity, tweened one slam after the stamp", () => {
    const paper = read('design', 'paper.css');
    const disabled = /\.btn\[disabled\]\s*\{[^}]*opacity:\s*([\d.]+)/.exec(paper);
    expect(Number(disabled?.[1])).toBe(SPENT_OPACITY);
    const cc = read('intro', 'ComposerCard.tsx');
    expect(cc).toContain("tl.fromTo(btn, { opacity: 1 }, { opacity: SPENT_OPACITY, duration: sch.slamS, ease: 'none' }, sch.sign + sch.slamS);");
    expect(cc).toContain('.r-cc-foot{padding-top:clamp(6px,calc(8 * var(--r-u)),8px)}');
  });
});

describe('intro10 polish r1 — landmarks, the focused CTA on its card, the band edge on its host', () => {
  it('both paths wrap the story in one <main>; the nav card, the HUD, the plies and the footer stay outside it', () => {
    for (const f of ['IntroExperience.tsx', 'IntroRoot.tsx']) {
      const tsx = read('intro', f);
      const open = tsx.indexOf('<main className="r-intro-main">');
      const close = tsx.indexOf('</main>');
      expect([f, tsx.match(/<main className=/g)?.length, tsx.match(/<\/main>/g)?.length]).toEqual([f, 1, 1]);
      expect(open).toBeGreaterThan(tsx.indexOf('<NavCard'));
      expect(open).toBeGreaterThan(tsx.lastIndexOf('<HudTape'));
      expect(close).toBeGreaterThan(tsx.indexOf('data-r-ladder=""'));
      expect(close).toBeLessThan(tsx.indexOf('data-r-flow=""'));
    }
    const ix = read('intro', 'IntroExperience.tsx');
    expect(ix.indexOf('<Hero ')).toBeGreaterThan(ix.indexOf('<main className="r-intro-main">'));
  });

  it("the HUD tapes' landmark names say what they are", () => {
    expect(COPY.hud.slotRegion).toBe('Live Solana slot');
    expect(COPY.hud.markRegion).toBe('Live SOL-PERP mark from Phoenix');
    expect(read('intro', 'fx', 'introCopy.ts')).toContain('slotRegion: COPY.hud.slotRegion,');
  });

  it("a section's focused link seats on its card's own button on the desktop, and only there", () => {
    expect(seatOf('1b')).toBe('[data-r-vis] .r-bc[data-beat="1"] .r-bc-cta .btn');
    expect(seatOf('5b')).toBe('[data-r-vis] .r-bc[data-beat="5"] .r-bc-cta .btn');
    expect(seatOf('7b')).toBe('[data-r-vis] .r-spike .r-spike-cta');
    expect(seatOf('6h')).toBeNull();
    expect(SEAT_MQ).toBe('(min-width: 1240px)');
    expect(SEAT_WAIT_MS).toBeLessThanOrEqual(1000);
    expect(DOC_CSS).toContain('@media (min-width:1240px){');
    expect(DOC_CSS).toContain('.r-doc-cta a:focus-visible[data-seat="on"]{left:var(--seat-x);top:var(--seat-y);bottom:auto;width:var(--seat-w);height:var(--seat-h);');
    // the ring itself is the base rule's: 2 px ink at 2 px (DESIGN §9.4), never removed by the seat
    expect(DOC_CSS).not.toMatch(/data-seat="on"\][^}]*outline/);
    // below 1240 the ERRATA 01:10 pill rule is untouched
    expect(DOC_CSS).toContain('@media (max-width:1239.98px){.r-doc-cta a:focus-visible{bottom:calc(max(var(--r-win-b, 0px), var(--r-band-b, 0px)) + 12px)}}');
  });

  it('--r-band-b is written on the .r-doc-cta hosts, never on <html>', () => {
    const ix = read('intro', 'IntroExperience.tsx');
    expect(ix).toContain("document.querySelectorAll<HTMLElement>('[data-r-ladder] .r-doc-cta')");
    expect(ix).not.toMatch(/documentElement[^;]*--r-band-b|html\.style\.(set|remove)Property\('--r-band-b'/);
  });
});
