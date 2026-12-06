"use client";

/**
 * ui/Toast.tsx — the receipt toast (DESIGN §7.11). Owner `app1`.
 *
 * A 320 px receipt fed UP out of a fixed bottom-right `--r-violet-deep` slot
 * bar on `feed(6)` in 0.45 s. Body in Martian 12, held to 62 % of the width so
 * the stamp has its own corner. One ink, violet (ERRATA 2026-12-04 03:54,
 * 05:33 — green and red are outcome and direction only, and a toast is a
 * state): ok → `DONE` (or `COPIED`), info → `NOTE`, err → `VOID` at overprint
 * strength, the mapping in `ui/toastStamp.ts`. Auto-dismiss at 4.5 s with a
 * tear-off; the clock holds while the pointer or focus is on the toast, so a
 * link can always be reached. `aria-live="polite"`.
 *
 * The `useToast()` API is unchanged: `push({ tone, title, body?, href?, hrefLabel? })`.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Glyph } from "@/design/glyphs/Glyph";
import { StampMark } from "@/design/StampMark";
import { toastStamp, type ToastTone } from "./toastStamp";
import "./ui.css";

type Tone = ToastTone;
interface Toast {
  id: number;
  tone: Tone;
  title: string;
  body?: string;
  href?: string;
  hrefLabel?: string;
}

const Ctx = createContext<{ push: (t: Omit<Toast, "id">) => void } | null>(null);

export function useToast() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useToast outside ToastProvider");
  return c.push;
}

/** §7.11 */
export const TOAST_MS = 4_500;

/** How much of a one-token body's end always stays visible: an id's tail. */
const TOKEN_TAIL = 6;

/**
 * The body. Prose wraps as prose; a body that is one token (a link, an address,
 * a signature: no whitespace) is split into a head that may ellipsize and a
 * tail that may not, so it stays on one line and loses its middle rather than
 * breaking across lines mid-token. The DOM keeps every character.
 */
function ToastBody({ text }: { text: string }) {
  if (/\s/.test(text) || text.length <= TOKEN_TAIL * 2) return <p className="r-toast-body">{text}</p>;
  return (
    <p className="r-toast-body" data-token="">
      <span className="r-toast-tok-h">{text.slice(0, -TOKEN_TAIL)}</span>
      <span className="r-toast-tok-t">{text.slice(-TOKEN_TAIL)}</span>
    </p>
  );
}
const MAX = 3;

let seq = 0;

const HEAD: Record<Tone, string> = { ok: "Receipt", err: "Receipt · error", info: "Receipt · note" };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Array<Toast & { out?: boolean }>>([]);

  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = ++seq;
    setItems((xs) => [...xs.filter((x) => !x.out).slice(-(MAX - 1)), { ...t, id }]);
  }, []);
  /** Begin the tear-off; the node leaves when its animation ends. */
  const tear = useCallback((id: number) => {
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, out: true } : x)));
  }, []);
  const drop = useCallback((id: number) => {
    setItems((xs) => xs.filter((x) => x.id !== id));
  }, []);

  const value = useMemo(() => ({ push }), [push]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="r-toasts" aria-live="polite" aria-relevant="additions">
        <div className="r-toast-stack">
          {items.map((t) => (
            <ToastSlip key={t.id} t={t} out={!!t.out} onTear={tear} onGone={drop} />
          ))}
        </div>
        <div className="r-toast-slot" data-empty={items.length === 0 ? "1" : undefined} aria-hidden="true" />
      </div>
    </Ctx.Provider>
  );
}

function ToastSlip({
  t,
  out,
  onTear,
  onGone,
}: {
  t: Toast;
  out: boolean;
  onTear: (id: number) => void;
  onGone: (id: number) => void;
}) {
  const [held, setHeld] = useState(false);
  // Printed once, at the moment the slip is fed.
  const [at] = useState(() => new Date().toISOString().slice(11, 19));

  // The clock: 4.5 s from mount, paused while hovered or focused.
  useEffect(() => {
    if (out || held) return;
    const timer = window.setTimeout(() => onTear(t.id), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [out, held, onTear, t.id]);

  const stamp = toastStamp(t);
  return (
    <div className="r-toast-clip" data-phase={out ? "out" : "in"}>
      <div
        className="r-toast"
        data-tone={t.tone}
        data-phase={out ? "out" : "in"}
        role="status"
        // A mouse holds the toast; a touch does not. iOS fires a tap's compatibility mouseover and
        // no mouseleave until the next tap elsewhere, so a tap on "View" held it forever (app10).
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") setHeld(true);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setHeld(false);
        }}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
        onAnimationEnd={(e) => {
          if (out && e.target === e.currentTarget) onGone(t.id);
        }}
      >
        <div className="r-toast-hd" aria-hidden="true">
          <span>{HEAD[t.tone]}</span>
          <span className="tnum">{at} UTC</span>
        </div>
        <p className="r-toast-title">{t.title}</p>
        {t.body ? <ToastBody text={t.body} /> : null}
        {t.href ? (
          <a href={t.href} target="_blank" rel="noreferrer" className="r-toast-link">
            {t.hrefLabel ?? "View"}
            <Glyph name="external" size={12} />
          </a>
        ) : null}
        <span className="r-toast-stamp" data-overprint={stamp.overprint ? "1" : undefined}>
          <StampMark label={stamp.label} tone={stamp.tone} size="sm" seed={String(t.id)} />
        </span>
        <button type="button" className="r-toast-x" aria-label="Dismiss" onClick={() => onTear(t.id)}>
          <Glyph name="close" size={14} />
        </button>
      </div>
    </div>
  );
}
