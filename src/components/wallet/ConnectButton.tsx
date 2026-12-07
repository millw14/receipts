"use client";

/**
 * wallet/ConnectButton.tsx (DESIGN §8.2). Owner `app1`.
 *
 * Disconnected: a secondary `PaperButton`. Connected: the same object carrying
 * the wallet's `ui/Glyph` seal at 24 px and the short address, which opens a
 * small paper menu — My scorecard, Copy address, Disconnect.
 */

import { useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { Glyph as Seal } from "@/components/ui/Glyph";
import { Glyph } from "@/design/glyphs/Glyph";
import { PaperButton } from "@/design/PaperButton";
import { shortAddr } from "@/lib/client/format";
import { callerPath } from "@/lib/client/links";
import { useWalletModal } from "./WalletModal";
import "./wallet.css";

export function ConnectButton({
  className = "",
  block = false,
  onBeforeOpen,
  returnFocus,
}: {
  className?: string;
  /** Fill the container (the mobile tape menu's stacked CTAs). */
  block?: boolean;
  /** Called before the wallet sheet opens, so a host panel can step aside. */
  onBeforeOpen?: () => void;
  /**
   * Where focus goes when the wallet sheet closes, for a host that unmounts this button as the
   * sheet opens (the phone menu, A18-04): its Menu button, never <body>.
   */
  returnFocus?: RefObject<HTMLElement | null>;
}) {
  const { publicKey, connecting, disconnect, connected } = useWallet();
  const { open } = useWalletModal();
  const [menu, setMenu] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  const closeMenu = useCallback((focusTrigger: boolean) => {
    setMenu(false);
    if (focusTrigger) trigger.current?.focus();
  }, []);

  useEffect(() => {
    if (!menu) return;
    // pointerdown, not mousedown: iOS sends a tap's mouse events only to clickable nodes, so a tap
    // outside the open address menu never closed it (WK-12)
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setMenu(false);
    };
    window.addEventListener("pointerdown", onDown);
    // The first item takes focus, as a menu button's menu should.
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => window.removeEventListener("pointerdown", onDown);
  }, [menu]);

  const wrap = `r-conn ${block ? "r-conn-block" : ""} ${className}`.trim();

  if (!connected || !publicKey) {
    return (
      <div className={wrap}>
        <PaperButton
          label={connecting ? "Connecting…" : "Connect"}
          icon="wallet"
          variant="secondary"
          scale="app"
          disabled={connecting}
          onClick={() => {
            onBeforeOpen?.();
            open(returnFocus?.current);
          }}
        />
      </div>
    );
  }

  const addr = publicKey.toBase58();
  const short = shortAddr(addr);

  const onMenuKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") {
      e.preventDefault();
      closeMenu(true);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = items.length;
      items[(i + (e.key === "ArrowDown" ? 1 : n - 1) + n) % n]?.focus();
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      items[e.key === "Home" ? 0 : items.length - 1]?.focus();
    } else if (e.key === "Tab") {
      setMenu(false);
    }
  };

  return (
    <div ref={ref} className={wrap} onKeyDown={menu ? onMenuKey : undefined}>
      {/* PaperButton's CSS alias, so the connected state is the same object as
          the disconnected one, with the seal in the icon square. */}
      <button
        ref={trigger}
        type="button"
        className="btn r-conn-trigger"
        data-variant="secondary"
        data-scale="app"
        aria-haspopup="menu"
        aria-expanded={menu}
        aria-label={`Wallet ${short}`}
        onClick={() => setMenu((m) => !m)}
      >
        <span className="btn-ico" aria-hidden="true">
          <Seal seed={addr} size={24} />
        </span>
        <span className="btn-label">
          <span className="btn-roll">
            <span>{short}</span>
            <span aria-hidden="true">{short}</span>
          </span>
        </span>
        <span className="r-conn-caret" aria-hidden="true">
          <Glyph name="chevron-d" size={14} />
        </span>
      </button>

      {menu ? (
        <div role="menu" aria-label="Wallet" className="r-conn-menu">
          <div className="r-conn-head">
            <Seal seed={addr} size={32} />
            <div className="min-w-0">
              <p className="label">Connected</p>
              <p className="r-conn-addr">{shortAddr(addr, 6)}</p>
            </div>
          </div>
          <Link href={callerPath(addr)} role="menuitem" className="r-conn-item" onClick={() => setMenu(false)}>
            <span>My scorecard</span>
            <span className="ico" aria-hidden="true">
              <Glyph name="chevron-r" />
            </span>
          </Link>
          <button
            type="button"
            role="menuitem"
            className="r-conn-item"
            data-done={copied ? "1" : undefined}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(addr);
                setCopied(true);
                setTimeout(() => setCopied(false), 1400);
              } catch {
                /* the clipboard can be denied; the address is on screen */
              }
            }}
          >
            <span aria-live="polite">{copied ? "Copied" : "Copy address"}</span>
            <span className="ico" aria-hidden="true">
              <Glyph name={copied ? "check" : "copy"} />
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="r-conn-item"
            data-tone="exit"
            onClick={() => {
              closeMenu(true);
              disconnect().catch(() => {});
            }}
          >
            <span>Disconnect</span>
            <span className="ico" aria-hidden="true">
              <Glyph name="x" />
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
