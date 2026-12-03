"use client";
/**
 * src/app/(dev)/dev/_views/app1.tsx — the app chrome and `ui/*` states gallery.
 * Owner `app1`. Served at `/dev/_views/app1` (dev pages only).
 *
 * Every state of every primitive `app1` owns, held open without a pointer so a
 * single still shows them: the raw `.btn`, `.chip` and `.field` aliases through
 * `data-force`, PaperButton's own forced states, the identicon seals, the
 * SectionHead, the three page states (EmptyReceipt, LoadingSlot, ErrorVoid)
 * and the toast, pushed on mount in all three tones.
 *
 * `window.__app1()` returns the computed colours the flip accepts read, so a
 * script can check the aliases on a page that renders every one of them.
 */
import { useEffect } from "react";
import { Providers } from "@/components/Providers";
import { Wordmark } from "@/components/chrome/Logo";
import { EmptyReceipt } from "@/components/ui/EmptyReceipt";
import { ErrorVoid } from "@/components/ui/ErrorVoid";
import { Glyph as Seal } from "@/components/ui/Glyph";
import { LoadingSlot } from "@/components/ui/LoadingSlot";
import { SectionHead } from "@/components/ui/SectionHead";
import { RING_MASK_VARS } from "@/components/ui/ringMask";
import { useToast } from "@/components/ui/Toast";
import { ConnectButton } from "@/components/wallet/ConnectButton";
import { PaperButton } from "@/design/PaperButton";
import "@/design/paper.css";

const SEEDS = [
  "DgsmC4V5ErJPjV1qZNuBo6rcj3L4gg1zdSn9n534bBs9",
  "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
  "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
  "HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH",
  "3k5SjiRkDPmc",
];

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ marginTop: 40 }}>
      <p className="label" style={{ marginBottom: 14 }}>
        {title}
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "center" }}>{children}</div>
    </section>
  );
}

function Toasts() {
  const push = useToast();
  useEffect(() => {
    push({ tone: "ok", title: "Link copied", body: "receipts.fyi/c/3k5SjiRkDPmc" });
    push({ tone: "info", title: "Price is 2 s old", body: "The Phoenix feed reconnected." });
    push({
      tone: "err",
      title: "Wallet declined",
      body: "Nothing was signed and nothing moved.",
      href: "https://explorer.solana.com",
      hrefLabel: "Explorer",
    });
  }, [push]);
  return null;
}

