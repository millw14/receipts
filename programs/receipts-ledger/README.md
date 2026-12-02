# receipts-ledger

The on-chain ledger behind Receipts. It is written in Lean 4 and compiled to Solana sBPF v3 with [lean-svm](https://github.com/aeyakovenko/lean-svm), pinned to commit `f68a717`. Each handler carries machine-checked proofs.

Each caller owns one ledger account per page. A page holds 64 calls. `Post` appends one call and stamps it with the slot and unix time from the Clock sysvar. No instruction edits or deletes an entry, and the theorems below show that a successful `Post` writes nothing except the new entry and the count.

| | |
|---|---|
| Program id | `RcptW1Tk6aMFHApMzxrRFG1zncd5gWDsPGcgQ9meBuG` (the same on every cluster; keypair in `.keys/program.json`) |
| Binary | `build/receipts_ledger.so`: lean-svm `--certify`, 3360 B, sha256 `6cc609ca43dcab0cb2257d0e03867d5dbb1135e2c4379e03fcba42b09dcb13aa` |
| Compute | Post 202 CUs; Init 103 CUs; create + Init in one transaction 253 CUs |
| Ledger page | 5704 B. Rent 0.02962656 SOL on mainnet, 0.0150174 SOL on devnet. It stays locked, because nothing can close a ledger |
| Proofs | 25 theorems, 0 `sorry`. Every theorem depends only on `propext`, `Classical.choice` and `Quot.sound` (`scripts/check-axioms.sh`) |
| Status | Tested in LiteSVM and on a local validator. **Not yet deployed to devnet:** the devnet faucet rate-limited every airdrop (see Deploy) |

## Layout and instructions

The source of truth is `Receipts/Ledger.lean`. The TypeScript client is `src/lib/ledger.ts`. All integers are little-endian.

**Header (72 bytes)**

| Bytes | Field |
|---|---|
| `[0..8)` | magic: `"RCPT"`, version 1, three zero bytes (all zero means not initialized) |
| `[8..40)` | authority: the signer of Init |
| `[40..48)` | count (u64) |
| `[48..56)` | capacity (u64, 64) |
| `[56..64)` | unix time at Init, from the Clock sysvar |
| `[64..72)` | slot at Init, from the Clock sysvar |

**Entries:** 64 of 88 bytes each, starting at byte 72.

| Bytes | Field |
|---|---|
| `[0..8)` | unix time at Post, from the Clock sysvar |
| `[8..16)` | slot at Post, from the Clock sysvar |
| `[16..32)` | market: ASCII, zero-padded |
| `[32]` | dir: 0 long, 1 short |
| `[33..36)` | zero |
| `[36..40)` | horizon_secs (u32) |
| `[40..48)` | tp_e6 (u64) |
| `[48..56)` | sl_e6 (u64) |
| `[56..88)` | sha256 of the note |

**Instructions.** Both take the same accounts: `[0]` ledger (writable), `[1]` authority (signer), `[2]` Clock sysvar.

| Opcode | Data | What it does |
|---|---|---|
| `0` Init | `[0]` | Fills in the header. The ledger must be program-owned, exactly 5704 B and all zero. The client creates it with `SystemProgram.createAccountWithSeed`: base and funder are the caller, seed `rcpt-ledger-v1`, owner is this program. Page `n` uses the seed `rcpt-ledger-v1-n`. |
| `1` Post | `[1]` followed by 72 bytes | The 72 bytes are copied verbatim into entry bytes `[16..88)`. The program checks that the first market byte is non-zero, dir is 0 or 1, the padding is zero and the horizon is non-zero. |

**Errors.**
- Custom errors: `1` LedgerFull, `2` NotAuthority, `3` InvalidCall.
- Standard errors:
  - MissingRequiredSignature
  - IllegalOwner
  - InvalidAccountData: wrong size, not writable, or a duplicate account
  - AccountAlreadyInitialized
  - UninitializedAccount
  - UnsupportedSysvar: account `[2]` is not the Clock sysvar
  - InvalidInstructionData
  - NotEnoughAccountKeys

## What is proven

The program runs in lean-svm's `SolanaM` monad over `SvmState`, a byte-addressed memory holding the serialized input. The theorems are statements about that execution. In every statement `s` is the state before and `s'` the state after a successful run.

| Theorem | Statement |
|---|---|
| `entrypoint_ok` | Every successful execution parsed exactly three non-duplicate accounts (`parseStrict3`, which leaves the state unchanged), then ran exactly `init` (opcode 0) or `post` (opcode 1) on them. So the handler theorems below cover the whole program. |
| `init_ok` | A successful Init implies all of `InitChecks`: signer, writable, owned by the program, size 5704, magic 0, account `[2]` is the Clock sysvar. The result is exactly `s` with 9 header words written. |
| `init_writes_header` | After Init: magic is set, authority equals the signer's key, count is 0, capacity is 64, and the created time and slot equal the Clock data. |
| `init_frame` | Init changes no byte outside the 72-byte header, anywhere in memory. |
| `init_rejects_reinit` | Init fails when the magic word is not 0. |
| `init_rejects_unsigned` | Init returns exactly `MissingRequiredSignature`, with the state unchanged, when the authority did not sign. |
| `init_rejects_wrong_owner` | Init fails unless the ledger is owned by this program. |
| `init_rejects_wrong_size` | Init fails unless the ledger is 5704 bytes. |
| `post_ok` | A successful Post implies all of `PostChecks`: signer, writable, owned, size, initialized, signer is the stored authority, Clock sysvar, at least 73 data bytes, count < 64, valid call. The result is exactly `s` with 11 entry words written at index `count`, plus `count := count + 1`. |
| `post_count` | Before Post, count < 64. After Post, count' = count + 1, both as u64 and in ℕ, so there is no overflow. |
| `post_stamps_clock` | Account `[2]` has the Clock sysvar's key. The new entry's unix time and slot equal that account's data at offsets 32 and 0. |
| `post_copies_call` | The new entry's 9 words `[16..88)` equal instruction bytes 1..73. |
| `post_frame` | Post changes no byte anywhere in memory outside the new 88-byte entry and the 8-byte count. |
| `post_append_only` | Every byte of every earlier entry (index < count) is unchanged. |
| `post_keeps_header` | Every header byte except the count is unchanged, including the authority and the created time and slot. |
| `post_rejects_unsigned` | Post returns exactly `MissingRequiredSignature`, with the state unchanged, when the authority did not sign. |
| `post_rejects_not_authority` | Post fails when the signer is not the ledger's stored authority. |
| `post_rejects_full` | Post fails when count ≥ 64. |
| `post_rejects_wrong_owner` | Post fails unless the ledger is owned by this program. |
| `post_rejects_wrong_size` | Post fails unless the ledger is 5704 bytes. |
| `post_rejects_uninitialized` | Post fails unless the magic word is `"RCPT"` v1. |
| `post_rejects_fake_clock` | Post fails unless account `[2]` has the Clock sysvar's key. |
| `read_write_far`, `mem_write_far` | Memory lemmas: a u64 write leaves any byte at least 8 away (in wrapping arithmetic) unchanged. |
| `ledgerSize_eq` | 5704 = 72 + 64 × 88. |

`post_ok` and `init_ok` are the strongest statements: they give the exact final state. The other theorems follow from them.

All reads and checks happen before the first write, so none of the theorems needs a hypothesis that the accounts don't overlap. The frame theorems are global, covering all memory, not just the ledger.

## What the proofs do not cover (trust base)

- **Lean definitions to sBPF bytes.** The theorems are about the Lean definitions `init`, `post` and `entrypoint`.
  - lean-svm's `--certify` build checks lowering (`certifyLoweredProg`), every optimizer pass step (`validateOptProgram`) and the backend (`validateProgramRefinement`). It ships the exact certified pre-peephole ELF, with no unverified peephole rewrites.
  - By lean-svm's own [trust-boundary disclosure](https://github.com/aeyakovenko/lean-svm#explicit-remaining-trust-boundaries), the meta-level lowering of Lean source (LCNF) to its IR (`Lower.lean`) is **not** proved equivalent to Lean's semantics. So the link from these theorems to the bytes is: lowering is trusted; IR to sBPF is certified.
- **lean-svm's runtime model.**
  - The `SvmState` memory model.
  - The ABI offsets of the serialized input (signer +1, writable +2, key +8, owner +40, lamports +72, data length +80, data +88).
  - The soundness of `Input.parseStrict3`.

  These must match how Agave serializes the input for the upgradeable loader.
- **The Solana runtime.**
  - The program checks account `[2]`'s key. That its data is the real clock is the runtime's guarantee for sysvar accounts.
  - Ownership and size of the ledger, account creation and rent are enforced by the runtime and the system program, outside this program.
- **Unaudited.** Nobody has audited this code. The proofs say exactly what their statements say, and no more.
- **Outside the program's scope.**
  - The program does not read prices, so it does not judge whether TP/SL are sensible. The entry pins *what* was called and *when*; scoring happens off-chain.
  - Only the first market byte is checked: market bytes 2..16 are arbitrary. Clients should treat them as untrusted text.

## Tests

`svm-test/` holds a LiteSVM 0.18.2 suite, following lean-svm's `svm-runner` pattern. It runs against `build/receipts_ledger.so`. Pass another path to test a different binary.

The suite covers:
- create + Init in one transaction, and Init alone
- re-init, including an attacker re-initializing someone else's ledger
- Post, then checks on every entry field
- 18 rejection cases:
  - unsigned authority with a sponsor paying (MissingRequiredSignature)
  - attacker (Custom 2)
  - fake Clock (UnsupportedSysvar)
  - wrong owner (IllegalOwner)
  - wrong size (InvalidAccountData)
  - blank account (UninitializedAccount)
  - Init on a wrong owner and on a wrong size
  - dir 2, padding, horizon 0, empty market (Custom 3)
  - 72 bytes, opcode 7, empty data (InvalidInstructionData)
  - duplicate account (InvalidAccountData)
  - two accounts (NotEnoughAccountKeys)
  - ledger unchanged after all of the above
- filling the ledger to 64 with an append-only check after every post
- post #65 (Custom 1)
- posting to page 1

```
all checks passed  (3360 B .so; create+init 253 CUs, init alone 103 CUs, post 202 CUs)
```

The non-certified, peephole-optimized `build/receipts_ledger.opt.so` passes too: 3304 B, 251, 101 and 200 CUs.

`scripts/e2e.ts` runs `src/lib/ledger.ts` against the deployed program on a real validator. It covers:
- create + Init + Post in **one** transaction, which is the shape the app sends: 455 CUs
- a second Post: 202 CUs
- `decodeLedger`: entry slot and time equal the transaction's slot and block time
- `getProgramAccounts(ledgerFilters(caller))`
- simulated rejections: attacker (`Custom 2`), re-init, fake Clock, unsigned authority; the ledger is unchanged afterwards

It passes on `solana-test-validator` 4.4.2.

## Build and test

You need elan and cargo. Lean 4.36.0 is picked up through `lean-toolchain`.

```sh
sh scripts/build.sh   # lake build, check-axioms, certified + optimized .so, LiteSVM on both
```

The certified build is deterministic. A clean copy, which fetches lean-svm and checks every proof, rebuilt the same sha256 in 114 s. Unit tests for the client run from the app root:

```sh
npx vitest run src/lib/ledger.test.ts
```

## Deploy

`scripts/deploy.sh <cluster> [payer]` deploys `build/receipts_ledger.so` at `.keys/program.json`, then compares `solana program dump` with the file byte for byte. The payer becomes the upgrade authority. It was tested with Agave CLI 4.4.2; use a 4.x CLI for this sBPF v3 binary. sBPF v3 deployment is active on both devnet and mainnet. Rehearsed on a local validator: the bytes on chain were identical to the file.

**Devnet: not done yet.** The faucet refused every `solana airdrop` (rate limit). To finish:

1. Send about 0.1 devnet SOL to `EjnRzrH4TuKXK13GcQoMiCn359xtjCXQiUEFXafYjAMi`, using https://faucet.solana.com or any devnet wallet. The deploy needs about 0.01; the rest pays for an e2e ledger.
2. Deploy:
   ```sh
   sh programs/receipts-ledger/scripts/deploy.sh devnet
   ```
3. Run the end-to-end check:
   ```sh
   npx tsx programs/receipts-ledger/scripts/e2e.ts https://api.devnet.solana.com programs/receipts-ledger/.keys/deployer.json
   ```
4. Set `NEXT_PUBLIC_RECEIPTS_PROGRAM_ID=RcptW1Tk6aMFHApMzxrRFG1zncd5gWDsPGcgQ9meBuG` in the app.

**Mainnet cost.** Rent rates come from `solana rent`, December 2026.

| Item | Size | SOL |
|---|---|---|
| ProgramData | 45 + 3360 B | 0.01794764 |
| Program account | 36 B | 0.00083312 |
| Fees | about 8 signatures, measured on localnet; priority fee negligible | about 0.00004 |
| **Total** | | **about 0.0189 SOL** |

The upload buffer (3397 B, about 0.0179 SOL) is only needed during the deploy: the loader returns its lamports to the payer. So hold about 0.03 SOL to be safe. If you reserve room for larger upgrades with `--max-len 6720`, ProgramData costs 0.03501644 SOL instead, but `solana program extend` can grow it later anyway.

The mainnet command, from `programs/receipts-ledger`. The payer is your funded mainnet keypair and becomes the upgrade authority:

```sh
solana program deploy build/receipts_ledger.so --program-id .keys/program.json --keypair <FUNDED_MAINNET_KEYPAIR.json> --url mainnet-beta --with-compute-unit-price 50000 --max-sign-attempts 10
```

`sh scripts/deploy.sh mainnet-beta <keypair>` runs the same command after you type the program id, then checks the bytes on chain. Add `--final` only if you want the program immutable. Do that after Lean Verify, so the verified bytes can never change.

**Back up `.keys/`.** It holds the vanity program id and the devnet authority. It is gitignored and lives only in this working folder; whoever holds `program.json` can claim the id on any cluster where it isn't deployed yet.

## Lean Verify (Solscan / Explorer "verified")

The verified mark comes from [solana-verify](https://github.com/Ellipsis-Labs/solana-verifiable-build): OtterSec's verifier rebuilds the program from a public repository in Docker and compares the result with the bytes on chain. [Lean Verify](https://leanclient.app/verify) provides the image `ghcr.io/midtermdev/lean-verify:4.36.0`, built from [MidTermDev/lean-Solana-client/verify](https://github.com/MidTermDev/lean-Solana-client/tree/HEAD/verify). In that image `cargo build-sbf` runs the repository's own `verify/build.sh` with Lean's official toolchain.

`verify/` is already written. It holds the same files `lean-verify init receipts_ledger '…'` writes, with our build command in them. Our `build.sh` runs three steps:
1. `lake build`, which checks every proof.
2. `scripts/check-axioms.sh`, which fails on `sorry` or any non-standard axiom.
3. `lean-svm --certify`.

So a verified program on chain is also a program whose proofs checked.

The mark is about mainnet. After the mainnet deploy:

1. Push this repository to a public GitHub repository, including `programs/receipts-ledger/verify/` and never `.keys/`.
2. With Docker, from `programs/receipts-ledger`, build in the image and compare with mainnet:
   ```sh
   alias lean-verify='docker run --rm -u "$(id -u):$(id -g)" -v "$PWD:/build" ghcr.io/midtermdev/lean-verify:4.36.0'
   lean-verify check RcptW1Tk6aMFHApMzxrRFG1zncd5gWDsPGcgQ9meBuG
   ```
   This step also prints the image digest.
3. As the upgrade authority, with the solana-verify CLI, record the build on chain (a few thousandths of a SOL of rent) and ask OtterSec to repeat it:
   ```sh
   solana-verify verify-from-repo --program-id RcptW1Tk6aMFHApMzxrRFG1zncd5gWDsPGcgQ9meBuG https://github.com/<you>/<repo> --commit-hash <commit> --mount-path programs/receipts-ledger --workspace-path programs/receipts-ledger/verify --library-name receipts_ledger --base-image ghcr.io/midtermdev/lean-verify@<digest from step 2> --keypair <upgrade authority keypair>
   ```
   ```sh
   solana-verify remote submit-job --program-id RcptW1Tk6aMFHApMzxrRFG1zncd5gWDsPGcgQ9meBuG --uploader <upgrade authority address>
   ```
   This repository keeps the program in a subdirectory. That is why the command adds `--mount-path` and a repo-relative `--workspace-path` to what `check` prints, which assumes `verify/` at the repository root. Alternatively, publish `programs/receipts-ledger` as its own repository and use the printed commands verbatim.
4. A minute or two later, `lean-verify status RcptW1Tk6aMFHApMzxrRFG1zncd5gWDsPGcgQ9meBuG` (or https://verify.osec.io/status/RcptW1Tk6aMFHApMzxrRFG1zncd5gWDsPGcgQ9meBuG) reports verified. Solscan and the Explorer show the mark.

Not yet run: step 2 has not been run, because this machine has no Docker. The clean-copy build is byte-identical on macOS arm64. A cross-platform rebuild in the Linux image is what `check` confirms.

## Limitations

- **Pre-funding grief.** Anyone can send lamports to a caller's canonical ledger address before it exists. `createAccountWithSeed` then fails with "already in use". Workarounds:
  - Use the next page, `ledgerAddress(caller, { page: 1 })`.
  - Create through `transfer` + `allocateWithSeed` + `assignWithSeed`, which tolerates a pre-funded address. The client does not do this yet.
- **Rent is locked.** There is no close instruction, so each page's rent stays in the account. That is about 0.0296 SOL on mainnet.
- **Capacity.** 64 calls per page. A full page fails with `Custom 1` (LedgerFull); create and post to the next page (`{ page: n + 1 }`).
