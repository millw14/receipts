# Builds the program from programs/receipts-ledger (the Lean Verify mount root) into "$OUT"
# (Lean Verify, ghcr.io/midtermdev/lean-verify). `lake build` checks every proof, check-axioms.sh
# fails on sorry or any non-standard axiom, and the shipped bytes are lean-svm's certified ELF.
set -e
lake build && sh scripts/check-axioms.sh && lake exe lean-svm build Receipts.Ledger Receipts.Ledger.entrypoint -o "$OUT" --certify
