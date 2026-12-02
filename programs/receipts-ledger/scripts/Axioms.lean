-- Lists the axioms each theorem depends on. Run: lake env lean scripts/Axioms.lean
-- propext, Classical.choice and Quot.sound are Lean's standard axioms. Anything else
-- (sorryAx, Lean.ofReduceBool from native_decide/bv_decide, a user axiom) would show up here.
import Receipts
open Receipts.Ledger
-- Init
#print axioms init_ok
#print axioms init_writes_header
#print axioms init_frame
#print axioms init_rejects_reinit
#print axioms init_rejects_unsigned
#print axioms init_rejects_wrong_owner
#print axioms init_rejects_wrong_size
-- Post
#print axioms post_ok
#print axioms post_count
#print axioms post_stamps_clock
#print axioms post_copies_call
#print axioms post_frame
#print axioms post_append_only
#print axioms post_keeps_header
#print axioms post_rejects_unsigned
#print axioms post_rejects_not_authority
#print axioms post_rejects_full
#print axioms post_rejects_wrong_owner
#print axioms post_rejects_wrong_size
#print axioms post_rejects_uninitialized
#print axioms post_rejects_fake_clock
-- The entrypoint
#print axioms entrypoint_ok
-- Memory lemmas
#print axioms read_write_far
#print axioms mem_write_far
#print axioms ledgerSize_eq
