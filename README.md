# Tokenized Stocks Atlas

**How tokenized stocks are really growing.** A live research site, with an auto-written weekly note, on the ~1,100 tokenized stocks and ETFs CoinGecko tracks:

- **Fragmentation:** how many issuers, chains and venues each stock is split across, and how concentrated (HHI) that is.
- **Holders:** how many wallets hold each token on each chain, how concentrated they are, and where holders actually live (Solana vs Ethereum, BSC, Base, Robinhood chain…).
- **Volume and liquidity:** perps vs tokenized spot, the long tail, Solana venue share by DEX, and how much trades while Wall Street is closed.
- **Growth and forecasts:** Bass-diffusion and log-linear adoption curves with prediction bands and an open 8-week backtest.

Solana's share is the running thread. Every chart has a CSV, a source line and CoinGecko attribution; every sentence in the weekly note is generated from data and machine-checked.

Built for the CoinGecko API × Superteam **Long Tail** hackathon (Analytics, Data & Media track), 1–15 Dec 2026.

- **Live site:** _to be added_
- **Demo video (3 min):** _to be added_ · script in [`docs/demo-script.md`](docs/demo-script.md)
- **Method and coverage gaps:** [`docs/method.md`](docs/method.md) (also at `/method` on the site)

| Home: KPIs and story cards | Stock drilldown (NVDA): issuer × chain |
| --- | --- |
| ![Home](docs/screenshots/home.png) | ![Nvidia drilldown](docs/screenshots/stock.png) |
| **Solana liquidity: venues, daily volume** | **Forecasts: bands and backtest** |
| ![Liquidity](docs/screenshots/liquidity.png) | ![Forecasts](docs/screenshots/forecasts.png) |

## What the data says (snapshot of 11 Dec 2026)

Every figure below is on the site with its CSV; the site updates hourly, so live numbers will differ.

- **Perps eat spot.** Perpetual futures on the underlyings of 500 tokenized stocks traded **$55.1B** in 24 h, **73×** the $758M traded in the tokens themselves; perps were bigger for 97% of them.
- **Solana is where the holders are, not where the volume is.** Solana has **41%** of 5.3M tokenized-stock holder positions (BNB Chain 33%, Robinhood chain 22%), but only **19%** of onchain DEX volume; Base has 41% of DEX volume through one venue.
- **One issuer per chain.** xStocks holds 47% of holder positions on Solana; Coinbase has 98% on Base; Robinhood's own tokens are 100% of Robinhood chain.
- **Listed on Solana is not liquid on Solana.** Only **4 of Ondo's 462** Solana tokens have an AMM pool with $10k+ of liquidity, against 67 of 78 for Backpack. Ondo's tokens trade on order books (Manifest) that CoinGecko's pool data doesn't cover, and we say so.
- **Tokenized stocks trade with Wall Street, not against it.** 58% of Solana DEX volume came while the NYSE was closed, but closed hours are 81% of the week: volume is concentrated in market hours.
- **1,300 Solana pools use a tokenized stock as the quote currency**, mostly memecoins launched on pump.fun, stonk.fun and Raydium LaunchLab.
- **Holder concentration is mostly plumbing.** For Solana tokens worth $100k+, the median top-10 holds 99% of supply; after excluding pools, labelled accounts and multi-token custodians, the top 10 *owners* hold 20%.
- **The tail is long.** The 10 most-traded of 1,097 tokenized stocks and ETFs take 61% of volume; the bottom 658 have a median of $36 a day.
- **Forecasts, honestly.** Bass diffusion fits tokenized market cap with an 8% backtest error, but its raw 80% band caught only 38% of held-out weeks, so we widen it and say so. For Solana holder positions the backtest error is 5% and the band caught 88%.

## What you can see

| Page | What it answers |
| --- | --- |
| `/` | Headline KPIs and story cards: perps eat spot, which stocks crypto over-owns, where holders live, one issuer per chain?, the weekend market, pre-IPO tokens, stocks as quote currency, the long tail, one stock many tokens, the AMM gap on Solana |
| `/stocks`, `/stocks/[id]` | Every tokenized stock/ETF; drilldown from underlying → issuer token → chain → Solana pool |
| `/issuers`, `/chains` | Issuer and chain league tables; Solana's share by holders, DEX volume and DEX liquidity |
| `/holders` | Holder positions by chain and token, supply concentration, holder history |
| `/liquidity` | Solana venues (Raydium, Meteora, Orca, PumpSwap…), venue share over time, off-hours heatmap, AMM coverage per issuer |
| `/forecasts` | Adoption curves with 10–90% bands, parameters and the backtest |
| `/notes/[week]` | The weekly note, with every number traced to its metric and an X-thread draft |
| `/wallet` | "Where do I sit?": paste or connect a Solana wallet (read-only) to see your tokenized stocks and where you sit in each holder distribution |
| `/embed/[card]` | Live iframe of any card for newsletters and blogs, with attribution |
| `/method` | Definitions, sources, coverage gaps and live collector status |

## How CoinGecko API is used

CoinGecko is the core data source. The collector (`collector/`) calls these endpoints on a schedule and stores snapshots in Postgres; the analytics layer (`analytics/`) turns them into the site's data.

