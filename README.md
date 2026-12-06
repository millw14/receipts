# Receipts

**Trade calls, stamped on Solana at Phoenix's mark price. Receipts, or it didn't happen.**

A caller signs one Solana transaction that says what they are calling. Receipts prices it at Phoenix's mark for that slot, scores it on Phoenix's own candles, and gives it a link and a share card nobody can edit; anyone who reads it can copy the trade on Phoenix perps in one tap.

Built on [Phoenix](https://phoenix.trade) perps for the Solana Foundation's Perps & Prediction Markets hackathon (December 2026).

## Try it

| Link | What you see |
|---|---|
| [pullreceipts.trade](https://pullreceipts.trade) | The intro: a scroll-driven 3D paper world that follows one example call from signature to score to copy |
| [pullreceipts.trade/?autoplay=1](https://pullreceipts.trade/?autoplay=1) | The same intro as a hands-free tour of about 75 s. Scrolling, clicking or pressing a key takes over |
| [pullreceipts.trade/app](https://pullreceipts.trade/app) | The product: the tape of calls, newest first |
| [pullreceipts.trade/leaderboard](https://pullreceipts.trade/leaderboard) | Callers ranked by return, win rate, followers or number of calls |

To make a call, open `/new` with a Solana wallet that holds a little SOL for the fee. Each receipt lives at `/c/<id>` and each caller's scorecard at `/u/<wallet>`. While the live tape holds fewer than six calls, seeded example rows follow the live ones, overprinted DEMO (see [the honesty model](#the-honesty-model)).

## How Phoenix is used

Phoenix is the price, the score and the venue. The server talks to Phoenix's perps REST API (`PHOENIX_API_URL`, default `https://perp-api.phoenix.trade`) and to the Rise SDK (`@ellipsis-labs/rise`).

- **Mark price at the call's slot.** When a call is indexed, the server polls Phoenix's mark price (`/v1/market/<symbol>/mark-price`, which reports the slot it was read at) for a reading at or after the call transaction's slot. That reading is the entry, and the receipt prints its slot. If no such reading comes back within a few seconds, or the call is indexed more than 90 seconds after its block time, the entry is the close of Phoenix's one-minute mark candle for that minute. See `priceEntry` in [`receipts.ts`](src/lib/server/receipts.ts) and [`phoenix.ts`](src/lib/server/phoenix.ts).
- **One-minute mark candles for the score.** Calls settle on Phoenix's one-minute mark-price candles (`/v1/candles_v2`) and nothing else. The scorer, [`score.ts`](src/lib/server/score.ts), is a pure function, so anyone can rerun it on the same candles. The receipt page reads the candle of the stamp minute again and shows the entry inside its high and low.
- **Copy on Phoenix perps, with the target and stop attached.** Copy builds one Phoenix isolated-margin market order (`/v1/ix/place-isolated-market-order-enhanced`). The call's target and stop ride on it as full-position trigger orders, with worst-case slippage `TAKE_TRIGGER_SLIPPAGE_PCT` (1 % by default), and an `RCPT1` take memo makes the copy traceable on-chain. A first-time trader first gets Phoenix account registration and a USDC deposit through the Rise SDK, one wallet prompt each. See [`take.ts`](src/lib/server/take.ts).
- **Flight builder codes and the builder fee.** Each copy is routed through a Phoenix Flight builder:
  - the caller's own builder, if they registered one (one click on their scorecard, [`builders.ts`](src/lib/server/builders.ts));
  - otherwise the platform builder in `PHOENIX_BUILDER_AUTHORITY`, if it is set and active;
  - otherwise none, and the order carries no builder fee.

  The ticket shows the builder fee before you sign (5 bps of notional by default; registration refuses a fee above Flight's on-chain cap) and says when it goes to the caller. See [`flight.ts`](src/lib/server/flight.ts) and [`TakePanel.tsx`](src/components/call/TakePanel.tsx).
- **Markets.** The composer lists Phoenix's markets with their live marks, and the receipt page shows the live mark beside an open call (`/v1/view/exchange/markets`, `/v1/markets/stats/latest`).

## How Solflare is used

Receipts never holds a key. The server builds and simulates every call, copy and builder registration, the user signs it in their own wallet, and `/api/send` relays it. Solflare is reached through standard Solana wallet plumbing; there is no Solflare-specific SDK.

- **Wallet adapter.** [`Providers.tsx`](src/components/Providers.tsx) mounts `@solana/wallet-adapter-react`'s `WalletProvider` with no adapter list: Solflare, Phantom and Backpack register themselves through the Wallet Standard. [`tx.ts`](src/lib/client/tx.ts) signs with the adapter's `signTransaction` and `signAllTransactions`.
- **Deep link into Solflare's in-app browser.** On a phone with no wallet in the browser, the wallet sheet ([`WalletModal.tsx`](src/components/wallet/WalletModal.tsx)) offers "Open in Solflare". It reopens the current page inside Solflare through `https://solflare.com/ul/v1/browse/<url>?ref=<origin>` (`solflareBrowse` in [`links.ts`](src/lib/client/links.ts)). Where no wallet is installed on desktop, the sheet links to Solflare's download page.
- **Sign-in copy.** The intro names Solflare first. Its hero strap reads `PRICES FROM PHOENIX · SIGNED IN YOUR WALLET · SCORED FROM CHAIN`, the composer card's footer prints `SIGN IN SOLFLARE · PHANTOM · BACKPACK`, and the FAQ answer to "Do you hold my funds?" ends "Works in Solflare's in-app browser on mobile." See [`copy.ts`](src/intro/copy.ts).

## World

Roadmap, not integration: no World code ships. Each wallet's record is complete, losers included; tying wallets to one human is the next step, and World ID is the way we'd do it. It isn't built yet.

## The honesty model

Receipts counts only what it can show.

- **The caller signs the call.** A call is an `RCPT1` memo in a transaction the caller signs and pays for, with a market, a side, an optional target and stop, a horizon (4h, 24h, 3d or 7d) and a note:
  ```
  RCPT1 {"m":"SOL","d":"long","tp":180,"sl":140,"h":86400,"n":"breakout retest"}
  ```
  The server indexes a call by reading its transaction back from the chain, so what gets indexed is what was signed, and the time and slot are Solana's.
- **Entry rules.** The caller never types an entry. It is Phoenix's mark at or after the call's slot, as described above. When the call is built, a target or stop must sit on the correct side of the mark and at least 0.25 % away from it (`MIN_LEVEL_DISTANCE_PCT`).
- **Voids.** If the entry lands beyond the call's own target or stop (a call confirmed late into a fast move, say), the call closes at once, flat at 0 %, and counts as a non-win.
- **No look-back scoring.** Only candles that open at or after the call's block time and close by its expiry count; a candle that straddles the receipt is skipped.
  - The first candle to touch the target or the stop settles the call. If one candle touches both, the stop wins.
  - A stop that gaps exits at the candle's open. A target exits exactly at the target.
  - If nothing is touched by expiry, the call closes at the last candle's close.
  - Returns are unlevered: `(exit − entry) / entry` for a long, the reverse for a short.
- **EXAMPLE and DEMO tags.**
  - The intro's story follows an example call, tagged EXAMPLE wherever its numbers print; the slot and mark beside it are live.
  - Seeded demo rows ([`seed-demo.ts`](scripts/seed-demo.ts): fake wallets and signatures, entries and outcomes from real Phoenix candles) are overprinted DEMO wherever they appear.
  - With no flag, they show only while the live tape holds fewer than six calls, after every live row, under a rule that reads "Seeded rows, overprinted DEMO. Not real calls." They never rank, sort or count with a live call. `?demo=0` hides them; `?demo=1` mixes them in by time.
  - On a demo row, the checks that need the chain say "Seeded demo row · not on chain" instead of passing.
- **Verify from chain.**
  - Every receipt shows its checks: signed by the caller on Solana (with Solscan and Explorer links), the entry inside Phoenix's one-minute mark candle for that minute, the candle that touched first, and where the record is rebuilt from.
  - Every live scorecard has a **Verify from chain** button. `GET /api/verify/<wallet>` scans up to 5,000 of the wallet's recent signatures (`VERIFY_MAX_PAGES`) for `RCPT1` call memos the wallet paid for and signed, and reads its ledger pages when the ledger is on. It compares them with the index and lists missing, extra and mismatched calls. `POST` indexes what is missing.
  - The database is only a cache; the chain is the record.

## The ledger: Lean 4, with proofs

Memos prove what was said and when. The ledger goes further. Each caller owns an append-only account, written by a Solana program in Lean 4. The program is compiled to sBPF v3 with toly's [lean-svm](https://github.com/aeyakovenko/lean-svm). It carries 25 machine-checked theorems with no `sorry`, and [`scripts/check-axioms.sh`](programs/receipts-ledger/scripts/check-axioms.sh) shows each one rests only on Lean's three standard axioms. Among them:

| Theorem | What it guarantees |
|---|---|
| `post_append_only` | Posting a call never changes a byte of an earlier one. |
| `post_frame` | A post writes the new entry and the count, and nothing else anywhere in memory. |
| `post_stamps_clock`, `post_rejects_fake_clock` | The time and slot come from Solana's Clock sysvar. A forged clock account makes the post fail. |
| `post_rejects_not_authority` | Only the ledger's owner can post to it. |
| `init_rejects_reinit` | A ledger can't be wiped and started over. |
| `entrypoint_ok` | Every transaction the program accepts is one of its two instructions, so the theorems cover the whole program. |

[programs/receipts-ledger/README.md](programs/receipts-ledger/README.md) has the account layout, every theorem, the trust base, the tests and the deploy steps. The intro's proof section reads these statements straight out of [Ledger.lean](programs/receipts-ledger/Receipts/Ledger.lean) at build time, so it always shows the code that ships.

The ledger is optional:
- **`NEXT_PUBLIC_RECEIPTS_PROGRAM_ID` unset:** calls are memo-only.
- **Set:** a caller's first call also opens their ledger page. That costs about 0.0296 SOL of rent on mainnet, locked for good because no instruction can close a ledger. The composer shows this cost before the wallet prompt.
- **Page unusable** (full, or pre-funded by someone to block it): the call still goes out memo-only.

## Architecture

- **App:** Next.js 16 (App Router, Cache Components), React 19, Tailwind CSS 4. [`src/app/(app)/`](<src/app/(app)>) holds the product: `/app` (the tape), `/new`, `/c/[id]` (a receipt), `/u/[wallet]` (a scorecard) and `/leaderboard`. Share cards are `opengraph-image.tsx` routes rendered with `next/og`.
- **Server:** [`src/lib/server/`](src/lib/server) holds Phoenix, Solana RPC, the memo format, scoring, settlement, Flight and the store. [`src/lib/types.ts`](src/lib/types.ts) is the API contract both sides import.
- **Wallet side:** [`src/lib/client/`](src/lib/client) holds the API client, signing and relay; [`src/components/`](src/components) and [`src/design/`](src/design) hold the product UI.
- **Solana:** `@solana/kit` on the server and the wallet adapter in the browser. `/api/send` relays only Receipts transactions (an `RCPT1` memo, Phoenix or Flight) and rebroadcasts them until they confirm.
- **Data:** Postgres when `DATABASE_URL` is set, otherwise embedded [PGlite](https://pglite.dev) in `.data/pglite`. Migrations run on first connection.
- **Intro:** [`src/intro/`](src/intro) (the DOM layer: copy, cards, autoplay, hand-off into the app) and [`src/stage/`](src/stage) (the three.js scene). three.js, GSAP and Lenis load on the home page only; [`scripts/check-boundary.mjs`](scripts/check-boundary.mjs) fails if any of them reaches a product route's bundle. With reduced motion, or on a low-end device, the intro shows the still frames in [`public/intro/stills/`](public/intro/stills).
- **Host split:** [`src/proxy.ts`](src/proxy.ts) rewrites `/` to `/app` on a host that begins `app.`, and answers 404 for a receipt that doesn't exist.
- **Ledger:** [`programs/receipts-ledger/`](programs/receipts-ledger) (Lean source, proofs, LiteSVM tests, deploy scripts) and its TypeScript client, [`src/lib/ledger.ts`](src/lib/ledger.ts).
- **Scripts:** [`scripts/`](scripts) holds key generation, Flight registration, mainnet simulation, the demo seed, the intro stills and the bundle-boundary check.

<details>
<summary>API routes</summary>

| Route | What it does |
|---|---|
| `GET /api/markets` | Phoenix markets with live marks |
| `GET /api/calls` | The feed. Filters: `?caller`, `?market`, `?status=open\|settled`, `?limit`, `?cursor`, `?demo=0\|1` |
| `GET /api/calls/[id]` | One call, with its copies and candles |
| `POST /api/calls/build` | Build and simulate a call transaction |
| `POST /api/calls/confirm` | Index a landed call by its signature |
| `GET /api/callers/[wallet]` | A scorecard: stats and calls |
| `GET /api/leaderboard` | Callers ranked by `?sort=return\|winrate\|followers\|calls` |
| `GET /api/candles/[symbol]` | Phoenix mark-price candles |
| `GET /api/intro` | The intro's one payload: live mark and slot, the board, the featured receipt |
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

</details>

## Run it locally

You need Node 20.9 or newer and pnpm. Install, optionally copy the example environment, and start the dev server:

```bash
pnpm install
```

```bash
cp .env.example .env.local
```

```bash
pnpm dev
```

Every variable is optional, and [.env.example](.env.example) documents each one. With none set, the app uses Solana's public mainnet RPC, Phoenix's public API and a local PGlite database. The public RPC rate-limits hard, so set `SOLANA_RPC_URL` to a dedicated endpoint for anything beyond a quick look.

**Demo data.** To see the board before any real calls exist, seed about 18 demo calls by five example callers; 3 of them stay open for a week, so the copy ticket has something to show. Each entry is the close of the real Phoenix one-minute mark candle at its stamp minute, and outcomes are scored against real Phoenix price history. Stop the dev server first, because PGlite allows only one process at a time:

```bash
pnpm tsx scripts/seed-demo.ts
```

- Demo rows are flagged in the database and overprinted DEMO wherever they appear. Their wallets and signatures are fake.
- `--clear` removes them. `--refresh` reseeds and restarts the open calls' week. `--check` exits 1 when fewer than 2 open calls will last the next 24 hours.
- With `DATABASE_URL` set, the script refuses to run unless you also pass `--allow-database-url`.

**Mainnet dry runs.** `scripts/simulate.ts` builds exactly what the API would return for a call, a copy or a builder registration, then simulates it on mainnet. It never signs or sends anything. For example:

```bash
pnpm tsx scripts/simulate.ts call --wallet <a pubkey holding some SOL>
```

**The Lean program** needs elan and cargo to build:

```bash
sh programs/receipts-ledger/scripts/build.sh
```

## Deploy

1. **Database.** Create a Postgres database and set `DATABASE_URL`. A transaction-pooler URL works, because the app turns prepared statements off.
2. **App.** Deploy the Next.js app to any Node host, then set:
   - `NEXT_PUBLIC_SITE_URL=https://pullreceipts.trade`, the public origin that share links, share cards and `og:` tags use. `NEXT_PUBLIC_*` values are baked in at build time, so set it before building; a production build warns when it is missing or local.
   - `SOLANA_RPC_URL` to a dedicated mainnet RPC.

   The same deployment can serve two hosts. The apex shows the intro at `/`; a host that begins `app.` shows the product at `/`. On the `app.` host, set `NEXT_PUBLIC_INTRO_URL` to the apex origin so the nav's intro links go back there.
3. **Settlement.** Calls settle when they are read. To keep scores current when nobody is browsing, call `GET /api/settle` once a minute; [`vercel.json`](vercel.json) schedules exactly that on Vercel.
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
6. **Demo rows (optional).** To show example rows on a Postgres deploy, seed with the flag, and run the check before each start so a host whose open demo calls have expired refuses to start:
   ```bash
   pnpm tsx scripts/seed-demo.ts --refresh --allow-database-url
   ```
   ```bash
   pnpm tsx scripts/seed-demo.ts --check --allow-database-url && pnpm start
   ```

## Tests

The suite is <!-- FREEZE: test count --> Vitest unit tests. They cover the memo format, entry pricing and voids, scoring, verification, the relay, copy-ticket maths, the leaderboard's example rows, share cards, the demo seed, the ledger client and the intro.

Type-check, test and lint:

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

The ledger has its own LiteSVM suite and an end-to-end run on a local validator; see [its tests](programs/receipts-ledger/README.md#tests).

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
- **One wallet per scorecard.** Someone can spread calls across many wallets and promote only the winners. Receipts makes each wallet's record complete, but it can't tie wallets to a person; that is the World ID roadmap item above.
- **Unlevered scores.** They ignore fees and funding, so they measure the call, not anyone's account.
- **Region.** Phoenix isn't available to persons in the US or other restricted regions.

## Status

<!-- FREEZE: status, update at submission -->
- **Built:** calls, receipts, scoring, scorecards, the leaderboard, share cards, Copy with attached triggers, builder registration and verification, against live Phoenix data and Solana mainnet. `scripts/simulate.ts` builds and simulates each transaction type on mainnet.
- **Built:** the intro, a scroll-driven three.js scene with still frames for reduced motion and a `?autoplay=1` tour.
- **Built:** the Lean ledger, with 25 theorems, LiteSVM tests and an end-to-end run on a local validator.
- **Not yet:**
  - Copy and builder registration have not run end to end with real funds.
  - The ledger program is not deployed, so calls on the public site are memo-only.
  - Until a platform builder is registered and `PHOENIX_BUILDER_AUTHORITY` is set, copies of callers who are not builders themselves carry no builder fee.
