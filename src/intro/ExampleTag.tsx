/**
 * src/intro/ExampleTag.tsx — the EXAMPLE tag (ERRATA 2026-12-04 04:30). Owner `domB`.
 *
 * The intro's one example call (real Phoenix history, src/stage/exampleCall.ts) says so: the
 * composer and every card that quotes it carry this tag and the example's date. One small boxed
 * word in the ballpoint ink, then the date in the label ink — set like every other machine label
 * on the receipts (Martian, `--r-fs-label`), so it reads as part of the print and not as a banner.
 *
 * `tag` is `EXAMPLE · {date}` (fx/introCopy's `EXAMPLE_TAG`, the stamp day in exampleCall.ts):
 * the word before the first middle dot is boxed, the rest follows. Static: no state, no timeline.
 */
import type { ReactNode } from 'react';

export const EXAMPLE_TAG_CSS = `
.r-ex{display:inline-flex;align-items:center;gap:.55em;font-family:var(--r-ff-mono),ui-monospace,monospace;
  font-size:var(--r-fs-label);line-height:1.2;letter-spacing:.06em;color:var(--r-ink-3);white-space:nowrap;
  font-variant-numeric:tabular-nums;font-style:normal;font-weight:400}
.r-ex-k{padding:.08em .4em .04em;color:var(--r-violet);border-radius:1px;
  box-shadow:inset 0 0 0 max(var(--r-u),1px) currentColor}
`;

export function ExampleTag({ tag, className }: { tag: string; className?: string }): ReactNode {
  const i = tag.indexOf(' · ');
  const word = i < 0 ? tag : tag.slice(0, i);
  const rest = i < 0 ? '' : tag.slice(i + 3);
  return (
    <span className={className ? `r-ex ${className}` : 'r-ex'} data-example="">
      <style href="rcpt-domb-example" precedence="medium">{EXAMPLE_TAG_CSS}</style>
      <span className="r-ex-k">{word}</span>
      {rest ? <span className="r-ex-d">{rest}</span> : null}
    </span>
  );
}

export default ExampleTag;
