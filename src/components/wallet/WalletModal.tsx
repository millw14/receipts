"use client";

/**
 * wallet/WalletModal.tsx (DESIGN §8.2, §8.5). Owner `app1`.
 *
 * The wallet picker is `design/Sheet.tsx` (owner `dsys`) — the one modal — not a
 * modal of its own: it feeds up from the slot, traps focus, closes on Esc and
 * tears off on the way out. Inside it: "Connect a wallet", rows with 32 px icon
 * squares, and the footnote. `useWalletModal()` keeps its `{ open, close,
 * isOpen }` API, so every caller is unchanged.
 */

import { WalletReadyState, type WalletName } from "@solana/wallet-adapter-base";
import { useWallet } from "@solana/wallet-adapter-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Glyph } from "@/design/glyphs/Glyph";
import { Sheet } from "@/design/Sheet";
import { isMobileUa, phantomBrowse, solflareBrowse, solflareFirst } from "@/lib/client/links";
import "./wallet.css";

/**
 * `open(back)`: `back` is where focus lands when the sheet closes if the control that opened it has
 * left the page meanwhile (the phone menu's CONNECT, A18-04). Omitted, focus returns to the opener.
 */
const Ctx = createContext<{ open: (back?: HTMLElement | null) => void; close: () => void; isOpen: boolean } | null>(null);

export function useWalletModal() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useWalletModal outside WalletModalProvider");
  return c;
}

/**
 * The three wallets we point people at, with the 2-letter mark for their square. Solflare is
 * listed first wherever the app lists wallets (ERRATA 2026-12-06 16:50, "Solflare first").
 */
const INSTALL = [
  { name: "Solflare", code: "SF", href: "https://solflare.com/download" },
  { name: "Phantom", code: "PH", href: "https://phantom.com/download" },
  { name: "Backpack", code: "BP", href: "https://backpack.app/download" },
];

function isMobile() {
  if (typeof navigator === "undefined") return false;
  return isMobileUa(navigator.userAgent, navigator.maxTouchPoints ?? 0);
}

export function WalletModalProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const back = useRef<HTMLElement | null>(null);
  const open = useCallback((to?: HTMLElement | null) => {
    // only an element: an `onClick={open}` would hand it the click event
    back.current = to instanceof HTMLElement ? to : null;
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);
  const value = useMemo(() => ({ open, close, isOpen }), [open, close, isOpen]);
  const backTo = useCallback(() => back.current, []);
  return (
    <Ctx.Provider value={value}>
      {children}
      <Sheet
        open={isOpen}
        onClose={close}
        title="Connect a wallet"
        hideTitle
        size="sm"
        lockScroll
        returnFocus={backTo}
        className="r-wallet-sheet"
      >
        <WalletPicker onDone={close} />
      </Sheet>
    </Ctx.Provider>
  );
}

function Square({ children }: { children: ReactNode }) {
  return (
    <span className="r-wallet-sq" aria-hidden="true">
      {children}
    </span>
  );
}

/** Rendered only while the sheet is open (Sheet returns null when closed). */
function WalletPicker({ onDone }: { onDone: () => void }) {
  const { wallets, select, connected, connecting, wallet } = useWallet();
  const [env, setEnv] = useState<{ mobile: boolean; here: string } | null>(null);

  useEffect(() => {
    // Read the environment after mount: the URL and the user agent are client facts.
    const t = setTimeout(() => setEnv({ mobile: isMobile(), here: window.location.href }), 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (connected) onDone();
  }, [connected, onDone]);

  const detected = solflareFirst(
    wallets.filter((w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable),
  );
  const detectedNames = new Set(detected.map((w) => w.adapter.name as string));
  const origin = env?.here ? new URL(env.here).origin : "";

  return (
    <div className="r-wallet">
      <h2 className="r-wallet-title">Connect a wallet</h2>
      <p className="r-wallet-sub">Sign in with the wallet you trade from.</p>

      {detected.length > 0 ? (
        <ul className="r-wallet-rows">
          {detected.map((w) => {
            const busy = connecting && wallet?.adapter.name === w.adapter.name;
            return (
              <li key={w.adapter.name}>
                <button
                  type="button"
                  className="r-wallet-row"
                  onClick={() => select(w.adapter.name as WalletName)}
                  disabled={connecting}
                  data-busy={busy ? "1" : undefined}
                >
                  <Square>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={w.adapter.icon} alt="" width={20} height={20} />
                  </Square>
                  <span className="r-wallet-name">{w.adapter.name}</span>
                  <span className="r-wallet-state">
                    {busy ? (
                      <>
                        <span className="live-dot" aria-hidden="true" />
                        Connecting
                      </>
                    ) : (
                      "Detected"
                    )}
                  </span>
                </button>
              </li>
            );
          })}
          {INSTALL.filter((w) => !detectedNames.has(w.name)).map((w) => (
            <li key={w.name}>
              <a className="r-wallet-row" href={w.href} target="_blank" rel="noreferrer">
                <Square>{w.code}</Square>
                <span className="r-wallet-name">{w.name}</span>
                <span className="r-wallet-state">
                  Install
                  <span className="ico" aria-hidden="true">
                    <Glyph name="external" />
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : env?.mobile && origin ? (
        <>
          <p className="r-wallet-note">On a phone, open Receipts inside your wallet’s browser:</p>
          <ul className="r-wallet-rows">
            <li>
              <a className="r-wallet-row" href={solflareBrowse(env.here, origin)}>
                <Square>SF</Square>
                <span className="r-wallet-name">Open in Solflare</span>
                <span className="r-wallet-state">
                  Open
                  <span className="ico" aria-hidden="true">
                    <Glyph name="chevron-r" />
                  </span>
                </span>
              </a>
            </li>
            <li>
              <a className="r-wallet-row" href={phantomBrowse(env.here, origin)}>
                <Square>PH</Square>
                <span className="r-wallet-name">Open in Phantom</span>
                <span className="r-wallet-state">
                  Open
                  <span className="ico" aria-hidden="true">
                    <Glyph name="chevron-r" />
                  </span>
                </span>
              </a>
            </li>
          </ul>
        </>
      ) : (
        <>
          <p className="r-wallet-note">No Solana wallet found in this browser. Install one, then refresh:</p>
          <ul className="r-wallet-rows">
            {INSTALL.map((w) => (
              <li key={w.name}>
                <a className="r-wallet-row" href={w.href} target="_blank" rel="noreferrer">
                  <Square>{w.code}</Square>
                  <span className="r-wallet-name">{w.name}</span>
                  <span className="r-wallet-state">
                    Install
                    <span className="ico" aria-hidden="true">
                      <Glyph name="external" />
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="r-wallet-foot">
        Receipts never holds funds. Every call and every copy-trade is a transaction you approve in your own
        wallet.
      </p>
    </div>
  );
}
