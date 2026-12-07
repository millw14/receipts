"use client";

/**
 * chrome/Nav.tsx — the receipt-header strip (DESIGN §8.1). Owner `app1`.
 *
 * Every dimension the intro's hand-off skeleton must land on comes from `NAV`
 * in `src/design/tokens.ts`, which `intro/Handoff.tsx` imports too: the strip
 * hands those numbers to CSS as custom properties and authors none of them.
 *
 * Desktop (>= 1240): 64 px of `--r-paper-hi` with a serrated bottom edge, the
 * logo and wordmark, four links, the SLOT / SOL HUD through `DotoNum`, then
 * Connect and Post a call. It compresses to 48 px past 32 px of scroll and
 * restores under 16 px. Mobile (< 1240): a 48 px strip with the logo, the mark
 * alone and a Menu button that feeds the tape menu down out of a slot.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { RING_VIEWBOX } from "@/components/ui/ringMask";
import { useNavClick } from "@/components/ui/useNavClick";
import { ConnectButton } from "@/components/wallet/ConnectButton";
import { DotoNum } from "@/design/DotoNum";
import { Glyph } from "@/design/glyphs/Glyph";
import { GLYPH_PATHS } from "@/design/glyphs/paths";
import { PaperButton } from "@/design/PaperButton";
import { NAV } from "@/design/tokens";
import { useApi, useNow } from "@/lib/client/useApi";
import { DemoTab } from "./DemoPill";
import { HUD_POLL_MS, hudView, type HudData } from "./hudState";
import { Wordmark } from "./Logo";
import "./chrome.css";

/** Empty on the apex host, which yields same-origin `/#how` (§8.1). */
const INTRO = process.env.NEXT_PUBLIC_INTRO_URL ?? "";

const LINKS = [
  { href: "/app", label: "Tape" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/new", label: "New call" },
  { href: `${INTRO}/#how`, label: "How it works", intro: true },
];

/** The strip's geometry, from the one shared constant (§4.15). */
const NAV_VARS = {
  "--nav-h": `${NAV.h}px`,
  "--nav-h-compact": `${NAV.hCompact}px`,
  "--nav-pad-x": `${NAV.padX}px`,
  "--nav-pad-x-mobile": `${NAV.padXMobile}px`,
  "--nav-brand": `${NAV.brandSize}px`,
  "--nav-logo-w": `${NAV.logoW}px`,
  "--nav-hud-gap": `${NAV.hudGap}px`,
  "--nav-hud-slot-w": `${NAV.hudSlotW}px`,
  "--nav-hud-mark-w": `${NAV.hudMarkW}px`,
  "--nav-cta-w": `${NAV.ctaW}px`,
  "--nav-cta-h": `${NAV.ctaH}px`,
  "--nav-tooth-p": `${NAV.serration.period}px`,
  "--nav-tooth-d": `${NAV.serration.depth}px`,
  "--nav-max-w": `${NAV.maxW}px`,
} as CSSProperties;

/** §8.1: compress past 32 px, restore under 16 px — 16 px of hysteresis. */
const COMPACT_AT = 32;
const RESTORE_AT = 16;

function isActive(href: string, path: string | null): boolean {
  if (path == null) return false;
  if (href === "/app") return path === "/app";
  return !href.includes("#") && path.startsWith(href);
}

/* ───────────────────────────── HUD ───────────────────────────── */

interface IntroWire {
  slot: number;
  solMark: number;
  source: "live" | "cache" | "fallback";
}


/**
 * The last mark a `live` answer carried. Module-scoped (one per tab, shared by
 * the strip and the menu) and written only here, in the fetcher, never during
 * render.
 */
let lastLiveMark: number | null = null;

const realPrice = (n: number) => Number.isFinite(n) && n > 0;

/**
 * Only a `live` answer can put a number in the SOL column. The route answers
 * `cache` when ONE of its two primaries failed, and does not say which: when it
 * was the mark that failed, `solMark` is §5.8's documented fallback constant
 * (142.31 against a market at ~68, measured), not a price. So under `cache` the
 * strip holds the last live mark and tags it STALE; under `fallback`, or before
 * any live answer has arrived, it prints §7.13's absent dashes. A made-up price
 * in a receipts product's own header is the one thing the HUD must never show.
 *
 * The slot keeps the route's word: a non-zero slot is always a real chain slot
 * (the RPC's, or the one the Phoenix mark was observed at), and `0` is the
 * route's "unknown", which prints dashes.
 */
async function fetchHud(): Promise<HudData> {
  // `hud=1`: the slot and the mark only; the route skips the board and the ridge (app8).
  const r = await fetch("/api/intro?hud=1", { cache: "no-store" });
  if (!r.ok) throw new Error(`intro ${r.status}`);
  const j = (await r.json()) as IntroWire;
  const slot = j.slot > 0 ? j.slot : null;
  if (j.source === "live" && realPrice(j.solMark)) {
    lastLiveMark = j.solMark;
    return { slot, mark: j.solMark, state: "live" };
  }
  if (j.source === "cache" && lastLiveMark != null) return { slot, mark: lastLiveMark, state: "stale" };
  return { slot, mark: null, state: slot == null ? "absent" : "stale" };
}

/**
 * The HUD's three states. `live`: ink, with the violet LED. `stale`: the held
 * live mark in `--r-ink-3`, no LED, and a STALE tag set against the value — a
 * stale mark is never shown as live (§5.8 rule 2). `absent` (no answer yet, or
 * nothing real to print): `DotoNum`'s dash row.
 */
function useHud(): HudData & { reading: boolean } {
  const r = useApi<HudData>("hud:intro", fetchHud, { refreshMs: HUD_POLL_MS, maxAgeMs: 4_000 });
  // The clock that lets an answer age into STALE between polls (`hudView`).
  const now = useNow(1_000);
  // A read that never answers is not "reading" forever (r21 polish): after HUD_READ_GIVE_UP_MS with
  // no answer either way, the dashes say "unavailable". Set from a timer, never during render.
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    if (!r.loading) return;
    const t = setTimeout(() => setGaveUp(true), HUD_READ_GIVE_UP_MS);
    return () => clearTimeout(t);
  }, [r.loading]);
  // the first read has not answered either way (the server's paint, the first poll): the dashes are
  // "reading", and "unavailable" is kept for a read that failed, a value the answer did not carry,
  // or a read still unanswered after HUD_READ_GIVE_UP_MS
  return { ...hudView(r, now), reading: r.loading && !gaveUp };
}

