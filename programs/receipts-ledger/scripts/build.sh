#!/bin/sh
# Build, check and test the ledger program. Run from anywhere; needs elan (Lean 4.36.0 via
# lean-toolchain) and, for the LiteSVM tests, cargo.
#   1. lake build                  compiles the program and checks every proof
#   2. scripts/check-axioms.sh     standard axioms only (no sorry, no native_decide, no user axioms)
#   3. lean-svm --certify          build/receipts_ledger.so, the certified ELF that gets deployed
#                                  (+ build/receipts_ledger.opt.so, peephole-optimized, not certified)
#   4. svm-test (LiteSVM)          end-to-end tests of both binaries, incl. negative cases and CUs
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.elan/bin:$PATH"
lake build
sh scripts/check-axioms.sh
mkdir -p build
lake exe lean-svm build Receipts.Ledger Receipts.Ledger.entrypoint -o build/receipts_ledger.so --certify
lake exe lean-svm build Receipts.Ledger Receipts.Ledger.entrypoint -o build/receipts_ledger.opt.so
shasum -a 256 build/receipts_ledger.so build/receipts_ledger.opt.so
if [ "${SKIP_SVM_TEST:-0}" != 1 ]; then
  cargo run --release --quiet --manifest-path svm-test/Cargo.toml -- build/receipts_ledger.so
  cargo run --release --quiet --manifest-path svm-test/Cargo.toml -- build/receipts_ledger.opt.so | tail -1
fi
