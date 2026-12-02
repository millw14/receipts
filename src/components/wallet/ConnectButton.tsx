"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Glyph } from "@/components/ui/Glyph";
import { shortAddr } from "@/lib/client/format";
import { callerPath } from "@/lib/client/links";
import { useWalletModal } from "./WalletModal";

export function ConnectButton({ className = "" }: { className?: string }) {
  const { publicKey, connecting, disconnect, connected } = useWallet();
  const { open } = useWalletModal();
  const [menu, setMenu] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setMenu(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [menu]);

  if (!connected || !publicKey) {
    return (
      <button onClick={open} className={`btn btn-sm ${className}`} disabled={connecting}>
        {connecting ? "Connecting…" : "Connect"}
      </button>
    );
  }

  const addr = publicKey.toBase58();
  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        onClick={() => setMenu((m) => !m)}
        className="btn btn-sm gap-2.5 pl-1.5"
        aria-haspopup="menu"
        aria-expanded={menu}
      >
        <Glyph seed={addr} size={22} />
        <span className="tnum">{shortAddr(addr)}</span>
      </button>
      {menu && (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+6px)] z-50 w-56 border border-hair-2 bg-ink-2 py-1 shadow-2xl shadow-black/60"
        >
          <Link
            href={callerPath(addr)}
            onClick={() => setMenu(false)}
            className="label block px-3.5 py-3 text-bone-2 hover:bg-ink-3 hover:text-bone"
            role="menuitem"
          >
            My scorecard →
          </Link>
          <button
            role="menuitem"
            className="label block w-full px-3.5 py-3 text-left text-bone-2 hover:bg-ink-3 hover:text-bone"
            onClick={async () => {
              await navigator.clipboard.writeText(addr);
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            }}
          >
            {copied ? "Copied ✓" : "Copy address"}
          </button>
          <button
            role="menuitem"
            className="label block w-full border-t border-hair px-3.5 py-3 text-left text-bone-3 hover:bg-ink-3 hover:text-short"
            onClick={() => {
              setMenu(false);
              disconnect().catch(() => {});
            }}
          >
            Disconnect
          </button>
        </div>
      )}
    </div>
  );
}
