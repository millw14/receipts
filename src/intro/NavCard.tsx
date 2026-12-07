'use client';
/**
 * src/intro/NavCard.tsx — the intro's nav card and its chapter index. Owner `domA`. §4.2, §7.1.
 *
 * Frame numbers come from `NAV` (tokens.ts), not literals, so this card, the hand-off skeleton and
 * the app header cannot drift. The card is paper in every chapter. Its WIDTH is the one exception:
 * on the desktop artboard the card spans the hole's side gutters (`--r-hole-gutter`, 4 cells) at
 * every width, uncapped by `NAV.maxW`, so its edges and the hole's are one axis (ERRATA 2026-12-03
 * 19:15). `NAV.maxW` still caps the app header, which has no hole to align to.
 *
 *   left    the receipt logo glyph (NAV.logoGlyph) + the Doto wordmark at NAV.brandSize, ROND 40
 *   centre  HOW IT WORKS (a disclosure that opens the ①–⑤ chapter index) · PROOFS · LEADERBOARD · FAQ
 *   right   PaperButton primary "Open the app" (NAV.ctaW × NAV.ctaH), the hand-off trigger;
 *           wrapped in `#open-app`, the skip link's target (§4.16)
 *
 * THE FRAME is one SVG path — paper-hi fill, 1.5u ink stroke, serrated short ends at
 * `NAV.serration` — rebuilt from a ResizeObserver straight into the `d` attribute (no commit).
 * The border draws on with `pathLength = 1` (0.8 s `ink`) and the fill fades in from 0.8 of
 * that, then the items stagger in at 0.1 s (§7.1). The drop is y −120 % → 0, rot −2° → 0,
 * 0.7 s `ink`. All of it is CSS keyed on `data-entered`, so a server render of an entered card
 * is already the final frame.
 *
 * Every jump is the caller's: `onJump` receives a chapter's target V or an anchor, and `road`'s
 * IntroRoot runs the shutter blink (§4.16). The card never scrolls anything itself.
 *
 * MOBILE (§9.1). A 48 px strip: the mark, the 44 px CTA pill (excluded from the strip's --r-k;
 * 44 px is the touch-target floor, ERRATA 2026-12-03 19:14 and 2026-12-04 03:57 (1))
 * and a Menu button. The menu is a fed-down panel, `role="dialog"` `aria-modal`: the five chapter
 * rows first, then PROOFS · LEADERBOARD · FAQ, eight 48 px rows on one grid. It traps focus,
 * closes on Escape, on a scrim tap and on any jump, and returns focus to the Menu button.
 */
import {
  useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent,
} from 'react';
import { NAV } from '@/design/tokens';
import { PaperButton } from '@/design/PaperButton';
import { PaperLink } from '@/design/PaperLink';
import { Glyph, type GlyphName } from '@/design/glyphs/Glyph';
import './intro.css';

export interface NavChapter {
  /** DESIGN §4.2's row label verbatim, e.g. "① say it once". A leading circled numeral is drawn
   *  as the hand-drawn `num-N` glyph and kept for assistive technology. */
  label: string;
  /** Target V on the ladder. */
  v: number;
}

export interface NavCardCopy {
  brand: string;
  /** Accessible name of the wordmark link, which returns to the top. */
  brandLabel: string;
  /** Accessible name of the link group. */
  navLabel: string;
  how: string;
  proofs: string;
  leaderboard: string;
  faq: string;
  openApp: string;
  /** Accessible name of the chapter list. */
  indexLabel: string;
  /** Mobile menu toggle, closed and open. */
  menu: string;
  menuClose: string;
}

export type NavAnchor = '#top' | '#proof' | '#leaderboard' | '#faq';
export type NavJump = { kind: 'v'; v: number; index: number } | { kind: 'anchor'; hash: NavAnchor };

