"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { ConnectButton } from "@/components/wallet/ConnectButton";
import { Wordmark } from "./Logo";

const LINKS = [
  { href: "/", label: "Tape" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/#how", label: "How it works" },
  { href: "/#proof", label: "Proof" },
];

function NavLinks({ path }: { path: string | null }) {
  return (
    <>
      {LINKS.map((l) => {
        const active = path != null && (l.href === "/" ? path === "/" : !l.href.includes("#") && path.startsWith(l.href));
        return (
          <Link
            key={l.href}
            href={l.href}
            className={`label px-2.5 py-2 transition-colors hover:text-bone ${active ? "text-bone" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            {l.label}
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

export function Nav() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-hair bg-ink/80 backdrop-blur-xl backdrop-saturate-150">
      <div className="shell flex h-[60px] items-center gap-6">
        <Link href="/" className="shrink-0" aria-label="Receipts home" onClick={() => setOpen(false)}>
          <Wordmark />
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
          <Suspense fallback={<NavLinks path={null} />}>
            <ActiveNavLinks />
          </Suspense>
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <span className="label mr-3 hidden items-center gap-2 lg:inline-flex">
            <span className="live-dot text-long" />
            Phoenix mainnet
          </span>
          <Link href="/new" className="btn btn-sm btn-hi" onClick={() => setOpen(false)} aria-label="New call">
            <span className="hidden sm:inline">New call</span> <span aria-hidden>+</span>
          </Link>
          <ConnectButton />
          <button
            className="btn btn-sm w-[34px] px-0 md:hidden"
            onClick={() => setOpen((o) => !o)}
            aria-label="Menu"
            aria-expanded={open}
          >
            {open ? "✕" : "≡"}
          </button>
        </div>
      </div>
      {open && (
        <nav className="border-t border-hair md:hidden" aria-label="Mobile">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              onClick={() => setOpen(false)}
              className="label shell block border-b border-hair py-4 text-bone-2"
            >
              {l.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
