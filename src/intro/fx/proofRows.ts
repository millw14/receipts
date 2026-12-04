/**
 * src/intro/fx/proofRows.ts — the PROOFS ply's plain-English rows. Owner `road` (moved from
 * the domC harness so the real page can render them).
 *
 * DESIGN §4.13 prints ONE row (`post_append_only`), read from COPY below. The other 24 are
 * PROPOSED copy paraphrased from each theorem's own docstring; they are NOT in DESIGN §4 and are
 * listed in REQUESTS for the copy ledger. Order is `SPIKE_SLIP_NAMES`, the spike's own order.
 */
import { COPY } from '@/intro/copy';

const PROOF_EXAMPLE = COPY.plies.proofs.example.split(/ \.{2,} /);

/**
 * PROOFS rows. DESIGN §4.13 prints ONE row's plain English (`post_append_only`), read from
 * `COPY` above; the other 24 are DEV PLACEHOLDERS paraphrased from each theorem's own
 * docstring in `programs/receipts-ledger/Receipts/Ledger.lean` (`ledgerSize_eq` has none: its
 * statement is read literally). They are not in DESIGN §4, so they cannot live in copy.ts.
 * The ORDER is not ours either: it is `SPIKE_SLIP_NAMES`, the same file order the spike's
 * slips carry.
 */
export const PROOF_PLAIN: Record<string, string> = {
  [PROOF_EXAMPLE[0]]: PROOF_EXAMPLE[1],
  init_ok: 'a successful init passed every one of its checks',
  init_writes_header: 'init writes a fresh, empty ledger',
  init_frame: 'init touches only the 72-byte header',
  init_rejects_reinit: 'init never overwrites a ledger',
  init_rejects_unsigned: 'init fails unless the authority signed',
  init_rejects_wrong_owner: "init fails on an account the program doesn't own",
  init_rejects_wrong_size: 'init fails on an account of the wrong size',
  post_ok: 'a successful post passed every one of its checks',
  post_count: 'a post appends exactly one call',
  post_stamps_clock: "a post is stamped with Solana's Clock sysvar",
  post_copies_call: 'a post records exactly the call that was signed',
  post_frame: 'a post writes nothing else',
  post_keeps_header: 'a post leaves the header alone, except the count',
  post_rejects_unsigned: 'a post fails unless the authority signed',
  post_rejects_not_authority: "a post fails when the signer isn't the authority",
  post_rejects_full: 'a ledger never holds more than 64 calls',
  post_rejects_wrong_owner: "a post fails on an account the program doesn't own",
  post_rejects_wrong_size: 'a post fails on an account of the wrong size',
  post_rejects_uninitialized: 'a post fails on a ledger never initialized',
  post_rejects_fake_clock: "the time can't be faked",
  read_write_far: "two 8-byte slots 8 bytes apart don't overlap",
  mem_write_far: 'a byte 8 past an 8-byte write is untouched',
  ledgerSize_eq: '5704 bytes: a 72-byte header and 64 entries of 88',
  entrypoint_ok: 'every successful run is one init or one post',
};

/**
 * `SPIKE_SLIP_NAMES` (kit/spike.ts), restated so the client intro does not pull three.js into
 * its first chunk through the spike module. `proofRows.test.ts` fails if the two ever differ.
 */
export const PROOF_ORDER: readonly string[] = [
  'init_ok', 'init_writes_header', 'init_frame', 'init_rejects_reinit', 'init_rejects_unsigned',
  'init_rejects_wrong_owner', 'init_rejects_wrong_size', 'post_ok', 'post_count', 'post_stamps_clock',
  'post_copies_call', 'post_frame', 'post_append_only', 'post_keeps_header', 'post_rejects_unsigned',
  'post_rejects_not_authority', 'post_rejects_full', 'post_rejects_wrong_owner', 'post_rejects_wrong_size',
  'post_rejects_uninitialized', 'post_rejects_fake_clock', 'read_write_far', 'mem_write_far', 'ledgerSize_eq',
  'entrypoint_ok',
];
