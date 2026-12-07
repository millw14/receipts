/**
 * copy.test.ts — pins every intro string (DESIGN §4) and the composer's derived timing.
 * Owner `domB`.
 *
 * The snapshot is the pin; the explicit assertions name the strings BUILD-PLAN's accept calls
 * out, and the code-point checks catch the substitutions an editor or a formatter makes
 * silently (a middle dot typed as a period, an ellipsis as three dots, a curly apostrophe).
 * The verbatim comparison against DESIGN.md itself is a script outside the repo, because
 * DESIGN.md is not in the repo; this file pins what that script verified.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import { COMPOSER_TIMING, composerSchedule } from './ComposerCard';
import { AERIAL, B1, B2, B3, B4, B5, BOARD, COMPOSER, COPY, HERO, IMPRINT, SCORER, TICKET, fill, inlineRuns } from './copy';
import { exampleValues } from './fx/introCopy';

// The footer's ledger clause is chosen by NEXT_PUBLIC_RECEIPTS_PROGRAM_ID when copy.ts loads (H18-04).
// The snapshot pins the UNSET branch whatever the environment the suite runs in: the variable is
// cleared before the import below is evaluated (vi.hoisted runs ahead of every import), and the
// SET branch is pinned by re-importing the module with it stubbed (the last describe).
vi.hoisted(() => { vi.stubEnv('NEXT_PUBLIC_RECEIPTS_PROGRAM_ID', ''); });
afterAll(() => { vi.unstubAllEnvs(); });

/** True when `s` contains the code point `cp` (written as a number, so no editor can retype it). */
const hasCp = (s: string, cp: number): boolean => [...s].some((c) => c.codePointAt(0) === cp);

