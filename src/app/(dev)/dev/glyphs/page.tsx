'use client';
/**
 * src/app/(dev)/dev/glyphs/page.tsx — the glyph sheet. Owner `core` (scaffold).
 *
 * `window.__rcptGlyphs` IS THE POINT OF THIS PAGE. BUILD-PLAN §2 item 5: it is
 * `{name, drawMs}[]`, one entry per glyph, pushed as each glyph finishes its dashoffset draw,
 * and it is exposed **unconditionally, with no query flag** — `dsys`'s Wave 1a acceptance
 * evaluates it on a bare `/dev/glyphs`, so it must not sit behind `?dev` / `?shot` / `?stats`
 * the way `debug.ts`'s two handles do. The flag it does sit behind is the group's:
 * `(dev)` 404s in production unless `NEXT_PUBLIC_DEV_PAGES=1`.
 *
 * `drawMs` is MEASURED, not declared: each glyph's `<path>` animates `stroke-dashoffset`
 * 1 → 0 on `pathLength="1"`, and the entry is pushed from that animation's own `finish`
 * event. `dsys`'s gate is "every glyph draws on in <= 0.6 s", which a hard-coded duration
 * would pass without proving anything.
 *
 * THE ART IS NOT core's. The names here are DESIGN §6's and the single-stroke paths are
 * placeholders from `src/stage/stub/glyphs.ts`. When `dsys` lands
 * `src/design/glyphs/paths.ts`, the integrator changes the ONE import below — nothing else on
 * this page knows where the glyphs came from. See REQUESTS for the ask that `dsys` export
 * `GLYPH_NAMES` and `GLYPH_PATHS` in this shape.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { GLYPH_STROKE, GLYPH_VIEWBOX, STUB_GLYPHS, type StubGlyph } from '@/stage/stub/glyphs';

/** DESIGN §6: marks draw at 120 px/s. One normalised run of a 24-grid glyph is ~0.33 s. */
const DRAW_MS = 330;

export interface GlyphDrawRecord { name: string; drawMs: number }

declare global {
  var __rcptGlyphs: GlyphDrawRecord[] | undefined;
}

function Glyph({ g, onDone }: { g: StubGlyph; onDone(name: string, ms: number): void }) {
  const ref = useRef<SVGPathElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const t0 = performance.now();

    // No WAAPI in a prerender or an old engine: report the draw as immediate rather than
    // never, so `__rcptGlyphs` always has one entry per glyph.
    if (typeof el.animate !== 'function') { onDone(g.name, 0); return; }

    const anim = el.animate(
      [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }],
      { duration: DRAW_MS, easing: 'cubic-bezier(.35,0,.65,1)', fill: 'forwards' },
    );
    let done = false;
    /**
     * Only a REAL finish counts. The first version also reported on `anim.finished`'s
     * rejection, and StrictMode's mount → unmount → mount cancels the first animation: every
     * glyph came back at 2.5 ms, which would have passed `dsys`'s "draws on in <= 0.6 s" gate
     * no matter how slow the real draw was. A cancelled animation reports nothing; the
     * remount's own animation reports instead, and `onDone` de-dupes by name.
     */
    const finish = () => {
      if (done || anim.playState !== 'finished') return;
      done = true;
      onDone(g.name, performance.now() - t0);
    };
    anim.addEventListener('finish', finish);
    return () => { anim.removeEventListener('finish', finish); anim.cancel(); };
  }, [g.name, onDone]);

  const round = g.group === 'hand';
  return (
    <svg
      viewBox={`0 0 ${GLYPH_VIEWBOX} ${GLYPH_VIEWBOX}`}
      width={44}
      height={44}
      aria-label={g.name}
      data-glyph={g.name}
      data-group={g.group}
    >
      <path
        ref={ref}
        d={g.d}
        pathLength={1}
        fill="none"
        stroke="#16112B"
        strokeWidth={GLYPH_STROKE}
        // DESIGN §6.1 rule 1: hand marks round, UI marks square with mitred joins.
        strokeLinecap={round ? 'round' : 'butt'}
        strokeLinejoin={round ? 'round' : 'miter'}
        strokeMiterlimit={round ? undefined : 4}
        strokeDasharray={1}
        strokeDashoffset={1}
      />
    </svg>
  );
}

export default function DevGlyphsPage() {
  const [drawn, setDrawn] = useState(0);
  const sink = useRef<GlyphDrawRecord[]>([]);

  /**
   * Install the handle on the SAME array the callback pushes into. A child's effect runs
   * before its parent's, but a glyph can only finish on a later frame, so nothing is pushed
   * before this line runs — and the array is never replaced, so an `--eval` that captured
   * `__rcptGlyphs` early still sees every record.
   */
  useEffect(() => {
    window.__rcptGlyphs = sink.current;
    return () => { delete window.__rcptGlyphs; };
  }, []);

  const onDone = useCallback((name: string, ms: number) => {
    if (sink.current.some((r) => r.name === name)) return;
    sink.current.push({ name, drawMs: ms });
    setDrawn(sink.current.length);
  }, []);

  const groups: Array<[StubGlyph['group'], string]> = [
    ['hand', 'hand marks — round caps and joins'],
    ['ui', 'UI marks — square caps, mitred joins, one 1.5u tear notch each (§6.1)'],
  ];

  return (
    <div style={{ padding: 16, display: 'grid', gap: 18 }}>
      <h1 style={{ font: '700 15px/1.2 inherit', margin: 0 }}>
        {`glyphs — ${drawn}/${STUB_GLYPHS.length} drawn`}
      </h1>
      {groups.map(([group, label]) => (
        <section key={group}>
          <h2 style={{ font: '700 13px/1.2 inherit' }}>{label}</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {STUB_GLYPHS.filter((g) => g.group === group).map((g) => (
              <figure key={g.name} style={{ margin: 0, textAlign: 'center', width: 86 }}>
                <Glyph g={g} onDone={onDone} />
                <figcaption style={{ font: '400 10px/1.3 inherit', wordBreak: 'break-all' }}>{g.name}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      ))}
      <p style={{ opacity: 0.7 }}>
        placeholder art from src/stage/stub/glyphs.ts — names are DESIGN §6&apos;s, strokes are not
        the final marks. Repoint the one import when src/design/glyphs/paths.ts lands.
      </p>
    </div>
  );
}
