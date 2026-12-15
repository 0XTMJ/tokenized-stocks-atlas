# BasisPoint Atlas: tokenized stocks on Solana

**An atlas of tokenized stocks on Solana**: who holds them, where and when they trade, which issuers lead, and where it is heading. A live research site with an auto-written weekly note, built on the CoinGecko API. Other chains appear only as context, so every Solana figure has a baseline.

- **Holders:** unique wallets read from the chain (how many hold 2+ or 5+ stocks, how much they hold), holder positions and their growth, the most-held tokens, and concentration once pools and custodians are taken out.
- **Where they trade:** Solana venues by DEX (Raydium, Meteora, Orca, ZeroFi, Manifest…), pool depth for every Solana stock token, and which issuers' tokens have a usable pool.
- **When they trade:** volume by hour of the week against the NYSE session.
- **Sectors:** what holders hold, by GICS-style sector (plus crypto-linked and pre-IPO), fund type (index, sector, fixed income, leveraged…) and listing (US vs foreign), against market cap and volume.
- **Issuers on Solana:** xStocks, Backpack, Ondo, PreStocks and the rest, by tokens, holders, volume and liquidity.
- **Solana-native behaviour:** launchpad memecoins priced in tokenized stocks.
- **Context:** Solana against the other 20 chains, and perps against tokenized spot.

Every chart names its source, with CoinGecko attribution; every sentence in the weekly note is generated from data and machine-checked.

Built for the CoinGecko API × Superteam **Long Tail** hackathon (Analytics, Data & Media track), 1–15 Dec 2026.

