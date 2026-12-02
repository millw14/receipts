import type { Metadata } from "next";
import Link from "next/link";

/**
 * The intro's Wave 0 stub (BUILD-PLAN §5 Wave 0 item 3; DESIGN §4.3, §4.5–§4.9,
 * §9.4).
 *
 * It is server-rendered plain HTML and nothing else: no client component of our
 * own, no canvas, no WebGL. `road` replaces this file in Wave 2 with the real
 * composition, and the SSR copy below is the layer that survives that
 * replacement — DESIGN §9.4 requires every beat's copy to exist in the document
 * in reading order, wrapped in `<section aria-labelledby="beat-{n}-title">`, so
 * the intro has real landmarks instead of one unlabelled canvas. Building it
 * first means the accessible document is the foundation rather than an
 * afterthought bolted onto a finished canvas.
 *
 * The one interactive element is `#open-app`, the skip link's target: in the
 * finished intro it is the nav card's primary button (§4.16). It is a
 * `next/link`, not a bare `<a>`, because `@next/next/no-html-link-for-pages`
 * rejects a raw internal href; the rendered markup is still a plain anchor in
 * the server-rendered HTML.
 *
 * The copy here is DESIGN §4 verbatim. `domB` owns `src/intro/copy.ts`, which
 * becomes the one source of these strings in Wave 1b; when it lands, this file
 * is already gone.
 */
export const metadata: Metadata = {
  title: { absolute: "Receipts — trade calls on the record" },
  description:
    "Trade calls stamped on Solana at Phoenix's mark price. Scored by candles. Copied in one tap.",
  alternates: { canonical: "/" },
};

interface Beat {
  n: number;
  eyebrow: string;
  title: string;
  body: string;
  receipt: [string, string];
  cta: { label: string; href: string };
}

/** DESIGN §4.5–§4.9, in reading order. */
const BEATS: Beat[] = [
  {
    n: 1,
    eyebrow: "① say it once",
    title: "Call it.",
    body: "Pick any Phoenix perp: long or short, a target, a stop, a horizon and one line of thesis. Then sign one Solana transaction. That’s the whole ritual.",
    receipt: ["MEMO ........ RCPT1 · SOL · LONG", "COST ........ ONE SIGNATURE"],
    cta: { label: "Write a call", href: "/new" },
  },
  {
    n: 2,
    eyebrow: "② no take-backs",
    title: "Stamped on Solana.",
    body: "Your call lands in a block, with a slot and a timestamp from Solana’s own clock. Nobody can backdate it, edit it or quietly delete it. Not us, not you.",
    receipt: ["SLOT ........ ———,———,———", "CLOCK ....... SOLANA SYSVAR"],
    cta: { label: "Open the app", href: "/app" },
  },
  {
    n: 3,
    eyebrow: "③ no cherry-picked fills",
    title: "Priced at the mark.",
    body: "Your entry is Phoenix’s mark price at the first moment after your slot. Not your fill, and not the wick you wish you’d caught. Confirm late and you get that minute’s close.",
    receipt: ["ENTRY ....... ———.——", "SOURCE ...... PHOENIX MARK"],
    cta: { label: "Open the app", href: "/app" },
  },
  {
    n: 4,
    eyebrow: "④ the market grades it",
    title: "Scored by candles.",
    body: "Phoenix’s one-minute candles settle every call. The first touch of target or stop decides it, and a candle that hits both counts as the stop. Returns are unlevered, so anyone can rerun the score.",
    receipt: ["BAR ......... ——:—— · HIGH ———.——", "RESULT ...... TARGET HIT +8.00%"],
    cta: { label: "See the leaderboard", href: "/leaderboard" },
  },
  {
    n: 5,
    eyebrow: "⑤ copy that",
    title: "Copy in one tap.",
    body: "Copy any call on Phoenix perps: an isolated-margin market order with the caller’s target and stop attached. Callers registered as Phoenix Flight builders earn a builder fee, 5 bps by default, on every copy.",
    receipt: ["ORDER ....... ISOLATED · TP/SL ATTACHED", "BUILDER FEE . 5 BPS → CALLER"],
    cta: { label: "Open the app", href: "/app" },
  },
];

export default function IntroPage() {
  return (
    <div style={{ background: "var(--r-paper)", color: "var(--r-ink)" }}>
      <a href="#open-app" className="sr-only focus:not-sr-only">
        Skip intro → Open the app
      </a>

      <section aria-labelledby="hero-title">
        <h1 id="hero-title">Receipts,</h1>
        <p>
          <em>or it didn’t happen.</em>
        </p>
        <p>
          Trade calls stamped on Solana at Phoenix’s mark price. Scored by candles. Copied in one
          tap.
        </p>
        <p>PRICES FROM PHOENIX · SIGNED IN YOUR WALLET · SCORED FROM CHAIN</p>
        <p>FOLLOW ONE CALL ↓</p>
        <p>
          <Link id="open-app" href="/app">
            Open the app
          </Link>
        </p>
      </section>

      {BEATS.map((b) => (
        <section key={b.n} aria-labelledby={`beat-${b.n}-title`}>
          <p>{b.eyebrow}</p>
          <h2 id={`beat-${b.n}-title`}>{b.title}</h2>
          <p>{b.body}</p>
          <ul>
            {b.receipt.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p>
            <Link href={b.cta.href}>{b.cta.label}</Link>
          </p>
        </section>
      ))}
    </div>
  );
}