function Gallery() {
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__app1 = () => {
      const cs = getComputedStyle(document.documentElement);
      const v = (n: string) => cs.getPropertyValue(n).trim();
      return {
        ink: v("--color-ink"),
        bone: v("--color-bone"),
        bone4: v("--color-bone-4"),
        hi: v("--color-hi"),
        seals: document.querySelectorAll("[data-glyph-seed]").length,
      };
    };
  }, []);

  return (
    <div className="r-app" style={{ ...RING_MASK_VARS, minHeight: "100vh", paddingBottom: 160 }}>
      <div className="shell" style={{ paddingTop: 40 }}>
        <Wordmark size={28} />

        <Row title="PaperButton · app scale · default / hover / press / focus / disabled">
          <PaperButton label="Post a call" scale="app" />
          <PaperButton label="Post a call" scale="app" force={["hover"]} />
          <PaperButton label="Post a call" scale="app" force={["press"]} />
          <PaperButton label="Post a call" scale="app" force={["focus"]} />
          <PaperButton label="Post a call" scale="app" disabled />
        </Row>
        <Row title="PaperButton · secondary / ghost / inverse">
          <PaperButton label="Connect" icon="wallet" variant="secondary" scale="app" />
          <PaperButton label="Connect" icon="wallet" variant="secondary" scale="app" force={["hover"]} />
          <PaperButton label="Exit demo" icon="close" variant="ghost" scale="app" />
          <PaperButton label="Exit demo" icon="close" variant="ghost" scale="app" force={["hover"]} />
          <span style={{ background: "var(--r-violet-deep)", padding: 12 }}>
            <PaperButton label="Copy trade" variant="inverse" scale="app" />
          </span>
        </Row>
        <Row title="Connect · disconnected">
          <ConnectButton />
        </Row>

        <Row title="raw .btn · default / hover / press / focus / disabled / sm / lg / hi">
          <button className="btn" type="button">
            Exit
          </button>
          <button className="btn" type="button" data-force="hover">
            Exit
          </button>
          <button className="btn" type="button" data-force="press">
            Exit
          </button>
          <button className="btn" type="button" data-force="focus">
            Exit
          </button>
          <button className="btn" type="button" disabled>
            Exit
          </button>
          <button className="btn btn-sm" type="button">
            Small
          </button>
          <button className="btn btn-lg" type="button">
            Large
          </button>
          <button className="btn btn-hi" type="button">
            Copy this trade
          </button>
        </Row>

        <Row title="chip · default / hover / on / focus / disabled">
          <button className="chip" type="button">
            24h
          </button>
          <button className="chip" type="button" data-force="hover">
            7d
          </button>
          <button className="chip" type="button" aria-pressed="true">
            30d
          </button>
          <button className="chip" type="button" data-force="focus">
            All
          </button>
          <button className="chip" type="button" disabled>
            1y
          </button>
        </Row>

        <Row title="field · default / focus / invalid / disabled">
          <input className="field" style={{ width: 220 }} placeholder="Entry price" aria-label="Default" />
          <input className="field" style={{ width: 220 }} defaultValue="142.31" data-force="focus" aria-label="Focus" />
          <input className="field" style={{ width: 220 }} defaultValue="-4" aria-invalid="true" aria-label="Invalid" />
          <input className="field" style={{ width: 220 }} defaultValue="SOL-PERP" disabled aria-label="Disabled" />
        </Row>

        <Row title="label-idx / live-dot / slot / hl / r-muted / r-faint">
          {/* Specimens sit in the faces the app gives them: the index inside a
              `.label` (Martian), the inline marks in `.mono`. The gallery does
              not load Host Grotesk (two next/font call sites, by accept), so
              bare body text here would fall back to ui-monospace. */}
          <span className="label">
            <span className="label-idx">01</span>
          </span>
          <span className="label" style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
            <span className="live-dot" /> Live
          </span>
          <span className="slot" style={{ width: 200 }} />
          <span className="mono">
            Printed <span className="hl">on the record</span>.
          </span>
          <span className="mono r-muted">r-muted text</span>
          <span className="mono r-faint">r-faint text</span>
          <span className="mono text-hi">text-hi (violet)</span>
        </Row>

        <Row title="seals · 20 / 28 / 40 / 64">
          {SEEDS.map((s, i) => (
            <Seal key={s} seed={s} size={[20, 28, 40, 64, 28][i]} />
          ))}
        </Row>

        <section style={{ marginTop: 48 }}>
          <SectionHead idx="01" title="Live tape." right="Updated 4 s ago" />
        </section>

        <section style={{ marginTop: 48 }}>
          <SectionHead idx="R" title="Leaderboard" />
        </section>

        <Row title="EmptyReceipt">
          <EmptyReceipt line="Nothing on the tape yet." cta={{ label: "Post a call", href: "/new" }} />
        </Row>

        <section style={{ marginTop: 40 }}>
          <p className="label" style={{ marginBottom: 14 }}>
            LoadingSlot · cards
          </p>
          <LoadingSlot variant="cards" count={3} />
        </section>
        <section style={{ marginTop: 40 }}>
          <p className="label" style={{ marginBottom: 14 }}>
            LoadingSlot · rows
          </p>
          <LoadingSlot variant="rows" count={3} />
        </section>

        <Row title="ErrorVoid · error / not found">
          <ErrorVoid onRetry={() => {}} />
          <ErrorVoid notFound />
        </Row>
      </div>
      <Toasts />
    </div>
  );
}

export default function App1View() {
  return (
    <Providers>
      <Gallery />
    </Providers>
  );
}