| Endpoint | Used for | Cadence |
| --- | --- | --- |
| `/rwas/markets` (all pages) | The universe: every tokenized stock, ETF and commodity with tokenized market cap and volume | daily |
| `/rwas/{id}?tokens=true&tokenized_market_data=true&perps_market_data=true` | Issuer tokens per asset, their chains (`platforms`) and Solana mints; perp volume and open interest on the underlying | daily |
| `/rwas/{id}/market_chart` | Tokenized market cap and volume history since 1 Jul 2025 (growth charts, forecasts) | backfill + daily |
| `/rwas/{id}/tickers?depth=true` | Venues per asset (CEX and DEX) | daily |
| `/coins/markets?ids=…` | Market cap and volume of each issuer token (issuer shares, HHI) | 6-hourly |
| `/coins/{id}/market_chart` | Per-token history (fallback growth series) | backfill + daily |
| `/onchain/networks` | Map CoinGecko platform ids to onchain network ids | daily |
| `/onchain/networks/{net}/tokens/multi/{addrs}` | Per-chain DEX volume and pool reserves of each token deployment | 6-hourly |
| `/onchain/networks/{net}/tokens/{addr}/info` | Holder count and supply distribution per deployment, on every chain | daily |
| `/onchain/networks/{net}/tokens/{addr}/holders_chart` | Holder history (beta, Analyst plan) | daily |
| `/onchain/networks/solana/tokens/{addr}/top_holders` | Top 40 holders per Solana token (wallet percentile) | daily |
| `/onchain/networks/solana/tokens/{mint}/pools` | Every Solana pool for every tokenized-stock mint: DEX, reserves, volume, quote token | 6-hourly |
| `/onchain/networks/solana/pools/{pool}/ohlcv/day` and `/hour` | Venue share over time, off-hours volume share | daily |

Without a key the collector still runs: RWA endpoints use the public API and onchain endpoints fall back to GeckoTerminal's public API (CoinGecko's onchain data). History, tickers and holder charts need a paid key (`COINGECKO_PRO_API_KEY`).

## How Solana is used

- **Onchain data is the core of the Solana view:** SPL and Token-2022 mints for every tokenized stock on Solana, their pools on every Solana DEX, hourly and daily pool volume, holder counts and holder concentration, and Token-2022 scaled-UI multipliers (from Jupiter's Price API) so per-token amounts match shares.
- **Solana's share is measured three ways** (holder positions, DEX volume, DEX liquidity) against every other chain the same tokens live on.
- **Solana-only analysis:** venue share across Raydium, Meteora, Orca, PumpSwap and others; which issuers' Solana tokens have real AMM liquidity (and which trade on order books CoinGecko doesn't cover); memecoin pools that use tokenized stocks as their quote currency; off-hours trading.
- **Wallet:** "Where do I sit?" reads any Solana address's token accounts (SPL Token + Token-2022) read-only and places each tokenized-stock holding in that token's holder distribution. Phantom connect is used only to read the public key; nothing is signed.

## Run it

### Just the site (no database, uses the committed data snapshot)

```bash
cd web
npm install
npm run dev        # http://localhost:3000
```

`web/data/` is a snapshot of the pipeline's output. Point `DATA_DIR` at another folder to use fresh output.

### The full pipeline (collector + Postgres + analytics + site)

```bash
cp .env.example .env          # set POSTGRES_PASSWORD; add COINGECKO_PRO_API_KEY if you have one
docker compose up -d --build  # site on http://127.0.0.1:3061 once the first publish has run
docker compose logs -f collector
```

The collector starts sweeping CoinGecko immediately (keyless it is rate-limited, so the first full sweep takes a couple of hours; with a key, minutes). It rebuilds the site data every hour.

### Without Docker

```bash
python3.12 -m venv .venv && .venv/bin/pip install -r requirements.txt
export DATABASE_URL=postgresql://user:pass@localhost:5432/atlas
.venv/bin/python -m collector.main --dry-run          # one call to each source, no database
.venv/bin/python -m collector.main --once rwa_daily   # run one task now
.venv/bin/python -m collector.main                    # run every task on its schedule
OUT_DIR=web/data .venv/bin/python -m analytics.build  # rebuild the site data
.venv/bin/python scripts/fetch_company_caps.py        # refresh company market caps (external, dated)
```

## Repository layout

- `collector/`: scheduled collection into Postgres (`main.py`: RWA sweep, pools, Jupiter metadata, key-only tasks; `sources.py`: token markets, per-chain deployments, holders, pool OHLCV, history).
- `analytics/`: `metrics.py` (fragmentation, HHI, Solana shares, perps vs spot, long tail, venues, off-hours), `forecast.py` (Bass + log-linear, bootstrap bands, backtest), `cards.py` (story cards), `note.py` (weekly note with placeholders and claim checks), `build.py` (writes JSON + CSV).
- `web/`: Next.js site (App Router, Tailwind, Recharts) that reads the JSON at request time.
- `common/`: CoinGecko client, rate-limited HTTP, Jupiter metadata, Postgres helpers (shared with our Trading-track entry; each repo runs on its own).
- `migrations/`, `reference/` (company market caps, dated), `docs/` (method, demo script), `scripts/` (deploy, DB pull, company caps).

## What's new since 1 Dec

Everything in this repository was written during the hackathon (from 11 Dec 2026): the collector, the analytics layer, the forecasts, the weekly-note generator and the site. Ideas adapted from BasisPoint's own earlier internal work, re-implemented here rather than copied:

- the detector set (change over window against typical moves, record extremes, streaks) and "honest sentence" rules from our research-agents library;
- the `{{metric:…}}` placeholder pattern with claim verification from our research assistant;
- ETL scheduling patterns from our research indicators service.

## Data attribution

Market data provided by [CoinGecko](https://www.coingecko.com/en/api). Company market caps from Nasdaq.com (dated in `reference/company_caps.csv`). Solana token prices and Token-2022 multipliers from Jupiter's Price API.
