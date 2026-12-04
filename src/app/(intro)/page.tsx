import type { Metadata } from "next";
import { ProofExplorer, type ProofItem } from "@/components/home/ProofExplorer";
import { LEDGER_LEAN_PATH as LEDGER_LEAN_FILE, theoremSources } from "@/components/home/proof-source";
import { IntroRoot } from "@/intro/IntroRoot";
import { PROOF_ORDER, PROOF_PLAIN } from "@/intro/fx/proofRows";

/**
 * `/` — the intro, "The Long Receipt" (DESIGN §1–§9). Owner `road`.
 *
 * A server component: the metadata, and the PROOFS ply's `ProofExplorer` with each theorem's
 * Lean source read here, server-side, exactly as the app's own Proof section does. Everything
 * else is `IntroRoot`, which renders the full DOM on the server (every beat's copy in reading
 * order, the plies, the footer) and brings up the WebGL stage, Lenis and the ladder on the
 * client.
 */
export const metadata: Metadata = {
  title: { absolute: "Receipts — trade calls on the record" },
  description:
    "Trade calls stamped on Solana at Phoenix's mark price. Scored by candles. Copied in one tap.",
  alternates: { canonical: "/" },
};

export default async function IntroPage() {
  // Server-safe imports only: introCopy.ts reads client modules (Loader's FULL_LINES), which an
  // RSC sees as client references, not values.
  const sources = await theoremSources(PROOF_ORDER);
  const items: ProofItem[] = PROOF_ORDER.map((name) => ({ name, plain: PROOF_PLAIN[name] ?? name, source: sources[name] ?? null }));
  return <IntroRoot proofExplorer={<ProofExplorer items={items} file={LEDGER_LEAN_FILE} />} />;
}
