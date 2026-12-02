"use client";

import { WalletReadyState, type WalletName } from "@solana/wallet-adapter-base";
import { useWallet } from "@solana/wallet-adapter-react";
import { AnimatePresence, motion } from "motion/react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { phantomBrowse, solflareBrowse } from "@/lib/client/links";

const Ctx = createContext<{ open: () => void; close: () => void; isOpen: boolean } | null>(null);

export function useWalletModal() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useWalletModal outside WalletModalProvider");
  return c;
}

const INSTALL = [
  { name: "Phantom", href: "https://phantom.com/download" },
  { name: "Solflare", href: "https://solflare.com/download" },
  { name: "Backpack", href: "https://backpack.app/download" },
];

function isMobile() {
  if (typeof navigator === "undefined") return false;
  return /android|iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function WalletModalProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const open = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  const value = useMemo(() => ({ open, close, isOpen }), [open, close, isOpen]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <WalletModal isOpen={isOpen} onClose={close} />
    </Ctx.Provider>
  );
}

function WalletModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { wallets, select, connected, connecting, wallet } = useWallet();
  const [mobile, setMobile] = useState(false);
  const [here, setHere] = useState("");

  useEffect(() => {
    const t = setTimeout(() => {
      setMobile(isMobile());
      setHere(window.location.href);
    }, 0);
    return () => clearTimeout(t);
  }, [isOpen]);

  useEffect(() => {
    if (connected && isOpen) onClose();
  }, [connected, isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  const detected = wallets.filter(
    (w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable,
  );
  const origin = here ? new URL(here).origin : "";

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 backdrop-blur-[2px] sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Connect a wallet"
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 16, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            className="xframe relative w-full max-w-[420px] border border-hair-2 bg-ink-2 sm:mx-4"
          >
            <span className="xm xm-tl" />
            <span className="xm xm-tr" />
            <span className="xm xm-bl" />
            <span className="xm xm-br" />
            <div className="flex items-center justify-between border-b border-hair px-5 py-4">
              <span className="label">
                <span className="label-idx">{"{ }"}</span>&nbsp;&nbsp;Connect a wallet
              </span>
              <button onClick={onClose} className="label hover:text-bone" aria-label="Close">
                Esc ✕
              </button>
            </div>

            <div className="p-5">
              <h2 className="text-[22px] font-light leading-tight tracking-[-0.02em] text-bone">
                Sign in with the wallet
                <br />
                you trade from.
              </h2>

              {detected.length > 0 ? (
                <ul className="mt-5 divide-y divide-hair border-y border-hair">
                  {detected.map((w) => {
                    const busy = connecting && wallet?.adapter.name === w.adapter.name;
                    return (
                      <li key={w.adapter.name}>
                        <button
                          onClick={() => select(w.adapter.name as WalletName)}
                          disabled={connecting}
                          className="group flex w-full items-center gap-3 px-1 py-3.5 text-left transition-colors hover:bg-ink-3"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={w.adapter.icon} alt="" width={28} height={28} className="h-7 w-7" />
                          <span className="flex-1 text-[15px] text-bone">{w.adapter.name}</span>
                          <span className="label group-hover:text-bone-2">
                            {busy ? "Connecting…" : "Detected →"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : mobile && origin ? (
                <div className="mt-5 grid gap-2">
                  <p className="text-[13.5px] leading-relaxed text-bone-3">
                    On a phone, open Receipts inside your wallet&apos;s browser:
                  </p>
                  <a className="btn btn-hi w-full" href={phantomBrowse(here, origin)}>
                    Open in Phantom →
                  </a>
                  <a className="btn w-full" href={solflareBrowse(here, origin)}>
                    Open in Solflare →
                  </a>
                </div>
              ) : (
                <div className="mt-5">
                  <p className="text-[13.5px] leading-relaxed text-bone-3">
                    No Solana wallet found in this browser. Install one, then refresh:
                  </p>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {INSTALL.map((w) => (
                      <a key={w.name} className="btn btn-sm" href={w.href} target="_blank" rel="noreferrer">
                        {w.name} ↗
                      </a>
                    ))}
                  </div>
                </div>
              )}

              <p className="mt-5 text-[12px] leading-relaxed text-bone-4">
                Receipts never holds your funds. Every call and every copy-trade is a transaction you
                approve in your own wallet.
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
