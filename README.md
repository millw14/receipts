# Receipts

**Trade calls, stamped on Solana at Phoenix's mark price. Receipts, or it didn't happen.**

A caller signs one Solana transaction, in Solflare or any Solana wallet, that says what they are calling. Receipts prices it at Phoenix's mark price when it lands, scores it on Phoenix's one-minute candles, and gives it a link and a share card nobody can edit. Anyone who reads it can copy the trade on Phoenix perps, target and stop attached, and a caller who registers a Phoenix Flight builder code earns the builder fee on each copy.

![A still from the Receipts intro: a paper tape printed RECEIPTS, TRADE CALL](public/intro/stills/K5-d.webp)

Built on [Phoenix](https://phoenix.trade) perps for the Solana Foundation's Perps & Prediction Markets hackathon (December 2026).

## Try it

| Link | What you see |
|---|---|
| [pullreceipts.trade](https://pullreceipts.trade) | The intro: a scroll-driven 3D paper world that follows one example call from signature to score to copy |
| [pullreceipts.trade/?autoplay=1](https://pullreceipts.trade/?autoplay=1) | The same intro as a hands-free tour of about 75 s. Scrolling, clicking or pressing a key takes over |
| [pullreceipts.trade/app](https://pullreceipts.trade/app) | The product: the tape of calls, newest first |
| [pullreceipts.trade/leaderboard](https://pullreceipts.trade/leaderboard) | Callers ranked by total return, win rate, average per call or volume copied onto Phoenix |

To make a call, open `/new` with Solflare or any Solana wallet holding a little SOL for the fee. Each receipt lives at `/c/<id>` and each caller's scorecard at `/u/<wallet>`. While the live tape holds fewer than six calls, seeded example rows follow the live ones, overprinted DEMO (see [the honesty model](#the-honesty-model)).

Receipts supports current Chrome, Firefox, Safari and Edge, and Safari on iOS 16.4 or newer.

### For the judges

| Judge | Where to look | What is claimed |
|---|---|---|
| Phoenix | A receipt's **Copy on Phoenix** ticket and a scorecard's **Earn from your calls** card | Entries and scores come from Phoenix's mark; a copy is a Phoenix isolated order, routed through a Flight builder code when one is registered |
| Solflare | The wallet sheet, on desktop or a phone | Every call, copy and builder registration is signed in your own wallet; on a phone, **Open in Solflare** reopens the page inside Solflare |
| World | The intro FAQ "Can't someone just use ten wallets?" | Roadmap only; no World code ships |

## Status

<!-- FREEZE: status, update at submission -->
- **Built, against live Phoenix data and Solana mainnet:** calls, receipts, scoring, scorecards, the leaderboard, share cards, verification, Copy with attached triggers and builder registration. [`scripts/simulate.ts`](scripts/simulate.ts) builds and simulates each transaction type on mainnet. The intro is built too, with still frames for reduced motion and a `?autoplay=1` tour.
- **Live on mainnet:** real calls signed in a wallet and stamped on Solana, for example [`/c/2zqSgaGUR1cc`](https://pullreceipts.trade/c/2zqSgaGUR1cc). Each caller's scorecard has **Verify from chain**.
- **Not yet run with real funds:** Copy and builder registration. No platform builder is registered yet, so a copy of a caller who isn't a builder carries no builder fee.
- **Built and tested, not deployed:** the Lean ledger (LiteSVM tests and a local-validator run). Calls on the public site are memo-only.
- **Roadmap:** World ID ([below](#world)).

## How Phoenix is used

Phoenix is the price, the score and the venue, and Receipts sends it traders: every shared receipt ends in **Copy on Phoenix**, and a first-time trader is onboarded inside the ticket. The server talks to Phoenix's perps REST API (`https://perp-api.phoenix.trade` by default) and uses the Rise SDK (`@ellipsis-labs/rise`) for deposits and Flight builder lookups.

- **Entry: Phoenix's mark when the call lands.** When a call is indexed, normally seconds after it confirms, the server reads Phoenix's mark price (`/v1/market/<symbol>/mark-price`) up to six times, 0.7 s apart, and takes the first reading whose update slot is at or after the call transaction's slot. That reading is the entry (the receipt prints its slot) if it is at most 25 slots (about 10 s) after the call's and is read before the call's minute closes. Otherwise the entry is the close of Phoenix's one-minute mark candle for the call's minute, so the time a confirm is posted cannot pick the entry. Either way, no scored candle has begun before the entry is locked: scoring starts at the minute after the call's. See `priceEntry` and `liveEntryCounts` in [`receipts.ts`](src/lib/server/receipts.ts).
- **Score: Phoenix's one-minute mark candles.** Calls settle on Phoenix's one-minute candles (`/v1/candles_v2`), read from their mark-price fields (the trade fields only when a candle has no mark fields). The scorer, [`score.ts`](src/lib/server/score.ts), is a pure function, so anyone can rerun it on the same candles.
- **Copy: one Phoenix isolated order, target and stop attached.** Copy builds a Phoenix isolated-margin market order (`/v1/ix/place-isolated-market-order-enhanced`). The call's target and stop ride on it as full-position trigger orders with 1 % worst-case slippage by default, and an `RCPT1` take memo makes the copy traceable on-chain. See [`take.ts`](src/lib/server/take.ts).
- **New traders are onboarded in the ticket.** For a first-time Phoenix trader, one wallet approval signs Phoenix's account registration (built by `/v1/exchange/build-register-ixs`; Phoenix's onboarder co-signs when `/api/send` hands it to `/v1/exchange/send-register-ixs`) together with the USDC margin deposit (Rise SDK). A second approval places the order. An existing trader short of collateral approves a deposit, then the order.
- **The ticket is priced from Phoenix.** The estimated entry walks Phoenix's order book (`/v1/view/orderbook`) for the size, maximum leverage comes from the market's leverage tiers, and the taker fee uses the trader's own fee multiplier (`/v1/trader/state`). The Phoenix fee and the builder fee print on separate lines. Once the order is built, the liquidation estimate is the one Phoenix returns with it.
- **Flight builder codes.** Each copy is routed through a Phoenix Flight builder:
  - the caller's own builder, if they registered one from their scorecard ([`builders.ts`](src/lib/server/builders.ts));
  - otherwise the platform builder in `PHOENIX_BUILDER_AUTHORITY`, if it is set and active;
  - otherwise none, and the order carries no builder fee.

  The ticket shows the builder fee before you sign (5 bps of notional by default; registration refuses a fee above Flight's on-chain cap) and says when it goes to the caller. See [`flight.ts`](src/lib/server/flight.ts) and [`TakePanel.tsx`](src/components/call/TakePanel.tsx).
- **Copies are counted.** A copy is indexed only if its transaction calls Phoenix or Flight and carries the take memo, signed by its fee payer. The receipt lists who copied it, and the leaderboard can rank callers by copied volume (Flight's logged amount for a routed copy, else the ticket's margin × leverage). After a copy, **Manage on Phoenix** opens the market in Phoenix's own app.
- **Markets.** The composer lists Phoenix's markets with live marks (`/v1/view/exchange/markets`, `/v1/markets/stats/latest`).

## How Solflare is used

Every call, copy and builder registration is a transaction you sign in your own wallet; Receipts never holds a key. The server builds each one and simulates it (all but the deposit bundled with Phoenix onboarding), the wallet signs it, and `/api/send` relays it. Solflare connects through the Wallet Standard, so no Solflare-specific SDK is needed.

- **From a shared link to a signed copy.** A receipt shared on X usually opens in X's in-app browser, where no wallet lives. **Connect wallet to copy** opens the wallet sheet ([`WalletModal.tsx`](src/components/wallet/WalletModal.tsx)), which offers **Open in Solflare** beside Open in Phantom. It reopens that same receipt inside Solflare's in-app browser (`https://solflare.com/ul/v1/browse/<url>?ref=<origin>`, `solflareBrowse` in [`links.ts`](src/lib/client/links.ts)), ready to sign. The sheet offers this on iPhone and in in-app browsers; in Android Chrome the wallet adapter offers Mobile Wallet Adapter instead.
- **One approval for Phoenix setup.** A first-time trader's Phoenix registration and USDC deposit reach the wallet as one `signAllTransactions` request ([`tx.ts`](src/lib/client/tx.ts)); the order is the second approval.
- **Wallet adapter.** [`Providers.tsx`](src/components/Providers.tsx) mounts `WalletProvider` with no adapter list, so Solflare, Phantom and Backpack register themselves through the Wallet Standard. With no wallet on desktop, the sheet links to each one's download page.
- **Named in the intro.** The composer card in the intro's first beat prints `SIGN IN SOLFLARE · PHANTOM · BACKPACK`, and the FAQ answer to "Do you hold my funds?" ends "Works in Solflare's in-app browser on mobile." See [`copy.ts`](src/intro/copy.ts).

## World

Roadmap, not integration: no World code ships.

The gap: each wallet's record is complete, losers included, but one person can run many wallets and promote the lucky one. Ten wallets making four coin-flip calls each have about a 48 % chance that at least one shows a perfect 4-for-4.

How we'd close it (not built): a caller verifies with World ID on their scorecard. World ID gives the same nullifier each time one person verifies for the same app and action, so Receipts could accept one verified scorecard per human and add a verified-humans filter to the leaderboard. A wallet without World ID would work as it does today.

## The honesty model

Receipts counts only what it can show.

- **The caller signs the call.** A call is an `RCPT1` memo in a transaction the caller signs and pays for, with a market, a side, an optional target and stop, a horizon (4h, 24h, 3d or 7d) and a note:
  ```
  RCPT1 {"m":"SOL","d":"long","tp":180,"sl":140,"h":86400,"n":"breakout retest"}
  ```
  The server indexes a call by reading its transaction back from the chain and keeping only an `RCPT1` memo signed by the fee payer, so what gets indexed is what was signed, and the time and slot are Solana's.
- **Entry rules.** The caller never types an entry. It is Phoenix's mark, as described above. When Receipts builds the call, a target or stop must sit on the correct side of the mark, at least 0.25 % away from it (`MIN_LEVEL_DISTANCE_PCT`) and within 20x of it either way (no more than 20 times the mark, no less than a twentieth), and the market must be trading.
- **Flat at 0 %, a non-win.** The same rules run again on every call that enters the index, including calls indexed straight from chain (`/api/calls/confirm`, and Verify's repair) and calls priced later from the minute candle, this time against the call's own entry. If the entry already lies at or beyond the call's target or stop (a call confirmed late into a fast move, say), a level fails the check against the entry, or Phoenix reports the market as not trading, the call is still indexed but closes at once, flat at 0 %, and counts as a settled non-win. See `flatReason` in [`score.ts`](src/lib/server/score.ts).
- **No look-back scoring.** Only candles that open at or after the minute after the call's minute, and close by its expiry, count. The call's own minute candle, which holds the entry, is never scored, even when the block time falls exactly on the minute. See `firstScoredMs` in [`score.ts`](src/lib/server/score.ts).
  - The first candle to touch the target or the stop settles the call. If one candle touches both, the stop wins.
  - A stop that gaps exits at the candle's open. A target exits exactly at the target.
  - If nothing is touched by expiry, the call closes at the last candle's close. With no candle data at all for the horizon, it closes flat.
  - Returns are unlevered: `(exit − entry) / entry` for a long, the reverse for a short.
- **EXAMPLE and DEMO tags.**
  - The intro's story follows an example call, tagged EXAMPLE wherever its numbers print; the HUD's slot and SOL mark are the live ones.
  - Seeded demo rows ([`seed-demo.ts`](scripts/seed-demo.ts): fake wallets and signatures, entries and outcomes from real Phoenix candles) are overprinted DEMO wherever they appear.
  - By default they show only while the live tape holds fewer than six calls, after every live row, under a rule that reads "Seeded rows, overprinted DEMO. Not real calls." They never rank, sort or count with a live call. `?demo=0` hides them. `?demo=1`, or `SHOW_DEMO=1` on the server (which also overrides `?demo=0`), mixes them in by time, and demo callers then rank beside live ones.
  - On a demo row, the checks that need the chain say "Seeded demo row · not on chain" instead of passing.
- **Verify from chain.**
  - Every receipt shows its checks: signed by the caller on Solana (with Solscan and Explorer links), the entry against the high and low of Phoenix's one-minute candle for the stamp minute, the candle that touched first, and where the record is rebuilt from.
  - Every live scorecard has a **Verify from chain** button. `GET /api/verify/<wallet>` scans up to 5,000 of the wallet's recent signatures (`VERIFY_MAX_PAGES`) for `RCPT1` call memos the wallet paid for and signed, and reads its ledger pages when the ledger is on. It compares each call's signed fields (market, side, target, stop, horizon, note) with the index and lists missing, extra and mismatched calls; `POST` indexes what is missing. It does not recompute entries or outcomes.
  - **Confirming one call indexes the wallet's others.** Anyone can post a call's signature to `/api/calls/confirm`, so a wallet could confirm only its winners. Each confirm that indexes a new call therefore also sweeps that wallet after the response (`sweepWallet` in [`receipts.ts`](src/lib/server/receipts.ts)): every call the wallet paid for and signed that the index lacks is indexed, through the same rules. Losers are indexed along with the winner.
  - The signed calls are on the chain. The database holds them, plus the entries and scores computed from Phoenix.

## The ledger: Lean 4, with proofs

Memos prove what was said and when. The ledger goes further. Each caller owns an append-only account, written by a Solana program in Lean 4. The program is compiled to sBPF v3 with toly's [lean-svm](https://github.com/aeyakovenko/lean-svm). [Ledger.lean](programs/receipts-ledger/Receipts/Ledger.lean) proves 41 theorems, 25 of them the headline statements listed in [`scripts/Axioms.lean`](programs/receipts-ledger/scripts/Axioms.lean), and the source has no `sorry`, `axiom` or `native_decide`. [`scripts/check-axioms.sh`](programs/receipts-ledger/scripts/check-axioms.sh) shows each of the 25 rests only on Lean's three standard axioms. Among them:

| Theorem | What it guarantees |
|---|---|
| `post_append_only` | Posting a call never changes a byte of an earlier one. |
| `post_frame` | A post writes the new entry and the count, and nothing else anywhere in memory. |
| `post_stamps_clock`, `post_rejects_fake_clock` | The time and slot come from Solana's Clock sysvar. A forged clock account makes the post fail. |
| `post_rejects_not_authority` | Only the ledger's owner can post to it. |
| `init_rejects_reinit` | A ledger can't be wiped and started over. |
| `entrypoint_ok` | Every successful run of the program is one of its two instructions, so the theorems cover the whole program. |

[programs/receipts-ledger/README.md](programs/receipts-ledger/README.md) has the account layout, every theorem, the trust base, the tests and the deploy steps. The intro's proof section reads these statements straight out of Ledger.lean at build time, so it always shows the code that ships.

The ledger is optional, and not deployed yet:
- **`NEXT_PUBLIC_RECEIPTS_PROGRAM_ID` unset:** calls are memo-only.
- **Set:** a caller's first call also opens their first ledger page, which holds 64 calls; calls 65, 129 and 193 each open the next page. Each page costs about 0.0296 SOL of rent on mainnet, locked for good because no instruction can close a ledger. The composer shows the rent before the wallet prompt.
- **No usable page:** the server checks four pages and skips one that is full or blocked (pre-funded by someone else). When none of the four is usable, the call goes out memo-only.

## What you trust, and what you don't

You don't have to trust Receipts for:
- **What was called, and when.** The caller signed it, and the slot and block time come from Solana.
- **The score's arithmetic.** It is a pure function of the entry and Phoenix's candles, so anyone can rerun it.
- **Which calls exist.** `/api/verify` checks the index against the wallet's signed memos on chain, losers included.

You do trust:
- **Phoenix's mark price and candles.** They are the reference price for entries and outcomes.
- **Receipts' entry reading.** A live-mark entry is the server's reading of Phoenix's mark at index time, within 25 slots of the call and inside its minute. The receipt can check it only against the range of the stamp minute's candle, and verify doesn't recompute it.
- **lean-svm's lowering and memory model**, for the ledger. See the ledger's [trust base](programs/receipts-ledger/README.md#what-the-proofs-do-not-cover-trust-base).
- **Unaudited code.** Nothing here has been audited.

Known limits:
- **One wallet per scorecard.** Someone can spread calls across many wallets and promote only the winners. Receipts makes each wallet's record complete, but it can't tie wallets to a person; that is the [World ID roadmap item](#world).
- **Market status is read when the entry is locked.** Phoenix publishes no history of a market's status, so the trading check reads the status when the call's entry is locked: seconds after the call for one confirmed from the composer, later for a call indexed by Verify's repair, priced late from its minute candle, or confirmed late by hand (anyone can post a call's signature to `/api/calls/confirm`). A call signed while its market was not trading but indexed after it reopened passes the check: its entry is the close of its stamp minute's candle and it is scored on the candles after it, if Phoenix published that candle; if not, it stays pending.
- **The sweep is best effort.** It runs after the confirm's response, reads the same 5,000 recent signatures as Verify and indexes up to 50 calls at a time. A call signed after the wallet's last confirm, or one a failed sweep missed, waits for the wallet's next confirm or for anyone's **Verify from chain**. A call more than 5,000 signatures deep in the wallet's history is beyond both the sweep and Verify, which then reports an incomplete scan.
- **The receipt's entry check rests on two clocks.** A live-mark entry is read before the stamp minute closes by the server's clock, and Phoenix's candles keep their own, so a reading in the minute's last instant could still fall outside that minute's candle and print "fails" on a genuine call.
- **Unlevered scores.** They ignore fees and funding, so they measure the call, not anyone's account.
- **Region.** Phoenix isn't available to persons in the US or other restricted regions.

## Architecture

- **App:** Next.js 16 (App Router, Cache Components), React 19, Tailwind CSS 4. [`src/app/(app)/`](<src/app/(app)>) holds the product: `/app` (the tape), `/new`, `/c/[id]` (a receipt), `/u/[wallet]` (a scorecard) and `/leaderboard`. Share cards are `opengraph-image.tsx` routes rendered with `next/og`.
- **Server:** [`src/lib/server/`](src/lib/server) holds Phoenix, Solana RPC, the memo format, scoring, settlement, Flight and the store. [`src/lib/types.ts`](src/lib/types.ts) is the API contract both sides import.
- **Wallet side:** [`src/lib/client/`](src/lib/client) holds the API client, signing and relay; [`src/components/`](src/components) and [`src/design/`](src/design) hold the product UI.
- **Solana:** `@solana/kit` on the server and the wallet adapter in the browser. `/api/send` relays only Receipts transactions (an `RCPT1` memo, Phoenix or Flight) and rebroadcasts each one every 2 s for up to 45 s while it confirms.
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
| `GET /api/leaderboard` | Callers ranked by `?sort=return\|winrate\|followers\|calls` (`return` is the sum of returns; `followers` is copied volume) |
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

## Run, deploy and test

<details>
<summary>Run it locally</summary>

You need Node 22.12 or newer (Vitest 5 needs `^22.12 || ^24 || >=26`) and pnpm. Install, optionally copy the example environment, and start the dev server:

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

</details>

<details>
<summary>Deploy</summary>

1. **Database.** Create a Postgres database and set `DATABASE_URL`. A transaction-pooler URL works, because the app turns prepared statements off.
2. **App.** Deploy the Next.js app to any Node host, then set:
   - `NEXT_PUBLIC_SITE_URL=https://pullreceipts.trade`, the public origin that share links, share cards and `og:` tags use. `NEXT_PUBLIC_*` values are baked in at build time, so set it before building; a production build warns when it is missing or local.
   - `SOLANA_RPC_URL` to a dedicated mainnet RPC.

   The same deployment can serve two hosts. The apex shows the intro at `/`; a host that begins `app.` shows the product at `/`. Set `NEXT_PUBLIC_INTRO_URL` to the apex origin so the nav's intro links on the `app.` host go back there; it is baked in at build time, and on the apex it simply points at itself.
3. **Settlement.** Calls settle when they are read. To keep scores current when nobody is browsing, call `GET /api/settle` once a minute. [`vercel.json`](vercel.json) schedules exactly that on Vercel, on a plan that allows per-minute cron jobs.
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

</details>

<details>
<summary>Tests</summary>

<!-- FREEZE: test count, recount at submission with `pnpm exec vitest run` -->
The suite is 1,962 Vitest unit tests in 112 files. They cover the memo format, entry pricing and the flat-at-0 rule, scoring, verification, the relay, copy-ticket maths, the leaderboard's example rows, share cards, the demo seed, the ledger client and the intro.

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
pnpm build && pnpm check:boundary
```

The ledger has its own LiteSVM suite and an end-to-end run on a local validator; see [its tests](programs/receipts-ledger/README.md#tests).

</details>

## License

MIT, see [LICENSE](LICENSE). Dependencies keep their own licences. The four font files used for share cards are under the SIL Open Font License, with their licence texts beside them in [src/components/og/fonts](src/components/og/fonts).