- **Live site:** [atlas.basispoint.xyz](https://atlas.basispoint.xyz)
- **Demo video (3 min):** _to be added_ · script in [`docs/demo-script.md`](docs/demo-script.md)
- **Method and coverage gaps:** [`docs/method.md`](docs/method.md) (also at [`/method`](https://atlas.basispoint.xyz/method))

| Home: Solana first | Holders: unique wallets from the chain |
| --- | --- |
| ![Home](docs/screenshots/home.png) | ![Holders on Solana](docs/screenshots/holders.png) |
| **What a $100 / $1k / $10k round trip costs (Jupiter quotes)** | **What the issuer can do to your tokens (Token-2022 powers)** |
| ![Cost to trade](docs/screenshots/cost.png) | ![Issuer control powers](docs/screenshots/controls.png) |

More screenshots in [`docs/screenshots/`](docs/screenshots/): [a stock page (Nvidia)](docs/screenshots/stock.png), [trading venues and hours](docs/screenshots/liquidity.png), [the premium by NYSE session](docs/screenshots/premium.png) and [perps on the same stocks](docs/screenshots/perps.png).

## Beyond the Builder Kit recipe

The Long Tail Builder Kit has a "Tokenized stocks on Solana" recipe: a live page that shows tokenized share by category, issuers side by side, Solana pools and tickers, holders and recent trades for one token, hourly price by NYSE session, and issuers by market cap. Atlas covers that ground with its own collector, store and analytics layer. Everything below is new and is not in the recipe:

- **Unique wallets from the chain:** a daily scan of every token account of every Solana stock mint, grouped by owner after pools, programs, issuer keys and custodians are taken out (855k wallets, value bands, stocks held, concentration, daily history).
- **What the issuer can do to holders:** Token-2022 powers read from every mint account (freeze, permanent delegate, pause, transfer fee, allowlist, transfer hook) and who holds each key.
- **What a trade costs:** Jupiter round-trip quotes at $100, $1k and $10k for about 200 tokens.
- **Trading CoinGecko's pools miss:** Ondo's request-for-quote fills read from its mint program, Jupiter's own volume for every mint, and Archer's order-book markets.
- **Prices corrected per share:** Token-2022 multipliers applied before any value is shown, and stale prices flagged and kept out of wallet values.
- **Solana DeFi:** tokenized stocks as collateral on Kamino, Jupiter Lend and Loopscale.
- **Perps against spot:** open interest, basis and funding on about 80 venues for the same stocks, with Solana's perp venues set against Hyperliquid.
- **Hand-checked labels:** sector, fund-type and listing labels, and issuer tokens CoinGecko does not list yet, mapped by hand (Backpack's Anthropic token).
- **Media:** a weekly note written by code, every number filled from data and every claim machine-checked; shareable story cards and live embeds; and `/wallet`, a holder's percentile among all Solana stock-token wallets.

## What the data says (snapshot of 13 Dec 2026)

Every figure below is on the site. The site updates hourly and the wallet scan daily, so live numbers will differ; 13 Dec was a Sunday, when DEX volume is low. Figures that Backpack's Anthropic token changes (Solana volume, venues, issuers, sectors) are from 14 Dec, once it was counted; it trades enough to move them.

- **855,000 wallets, and most hold almost nothing.** Read from the chain, **855,302** wallets hold at least one Solana stock token, after leaving out pools, programs, issuer keys and custodians. **298,091** hold two or more different stocks and **71,801** hold five or more. Only **11,654** are worth $500 or more, **7,975** $1,000 or more and **1,971** $10,000 or more. The median wallet holds $0.27, 70% hold under $1, and the top 1% of wallets hold 96% of the value.
- **Bigger wallets hold more stocks.** 35% of all wallets hold two or more stocks; among wallets worth $1,000 or more, 55% do.
- **Most of the holders, about a sixth of the volume.** Solana has **42%** of tokenized-stock holder positions, more than any other chain, but **17%** of onchain DEX volume (third among chains, just behind Robinhood's chain) and 29% of DEX liquidity (first). Without Backpack's Anthropic token it would be 12% of the volume, fourth.
- **Holder positions keep growing.** 2.23M positions across 1,059 Solana stock tokens, **+17% in 30 days**. 110 tokens have more than 1,000 holders; the ten most-held take 56% of all positions.
- **About half of holders hold tech.** Information Technology plus Communication Services has **54%** of single-stock holder positions across chains and **55%** on Solana; the IT sector alone has 38% against 40% of market cap (and, with Anthropic, 59% of Solana stock-token DEX volume). On Solana, pre-IPO tokens (OpenAI, Polymarket, SpaceX's…) take **11%** of positions against 2% of market cap; PreStocks' pre-IPO Anthropic token counts under Anthropic (see the method). ETFs are 25% of tokenized value but 14% of positions; fixed-income funds are 3% of value and 0.3% of positions.
- **Most Solana stock tokens have no usable pool.** Only **121 of 1,098** have a pool with $10k or more. **4 of Ondo's 461** Solana tokens have one, against 68 of 79 for Backpack.
- **Three venues carry the volume.** Meteora (42%), Raydium CLMM (37%) and Orca (15%) take 93% of 24 h volume in Solana stock-token pools; 420 of 1,597 such pools hold $10k or more. Meteora leads because of Backpack's Anthropic token: its ANT/USDC pool there traded $5M in a day.
- **xStocks has the holders, Backpack the trading.** xStocks has 46% of Solana holder positions across 534 tokens but 29% of Solana trading; Backpack Securities has 38% of holder positions and **66%** of Solana trading with 79 tokens, about half of that in its Anthropic token. Solana trading here counts more than CoinGecko's pools: the larger of Jupiter's own count and pool volume plus Ondo's request-for-quote fills, so Ondo shows **$20.7k** in 24 h rather than the $242 in its pools (a Sunday-to-Monday window).
- **Anthropic is the most-traded stock on Solana and second on every chain.** Counting Backpack's ANT, which CoinGecko's tokenized-stock listing misses (the Atlas maps it by hand; see the method), Anthropic traded **$14.8M** on Solana DEXs in 24 h, more than any other tokenized stock (SpaceX: $5.6M), almost all of it in Backpack's ANT (34,000 holders). Across every chain it is second only to Nvidia, with $30.3M over nine issuers' tokens on 15 chains (Backpack, Coinbase, Robinhood, bStocks, xStocks' ANTx, Ondo's ANTon and others), and no issuer has more than a third of it. PreStocks' pre-IPO Anthropic token, which the Atlas counts under Anthropic as a separate token, adds **112,000** Solana holders: together Anthropic has **149,000** Solana holder positions (fourth among tokenized equities) and $5.1M of Solana pool liquidity (second). *(14 Dec figures.)*
- **Same stock, nearly the same price.** Among 35 stocks with two or more traded Solana issuer tokens, the cheapest and dearest are a median **0.22%** apart (0.50% across every issuer on every chain), once Token-2022 multipliers are applied. Pre-IPO tokens are the exception: OpenAI's four tokens are 24% apart.
- **Your token, the issuer's keys.** Every Solana stock token is a Token-2022 mint its issuer can freeze, and **97%** of Solana stock-token holdings are in tokens whose issuer can also move or burn them from any wallet (a permanent delegate). Ondo and Tessera are the only issuers without one. PreStocks charges a 1% fee on every transfer, touching 15% of holdings; Securitize tokens are allowlist-only. No token is paused.
- **A $1,000 round trip costs about 0.2%, if there is a route.** Jupiter quotes for 207 Solana stock tokens (99% of holdings): buying $1,000 of the typical holder's token and selling it straight back costs **0.19%**, and $10,000 costs 0.53%. xStocks' typical token costs 0.12% and Backpack's 0.16%; PreStocks' about 2.6%, in line with its 1% transfer fee on each leg. For the typical Securitize token, Jupiter finds no route at all, even for $100; Ondo's tokens show no route too, but only because they fill by request for quote, which Jupiter's router quotes leave out.
- **Not all Solana trading is in CoinGecko's pools.** Jupiter's own count of trades in the same tokens runs about **1.2×** CoinGecko's pool volume (1.3× for xStocks), from prop AMMs and order books such as Archer, which lists about 90 markets on Backpack, xStocks and PreStocks tokens. Ondo's Solana tokens trade almost entirely by request for quote (Ondo mints and burns on demand through Jupiter Z): **$150k–250k on each weekday** of 7–11 Dec (about $213k on average, 390–460 fills a day; $3k–12k a day at the weekend), against a few hundred dollars a day in pools ($242 on 14 Dec), or about 0.5% of Solana stock-token volume on a weekday. Ondo's ~$40M a day of total volume is on centralised exchanges, Ethereum and BSC, not Solana.
- **Perps dwarf the tokens.** Perps on 611 tokenized stocks and ETFs trade on 81 venues with **$14.7B** of open interest, 4.2× the tokenized market cap of the same stocks; 12% sits on onchain venues, and three Solana venues (Phoenix, Pacifica, GMX) list 81 of them. Solana spot sits a median 0.35% from the perp price.
- **Off-hours, the token sets the price.** In NYSE regular hours Solana stock tokens trade a median 0.21% from the stock price; at weekends, against Friday's last price, they drift 0.41%, about twice as far, and sit above it more often than not (first weekend of hourly data).
- **Most dollars trade while the NYSE is closed, but trading still leans to the session.** 57% of Solana stock-token volume trades while the NYSE is closed. The NYSE is open for only 19% of the week's hours, yet those hours carry 43% of the volume: an open hour sees about 3× the trading of a closed one.
- **Solana-native: stocks as money.** 1,550 Solana pools, mostly launchpad memecoins, use a tokenized stock as their quote currency.
- **Gold on Solana: the ETF token beats the bullion** (context; commodities stay out of the headline figures). xStocks' gold-ETF token GLDx has about 46,000 Solana holders and $1.7M of 24 h DEX volume, against about 11,000 holders and $235k across all six physical-gold tokens (XAUt0, PAXG, VNXAU and others). Physical-gold tokens are a $5.2B market across chains, but Solana has 4% of their holders.
- **Holder concentration is mostly plumbing.** The median Solana stock token's top 10 addresses hold 99% of supply; excluding pools, labelled accounts and multi-token custodians, the top 10 *owners* hold 19%.
- **Context.** Across every chain, perps on the same stocks traded $8.6B in 24 h on 14 Dec, **35×** their tokenized spot volume (44× on Sunday 13 Dec, before Backpack's Anthropic token was counted).

## What you can see

| Page | What it answers |
| --- | --- |
| `/` | Solana headline numbers (click any for its charts) and a numbered chapter for each part of the site: holders, issuers, the top five by volume, liquidity and holders, sectors, where, when, Solana-native behaviour, DeFi, perps, Solana in context, the latest newsletter, wallet lookup and method |
| `/holders` | Unique wallets on Solana (stocks held, value bands, concentration, daily history), holder positions and Solana's share over time, the most-held tokens (with Solscan links), concentration before and after excluding pools and custodians; other chains as context |
| `/liquidity` | Trading on Solana: venues, depth per token and issuer, AMM coverage, what a $100 / $1k / $10k round trip costs per issuer and token (Jupiter quotes), the hour-of-week heatmap, how far tokens drift from the stock price in each NYSE session, daily volume by venue, stock-quoted pools, the largest pools |
| `/issuers` | Issuers on Solana by tokens, holders, volume and liquidity; what each issuer can do to holders (freeze, move or burn, pause, transfer fees, and who holds the keys); how far apart issuers price the same stock, which issuer is usually cheapest, and the gap over time; all issuers on all chains as context |
| `/stocks`, `/stocks/[id]` | Stocks and Sectors: the top five by volume, liquidity and holders (Solana first), any stock across its issuers (NVDAx, NVDAon, Backpack…: holders, volume, liquidity, most-held token), what holders hold by sector (what "tech" is made of), ETFs, US vs foreign listings, holders against volume (turnover), and every stock with its sector; each stock page leads with its Solana mints, pools and venues, with other chains as context |
| `/defi` | Tokenized stocks in Solana lending: how much is deposited on Kamino, Jupiter Lend and Loopscale, how much is borrowed against them and borrowed outright, the rates borrowers pay and lenders earn per market and vault, and daily history |
| `/chains` | Solana vs. other chains: holders, volume, liquidity, deployments, issuers by chain, and the all-chain context findings |
| `/perps` | Perps on the same stocks: perp volume against tokenized spot, Solana's perp venues against Hyperliquid, open interest by venue, basis and funding |
| `/notes/[week]` | The weekly newsletter (Solana first), with every number traced to its metric and an X-thread draft |
| `/wallet` | "Where do I sit?": paste or connect a Solana wallet (read-only) to see your tokenized stocks, where you sit in each holder distribution, and your percentile among all Solana stock wallets by value and by stocks held |
| `/card/[id]`, `/embed/[id]` | Shareable story cards and live iframes for newsletters and blogs, with attribution |
| `/method` | Definitions, sources, coverage gaps and live collector status |

## How CoinGecko API is used

CoinGecko is the core data source. The collector (`collector/`) calls these endpoints on a schedule and stores snapshots in Postgres; the analytics layer (`analytics/`) turns them into the site's data.

| Endpoint | Used for | Cadence |
| --- | --- | --- |
| `/rwas/markets` (all pages) | The universe: every tokenized stock, ETF and commodity with tokenized market cap and volume | daily |
| `/rwas/{id}?tokens=true&tokenized_market_data=true&perps_market_data=true` | Issuer tokens per asset, their chains (`platforms`) and Solana mints; perp volume and open interest on the underlying | daily |
| `/rwas/{id}/market_chart` | Tokenized market cap and volume history since 1 Jul 2025 (growth charts) | backfill + daily |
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
- **Solana-only analysis:** venue share across Raydium, Meteora, Orca, ZeroFi, Manifest and others; pool depth for every Solana stock token; which issuers' Solana tokens have real pool liquidity (and which trade only on order books, which CoinGecko lists without a reserve figure); memecoin pools that use tokenized stocks as their quote currency; off-hours trading; holder growth.
- **Unique wallets:** once a day the collector lists every token account of every Solana stock mint through Helius `getProgramAccountsV2` (about 1,600 calls, five minutes), groups them by owner in memory, and stores only totals: wallets by stocks held and by value, concentration, and a daily history. Program-derived owners (pools, launchpad curves), issuer authority keys and known custodians are left out. No wallet address is logged or stored. Needs `HELIUS_API_KEY`; without it the task falls back to plain RPC, which the public endpoint rate-limits hard.
- **Premium by NYSE session:** every hour the collector reads each Solana stock token's price per share and the issuer's stock price from Jupiter, so the site can show how far tokens drift from the stock in regular hours, pre-market, after-hours, overnight and at weekends.
- **DeFi lending:** every six hours the collector reads Kamino's lending markets, Jupiter Lend's borrow vaults and Loopscale's collateral stats and rate history, and keeps every market holding a Solana stock mint: stocks deposited, debt borrowed against them, stock tokens borrowed, and supply and borrow APYs.
- **Perps:** twice a day the collector reads the perp tickers of CoinGecko's top 100 derivatives exchanges and keeps those mapped to tokenized stocks, so Solana spot can be set against perp price, basis and funding.
- **Cost to trade:** once a day the collector asks Jupiter's router for a round trip (buy with USDC, sell straight back) at $100, $1,000 and $10,000 for about 200 Solana stock tokens, which covers order books and prop AMMs that pool reserves miss. Quotes only; nothing is signed.
- **Issuer control powers:** once a day the collector reads every stock mint account and records the Token-2022 powers each issuer holds (freeze, permanent delegate, pause, mint, multiplier, transfer fee, allowlist, transfer hook) and whether each key is a plain key or program-controlled. Authority keys are kept only as short hashes.
- **Trading outside CoinGecko's pools:** every 6 hours the collector reads Jupiter's own 24 h volume for every stock mint (Tokens API v2) and every transaction of Ondo's mint program, where Ondo's request-for-quote fills settle (hourly totals per token; no addresses kept). Once a day it reads Archer's order-book markets from the chain and Archer's public volume totals.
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
cp .env.example .env          # set POSTGRES_PASSWORD; add COINGECKO_PRO_API_KEY and HELIUS_API_KEY if you have them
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
.venv/bin/python scripts/fetch_us_listings.py         # refresh US listings + industry labels for sectors (external, dated)
```

## Repository layout

- `collector/`: scheduled collection into Postgres (`main.py`: RWA sweep, pools, Jupiter metadata, key-only tasks; `sources.py`: token markets, per-chain deployments, holders, pool OHLCV, history).
- `analytics/`: `metrics.py` (fragmentation, HHI, Solana shares, perps vs spot, long tail, venues, off-hours), `forecast.py` (Bass + log-linear with a backtest; still written to `forecasts.json` but no longer shown on the site), `cards.py` (story cards), `note.py` (weekly note with placeholders and claim checks), `build.py` (writes JSON + CSV).
- `web/`: Next.js site (App Router, Tailwind, Recharts) that reads the JSON at request time. Type: Newsreader, IBM Plex Sans and IBM Plex Mono (OFL, self-hosted).
- `common/`: CoinGecko client, rate-limited HTTP, Jupiter metadata, Postgres helpers (shared with our Trading-track entry; each repo runs on its own).
- `migrations/`, `reference/` (company market caps and US listings, dated; hand-checked sector, fund-type and listing labels), `docs/` (method, demo script), `scripts/` (deploy, DB pull, company caps).

## What's new since 1 Dec

Everything in this repository was written during the hackathon (from 11 Dec 2026): the collector, the analytics layer, the weekly-note generator and the site. Ideas adapted from BasisPoint's own earlier internal work, re-implemented here rather than copied:

- the detector set (change over window against typical moves, record extremes, streaks) and "honest sentence" rules from our research-agents library;
- the `{{metric:…}}` placeholder pattern with claim verification from our research assistant;
- ETL scheduling patterns from our research indicators service.

## Data attribution

Market data provided by [CoinGecko](https://www.coingecko.com/en/api). Company market caps, US listings and industry labels from Nasdaq.com (dated in `reference/company_caps.csv` and `reference/us_listings.csv`). Token-2022 multipliers from Jupiter's Price API.