export interface NavCardProps {
  copy: NavCardCopy;
  chapters: readonly NavChapter[];
  onJump: (to: NavJump) => void;
  onOpenApp: () => void;
  /** False hides the card above the frame; flipping it true runs the drop (§4.1 T0 + 0.90). */
  entered?: boolean;
  /** Initial state of the chapter index (the dev harness opens it for a still). */
  defaultIndexOpen?: boolean;
}

const CIRCLED = /^([①-⑳])\s*/;
const MOB_LINKS = ['#proof', '#leaderboard', '#faq'] as const;

/** The attribute on <html> that turns on the page's focus inset under the nav card (intro.css). */
export const NAV_INSET_ATTR = 'data-r-nav';
let navInsetHolders = 0;

/**
 * Hold the focus inset on <html> while a nav card is mounted; returns the release. Counted, so a
 * second card (the dev views) mounting and leaving never takes it from the first.
 */
export function holdNavInset(): () => void {
  const html = document.documentElement;
  navInsetHolders += 1;
  html.setAttribute(NAV_INSET_ATTR, '');
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    navInsetHolders = Math.max(0, navInsetHolders - 1);
    if (navInsetHolders === 0) html.removeAttribute(NAV_INSET_ATTR);
  };
}

function splitNumeral(label: string): { n: number | null; text: string } {
  const m = CIRCLED.exec(label);
  if (!m) return { n: null, text: label };
  return { n: m[1].charCodeAt(0) - 0x2460 + 1, text: label.slice(m[0].length) };
}

/** The closed outline: straight long edges, NAV.serration teeth on both short ends. */
export function navFramePath(w: number, h: number, serrated: boolean): string {
  if (!serrated || w <= 0 || h <= 0) return `M0 0H${w}V${h}H0Z`;
  const { period, depth } = NAV.serration;
  const n = Math.max(1, Math.round(h / period));
  const step = h / n;
  let d = `M0 0H${w.toFixed(2)}`;
  for (let i = 0; i < n; i += 1) {
    d += `L${(w - depth).toFixed(2)} ${(i * step + step / 2).toFixed(2)}L${w.toFixed(2)} ${((i + 1) * step).toFixed(2)}`;
  }
  d += `H0`;
  for (let i = n - 1; i >= 0; i -= 1) {
    d += `L${depth} ${(i * step + step / 2).toFixed(2)}L0 ${(i * step).toFixed(2)}`;
  }
  return `${d}Z`;
}