/** How long the HUD's first read may stay unanswered before its dashes say "unavailable" (r21). */
export const HUD_READ_GIVE_UP_MS = 10_000;

/** The HUD's words for its dashes (r21): "reading" until the first answer, "unavailable" after a failed read or HUD_READ_GIVE_UP_MS with none. */
export const hudAbsentLabel = (what: "Solana slot" | "SOL mark", reading: boolean) =>
  `${what} ${reading ? "reading" : "unavailable"}`;

function HudSlot({ slot, state, reading }: { slot: number | null; state: string; reading: boolean }) {
  return (
    <DotoNum
      value={slot}
      size={20}
      group
      frac={0}
      absentWhole={9}
      tone={state === "live" ? "ink" : "ink-3"}
      label={slot == null ? hudAbsentLabel("Solana slot", reading) : `Solana slot ${slot.toLocaleString("en-US")}`}
    />
  );
}

function HudMark({ mark, state, reading }: { mark: number | null; state: string; reading: boolean }) {
  return (
    <DotoNum
      value={mark}
      size={20}
      frac={2}
      tone={state === "live" ? "ink" : "ink-3"}
      label={
        mark == null
          ? hudAbsentLabel("SOL mark", reading)
          : `SOL mark ${mark.toFixed(2)} US dollars${state === "live" ? "" : ", stale"}`
      }
    />
  );
}

function Hud() {
  const { slot, mark, state, reading } = useHud();
  return (
    <div className="r-nav-hud" data-hud-state={state}>
      <div className="r-hud-col" data-col="slot">
        <span className="r-hud-label" aria-hidden="true">
          Slot
        </span>
        <span className="r-hud-val">
          <HudSlot slot={slot} state={state} reading={reading} />
        </span>
      </div>
      <div className="r-hud-col" data-col="mark">
        <span className="r-hud-label" aria-hidden="true">
          {state === "live" ? (
            <span className="live-dot" />
          ) : state === "stale" && mark != null ? (
            // the unlit LED: shown only where the strip has no room for the STALE tag (chrome.css)
            <span className="r-hud-off" />
          ) : null}
          SOL
        </span>
        <span className="r-hud-val">
          <HudMark mark={mark} state={state} reading={reading} />
          {state === "stale" && mark != null ? (
            <span className="r-hud-state" aria-hidden="true">
              Stale
            </span>
          ) : null}
        </span>
      </div>
    </div>
  );
}

