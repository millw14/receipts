'use client';
/**
 * src/intro/Faq.tsx — the QUESTIONS ply's accordion. Owner `domC`. DESIGN §4.13 item 3, §7.8.
 *
 * Eight rows, each a real `<button aria-expanded aria-controls>` and a `role="region"` labelled
 * by it. The answer's height animates with the grid-rows trick (`0fr → 1fr`, 0.5 s `pen`), so
 * there is no measured pixel height to go stale on a reflow or a font swap.
 *
 * `ScrollTrigger.refresh()` runs on the region's `transitionend`, debounced 50 ms (§4.13), so
 * the plies' and footer's own triggers re-measure after a row opens and the footer's entry
 * still lands where it should. Nothing here creates a trigger.
 *
 * COPY. Questions and answers are props; an answer is typed runs so a bold sentence or a code
 * path keeps its meaning without any markup in a string.
 */
import ScrollTrigger from 'gsap/ScrollTrigger';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Glyph } from '@/design/glyphs/Glyph';

export type FaqRun = string | { strong: string } | { code: string };

export interface FaqItem {
  q: string;
  a: readonly FaqRun[];
}

export interface FaqProps {
  items: readonly FaqItem[];
  /** Open a row on first render (the dev view's specimen). */
  defaultOpen?: number | null;
}

function run(r: FaqRun, i: number): ReactNode {
  if (typeof r === 'string') return r;
  if ('strong' in r) return <strong key={i}>{r.strong}</strong>;
  return <code key={i}>{r.code}</code>;
}

export function Faq({ items, defaultOpen = null }: FaqProps) {
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set(defaultOpen === null ? [] : [defaultOpen]));
  const base = useId();
  const timer = useRef<number | null>(null);

  const refresh = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      ScrollTrigger.refresh();
    }, 50);
  }, []);

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  const toggle = (i: number) => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i); else next.add(i);
      return next;
    });
  };

  return (
    <div className="r-faq">
      <style href="rcpt-domc-faq" precedence="rcpt-intro">{CSS}</style>
      {items.map((item, i) => {
        const isOpen = open.has(i);
        const bid = `${base}-q${i}`;
        const rid = `${base}-a${i}`;
        return (
          <div className="r-faq-row" key={item.q} data-open={isOpen ? '1' : '0'}>
            <h3 className="r-faq-h">
              <button
                type="button"
                id={bid}
                className="r-faq-q"
                aria-expanded={isOpen}
                aria-controls={rid}
                // Committed synchronously, so aria-expanded is already true when click() returns:
                // assistive tech and scripted checks read the new state, never the old one.
                onClick={() => flushSync(() => toggle(i))}
              >
                <span className="r-faq-n" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                <span className="r-faq-qt">{item.q}</span>
                <span className="r-faq-mark" aria-hidden="true"><Glyph name="chevron-d" size="100%" /></span>
              </button>
            </h3>
            <div
              id={rid}
              role="region"
              aria-labelledby={bid}
              className="r-faq-a"
              inert={!isOpen}
              onTransitionEnd={(e) => { if (e.target === e.currentTarget) refresh(); }}
            >
              <div className="r-faq-a-in">
                <p>{item.a.map(run)}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

const CSS = String.raw`
.r-faq {
  --q-u: var(--r-u);
  border-top: 1px dashed var(--r-rule);
}
@media (max-width: 1239.98px) { .r-faq { --q-u: var(--r-um); } }

.r-faq-row { border-bottom: 1px dashed var(--r-rule); }
.r-faq-h { margin: 0; font: inherit; }
.r-faq-q {
  display: grid;
  grid-template-columns: calc(44 * var(--q-u)) 1fr calc(28 * var(--q-u));
  align-items: baseline;
  gap: calc(12 * var(--q-u));
  width: 100%;
  min-height: 44px;
  padding: calc(18 * var(--q-u)) 0;
  border: 0;
  background: transparent;
  /* ERRATA 19:19: the questions sit a step back in --r-ink-2 italic; hover and the open row
     take the full ink. */
  color: var(--r-ink-2);
  text-align: left;
  cursor: pointer;
  font-family: var(--r-ff-news), Georgia, serif;
  font-size: var(--r-fs-body);
  font-style: italic;
  line-height: 1.3;
  transition: color 0.45s var(--r-ease-pen);
}
.r-faq-q:hover { color: var(--r-ink); }
/* The open question is where the reader is: it takes the full ink. */
.r-faq-q[aria-expanded="true"] { color: var(--r-ink); }
.r-faq-q:focus-visible { outline: 2px solid var(--r-ink); outline-offset: 2px; }
.r-faq-n {
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  font-style: normal;
  font-size: var(--r-fs-label);
  letter-spacing: 0.08em;
  /* The question's own ink at full strength (ink-3 at 0.7 on the pink ply measured 2.70:1). */
  color: inherit;
}
.r-faq-mark {
  display: block;
  align-self: center;
  justify-self: end;
  width: calc(22 * var(--q-u));
  height: calc(22 * var(--q-u));
  min-width: 18px;
  min-height: 18px;
  transition: rotate 0.5s var(--r-ease-pen);
}
.r-faq-mark svg { width: 100%; height: 100%; }
/* §6.1's UI chevron (square caps), not a hand mark: down when closed, up when open. */
.r-faq-q[aria-expanded="true"] .r-faq-mark { rotate: 180deg; }

.r-faq-a {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.5s var(--r-ease-pen);
}
.r-faq-row[data-open="1"] .r-faq-a { grid-template-rows: 1fr; }
.r-faq-a-in { overflow: hidden; min-height: 0; }
.r-faq-a p {
  margin: 0;
  padding: 0 calc(40 * var(--q-u)) calc(24 * var(--q-u)) calc(56 * var(--q-u));
  max-width: calc(860 * var(--q-u));
  font-family: var(--r-ff-news), Georgia, serif;
  font-size: var(--r-fs-body);
  line-height: 1.38;
  text-wrap: pretty;
}
.r-faq-a strong { font-weight: 600; }
.r-faq-a code {
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  font-variation-settings: "wdth" 100;
  font-size: 0.78em;
  padding: 0.05em 0.3em 0.1em;
  background: rgb(255 255 255 / .38);
  box-shadow: inset 0 0 0 1px var(--r-hair);
}
@media (max-width: 1239.98px) {
  .r-faq-q { grid-template-columns: calc(32 * var(--q-u)) 1fr calc(24 * var(--q-u)); }
  .r-faq-a p { padding-left: calc(44 * var(--q-u)); padding-right: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .r-faq-a, .r-faq-mark { transition-duration: 0.01s; }
}
`;