function ChapterRows({
  chapters, onPick, listId, label, onKeyDown,
}: {
  chapters: readonly NavChapter[];
  onPick: (c: NavChapter, i: number) => void;
  listId: string;
  label: string;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
}) {
  return (
    <div className="r-navindex" id={listId} onKeyDown={onKeyDown}>
      <ul className="r-navindex-list" aria-label={label}>
        {chapters.map((c, i) => {
          const { n, text } = splitNumeral(c.label);
          const glyph = n !== null && n <= 6 ? (`num-${n}` as GlyphName) : null;
          return (
            <li key={c.label} className="r-navindex-row">
              <button type="button" className="r-navindex-btn" data-v={c.v} onClick={() => onPick(c, i)}>
                <span className="r-navindex-num" aria-hidden={glyph ? 'true' : undefined}>
                  {glyph ? <Glyph name={glyph} size={22} /> : null}
                </span>
                <span className="r-navindex-label">
                  {glyph ? <span className="r-sr">{c.label.slice(0, 1)} </span> : null}
                  {glyph ? text : c.label}
                </span>
                <span className="r-navindex-go" aria-hidden="true"><Glyph name="chevron-r" size={14} /></span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function NavCard({
  copy, chapters, onJump, onOpenApp, entered = true, defaultIndexOpen = false,
}: NavCardProps) {
  const root = useRef<HTMLElement | null>(null);
  const fill = useRef<SVGPathElement | null>(null);
  const line = useRef<SVGPathElement | null>(null);
  const howBtn = useRef<HTMLButtonElement | null>(null);
  const menuBtn = useRef<HTMLButtonElement | null>(null);
  const mob = useRef<HTMLDivElement | null>(null);
  const [indexOpen, setIndexOpen] = useState(defaultIndexOpen);
  const [menuOpen, setMenuOpen] = useState(false);
  const listId = useId();
  const mobId = useId();

  // The menu dialog takes focus on open and gives it back to the Menu button on close (§9.1).
  const wasOpen = useRef(false);
  useEffect(() => {
    if (menuOpen) mob.current?.querySelector<HTMLElement>('.r-navindex-btn')?.focus();
    else if (wasOpen.current) menuBtn.current?.focus();
    wasOpen.current = menuOpen;
  }, [menuOpen]);

  // The page's focus inset (intro.css `html[data-r-nav]`) holds only while this card covers the
  // top: a CSS scope on the intro's markup would outlive it, because after the hand-off /app keeps
  // the intro's tree mounted, hidden (display: none), and an effect is what a hidden tree drops.
  useEffect(() => holdNavInset(), []);

  // The frame follows the card's live size; written to the DOM, never to state.
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    // Layout size, not getBoundingClientRect(): the card drops in rotated −2°, and a rotated box's
    // bounds are ~50 px taller than the card. The observer never fires for a transform, so a path
    // drawn from those bounds would outlive the drop.
    const draw = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const serrated = w < document.documentElement.clientWidth - 2;
      const d = navFramePath(w, h, serrated);
      fill.current?.setAttribute('d', d);
      line.current?.setAttribute('d', d);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const closeIndex = useCallback((refocus: boolean) => {
    setIndexOpen(false);
    if (refocus) howBtn.current?.focus();
  }, []);

  // Outside press closes the index or the mobile menu.
  useEffect(() => {
    if (!indexOpen && !menuOpen) return undefined;
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) {
        setIndexOpen(false);
        setMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [indexOpen, menuOpen]);

  const onIndexKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Tab' && menuOpen) {
      // The dialog traps focus: Tab and Shift+Tab cycle its rows.
      const rows = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('.r-navindex-btn'));
      const first = rows[0];
      const lastRow = rows[rows.length - 1];
      if (!e.shiftKey && document.activeElement === lastRow) { e.preventDefault(); first?.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastRow?.focus(); }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (menuOpen) {
        setMenuOpen(false);
        menuBtn.current?.focus();
      } else {
        closeIndex(true);
      }
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const btns = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('.r-navindex-btn'));
    const at = btns.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'ArrowDown' ? (at + 1) % btns.length : (at - 1 + btns.length) % btns.length;
    e.preventDefault();
    btns[next]?.focus();
  };

  const pick = (c: NavChapter, i: number) => {
    setIndexOpen(false);
    setMenuOpen(false);
    onJump({ kind: 'v', v: c.v, index: i });
  };

  const jumpTo = (hash: NavAnchor) => (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setMenuOpen(false);
    onJump({ kind: 'anchor', hash });
  };

  const links = (
    <>
      <PaperLink href="#proof" onClick={jumpTo('#proof')}>{copy.proofs}</PaperLink>
      <PaperLink href="#leaderboard" onClick={jumpTo('#leaderboard')}>{copy.leaderboard}</PaperLink>
      <PaperLink href="#faq" onClick={jumpTo('#faq')}>{copy.faq}</PaperLink>
    </>
  );

  return (
    <header ref={root} className="r-navcard" data-entered={entered ? '1' : '0'} data-index={indexOpen ? '1' : '0'}>
      <svg className="r-navcard-frame" aria-hidden="true" focusable="false">
        <path ref={fill} className="r-navcard-fill" />
        <path ref={line} className="r-navcard-line" pathLength={1} />
      </svg>
      <div className="r-navcard-in">
        <a className="r-navcard-brand" href="#top" aria-label={copy.brandLabel} onClick={jumpTo('#top')}>
          <Glyph name="logo" size={NAV.logoGlyph} />
          <span className="r-navcard-word" style={{ fontVariationSettings: '"ROND" 40' }}>{copy.brand}</span>
        </a>

        <nav className="r-navcard-links" aria-label={copy.navLabel}>
          <span className="r-navcard-how" style={{ position: 'relative', display: 'inline-flex' }}>
            <button
              ref={howBtn}
              type="button"
              className="r-link"
              aria-expanded={indexOpen}
              aria-controls={listId}
              data-force={indexOpen ? 'hover' : undefined}
              onClick={() => setIndexOpen((o) => !o)}
              onKeyDown={(e) => { if (e.key === 'Escape' && indexOpen) { e.preventDefault(); closeIndex(true); } }}
            >
              <span className="r-link-label">
                <span className="r-link-roll">
                  <span className="r-link-row">{copy.how}</span>
                  <span className="r-link-row" aria-hidden="true">{copy.how}</span>
                </span>
              </span>
              <span className="r-navcard-chev" aria-hidden="true"><Glyph name="chevron-d" size="1em" /></span>
            </button>
            {indexOpen ? (
              <ChapterRows chapters={chapters} onPick={pick} listId={listId} label={copy.indexLabel} onKeyDown={onIndexKey} />
            ) : null}
          </span>
          {links}
        </nav>

        <span className="r-navcard-cta">
          <span id="open-app" style={{ display: 'inline-flex' }}>
            <PaperButton label={copy.openApp} variant="primary" scale="intro" onClick={onOpenApp} />
          </span>
          <button
            ref={menuBtn}
            type="button"
            className="r-navcard-menu"
            aria-expanded={menuOpen}
            aria-controls={mobId}
            aria-label={menuOpen ? copy.menuClose : copy.menu}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <Glyph name={menuOpen ? 'close' : 'menu'} size={22} />
          </button>
        </span>
      </div>

      {menuOpen ? (
        <>
          <div
            className="r-navcard-scrim"
            aria-hidden="true"
            // preventDefault keeps the press from moving focus to the page under the scrim, so the
            // close returns it to Menu exactly as Escape does. It closes on the CLICK, not the press
            // (WK18-02, the Sheet's pattern): gone at pointerdown, the scrim let that tap's click
            // land on whatever was under it, a chapter link or the hero's CTA.
            onPointerDown={(e) => { e.preventDefault(); }}
            onClick={() => setMenuOpen(false)}
          />
          <div
            ref={mob}
            className="r-navcard-mob"
            id={mobId}
            role="dialog"
            aria-modal="true"
            aria-label={copy.menu}
            onKeyDown={onIndexKey}
          >
            <ul className="r-navmob-list" aria-label={copy.indexLabel}>
              {chapters.map((c, i) => {
                const { n, text } = splitNumeral(c.label);
                const glyph = n !== null && n <= 6 ? (`num-${n}` as GlyphName) : null;
                return (
                  <li key={c.label} className="r-navindex-row">
                    <button type="button" className="r-navindex-btn" data-v={c.v} onClick={() => pick(c, i)}>
                      <span className="r-navindex-num" aria-hidden={glyph ? 'true' : undefined}>
                        {glyph ? <Glyph name={glyph} size={22} /> : null}
                      </span>
                      <span className="r-navindex-label">
                        {glyph ? <span className="r-sr">{c.label.slice(0, 1)} </span> : null}
                        {glyph ? text : c.label}
                      </span>
                      <span className="r-navindex-go" aria-hidden="true"><Glyph name="chevron-r" size={14} /></span>
                    </button>
                  </li>
                );
              })}
              {MOB_LINKS.map((hash, k) => (
                <li key={hash} className="r-navindex-row r-navmob-link" data-first-link={k === 0 ? '' : undefined}>
                  <a className="r-navindex-btn" href={hash} onClick={jumpTo(hash)}>
                    <span className="r-navindex-label">
                      {hash === '#proof' ? copy.proofs : hash === '#leaderboard' ? copy.leaderboard : copy.faq}
                    </span>
                    <span className="r-navindex-go" aria-hidden="true"><Glyph name="chevron-r" size={14} /></span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : null}
    </header>
  );
}

export default NavCard;