/** Every leaf string in an object, depth-first, with its path. */
function leaves(v: unknown, path = 'COPY', out: Array<[string, string]> = []): Array<[string, string]> {
  if (typeof v === 'string') out.push([path, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => leaves(x, `${path}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) leaves(x, `${path}.${k}`, out);
  return out;
}

describe('copy.ts — DESIGN §4 verbatim', () => {
  it('pins the whole object', () => {
    expect(COPY).toMatchSnapshot();
  });

  it('carries the hero strap and the composer footer exactly', () => {
    // ERRATA 2026-12-06 16:50: STAMPED ON SOLANA, and the footer's dead second line is gone.
    expect(HERO.strap).toBe('PRICES FROM PHOENIX · SIGNED IN YOUR WALLET · STAMPED ON SOLANA');
    expect(COMPOSER.footer).toEqual(['SIGN IN SOLFLARE · PHANTOM · BACKPACK']);
  });

  it('names Solflare in beat 1 and keeps World ID out of every claim', () => {
    expect(COMPOSER.footer[0].startsWith('SIGN IN SOLFLARE')).toBe(true);
    const world = leaves(COPY).filter(([, s]) => /world id/i.test(s));
    // Roadmap only: the one FAQ answer that calls it the next step.
    expect(world.length).toBeLessThanOrEqual(1);
    for (const [path, s] of world) {
      expect(path).toMatch(/^COPY\.faq\[/);
      expect(s).toMatch(/next|roadmap|not yet|planned|later/i);
    }
  });

  it('uses the typographic code points DESIGN prints', () => {
    expect(hasCp(HERO.strap, 0x00b7)).toBe(true);            // middle dot
    expect(hasCp(COMPOSER.signer, 0x2026)).toBe(true);       // ellipsis
    expect(hasCp(B3.marginalia.text, 0x2014)).toBe(true);    // em dash
    expect(hasCp(B5.lines[1].value, 0x2192)).toBe(true);     // arrow
    for (const [path, s] of leaves(COPY)) {
      expect([path, /[\u2018\u2019\u201C\u201D]/.test(s)]).toEqual([path, false]);   // DESIGN has no curly quotes
      expect([path, /\.\.\.(?!\.)/.test(s) && !/ \.{3,} /.test(s) && !/\.{4,}/.test(s)]).toEqual([path, false]);
    }
  });

  it('beat titles keep --n <= 10 and the cards their eyebrow numerals', () => {
    for (const b of [B1, B2, B3, B4, B5]) {
      for (const line of b.title) expect([...line].length).toBeLessThanOrEqual(10);
      expect([...b.eyebrow][0]).toBe('①②③④⑤'[b.n - 1]);
    }
    expect(B2.cta.fallback).toEqual({ label: 'Open the app', href: '/app' });
  });

  it('the ticket shows the app presets and 3x', () => {
    expect(TICKET.amounts).toBe('10 · 25 · 50 · 100 USDC');
    expect(TICKET.presets).toEqual([10, 25, 50, 100]);
    expect(TICKET.ticks[TICKET.ticks.indexOf('3×')]).toBe('3×');
    expect(TICKET.lev).toBe(3);
  });

  it('the composer field fills, and inline marks split', () => {
    expect(fill(COMPOSER.field, { tp: '153.69', sl: '136.62' })).toBe('LONG SOL · TP 153.69 · SL 136.62 · 24H');
    expect(inlineRuns(B1.marginalia.text)).toEqual([
      { t: 'text', s: 'anyone can ' },
      { t: 'em', s: 'say' },
      { t: 'text', s: ' that.' },
    ]);
    expect(AERIAL.outcomes.map((o) => o.tone)).toEqual(['long', 'short', 'void', 'violet']);
  });
});

/**
 * DESIGN §4, TRANSCRIBED BY SCRIPT and pasted here as literals (the script parsed DESIGN.md's
 * §4.5–§4.10 bullet lines and backtick spans; it is outside the repo because DESIGN.md is).
 * Unlike the snapshot above, `vitest -u` cannot rewrite these: a drifted string in copy.ts
 * fails here until a human edits BOTH files, which is the check the snapshot alone never was.
 * Amended by ERRATA 2026-12-06 16:50 (intro10, r17): the strap's last item, and the composer
 * footer's second line and the scorer caption deleted (neither printed anywhere).
 * Amended r18 (H18-01, ERRATA row requested by introF): B5's fee value and the ticket's fee row
 * read `5 BPS → REGISTERED CALLER` — the fee reaches the caller only as a registered Flight builder.
 */
const DESIGN_S4 = {
  "beats": [
    {
      "eyebrow": "① say it once",
      "title": [
        "Call it."
      ],
      "body": "Pick any Phoenix perp: long or short, a target, a stop, a horizon and one line of thesis. Then sign one Solana transaction. That's the whole ritual.",
      "raw": [
        "MEMO ........ RCPT1 · SOL · LONG",
        "COST ........ ONE SIGNATURE"
      ],
      "cta": "Write a call",
      "marginalia": "anyone can *say* that."
    },
    {
      "eyebrow": "② no take-backs",
      "title": [
        "Stamped on",
        "Solana."
      ],
      "body": "Your call lands in a block, with a slot and a timestamp from Solana's own clock. Nobody can backdate it, edit it or quietly delete it. Not us, not you.",
      "raw": [
        "SLOT ........ {slot}",
        "CLOCK ....... SOLANA SYSVAR"
      ],
      "cta": "See a live receipt",
      "marginalia": "…that's Solana's clock. not theirs."
    },
    {
      "eyebrow": "③ no cherry-picked fills",
      "title": [
        "Priced at",
        "the mark."
      ],
      "body": "Your entry is Phoenix's mark price at the first moment after your slot. Not your fill, and not the wick you wish you'd caught. Confirm late and you get that minute's close.",
      "raw": [
        "ENTRY ....... {mark}",
        "SOURCE ...... PHOENIX MARK"
      ],
      "cta": "Open the app",
      "marginalia": "says who? — oh. Phoenix."
    },
    {
      "eyebrow": "④ the market grades it",
      "title": [
        "Scored by",
        "candles."
      ],
      "body": "Phoenix's one-minute candles settle every call. The first touch of target or stop decides it, and a candle that hits both counts as the stop. Returns are unlevered, so anyone can rerun the score.",
      "raw": [
        "BAR ......... {t31} · HIGH {h31}",
        "RESULT ...... TARGET HIT +8.00%"
      ],
      "cta": "See the leaderboard",
      "marginalia": "fine. it hit."
    },
    {
      "eyebrow": "⑤ copy that",
      "title": [
        "Copy in",
        "one tap."
      ],
      "body": "Copy any call on Phoenix perps: an isolated-margin market order with the caller's target and stop attached. Callers registered as Phoenix Flight builders earn a builder fee, 5 bps by default, on every copy.",
      "raw": [
        "ORDER ....... ISOLATED · TP/SL ATTACHED",
        "BUILDER FEE . 5 BPS → REGISTERED CALLER"
      ],
      "cta": "Open the app",
      "marginalia": "…copying it."
    }
  ],
  "composer": {
    "header": "DRAFT · RCPT1",
    "field": "LONG SOL · TP {tp} · SL {sl} · 24H",
    "signer": "SIGNER 8xQm…3fRa · 1 SIGNATURE",
    "footer": [
      "SIGN IN SOLFLARE · PHANTOM · BACKPACK"
    ],
    "button": "Sign"
  },
  "imprint": "ON RECORD · SLOT {slot}",
  "board": [
    "SOL-PERP {mark}",
    "PHOENIX MARK · SLOT {slot}"
  ],
  "scorer": {
    "lines": [
      "BAR {t31} · HIGH {h31}",
      "≥ TARGET {tp}",
      "→ +8.00% · FIRST TOUCH"
    ]
  },
  "ticket": {
    "header": "COPY ORDER · TICKET 7Q2X",
    "amounts": "10 · 25 · 50 · 100 USDC",
    "ruler": "1× · 2× · 3× · 5× · 10×",
    "rows": [
      "LONG SOL-PERP · TP {tp} · SL {sl}",
      "BUILDER FEE · 5 BPS → REGISTERED CALLER"
    ],
    "button": "Copy on Phoenix"
  },
  "aerial": {
    "line1": "EVERY CALL STAYS ON THE LAND.",
    "line1Cut": "EVERY CALL STAYS ON YOUR SCORECARD.",
    "line2": "TARGET HIT · STOPPED OUT · EXPIRED · ON RECORD",
    "line3": "illustrative plain · your scorecard keeps every call, losers included"
  },
  "strap": "PRICES FROM PHOENIX · SIGNED IN YOUR WALLET · STAMPED ON SOLANA"
} as const;

describe('copy.ts against the DESIGN §4 transcript (not a snapshot)', () => {
  it('every beat card string', () => {
    const beats = [B1, B2, B3, B4, B5];
    DESIGN_S4.beats.forEach((d, i) => {
      const b = beats[i];
      expect([i + 1, b.eyebrow]).toEqual([i + 1, d.eyebrow]);
      expect([i + 1, [...b.title]]).toEqual([i + 1, [...d.title]]);
      expect([i + 1, b.body]).toEqual([i + 1, d.body]);
      expect([i + 1, [...b.raw]]).toEqual([i + 1, [...d.raw]]);
      expect([i + 1, b.cta.label]).toEqual([i + 1, d.cta]);
      expect([i + 1, b.marginalia.text]).toEqual([i + 1, d.marginalia]);
      // label/value are the raw line with its drawn leader removed
      b.lines.forEach((l, k) => expect(d.raw[k].replace(/ \.+ /, ' ')).toBe(`${l.label} ${l.value}`));
    });
  });

  it('composer, imprint, board, scorer, ticket, aerial and the hero strap', () => {
    const c = DESIGN_S4.composer;
    expect([COMPOSER.header, COMPOSER.field, COMPOSER.signer, [...COMPOSER.footer], COMPOSER.button]).toEqual([c.header, c.field, c.signer, [...c.footer], c.button]);
    expect(IMPRINT.text).toBe(DESIGN_S4.imprint);
    expect([...BOARD.rows]).toEqual([...DESIGN_S4.board]);
    expect([...SCORER.lines]).toEqual([...DESIGN_S4.scorer.lines]);
    expect('caption' in SCORER).toBe(false);
    const t = DESIGN_S4.ticket;
    expect([TICKET.header, TICKET.amounts, TICKET.ruler, ...TICKET.rows, TICKET.button]).toEqual([t.header, t.amounts, t.ruler, ...t.rows, t.button]);
    expect(TICKET.ticks.join(' · ')).toBe(t.ruler);
    const a = DESIGN_S4.aerial;
    expect([AERIAL.line1, AERIAL.line1Cut, AERIAL.line2, AERIAL.line3]).toEqual([a.line1, a.line1Cut, a.line2, a.line3]);
    expect(AERIAL.outcomes.map((o) => o.label).join(' · ')).toBe(a.line2);
    expect(HERO.strap).toBe(DESIGN_S4.strap);
  });

  it('each beat short body is the first sentence of its DESIGN body, verbatim (ERRATA 12-03 19:03)', () => {
    const beats = [B1, B2, B3, B4, B5];
    // Typed from the transcript by hand, not computed, so a broken splitter cannot agree with itself.
    const firsts = [
      'Pick any Phoenix perp: long or short, a target, a stop, a horizon and one line of thesis.',
      "Your call lands in a block, with a slot and a timestamp from Solana's own clock.",
      "Your entry is Phoenix's mark price at the first moment after your slot.",
      "Phoenix's one-minute candles settle every call.",
      "Copy any call on Phoenix perps: an isolated-margin market order with the caller's target and stop attached.",
    ];
    DESIGN_S4.beats.forEach((d, i) => {
      expect([i + 1, beats[i].short]).toEqual([i + 1, firsts[i]]);
      expect([i + 1, d.body.startsWith(`${firsts[i]} `)]).toEqual([i + 1, true]);
    });
  });
});

describe('ComposerCardProps timing (DESIGN §4.5)', () => {
  it('carries exactly typeP [0.05, 0.85], signP 0.88, tearP [0.94, 1.0]', () => {
    expect(COMPOSER_TIMING).toMatchInlineSnapshot(`
      {
        "signP": 0.88,
        "tearP": [
          0.94,
          1,
        ],
        "typeP": [
          0.05,
          0.85,
        ],
      }
    `);
    expect(COMPOSER_TIMING).toEqual({ typeP: [0.05, 0.85], signP: 0.88, tearP: [0.94, 1.0] });
  });

  it('orders write, then sign, then tear', () => {
    const { typeP, signP, tearP } = COMPOSER_TIMING;
    expect(typeP[1]).toBeLessThan(signP);
    expect(signP).toBeLessThan(tearP[0]);
    expect(tearP[1]).toBe(1);
    // T = 9.0 + 3.6 p on the hold: the press lands at T 12.17, after the pen's T 12.03.
    expect(Number((9.0 + 3.6 * signP).toFixed(2))).toBe(12.17);
    expect(9.0 + 3.6 * signP).toBeGreaterThan(12.03);
  });

  // The schedule the composer's timeline is BUILT from (ComposerCard's build calls
  // composerSchedule), so a change to the timeline's numbers fails here, not only a change to
  // the props object above.
  it('types every glyph of the filled field inside typeP, then signs, then tears', () => {
    // the field the page types: the example call's levels (src/stage/exampleCall.ts, REPIN)
    const v = exampleValues(0);
    const field = fill(COMPOSER.field, { tp: v.tp, sl: v.sl });
    const n = [...field].length;
    const sch = composerSchedule(COMPOSER_TIMING, n);
    expect(sch.glyphAt).toHaveLength(n);
    expect(sch.glyphAt[0]).toBeGreaterThan(COMPOSER_TIMING.typeP[0]);
    expect(sch.glyphAt[n - 1]).toBeCloseTo(COMPOSER_TIMING.typeP[1], 12);
    for (let i = 1; i < n; i += 1) expect(sch.glyphAt[i]).toBeGreaterThan(sch.glyphAt[i - 1]);
    // ≈ 24 px of scroll per glyph at 1440 × 900 (1.2 V hold = 1080 px; the example's field is 36
    // glyphs since REPIN, DESIGN §4.5 quoted 37). Over 20 px whatever the example's numbers.
    expect(((sch.glyphAt[1] - sch.glyphAt[0]) * 1.2 * 900)).toBeGreaterThan(20);
    expect(sch.sign).toBe(COMPOSER_TIMING.signP);
    expect(sch.glyphAt[n - 1]).toBeLessThan(sch.sign);
    expect(sch.sign + sch.slamS).toBeLessThan(sch.tear[0]);
    expect(sch.tear).toEqual(COMPOSER_TIMING.tearP);
  });
});

describe('the footer\'s ledger clause, both branches (H18-04)', () => {
  const clause = (s: string) => s.split(' · ')[2];
  it('unset: the ledger is named as not deployed here', async () => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_RECEIPTS_PROGRAM_ID', '');
    const { FOOTER } = await import('./copy');
    expect(clause(FOOTER.smallPrint[2])).toBe('Lean 4 ledger not deployed here');
  });
  it('set: the ledger is named as the program it is', async () => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_RECEIPTS_PROGRAM_ID', 'Rcpt1111111111111111111111111111111111111111');
    const { FOOTER } = await import('./copy');
    expect(clause(FOOTER.smallPrint[2])).toBe('ledger in Lean 4 via lean-svm');
    expect(FOOTER.smallPrint[2]).toBe(
      'Built on Phoenix perps · stamped on Solana · ledger in Lean 4 via lean-svm · Solana Foundation Perps & Prediction Markets Hackathon, Dec 2026.',
    );
  });
});
