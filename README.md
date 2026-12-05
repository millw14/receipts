# Receipts

**Trade calls, stamped on Solana at Phoenix's mark price. Receipts, or it didn't happen.**

Anyone can say they called the bottom. Receipts turns a trade call into a public record that nobody can edit afterwards. It shows:
- what was called;
- when it landed on Solana;
- the Phoenix mark price at that moment;
- how it played out, scored from Phoenix's own candles.

Every call gets a link and a share card. Anyone who reads it can copy the trade on Phoenix perps in one tap. Callers who register as Phoenix Flight builders are paid a builder fee on every copy.

Receipts was built on [Phoenix](https://phoenix.trade) perps for the Solana Foundation's Perps & Prediction Markets hackathon (December 2026).

## How it works

1. **Call.** The caller picks a Phoenix market, a side, an optional target and stop, a horizon (4h, 24h, 3d or 7d) and a note. They then sign one transaction, which carries an `RCPT1` memo:
   ```
   RCPT1 {"m":"SOL","d":"long","tp":180,"sl":140,"h":86400,"n":"breakout retest"}
   ```
   When the ledger program is configured, the same transaction also appends the call to the caller's on-chain ledger (see below).
2. **Price.** The server reads the transaction back from the chain, so what gets indexed is what the caller signed.
   - The entry is the first Phoenix mark price at or after the call's slot.
   - If the call is confirmed more than 90 seconds after its block time, the entry is the close of that minute's Phoenix mark bar instead.
   - A call whose target or stop is already past the entry is voided.
3. **Score.** Calls are settled against 1-minute Phoenix mark bars by [`score.ts`](src/lib/server/score.ts), which is pure and deterministic:
   - Only bars that open after the receipt and close by the expiry count, so nothing looks back.
   - The first bar that touches the target or the stop settles the call. If one bar touches both, the stop wins.
   - A stop that gaps exits at the bar's open. A target exits exactly at the target.
   - If nothing is touched by expiry, the call closes at the last bar's close.
   - Returns are unlevered: `(exit − entry) / entry` for a long, the reverse for a short.
4. **Copy.** A reader sets margin and leverage and taps Copy. That places:
   - a Phoenix isolated-margin market order;
   - the call's target and stop, attached as full-position trigger orders;
   - an `RCPT1` take memo, so the copy can be traced on-chain.

   First-time users go through Phoenix account setup and a USDC deposit, one wallet prompt each. Receipts never holds funds: the server builds and simulates every transaction, and the user signs it in their own wallet.
5. **Earn.** Copies route through a Phoenix Flight builder:
   - the caller's own, if they have registered one (one click on their scorecard);
   - otherwise the platform's;
   - otherwise none.

   Phoenix pays the builder fee (5 bps of notional by default) to that builder.
6. **Verify.** A scorecard can be rebuilt from the chain at any time.
   - `GET /api/verify/<wallet>` scans the wallet's signatures for `RCPT1` memos and its ledger pages. It then compares them with the index and lists missing, extra and mismatched calls.
   - `POST` indexes anything missing.

   The database is only a cache; the chain is the record.

## The ledger: Lean 4, with proofs

Memos prove what was said and when. The ledger goes further. Each caller owns an append-only account, written by a Solana program in Lean 4. The program is compiled to sBPF v3 with toly's [lean-svm](https://github.com/aeyakovenko/lean-svm). It comes with 25 machine-checked theorems, has no `sorry`, and every theorem uses only Lean's three standard axioms. Among them:

| Theorem | What it guarantees |
|---|---|
| `post_append_only` | Posting a call never changes a byte of an earlier one. |
| `post_frame` | A post writes the new entry and the count, and nothing else anywhere in memory. |
| `post_stamps_clock`, `post_rejects_fake_clock` | The time and slot come from Solana's Clock sysvar. A forged clock account makes the post fail. |
| `post_rejects_not_authority` | Only the ledger's owner can post to it. |
| `init_rejects_reinit` | A ledger can't be wiped and started over. |
| `entrypoint_ok` | Every transaction the program accepts is one of its two instructions, so the theorems cover the whole program. |

[programs/receipts-ledger/README.md](programs/receipts-ledger/README.md) has the account layout, every theorem, the trust base, the tests and the deploy steps. The Proof section on the home page reads these statements straight out of [Ledger.lean](programs/receipts-ledger/Receipts/Ledger.lean) at build time, so it always shows the code that ships.

The ledger is optional:
- **`NEXT_PUBLIC_RECEIPTS_PROGRAM_ID` unset:** calls are memo-only.
- **Set:** a caller's first call also opens their ledger page. That costs about 0.0296 SOL of rent on mainnet, locked for good because no instruction can close a ledger. The app shows this cost before the wallet prompt.
- **Page unusable** (full, or pre-funded by someone to block it): the call still goes out memo-only.

## Architecture

```
src/app/(intro)/                 the home page: the scroll-driven intro
src/app/(app)/                   the product: /app (feed), /new, /c/[id] (receipt), /u/[wallet] (scorecard), /leaderboard
src/app/api/                     JSON API (below)
src/app/**/opengraph-image.tsx   share cards, rendered with next/og
src/app/(dev)/                   design and scene workbenches; 404 unless NEXT_PUBLIC_DEV_PAGES=1
src/proxy.ts                     host split (app.* serves /app at /) and the 404 status for missing receipts
src/intro/                       the intro's DOM layer: copy, cards, hand-off into the app
src/stage/                       the intro's three.js scene: worlds, camera, materials, figures, quality tiers
src/lib/types.ts                 the API contract both sides import
src/lib/server/                  server only: Phoenix, Solana RPC, memo format, scoring, settlement, Flight, store
src/lib/client/                  browser API client, wallet signing and relay
src/lib/ledger.ts                TypeScript client for the ledger program
src/components/                  product UI
public/intro/stills/             the intro's still frames, for reduced motion and low-end devices
programs/receipts-ledger/        the Lean 4 program, its proofs, LiteSVM tests and deploy scripts
scripts/                         key generation, Flight registration, mainnet simulation, demo seed,
                                 intro stills, bundle-boundary check
```

- **Framework:** Next.js 16 (App Router, Cache Components), React 19, Tailwind CSS 4.
- **Intro:** three.js, GSAP and Lenis, loaded on the home page only. `scripts/check-boundary.mjs` fails the build if any of them reaches a product route's bundle. With reduced motion, or on a low-end device, the intro shows still frames instead of the live scene.
- **Data:** Postgres when `DATABASE_URL` is set, otherwise embedded [PGlite](https://pglite.dev) in `.data/pglite`. Migrations run on first connection.
- **Solana:** `@solana/kit` on the server and the wallet adapter in the browser. Signed transactions go through `/api/send`. It relays only Receipts transactions (an `RCPT1` memo, Phoenix or Flight) and rebroadcasts them until they confirm.
- **Phoenix:**
  - the perps REST API, for markets, marks, candles and order instructions;
  - the Rise SDK (`@ellipsis-labs/rise`), for deposits and Flight builder state.

| Route | What it does |
|---|---|
| `GET /api/markets` | Phoenix markets with live marks |
| `GET /api/calls` | The feed. Filters: `?caller`, `?market`, `?status=open\|settled`, `?limit`, `?cursor` |
| `GET /api/calls/[id]` | One call, with its copies and candles |
| `POST /api/calls/build` | Build and simulate a call transaction |
| `POST /api/calls/confirm` | Index a landed call by its signature |
| `GET /api/callers/[wallet]` | A scorecard: stats and calls |
| `GET /api/leaderboard` | Callers ranked by `?sort=return\|winrate\|followers\|calls` |
| `GET /api/candles/[symbol]` | 1-minute Phoenix mark bars |
| `POST /api/takes/quote` | Quote a copy |
| `POST /api/takes/build` | Build the copy's next step |
| `POST /api/takes/confirm` | Record the copy's order |
| `GET /api/builders/[wallet]` | A caller's Flight builder status |
| `POST /api/builders/build` | Register a caller as a Flight builder |
| `GET /api/verify/[wallet]` | Compare the index with the chain |
| `POST /api/verify/[wallet]` | Index what's missing |
| `POST /api/send` | Relay a wallet-signed transaction |
| `GET /api/settle` | Score open calls now (for a cron) |
| `GET /api/health` | Status of the database, RPC, Phoenix, ledger program and platform builder |

Add `?demo=1` to a read to include seeded demo rows. The UI overprints those rows DEMO.

## Run it locally

You need Node 20.9 or newer and pnpm. First install dependencies:

```bash
pnpm install
```

Optionally copy the example environment file:

```bash
cp .env.example .env.local
```

Then start the dev server:

```bash
pnpm dev
```

Every variable is optional, and [.env.example](.env.example) documents each one. With none set, the app uses Solana's public mainnet RPC, Phoenix's public API and a local PGlite database. The public RPC rate-limits hard, so set `SOLANA_RPC_URL` to a dedicated endpoint for anything beyond a quick look.

**Demo data.** To see the scoreboard before any real calls exist, seed 16 demo calls; 3 of them stay open for a week, so the copy ticket has something to show. Each entry is the close of the real Phoenix one-minute mark bar at its stamp minute, and outcomes are scored against real Phoenix price history. Stop the dev server first, because PGlite allows only one process at a time:

```bash
pnpm tsx scripts/seed-demo.ts
```

Then open any page with `?demo=1`.
- Demo rows are flagged in the database, hidden unless you ask for them, and overprinted DEMO wherever they appear. Their wallets and signatures are fake.
- `--clear` removes them. `--refresh` reseeds and restarts the open calls' week. `--check` exits 1 when fewer than 2 open calls will last the next 24 hours.
- With `DATABASE_URL` set, the script refuses to run unless you also pass `--allow-database-url`.

**Checks.** Type-check, run the unit tests and lint:

```bash
pnpm exec tsc --noEmit
```

```bash
pnpm exec vitest run
```

```bash
pnpm lint
```

Build, then check that the intro's libraries stayed out of the product's bundles:

```bash
pnpm build && node scripts/check-boundary.mjs
```

**Mainnet dry runs.** `scripts/simulate.ts` builds exactly what the API would return for a call, a copy or a builder registration, then simulates it on mainnet. It never signs or sends anything. For example:

```bash
pnpm tsx scripts/simulate.ts call --wallet <a pubkey holding some SOL>
```

**The Lean program** needs elan and cargo to build:

```bash
sh programs/receipts-ledger/scripts/build.sh
```

## Deploy

1. **Database.** Create a Postgres database and set `DATABASE_URL`.
2. **App.** Deploy the Next.js app to any Node host. Then set:
   - `SOLANA_RPC_URL` to a dedicated mainnet RPC;
   - `NEXT_PUBLIC_SITE_URL` to the public origin, which share links and cards use.

   The same deployment serves two hosts. The apex shows the intro at `/`. A host that begins `app.` shows the product at `/` (a rewrite to `/app`). On the `app.` host, set `NEXT_PUBLIC_INTRO_URL` to the apex origin so the nav's intro links go back there. Each document request for `/c/<id>` reads the store once, so a receipt that doesn't exist answers 404.
3. **Settlement.** Calls settle when they are read. To keep scores current when nobody is browsing, have a cron call `GET /api/settle` once a minute.
4. **Platform builder (optional).** Copies of callers who aren't builders route through the platform's Flight builder. Generate its key:
   ```bash
   pnpm tsx scripts/gen-keys.ts
   ```
   Dry-run the registration:
   ```bash
   pnpm tsx scripts/flight-register.ts
   ```
   Send it:
   ```bash
   pnpm tsx scripts/flight-register.ts --send
   ```
   Then set `PHOENIX_BUILDER_AUTHORITY` to the builder's public key. The key file stays in `.keys/`, which is gitignored and never read by the app.
5. **Ledger (optional).** Deploy the program by following [its deploy steps](programs/receipts-ledger/README.md#deploy), then set `NEXT_PUBLIC_RECEIPTS_PROGRAM_ID`.
6. **Demo rows (optional).** To show demo calls on a Postgres deploy, seed with the flag, and run the check before each start so a host whose open demo calls have expired refuses to start:
   ```bash
   pnpm tsx scripts/seed-demo.ts --refresh --allow-database-url
   ```
   ```bash
   pnpm tsx scripts/seed-demo.ts --check --allow-database-url && pnpm start
   ```

## What you trust, and what you don't

You don't have to trust Receipts for:
- **What was called, and when.** The caller signed it, and the slot and block time come from Solana.
- **The score.** It is a pure function of the call and Phoenix's candles, so anyone can rerun it.
- **Completeness.** A scorecard is every call the wallet has made, losers included, and `/api/verify` rebuilds it from the chain.

You do trust:
- **Phoenix's mark price and candles.** They are the reference price for entries and outcomes.
- **The index, between verifications.** It is a cache of the chain; `/api/verify` checks it.
- **lean-svm's lowering and memory model**, for the ledger. See the ledger's [trust base](programs/receipts-ledger/README.md#what-the-proofs-do-not-cover-trust-base).
- **Unaudited code.** Nothing here has been audited.

Known limits:
- **One wallet per scorecard.** Someone can spread calls across many wallets and promote only the winners. Receipts makes each wallet's record complete, but it can't tie wallets to a person.
- **Unlevered scores.** They ignore fees and funding, so they measure the call, not anyone's account.
- **Region.** Phoenix isn't available to persons in the US or other restricted regions.

## Status

As of 5 December 2026:
- **Done:** the app runs locally against live Phoenix and Solana mainnet data, with 1,023 unit tests in 58 files. They cover calls, scoring, scorecards, the leaderboard, share cards, copying, builder registration, verification and the intro.
- **Done:** the intro: a scroll-driven three.js scene with still frames for reduced motion.
- **Done:** the Lean ledger, with 25 theorems, LiteSVM tests and an end-to-end run on a local validator.
- **Not yet:**
  - No real call has been posted from a live wallet, so the copy and builder flows haven't run end to end with real funds.
  - The ledger isn't deployed: devnet is waiting on faucet SOL.
  - The platform builder isn't registered.
