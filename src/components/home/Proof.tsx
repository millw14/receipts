import { SectionHead } from "@/components/ui/SectionHead";
import { solscanAccount } from "@/lib/client/links";
import { ProofExplorer, type ProofItem } from "./ProofExplorer";
import { LEDGER_LEAN_PATH, theoremSources } from "./proof-source";

/** The guarantees worth stating, in plain words, keyed by the theorem that proves each one. */
const CLAIMS: readonly { name: string; plain: string }[] = [
  { name: "post_append_only", plain: "Calls are append-only. Once one is posted, no instruction can change a byte of it." },
  { name: "post_stamps_clock", plain: "The time and slot come from Solana’s Clock sysvar, not from us and not from the caller." },
  { name: "post_rejects_fake_clock", plain: "Hand the program a forged clock account and the post fails." },
  {
    name: "post_copies_call",
    plain: "What the caller signed is what gets stored: market, side, horizon, target, stop and the note’s hash.",
  },
  { name: "post_rejects_not_authority", plain: "Only the wallet that owns a ledger can post to it." },
  { name: "post_frame", plain: "A post writes the new entry and the count. Nothing else: no other entry, account or lamport." },
  { name: "init_rejects_reinit", plain: "A ledger can’t be wiped and started over. Initializing it twice fails." },
  {
    name: "entrypoint_ok",
    plain: "Every transaction the program accepts is one of those two instructions, so all of the above covers all of them.",
  },
];

export async function Proof({ idx = "03" }: { idx?: string }) {
  const sources = await theoremSources(CLAIMS.map((c) => c.name));
  const items: ProofItem[] = CLAIMS.map((c) => ({ ...c, source: sources[c.name] ?? null }));
  const programId = process.env.NEXT_PUBLIC_RECEIPTS_PROGRAM_ID || null;
  const verifyUrl = process.env.NEXT_PUBLIC_LEAN_VERIFY_URL || null;

  return (
    <section id="proof" className="shell scroll-mt-20 pt-28">
      <SectionHead idx={idx} title="Proof" right={<span>Lean 4 → Solana bytecode</span>} />

      <div className="grid grid-cols-1 gap-8 py-10 lg:grid-cols-12 lg:gap-12">
        <h3 className="text-[clamp(36px,4.4vw,64px)] font-light leading-[0.95] tracking-[-0.045em] text-bone lg:col-span-7">
          The ledger can’t be edited. <span className="text-bone-3">That’s a theorem, not a promise.</span>
        </h3>
        <div className="space-y-4 self-end text-[15px] leading-[1.6] text-bone-3 lg:col-span-5">
          <p>
            Every call is also written to an on-chain ledger owned by its caller. The program that writes it is Lean 4,
            compiled straight to Solana bytecode with lean-svm, and it ships with machine-checked proofs of what it will
            and won’t do.
          </p>
          <p className="text-bone-4">
            What the proofs don’t cover: whether a price is right, or what anyone does with a call. Scores are
            recomputed from Phoenix candles, and anyone can rerun them. The step from Lean to bytecode (lean-svm’s
            lowering) and its memory model are trusted rather than proved, and none of this has been audited.
          </p>
        </div>
      </div>

      <ProofExplorer items={items} file={LEDGER_LEAN_PATH}>
        <div className="space-y-1.5 font-mono text-[11.5px] leading-relaxed">
          <p className="flex flex-wrap gap-x-3">
            <span className="text-bone-2">$ lake build</span>
            <span className="text-bone-4"># re-checks every proof before the program compiles</span>
          </p>
          <p className="flex flex-wrap gap-x-3">
            <span className="text-bone-2">$ sh scripts/check-axioms.sh</span>
            <span className="text-bone-4"># fails unless all 25 theorems rest only on Lean’s three standard axioms: no sorry</span>
          </p>
          {programId && (
            <p className="flex min-w-0 gap-x-3">
              <span className="shrink-0 text-bone-4">program</span>
              <a
                href={solscanAccount(programId)}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 truncate text-bone hover:text-hi"
              >
                {programId} ↗
              </a>
            </p>
          )}
          {verifyUrl && (
            <p className="flex gap-x-3">
              <span className="text-bone-4">lean verify</span>
              <a href={verifyUrl} target="_blank" rel="noreferrer" className="text-bone hover:text-hi">
                Independent check ↗
              </a>
            </p>
          )}
        </div>
      </ProofExplorer>
    </section>
  );
}
