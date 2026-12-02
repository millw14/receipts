#!/bin/sh
# Fails unless every theorem listed in scripts/Axioms.lean depends only on Lean's standard axioms
# (propext, Classical.choice, Quot.sound): no sorry, no native_decide/bv_decide (Lean.ofReduceBool),
# no axiom of ours. Run from programs/receipts-ledger after `lake build`.
set -eu
out=$(lake env lean scripts/Axioms.lean)
printf '%s\n' "$out"
std='(propext|Classical\.choice|Quot\.sound)'
bad=$(printf '%s\n' "$out" | grep -vE "^'[^']+' (does not depend on any axioms|depends on axioms: \[$std(, $std)*\])\$" || true)
if [ -n "$bad" ]; then
  echo "check-axioms: non-standard axioms or unexpected output:" >&2
  printf '%s\n' "$bad" >&2
  exit 1
fi
echo "check-axioms: $(printf '%s\n' "$out" | wc -l | tr -d ' ') theorems, standard axioms only"
