import Link from "next/link";
import { LogoMark } from "./Logo";

export function Footer() {
  return (
    <footer className="mt-32 border-t border-hair">
      <div className="shell grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-3">
          <p className="label">
            <span className="label-idx">{"{∞}"}</span>&nbsp;&nbsp;Receipts
          </p>
          <p className="max-w-[30ch] text-[14px] leading-relaxed text-bone-3">
            Trade calls on the record. Stamped on Solana, priced by Phoenix, scored by candles nobody
            controls.
          </p>
        </div>
        <div className="space-y-2.5">
          <p className="label">Product</p>
          <ul className="space-y-1.5 text-[14px] text-bone-2">
            <li>
              <Link className="hover:text-bone" href="/new">
                Post a call
              </Link>
            </li>
            <li>
              <Link className="hover:text-bone" href="/">
                The tape
              </Link>
            </li>
            <li>
              <Link className="hover:text-bone" href="/leaderboard">
                Leaderboard
              </Link>
            </li>
          </ul>
        </div>
        <div className="space-y-2.5">
          <p className="label">Built on</p>
          <ul className="space-y-1.5 text-[14px] text-bone-2">
            <li>
              <a className="hover:text-bone" href="https://phoenix.trade" target="_blank" rel="noreferrer">
                Phoenix perps ↗
              </a>
            </li>
            <li>
              <a className="hover:text-bone" href="https://solana.com" target="_blank" rel="noreferrer">
                Solana ↗
              </a>
            </li>
            <li>
              <a className="hover:text-bone" href="https://lean-lang.org" target="_blank" rel="noreferrer">
                Lean 4 ↗
              </a>
            </li>
          </ul>
        </div>
        <div className="space-y-2.5">
          <p className="label">Fine print</p>
          <p className="text-[12.5px] leading-relaxed text-bone-4">
            Nothing here is financial advice. Perpetual futures are risky and can lose more than you
            expect. Phoenix is not available to persons in the United States or other restricted
            regions.
          </p>
        </div>
      </div>
      <div className="shell overflow-hidden">
        <div className="flex select-none items-end gap-[1.5vw] border-t border-hair pt-6" aria-hidden="true">
          <LogoMark size={120} className="mb-[1.8vw] hidden h-[9vw] w-auto sm:block" />
          <span className="block translate-y-[18%] text-[21vw] font-light leading-[0.8] tracking-[-0.06em] text-ink-4 sm:text-[17.5vw]">
            receipts
          </span>
        </div>
      </div>
    </footer>
  );
}