/* ───────────────────────────── links ───────────────────────────── */

/** The §6 hand ring — dsys's one `ring` path — stretched round the current link and drawn on. */
function Ring() {
  return (
    <svg className="r-nav-ring" viewBox={RING_VIEWBOX} preserveAspectRatio="none" aria-hidden="true">
      <path
        d={GLYPH_PATHS.ring}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function NavLinks({ path }: { path: string | null }) {
  return (
    <>
      {LINKS.map((l) => {
        const active = isActive(l.href, path);
        return (
          <Link
            key={l.href}
            href={l.href}
            prefetch={l.intro ? false : undefined}
            className="r-nav-link"
            aria-current={active ? "page" : undefined}
          >
            {l.label}
            {active ? <Ring /> : null}
          </Link>
        );
      })}
    </>
  );
}

// The pathname is request data: keep it inside Suspense so every route can prerender its shell.
function ActiveNavLinks() {
  return <NavLinks path={usePathname()} />;
}

/* ───────────────────────────── mobile menu ───────────────────────────── */

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

function MenuRows({ path, onNavigate }: { path: string | null; onNavigate: () => void }) {
  return (
    <>
      {LINKS.map((l) => {
        const active = isActive(l.href, path);
        return (
          <li key={l.href}>
            <Link
              href={l.href}
              prefetch={l.intro ? false : undefined}
              className="r-menu-row"
              aria-current={active ? "page" : undefined}
              onClick={onNavigate}
            >
              {l.label}
              <span className="ico" aria-hidden="true">
                <Glyph name={l.href.includes("#") ? "external" : "chevron-r"} />
              </span>
            </Link>
          </li>
        );
      })}
    </>
  );
}

function ActiveMenuRows({ onNavigate }: { onNavigate: () => void }) {
  return <MenuRows path={usePathname()} onNavigate={onNavigate} />;
}

/**
 * The tape menu (§8.1). Mounted only while open; its exit is the strip's
 * `closing` state, so the effect body below calls no setState
 * (`react-hooks/set-state-in-effect`), the same shape as `design/Sheet.tsx`.
 */
function MenuPanel({
  leaving,
  requestClose,
  finishClose,
  closeNow,
  menuBtn,
}: {
  leaving: boolean;
  requestClose: (restoreFocus: boolean) => void;
  finishClose: () => void;
  closeNow: () => void;
  /** The strip's Menu button: where focus lands when the wallet sheet this menu hands off to closes. */
  menuBtn: RefObject<HTMLButtonElement | null>;
}) {
  const panel = useRef<HTMLDivElement | null>(null);
  const { slot, state, reading } = useHud();
  const post = useNavClick("/new", closeNow);

  useEffect(() => {
    const first = panel.current?.querySelector<HTMLElement>(FOCUSABLE) ?? panel.current;
    first?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        requestClose(true);
        return;
      }
      if (e.key !== "Tab" || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : i === items.length - 1 ? 0 : i + 1;
      e.preventDefault();
      items[next].focus();
    };
    // Back to the desktop strip: the panel has nothing to hang from any more.
    const mq = window.matchMedia("(min-width: 1240px)");
    const onMq = () => {
      if (mq.matches) closeNow();
    };
    // The page under the panel holds still while it is open.
    const root = document.documentElement;
    const prevOverflow = root.style.overflow;
    root.style.overflow = "hidden";

    document.addEventListener("keydown", onKey);
    mq.addEventListener("change", onMq);
    return () => {
      document.removeEventListener("keydown", onKey);
      mq.removeEventListener("change", onMq);
      root.style.overflow = prevOverflow;
    };
  }, [requestClose, closeNow]);

  return (
    <>
      {/* A tap on the dimmed page closes the menu, on iOS too (app10, WK-03): `onClick` makes
          React give this div a native onclick, which iOS needs before it sends a tap's events to
          it; `onMouseDown` alone never reached it on an iPhone. */}
      <div
        className="r-menu-backdrop"
        data-leaving={leaving ? "1" : undefined}
        onClick={() => requestClose(true)}
        aria-hidden="true"
      />
      <div className="r-menu-slot" aria-hidden="true" />
      <div className="r-menu-clip">
        <div
          ref={panel}
          id="r-menu"
          className="r-menu"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
          tabIndex={-1}
          data-leaving={leaving ? "1" : undefined}
          onAnimationEnd={(e) => {
            if (leaving && e.target === e.currentTarget) finishClose();
          }}
        >
          <ul className="r-menu-rows">
            <Suspense fallback={<MenuRows path={null} onNavigate={closeNow} />}>
              <ActiveMenuRows onNavigate={closeNow} />
            </Suspense>
            <li>
              <div className="r-menu-row" data-readout="">
                <span>Slot</span>
                <HudSlot slot={slot} state={state} reading={reading} />
              </div>
            </li>
          </ul>
          <div className="r-menu-cta">
            <ConnectButton block onBeforeOpen={closeNow} returnFocus={menuBtn} />
            <PaperButton label="Post a call" href="/new" scale="app" onClick={post} />
          </div>
        </div>
      </div>
    </>
  );
}

/* ───────────────────────────── the strip ───────────────────────────── */

export function Nav() {
  const header = useRef<HTMLElement | null>(null);
  const menuBtn = useRef<HTMLButtonElement | null>(null);
  const restoreFocus = useRef(false);
  const [menu, setMenu] = useState<"closed" | "open" | "closing">("closed");
  const post = useNavClick("/new");

  // Compact state is a DOM attribute written from the scroll listener, not React
  // state: the strip re-renders nothing on scroll.
  useEffect(() => {
    const el = header.current;
    if (!el) return;
    let compact = false;
    const onScroll = () => {
      const y = window.scrollY;
      const next = compact ? y >= RESTORE_AT : y > COMPACT_AT;
      if (next === compact) return;
      compact = next;
      if (compact) el.dataset.compact = "1";
      else delete el.dataset.compact;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  /** Esc, a backdrop tap or Menu again: run the exit, then hand focus back. */
  const requestClose = useCallback((restore: boolean) => {
    restoreFocus.current = restore;
    setMenu((m) => (m === "open" ? "closing" : m));
  }, []);
  const finishClose = useCallback(() => {
    setMenu("closed");
    if (restoreFocus.current) menuBtn.current?.focus();
  }, []);
  /** A row was followed or the wallet sheet is taking over: no exit, no focus. */
  const closeNow = useCallback(() => {
    restoreFocus.current = false;
    setMenu("closed");
  }, []);

  const open = menu === "open";

  return (
    <>
      <header ref={header} className="r-nav" style={NAV_VARS}>
        <div className="r-nav-in">
          {/* No prefetch into the intro (here, How it works and its menu row):
              prefetching `/` from an app page pulled the intro's whole world —
              three.js twice (~720 KB), gsap, ScrollTrigger and lenis, measured on
              /c — and preloaded intro.css and proof.css, which the app never
              applies ("preloaded but not used" in the production console). */}
          <Link href="/" prefetch={false} className="r-nav-brand" aria-label="Receipts — home">
            <Wordmark size={NAV.brandSize} />
          </Link>

          <nav className="r-nav-links" aria-label="Primary">
            <Suspense fallback={<NavLinks path={null} />}>
              <ActiveNavLinks />
            </Suspense>
          </nav>

          {/* Demo mode only: the docked demo note (ERRATA 2026-12-04 14:55). */}
          <DemoTab />

          <Hud />

          <div className="r-nav-cta">
            <ConnectButton />
            <PaperButton label="Post a call" href="/new" scale="app" className="r-nav-post" onClick={post} />
          </div>

          <button
            ref={menuBtn}
            type="button"
            className="r-nav-menu"
            aria-label={open ? "Close menu" : "Menu"}
            aria-expanded={open}
            aria-controls={menu === "closed" ? undefined : "r-menu"}
            onClick={() => (menu === "closed" ? setMenu("open") : requestClose(true))}
          >
            <Glyph name={open ? "close" : "menu"} size={20} />
          </button>
        </div>
      </header>
      {menu === "closed" ? null : (
        <div style={NAV_VARS}>
          <MenuPanel
            leaving={menu === "closing"}
            requestClose={requestClose}
            finishClose={finishClose}
            closeNow={closeNow}
            menuBtn={menuBtn}
          />
        </div>
      )}
    </>
  );
}
