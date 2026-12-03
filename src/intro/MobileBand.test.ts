/**
 * src/intro/MobileBand.test.ts — owner `mobile`.
 *
 * ERRATA 2026-12-03 19:03: the band body is the first sentence of the desktop body,
 * verbatim, read from copy.ts (`short`), never a prop. ERRATA 19:01: the unit and the §9.1
 * roles are tokens.css's, so the band's own sheet declares neither.
 */
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BEATS, type BeatCopy } from './copy';
import { MobileBand, bandBody, type BeatCardProps } from './MobileBand';

/** A band's props exactly as a desktop BeatCard would take them, from copy.ts. */
function props(b: BeatCopy): BeatCardProps {
  return {
    n: b.n,
    side: 'L',
    chapterIn: '2a',
    chapterHold: '2b',
    eyebrow: b.eyebrow,
    title: b.title,
    body: b.body,
    lines: b.lines,
    cta: { label: b.cta.label, href: '/app' },
    marginalia: { text: b.marginalia.text, anchor: b.marginalia.anchor },
  };
}

const unescape = (s: string) =>
  s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

describe('MobileBand body (ERRATA 19:03)', () => {
  it.each(BEATS.map((b) => [b.n, b] as const))('B%i prints copy.ts `short`, not the whole body', (_n, b) => {
    expect(bandBody(props(b))).toBe(b.short);
    // Every §4 body is more than one sentence, so the short is a strict, verbatim prefix.
    expect(b.short).not.toBe(b.body);
    expect(b.body.startsWith(b.short)).toBe(true);
  });

  it('has no override: copy smuggled onto the props never prints', () => {
    // `bodyShort` was the band's own prop until 19:03; it is gone from the type, and a value
    // forced past the type is ignored at run time too.
    const b = BEATS[4];
    const forced = { ...props(b), bodyShort: 'Invented copy.' } as BeatCardProps;
    expect(bandBody(forced)).toBe(b.short);
    expect(renderToString(createElement(MobileBand, { beat: forced, trigger: '5b' }))).not.toContain('Invented copy.');
  });

  it('derives from the body it is given when copy.ts does not carry that body', () => {
    // The control: same beat number, a different body. A lookup by `n` alone would return
    // B1's short here; the band must never print the short of a body it was not given.
    expect(bandBody({ n: 1, body: 'Alpha beta. Gamma delta.' })).toBe('Alpha beta.');
  });

  it.each(BEATS.map((b) => [b.n, b] as const))('B%i renders `short` in .mb-body', (_n, b) => {
    const html = renderToString(createElement(MobileBand, { beat: props(b), trigger: '2b' }));
    const m = /<p class="mb-body">([^<]*)<\/p>/.exec(html);
    expect(m).not.toBeNull();
    expect(unescape(m![1])).toBe(b.short);
  });
});

describe('MobileBand unit (ERRATA 19:01)', () => {
  it('declares no --r-um and no --r-fs-* role of its own', () => {
    const html = renderToString(createElement(MobileBand, { beat: props(BEATS[0]), trigger: '1b' }));
    // Positive control: the band's sheet is in the output, so the two absences below mean
    // something. `--r-k` is the one unit the band still sets.
    expect(html).toMatch(/--r-k:\s*max\(var\(--r-um\)/);
    expect(html).not.toMatch(/--r-um\s*:/);
    expect(html).not.toMatch(/--r-fs-[a-z-]+\s*:/);
  });
});
