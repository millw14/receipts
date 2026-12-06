import Link from "next/link";
import { Glyph } from "@/design/glyphs/Glyph";
import { Wordmark } from "./Logo";
import "./chrome.css";

/** The caller ledger is written only when its program id is set (lib/ledger, NewCallForm's LEDGER_ON). */
const LEDGER_ON = !!process.env.NEXT_PUBLIC_RECEIPTS_PROGRAM_ID;

/** Empty on the apex host, which yields same-origin `/#proof` (§8.1). */
const INTRO = process.env.NEXT_PUBLIC_INTRO_URL ?? "";

/**
 * chrome/Footer.tsx — the back of the receipt (DESIGN §8.1). Owner `app1`.
 *
 * A perforated top rule (1 px dashed `--r-rule` over a row of 10 px punch arcs
 * at a 24 px pitch), the small print of §4.14 in `--r-ink-3` on `--r-paper`
 * with the US-persons line, and the debossed wordmark — the one sanctioned
 * `--r-ink-4` glyph shape, decorative, `aria-hidden`, and duplicated as real
 * text in the small print above it (§8.0, §9.4).
 */
export function Footer() {
  return (
    <footer className="r-foot">
      <span className="r-foot-perf" aria-hidden="true" />
      <div className="shell">
        <div className="r-foot-grid">
          <div>
            <Wordmark size={20} />
            <p className="r-foot-blurb">
              Trade calls on the record. Stamped on Solana, priced by Phoenix, scored by candles nobody controls.
            </p>
          </div>
          <nav aria-label="Product">
            <p className="label r-foot-head">Product</p>
            <ul className="r-foot-list">
              <li>
                <Link className="r-foot-link" href="/new">
                  Post a call
                </Link>
              </li>
              <li>
                <Link className="r-foot-link" href="/app">
                  The tape
                </Link>
              </li>
              <li>
                <Link className="r-foot-link" href="/leaderboard">
                  Leaderboard
                </Link>
              </li>
              <li>
                <a className="r-foot-link" href={`${INTRO}/#proof`}>
                  Proof
                </a>
              </li>
            </ul>
          </nav>
          <nav aria-label="Built on">
            <p className="label r-foot-head">Built on</p>
            <ul className="r-foot-list">
              <li>
                <a className="r-foot-link" href="https://phoenix.trade" target="_blank" rel="noreferrer">
                  Phoenix perps
                  <span className="ico" aria-hidden="true">
                    <Glyph name="external" />
                  </span>
                </a>
              </li>
              <li>
                <a className="r-foot-link" href="https://solana.com" target="_blank" rel="noreferrer">
                  Solana
                  <span className="ico" aria-hidden="true">
                    <Glyph name="external" />
                  </span>
                </a>
              </li>
              <li>
                <a className="r-foot-link" href="https://lean-lang.org" target="_blank" rel="noreferrer">
                  Lean 4
                  <span className="ico" aria-hidden="true">
                    <Glyph name="external" />
                  </span>
                </a>
              </li>
            </ul>
          </nav>
          <div>
            <p className="label r-foot-head">Small print</p>
            <div className="r-foot-print">
              <p>RETURN POLICY: NONE. ALL CALLS ARE FINAL.</p>
              <p>People make the calls. The chain keeps them.</p>
              <p>
                Calls are opinions, not financial advice. Perpetual futures are risky and can lose more than you
                expect.
              </p>
              <p>
                Copies are your own trades on Phoenix, which is not offered to persons in the United States or
                other restricted regions.
              </p>
              <p>
                {/* The Lean 4 ledger is named only where this deploy writes to it (HON-12): without its
                    program id, calls are memo-only and the line says so. */}
                Built on Phoenix perps · stamped on Solana ·{" "}
                {LEDGER_ON ? "ledger in Lean 4 via lean-svm" : "Lean 4 ledger not deployed here"} · Solana
                Foundation Perps &amp; Prediction Markets Hackathon, Dec 2026.
              </p>
            </div>
          </div>
        </div>
      </div>
      <div className="r-foot-mark" aria-hidden="true">
        <span className="r-wordmark deboss">Receipts</span>
      </div>
    </footer>
  );
}
