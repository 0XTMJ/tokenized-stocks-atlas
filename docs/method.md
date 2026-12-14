# Method

This is an atlas of tokenized stocks **on Solana**: who holds them, where and when they trade, which issuers lead, and where it is heading. Other chains appear only as context, so Solana's figures have a baseline. Everything is computed from public data by the code in this repository. CoinGecko's API is the main source; every chart names the endpoint it comes from.

## Universe

- **Assets:** every real-world asset CoinGecko tracks with `asset_type` = `stock` or `etf` (`/rwas/markets`, all pages, daily). Commodities (gold) are excluded from the headline figures; one context card on the Chains page sets Solana's tokens of physical gold (CoinGecko's commodity asset "Gold") against its gold-ETF tokens, with the same holder, volume and liquidity measures.
- **Issuer tokens:** `/rwas/{id}?tokens=true&tokenized_market_data=true&perps_market_data=true` lists each issuer's token for an asset and the chains it is deployed on (`platforms`). One asset can have many tokens (Tesla has more than ten).
- **Pre-IPO:** we follow CoinGecko's own label ("(Pre-IPO)" in the name). We do not guess from company names: SpaceX (SPCX) and Anthropic (ANT) are listed on Nasdaq, so their listed-stock tokens are not pre-IPO. One exception to following CoinGecko's assets: PreStocks' pre-IPO Anthropic token is counted under Anthropic (below, *Pre-IPO tokens folded into a listed stock*).

## Definitions

| Measure | Definition | Source |
| --- | --- | --- |
| Tokenized market cap, volume | CoinGecko's aggregate for the asset's tokens. This is the **onchain token market, not the underlying stock market**. | `/rwas/markets` |
| Issuer share | Sum of issuer tokens' market cap ÷ all tokens of that asset | `/coins/markets?ids=…` |
| HHI | Herfindahl–Hirschman index, Σ share² × 10,000. 10,000 = one issuer (or chain) has everything; under 1,500 is usually called unconcentrated | computed |
| Holder positions | Wallets holding more than zero of one token on one chain. **A wallet that holds five tokens counts five times**, so positions are not unique people | `/onchain/networks/{net}/tokens/{addr}/info` (holders) |
| Top-10 share | Share of a token's supply held by its ten largest addresses, as reported by CoinGecko. These addresses include pools, issuer treasuries and exchanges, so it overstates how concentrated real owners are | same |
| DEX volume / liquidity by chain | 24 h volume and pool reserves of each token deployment on each chain | `/onchain/networks/{net}/tokens/multi/{addrs}` |
| Solana share | Solana's part of holder positions, DEX volume or DEX liquidity. We show all three because they disagree | computed |
| Perps vs spot | Perpetual-futures volume and open interest on the **underlying** stock (CoinGecko aggregates across perp venues), against the tokenized spot volume | `/rwas/{id}` `perps_market_data` |
| Turnover | 24 h volume ÷ market cap (assets) or ÷ pool reserves (venues) | computed |
| Off-hours share | Share of hourly DEX volume in hours when the NYSE regular session (9:30–16:00 ET; 13:00 on early-close days; closed on holidays) is not open. An hour counts as open if its midpoint is inside the session. Compared with the share of all hours that are closed hours, so "more than expected" has a baseline | `/onchain/networks/solana/pools/{pool}/ohlcv/hour`, NYSE calendar |
| Venue share (Solana) | Volume and reserves of **stock-pair pools** (a stock token is the base asset, traded against USDC, SOL and the like) summed by DEX id. Pools quoted *in* a stock are counted separately. The default view is the **week**: each pool's highest 24 h snapshot volume per UTC day (snapshots every 12 hours), averaged over the last seven days and summed by venue, over every pool. One 24 h snapshot taken at a weekend misses the venues that trade on weekdays (Manifest's stock markets trade about $50k–350k a weekday and next to nothing on Sundays). The 24 h view is the latest snapshot; 48 h, 7 and 30 days use daily candles for the 150 pools with the most volume today | `/onchain/networks/solana/tokens/{mint}/pools`, pool OHLCV `day` |
| Jupiter volume (Solana) | Jupiter's own rolling 24 h buy + sell volume per stock token, summed by issuer. Jupiter counts trades on venues it routes through, including prop AMMs and order books such as Archer that CoinGecko's pool data leaves out, so it runs above CoinGecko's figure (about 1.2× on 14 Dec 2026; 1.3× for xStocks). A second measure of the same market, not an addition to it | Jupiter Tokens API v2 (`stats24h`), every 6 hours |
| Ondo RFQ fills (Solana) | Ondo's Solana tokens trade by request for quote through Jupiter Z: a buy is filled by Ondo minting the token (`MintWithUsdc`), a sell by Ondo burning it (`RedeemForUsdc`). We read every transaction of Ondo's mint program (`XzTT4XB8…ondogm`) and keep hourly totals per token and side; the dollar figure is the USDC or USDT leg. No pool is involved, so neither CoinGecko nor Jupiter's router sees these fills | Solana RPC `getSignaturesForAddress` + `getTransaction`, every 6 hours |
| Archer markets (Solana) | Archer is an onchain order book CoinGecko does not index. Its market accounts are read from the chain (base mint at byte 40, quote mint at byte 72) and kept when the base is a stock token. Its protocol volume over every market comes from its public stats endpoint; volume per market needs an Archer API key (`ARCHER_API_KEY`), so without one the stock share is bounded, not measured | Solana RPC `getProgramAccounts` (Archer program); Archer `/v1/stats/dimensions`, daily |
| Depth (Solana) | Each Solana stock token placed by the reserves of its deepest stock-pair pool: no pool, under $1k, $1k–10k, $10k–100k, $100k–1M, $1M and over. "Usable" means a pool with at least $10k | same pools |
| AMM coverage per issuer | Share of an issuer's Solana tokens with any pool, and with a pool of $10k or more, counting any pool that touches the token | same pools |
| Stock-quoted pools | Solana pools whose quote token is a tokenized stock and whose base is neither a stock token nor a stablecoin or major (SOL, USDC and the like). Mostly launchpad memecoins | same pools |
| Holder positions on Solana, and Solana's share over time | Daily holder history per Solana mint, carried forward between observations and summed; share = Solana ÷ all chains on the same basis | `holders_chart` |
| Wallets (Solana) | Unique wallets holding more than zero of at least one Solana stock token, from the chain itself: every token account of every Solana stock mint, grouped by owner. Pools, programs, issuer keys and custodians are left out (see below). Counted daily | Helius `getProgramAccountsV2` |
| Stocks held per wallet | Different underlying stocks in a wallet; two issuers' tokens for the same stock count as one | same |
| Wallet value | Σ token units × the scaled-UI multiplier in force × the token's price per share, over the wallet's priced stock tokens (see "Prices per share") | same + CoinGecko prices |
| Over-owned onchain | Tokenized market cap ÷ the company's market cap, in basis points (1 bp = 0.01%) | CoinGecko + Nasdaq.com quote summary (external, dated) |

## Prices per share (Token-2022 multipliers)

Many Solana stock tokens use the Token-2022 scaled-UI extension: a wallet's balance is its raw token amount × a multiplier, so one displayed unit is one share after splits and reinvested dividends. CoinGecko quotes some of these tokens per share and others **per raw token**. On 13 Dec 2026 Ondo's Netflix token was quoted at $619 against about $62 for every other Netflix token, because its multiplier is 10 (Netflix split 10:1). Multiplying a per-token price by the multiplier again would make a holding look ten times bigger.

So for each Solana token we compare CoinGecko's price with a per-share reference: the issuer's underlying stock price (from Jupiter's Price API), else Jupiter's own per-share price, else the median price of the stock's other issuer tokens that have no multiplier. If the price is nearer reference × multiplier than the reference, it is a per-token quote and we divide it by the multiplier. Multipliers within 1% of 1 are taken as per share. For small dividend multipliers (about 1.02–1.08) the two candidates are close, so the call can be wrong by up to the multiplier's size; for splits it is clear-cut.

- The multiplier is the one **in force now**: the token's `newMultiplier` once its effective time has passed. Jupiter's `multiplier` field can lag a split by months (xStocks' Netflix token still showed 1 there a year after its 10× multiplier took effect).
- **Wallet values use a guarded price.** CoinGecko only updates a token's price when it trades, so thin tokens can carry a price days old, and the odd one sits far from the stock. A token's wallet price is the first of these that passes:
  1. CoinGecko's per-share price, if CoinGecko updated it no more than 3 hours before its snapshot and it is within ±20% of the stock price (0.5–2× for pre-IPO marks and other references);
  2. Jupiter's per-share price from the current pools, if its snapshot is current and it is within the same band of the stock price (or the issuer median);
  3. the underlying stock price itself, since a listed-stock token is a claim on one share, but only for a token that has some market price (a stale or off-band quote). Tokens with no price anywhere are mostly issuer or market-maker inventory and stay unpriced, and so do pre-IPO tokens.
  Stock pages show CoinGecko's figure as quoted, marked ◦ when stale and ≠ when outside the band. How many tokens each step priced is in `coverage.json` (`wallet_price_source`).
- Stock pages show prices per share and mark (†) tokens CoinGecko quotes per raw token. How many multiplier tokens are quoted per token is in the live coverage panel (`multiplier_tokens_quoted_per_token` of `multiplier_tokens`).

## Issuer price gap

The same stock is wrapped by several issuers, and their tokens trade separately, so they need not cost the same. For each stock we take every issuer token's CoinGecko price, convert it to a price per share (see above), and keep a token only if it traded $10,000 or more in 24 hours, its price was updated no more than 3 hours before the freshest token of the same stock, and it is within 0.5–2× of the stock's median (anything further is a unit or data error, not a price). For each stock with two or more such tokens, **gap = (dearest − cheapest) ÷ median**. The Solana figure uses only tokens with a Solana mint; the all-issuer figure uses every chain.

- CoinGecko's token price aggregates every venue the token trades on, so this compares issuers, not individual pools. It is not the cost of a trade: buying also pays the spread and price impact of the pool you use.
- Prices are snapshots taken every 6 hours. Outside NYSE hours the tokens keep trading while the underlying doesn't, so gaps can widen at weekends; the history chart on the Issuers page shows each snapshot.
- Each stock page shows every token's price against the stock's median ("vs median"); the Issuers page shows, per issuer, its median distance from the other issuers and how often it is the cheapest or dearest.
- **Pre-IPO tokens are reported apart.** Each issuer's pre-IPO token is a claim on its own vehicle, with no listed price to anchor it, so their gaps are a different thing and are left out of the medians.

## Premium to the stock, by NYSE session

Solana stock tokens trade around the clock; the stock doesn't. Every hour the collector reads Jupiter's Price API for every Solana stock mint, which gives the token's USD price per share and the issuer's underlying stock price (`stockData`). **Premium = token price per share ÷ stock price − 1**, for every token with $10,000 or more of Jupiter liquidity (thinner tokens quote noise).

- **Sessions** are in US Eastern time: regular 9:30–16:00 (13:00 on early-close days), pre-market 4:00–9:30, after-hours 16:00–20:00, overnight 20:00–4:00 between trading days (from Sunday 20:00), and weekend from Friday 20:00 to Sunday 20:00 plus NYSE holidays.
- **The stock price is the issuer's feed as Jupiter shows it.** It follows extended-hours and overnight trading and stops moving from Friday night to Sunday night, so a weekend premium is the token market's move since Friday's last price, not a mispricing against a live stock.
- Per session: the median premium (signed: above or below the stock) and the median distance (absolute premium) over every token-hour; the same per issuer. One observation per token per hour.
- Pre-IPO tokens are left out (their "stock price" is an issuer mark, not a market), and a token-hour more than 25% from the stock is treated as a broken price or reference.

## Perps: funding and basis

Perpetual futures on the same stocks trade on dozens of crypto venues, centralised and onchain, and dwarf tokenized spot. CoinGecko's `/derivatives` lists only the 100 largest perps, so twice a day the collector reads the unexpired tickers of each of CoinGecko's top 100 derivatives exchanges by open interest (`/derivatives/exchanges/{id}`) and keeps the perps CoinGecko tags with an `rwa_id`. Atlas shows those on stocks and ETFs.

- **Open interest and volume** as each venue reports them to CoinGecko, in USD.
- **Perp vs index:** last price ÷ the venue's index price − 1. Positive means the perp trades above the venue's own index (longs pay up). Stock figures weight venues by open interest. A ticker more than 20% from its index is treated as broken (a stale index or a unit mismatch) and left out.
- **Funding** is the venue's reported rate per funding interval. Venues fund every 1 to 8 hours, so rates from different venues aren't comparable as they stand, and Atlas annualises only where the interval is fixed and documented: Hyperliquid, hourly (rate × 24 × 365). CoinGecko rounds funding to three decimals of a percent, so Hyperliquid's hourly rate shows in steps of about 8.8% a year. Many venues charge no funding while the underlying market is closed; "open interest paying funding" is the share of open interest on venues charging a non-zero rate at that sweep.
- **Solana spot vs perp:** the median price per share of the stock's Solana issuer tokens that count in the issuer price gap (traded $10k+, fresh), against the OI-weighted perp price. The two come from CoinGecko snapshots up to a few hours apart, so small gaps are within timing noise.
- **Onchain venues** are perp exchanges that settle onchain (Hyperliquid, Lighter, Aster, edgeX, GRVT, Variational, and others); the list is in `analytics/metrics.py`.

## Cost to trade

Pool reserves say how much liquidity sits in an AMM, not what a trade costs: concentrated-liquidity pools, order books (Manifest has no reserve figure) and prop AMMs all escape them. So once a day the collector asks Jupiter's router for a real round trip at three sizes, $100, $1,000 and $10,000: quote buying that many dollars of the token with USDC, then quote selling exactly the tokens received back to USDC. **Round-trip cost = 1 − USDC back ÷ USDC in.** Nothing is signed or sent; these are quotes only.

- **What it includes:** pool and venue fees and price impact on both legs, along whatever route Jupiter picks across every Solana venue it knows. It leaves out Solana network fees and any front-end or platform fee.
- **Sample:** every Solana stock token with 100 or more holders, plus each issuer's 40 most-held tokens, so an issuer with many thinly held tokens is still compared fairly. A larger size is not quoted once a smaller one found no route or cost more than 25%, and counts as "no route". A quote that failed (rate limit, outage) is left out, not counted as no route.
- **Typical holder's token:** the median weighted by each token's holder count, so it describes the token most holders actually hold. The plain median treats every token the same.
- **Request-for-quote liquidity is left out.** Jupiter's router quotes (`/swap/v1/quote`) do not include RFQ makers, and Ondo's Solana tokens fill only that way (Jupiter Z, with Ondo minting on demand during US market hours). So the typical Ondo token shows "no route" here even though it trades in Jupiter's app; its fills are counted separately (see Ondo RFQ fills above).
- **One snapshot a day.** Costs move with the hour: pools widen and prop AMMs pull quotes when the NYSE is closed, so a snapshot taken in market hours flatters the weekend.
- Jupiter's route labels name the venue (Raydium CLMM, Meteora DLMM, Manifest, prop AMMs such as GoonFi or Scorch); the venue chart counts how many tokens' $1,000 buy route touches each one.

## Tokenized stocks in DeFi lending

Every six hours the collector reads three Solana lending protocols' public APIs and keeps every market, vault and collateral holding a Solana tokenized-stock mint (matched against the mints CoinGecko lists for each tokenized stock, so new listings appear without a code change):

- **Kamino:** every lending market (`/v2/kamino-market`) and its reserves (`/kamino-market/{market}/reserves/metrics`): supply, borrow, APYs and max LTV per token. Kamino keeps tokenized stocks in markets of their own (xStocks, Sentora xStocks, Backpack, STRCx). Its daily reserve history (`.../reserves/{reserve}/metrics/history`) is backfilled once from July 2025, then topped up.
- **Jupiter Lend:** borrow vaults (`/lend/v1/borrow/vaults`) whose collateral is a stock token, one stock and one debt token per vault, and the Earn rates of the debt tokens (`/lend/v1/earn/tokens`). Jupiter publishes no history, so its series starts when Atlas began reading it.
- **Loopscale:** collateral deposited per principal (`/markets/stats`) and, for each principal lent against a stock, the daily history per stock collateral of principal lent, collateral deposited and the weighted rate of active loans (`/markets/rates/principal_collateral/history`).

Definitions:

- **Deposited:** the value of stock tokens in the protocol. On Kamino a stock reserve can also be borrowed, so this is the reserve's total supply; on Jupiter Lend and Loopscale stocks are collateral only. Jupiter vaults are valued at the vault's own oracle (which applies the Token-2022 multiplier).
- **Borrowed against:** the debt backed by stocks. Jupiter Lend and Loopscale report it per stock. Kamino reports borrowing per market, so each market's debt (its non-stock reserves' borrowing) is split across the market's collateral by borrowing power, deposits × max LTV; reserves more than 20% borrowed count as lending assets, not collateral. Almost all collateral in these markets is stocks, so market totals are close to exact and per-token figures are estimates.
- **Stock borrowed:** stock tokens themselves borrowed, for example to short. Only Kamino allows it.
- **Rates** are APYs at the snapshot, weighted by the debt they apply to. Borrow APY is what borrowers pay; lend APY is what lenders of the debt asset earn: on Kamino the debt reserve's supply APY in the same market, on Jupiter Lend its Earn rate including rewards, on Loopscale the loan rate (fixed per loan; lenders receive it before Loopscale's fee). Kamino rates are interest only, without incentives. In the history charts rates are 7-day averages, shown once $50k or more is borrowed on the protocol.
- **Share of market cap** compares a token's deposits with its CoinGecko market cap, which spans every chain the token is on.

## Issuer control powers

Every Solana stock token is a Token-2022 mint, and the mint account says what its issuer can do to holders. Once a day the collector reads every stock mint account (Solana RPC `getMultipleAccounts`, jsonParsed) and records which powers are held:

- **Move or burn (permanent delegate):** a Token-2022 extension that can transfer or burn tokens in any account without the holder's signature. It is how an issuer carries out a court order or sanctions freeze-and-seize, or recovers stolen tokens.
- **Freeze:** the mint's freeze authority can freeze one token account, so it can neither send nor receive.
- **Pause:** the pausable extension stops every transfer of the token at once. The site also counts how many tokens are paused right now.
- **Mint** and **change multiplier:** the mint authority can create new tokens; the scaled-UI amount authority can change the multiplier that turns raw tokens into shares (used for splits and dividends), which changes every holder's displayed balance.
- **Transfer fee:** a fee taken on every transfer, including DEX trades, at the rate in force this epoch. A fee extension set to 0% is not counted.
- **Allowlist:** new token accounts start frozen (the default-account-state extension) until the issuer approves them.
- **Transfer hook:** a program the token runs on every transfer. Most mints reserve the extension with no program set; the issuer could add one later.

A power counts as held when the mint names a key for it; an extension present with no key means the power was given up. For the mint, freeze, permanent-delegate and pause keys we also read each key's account once: a **plain key** is on the ed25519 curve (one signer, though that signer may be an MPC or hardware setup the chain cannot see); a **program** key is a program-derived address, such as a multisig vault or an issuer program. Keys are stored only as short hashes, enough to count how many keys an issuer uses and how many mints one key controls.

Shares are weighted by **holdings**: wallet-token pairs, the CoinGecko holder count of each mint summed. A wallet holding two tokens counts twice. These are powers the code allows, not a record of their use, and the issuer's terms decide when it may use them.

## Holder concentration after exclusions

Raw "top-10 share" counts pools, issuer treasuries and exchanges as if they were owners. For Solana tokens worth $100k or more we take CoinGecko's top 40 holders (`top_holders`) and exclude:

1. addresses CoinGecko itself labels (for example "LP");
2. pool addresses we know from CoinGecko's pool data for the same token;
3. addresses that appear in the top 40 of five or more different tokens. A wallet that is a top holder of many tokenized stocks at once is almost always a custodian, exchange or protocol, not an end owner.

We list the excluded addresses (address, reason, how many tokens) on the Holders page, and show the top-10 share both before and after. Rule 3 is a heuristic: it can exclude a genuine large investor who holds many names, which would make concentration look lower than it is.

## Wallet concentration on Solana

CoinGecko counts holders per token, so it cannot say how many wallets hold several stocks. Once a day the collector lists every token account of every Solana stock mint, under both the SPL Token and Token-2022 programs, through Helius `getProgramAccountsV2` in pages of 10,000 (about 1,600 calls and five minutes for 2.3M accounts). It reads only each account's owner and amount, and groups the accounts by owner in memory. Amounts use each mint's decimals and its current scaled-UI multiplier, and are valued at the per-share prices the site already has (see "Prices per share"). It uses no CoinGecko calls.

Three kinds of owner are left out of the wallet counts, and each is shown with its owner count and value:

1. **Pools and programs.** An owner key that is not a point on the ed25519 curve is a program-derived address, so no one holds a private key for it. These are AMM pool vaults, launchpad bonding curves (many memecoins are quoted in a stock token), lending and bridge programs. Each run looks up 1,000 of them at random to see which program owns them. Some turn out to be system-owned or bare addresses that could be smart-contract wallets, which belong to people, so the wallet count is a floor.
2. **Issuer keys.** The mint, freeze, permanent-delegate, multiplier, pause and metadata authorities named in each mint account. Issuers keep unsold inventory in these, which can be billions of dollars at token prices.
3. **Custodians and labelled pools.** The holder-exclusion list described above (CoinGecko-labelled pools, and addresses in the top 40 holders of five or more stock tokens), published in `csv/holder_exclusions.csv`.

- **A wallet is not a person.** One exchange wallet can hold for many people, and one person can use several wallets.
- **Only totals are stored.** Counts, value bands, concentration shares and the distributions the Wallet page compares against are saved, one row a day for the growth series. No wallet address is logged, stored or published, and the program sample keeps only counts by program.
- Positions in this scan run lower than CoinGecko's holder positions for the same tokens, mainly because CoinGecko counts pools, programs, issuers and custodians as holders too.
- For one token we tested, our holder count matched CoinGecko's to within three (9,524 vs 9,521).

## Sectors, fund types and listings

The Sectors page asks what kind of company or fund holders hold. Every tokenized stock and ETF is labelled once per **underlying** (CoinGecko's `rwa_id`), so all issuers' tokens for one company share its labels. No CoinGecko calls are added: the labels come from two files in `reference/`, read at build time.

- **Listings:** `reference/us_listings.csv` is the Nasdaq.com stock screener for Nasdaq, NYSE and NYSE American (one call per exchange, `scripts/fetch_us_listings.py`, dated in the file). A tokenized stock whose ticker is in it is **US-listed** on that exchange, with the company's country as Nasdaq reports it. A US-listed company from another country (an ADR such as Alibaba or TSMC, or a foreign company with US shares such as Spotify) counts as US-listed, and its country is shown. Tokens tracking shares listed abroad (Hong Kong `.HK`, Korea `.KS`) are **foreign-listed**; pre-IPO companies are **not listed**.
- **Sectors:** GICS-style sectors (Information Technology, Communication Services, Consumer Discretionary, Financials, Health Care, Industrials, Energy, Consumer Staples, Materials, Utilities, Real Estate), plus **Crypto-linked** (crypto exchanges, stablecoin issuers, token-treasury companies such as Strategy, and bitcoin miners, including miners moving into AI hosting) and **Pre-IPO / private** (CoinGecko's own label). The default comes from Nasdaq's industry label, mapped to a sector in `analytics/sectors.py`. Nasdaq's labels are not GICS, so `reference/classification_overrides.csv` corrects them where they differ: Alphabet, Meta, Netflix and Take-Two are Communication Services; Visa, Mastercard and PayPal are Financials; Amazon, Tesla and GameStop are Consumer Discretionary; Walmart and Costco are Consumer Staples; Uber and GE Vernova are Industrials, and so on.
- **SpaceX** (listed on Nasdaq; space, Starlink connectivity and AI) has no settled sector. We file it under Industrials (aerospace), next to Rocket Lab and the pre-IPO Anduril, and show on the page how the tech share moves if it is counted as tech instead.
- **ETFs** are all hand-labelled: a fund type (broad index; country or region index; sector or thematic; fixed income, meaning Treasury bills, Treasuries, corporate, high-yield and CLO funds; commodity; crypto fund; leveraged or inverse; income, options and other), what the fund holds (a sector, "Diversified", "Fixed income", "Commodities", "Crypto assets") and where its exposure is (US, China, Korea, global…). A leveraged fund is filed under "Leveraged / inverse" whatever it tracks.
- **Coverage:** an RWA in neither file is "Unclassified" and is counted in the live coverage panel (`rwas_unclassified`) and listed in `sectors.json`. On 13 Dec 2026 all 1,098 were classified: 605 from Nasdaq's industry labels and 493 hand-checked. The long tail (hundreds of names with no holders) leans on the industry mapping, so a few small names may sit in a neighbouring sector; the names that carry the holders were all checked by hand.
- **Measures per group:** underlyings, tokens, CoinGecko's tokenized market cap and 24 h volume, holder positions on all chains and on Solana, Solana DEX volume and liquidity, each as a share of the total. **Held vs value** is the group's share of holder positions ÷ its share of market cap: above 1× it has more holders than its value suggests. Sector shares are among single stocks; fund-type and listing shares are among all stocks and ETFs.
- **Tech, broadly** means Information Technology plus Communication Services, the internet, media and telecom companies GICS moved out of the tech sector in 2018. We show the narrow and the broad figure.
- **Wallets by group:** the daily wallet scan (below) also keeps, per wallet, which groups it holds (sector, fund type, listing, stock or ETF) as one more bitmask, and stores only counts: wallets holding any of a group, the same among wallets worth $1,000 or more, wallets holding only that group, and how many sectors wallets hold. No address is kept.
- **Holder positions are not people.** A wallet that holds Nvidia from three issuers counts three times in positions; the wallet counts fix that on Solana only.

## Why we don't split market cap by chain

A token's supply on each chain looks like an easy way to split value by chain, but it is wrong in practice. Issuers mint inventory before they sell it: one token had about 15 million units minted on Solana against about 0.2 million circulating. Some bridged deployments also report the maximum integer as supply. So we measure chains by holder positions, DEX volume and DEX liquidity, which are clean per chain.

## Coverage gaps (stated, not hidden)

- **Holder history is a CoinGecko beta endpoint** (`holders_chart`, Analyst plan). We fetch it for Solana tokens worth $10k or more and other chains' tokens worth $1M or more; smaller deployments have current counts only. Histories are forward-filled per deployment before summing, so a token joining the data does not look like a jump in holders.
- **Issuer tokens CoinGecko does not list.** The universe is CoinGecko's `/rwas` listing, which misses some issuer tokens. Backpack Securities' Anthropic token (ANT, mint `ANTBTZQ1EUuTxUs3tfeampxdqTWPHmwyJmcWj4xoAyNe`) is one: the busiest Anthropic token on Solana. Such tokens are mapped to their stock by hand in `reference/extra_tokens.csv`, each after checking the mint's issuer keys and metadata on the chain, and marked * where they appear. Their pools, holders, volume and liquidity come from CoinGecko's onchain endpoints like every other token's; their price and market cap come from the same onchain data (`/coins/markets` has no id for them) and are added to the stock's CoinGecko volume and market cap. Once CoinGecko lists one (matched by address, under any token id), its own row replaces the hand-mapped one automatically and nothing is counted twice; deleting a row from the file switches the token off.
- **Pre-IPO tokens folded into a listed stock.** CoinGecko lists PreStocks' pre-IPO Anthropic token (ANTHROPIC, mint `Pren1FvFX6J3E4kXhJuCiAD5aDmGEb7qJRncwA8Lkhw`) as its own asset, *Anthropic (Pre-IPO)*. It is exposure to the same company, so the Atlas counts it under Anthropic as one more issuer token, shown as its own row and marked pre-IPO: its holders, volume, liquidity and market cap add to Anthropic's in every ranking, sector share and wallet group. It keeps its own price scale (about $80 a token against $118 for the listed tokens), so it is left out of issuer price gaps, NYSE-session premiums and the spot-against-perp comparison, and the perps CoinGecko lists on the pre-IPO asset (priced on the same scale) are left out of Anthropic's. The mapping is `reference/rwa_merges.csv`; deleting its row undoes it.
- **Liquidity history** exists only from our own pool snapshots (every 6 hours since 11 Dec 2026). CoinGecko has no reserve history.
- **Asset history** (`/rwas/{id}/market_chart`) starts on 1 Jul 2025. Without it we sum issuer tokens' `/coins/{id}/market_chart` (365 days), which misses tokens CoinGecko has no price history for; the coverage count is shown with the chart.
- **Order books have no liquidity figure.** CoinGecko lists Manifest order-book markets among a token's pools (1,700+ markets on stock tokens, about 500 of them Ondo's), with their volume but no reserve, so tokens traded only there show no liquidity here. The "AMM gap" measures pool liquidity, not every way to trade.
- **Ondo's Solana trading is not pool trading.** CoinGecko puts Ondo's Solana DEX volume at a few hundred dollars a day at most ($242 on 14 Dec 2026); its RFQ fills ran to $150k–250k on each weekday of 7–11 Dec 2026 (about $213k on average, 390–460 fills a day) and $3k–12k a day at the weekend, counted from its mint program: about 0.5% of Solana stock-token volume on a weekday. So the issuer tables' volume is all Solana trading, not pool volume alone: for each issuer, the larger of Jupiter's own 24 h count and pool volume plus RFQ fills. The larger, not the sum, because Jupiter's count may already include Jupiter Z fills. Ondo's much larger total volume (about $40M a day) is on centralised exchanges, Ethereum and BSC, and Ondo's own venue, not Solana.
- **Archer's stock volume is bounded, not measured.** Archer lists about 90 markets on Backpack, xStocks and PreStocks tokens (none on Ondo's), but publishes volume per market only to API-key holders. Its volume over every market is a ceiling; Jupiter's count includes the Archer trades it routes.
- **Venue shares are pool shares.** Archer and Ondo's RFQ fills are not CoinGecko pools, so they are not in the venue chart.
- **Unique wallets are Solana only.** Other chains have holder counts per token from CoinGecko, so a wallet holding several tokens counts once per token there. Listing every holder of an EVM token would need a paid indexer.
- **Outlier pool-days:** a single pool's day above 100× that pool's median daily volume (and over $1M) is excluded from venue and off-hours figures and listed, with the count and total, in `csv/ohlcv_outliers.csv`. One example is SPCX/USDC on ZeroFi on 2 Nov 2026, reported at $893M against a $2.3M median. It may be a real event, but we cannot verify it and it would dominate every total.
- **Pools per token** are the first page CoinGecko returns (its top pools); very small pools can be missed.
- **Holder counts** depend on CoinGecko's indexer and may lag by hours.

## Forecasts

- Weekly series (last value of each week). Two models: **Bass diffusion** (an S-curve with an innovation rate *p*, an imitation rate *q* and a saturation level *m*, shifted so the series can start mid-adoption) and a **log-linear trend** (constant growth rate) as the baseline.
- **Bands** are the 10th–90th percentiles of a moving-block residual bootstrap (4-week blocks, because weekly errors are autocorrelated): refit on resampled residuals 200 times and add one draw of observation noise, so they are prediction intervals, not just parameter uncertainty. Low / base / high scenarios are those percentiles.
- **Backtest:** each model is refitted on data up to eight weeks before the end and asked to forecast those eight weeks. We publish the mean absolute percentage error and how many actuals fell inside the 80% band. If the error is large, that is the result.
- **Calibration:** in practice the bootstrap bands are too narrow (model error dominates noise), and the backtest shows it. We publish the raw coverage, then widen the band around its median by the smallest factor that puts 80% of the held-out weeks inside, and use that widened band going forward. Because the factor is fitted on the same eight weeks, it is a correction, not an independent test; both the factor and the raw coverage are shown.
- Series start on 1 Jul 2025, when CoinGecko's RWA history starts; earlier holder data covers only a handful of tokens.
- We lead with whichever model had the lower backtest error. We never publish a single-number target.
- **Solana DEX volume** is a flow, not a stock of adopters, so it gets only the log-linear trend. The series is the trailing seven-day volume of the 150 pools with the most 24 h volume today, starting three weeks after the first week above $1M (skipping the launch spike). Picking today's busiest pools leaves out pools that died, which flatters past growth; treat the trend as an upper bound. Its backtest error is large and is shown.
- The Solana series (holder positions, DEX volume) lead; all-chain series (market cap, supply at today's prices, all-chain holders) are shown as context.
- Market-cap forecasts are also shown at **today's prices** (each asset's supply × its latest price), so share-price moves are not mistaken for adoption.

## The weekly note

The note is written by code, not by hand. It leads with Solana (holders, trading, hours, outlook) and closes with all-chain context:

1. **Detectors** (adapted from BasisPoint's research-agent library) scan the series: change over a window against its typical size, a record high or low in the history we hold, and streaks of weekly moves.
2. Each finding becomes **one sentence from a template with `{{metric:…}}` placeholders**. Templates contain no digits of their own: every number comes from the metrics table.
3. Each sentence carries a **check** that is re-run against the data (for example, that "grew" matches the sign of the change). A sentence that fails is **dropped, not rewritten**, and the dropped list is published with the note.
4. An optional language-model pass may join and reorder sentences. Its output is rejected if any placeholder changes or any digit appears.

## Wallet ("Where do I sit?")

Read-only. The site reads a Solana address's token accounts (SPL Token and Token-2022) from a public RPC, keeps tokenized-stock mints, values them at the token's guarded price per share (see "Prices per share": a fresh, plausible CoinGecko price, else Jupiter's, else the stock price) and the Token-2022 multiplier in force, and places each holding against the token's holder count and supply distribution. Nothing is signed and nothing is stored.

## Collection schedule and API budget

| Task | Cadence | Main endpoints |
| --- | --- | --- |
| RWA universe + detail | daily | `/rwas/markets`, `/rwas/{id}` |
| History | daily (backfill once, then 2-day top-ups) | `/rwas/{id}/market_chart` |
| Venues | daily | `/rwas/{id}/tickers?depth=true` |
| Holder history | daily (`max` once, then 30 days) | `holders_chart` (Solana tokens ≥ $10k, other chains ≥ $1M) |
| Top holders | daily | `top_holders` (Solana tokens ≥ $100k) |
| Holder counts + distribution | daily | token `info` (all Solana deployments + the 600 largest elsewhere) |
| Solana pools | every 12 h | `/onchain/networks/solana/tokens/{mint}/pools` |
| Per-chain volume and liquidity | every 12 h | `/onchain/networks/{net}/tokens/multi` |
| Pool OHLCV | daily | `/onchain/.../pools/{pool}/ohlcv/day` and `/hour` (top 150 Solana pools) |
| Issuer token markets | every 6 h | `/coins/markets` |
| Perp tickers | every 12 h | `/derivatives/exchanges` + `/derivatives/exchanges/{id}` (top 100 venues, about 200 calls a day) |
| Token price vs stock | hourly | Jupiter Price API v3 (about 22 calls an hour) |
| Cost to trade | daily | Jupiter swap quotes, both legs at $100 / $1k / $10k (about 1,200 quotes) |
| Issuer control powers | daily | Solana RPC `getMultipleAccounts` (every stock mint, about a dozen calls) |
| Jupiter volume | every 6 h | Jupiter Tokens API v2 (about 11 calls) |
| Ondo RFQ fills | every 6 h | Solana RPC: Ondo mint program signatures, then each transaction (about 1,000 a weekday) |
| Archer markets | daily | Solana RPC `getProgramAccounts` (Archer market accounts); Archer `/v1/stats/dimensions` |
| DeFi lending | every 6 h | Kamino markets and reserves (about 55 calls) and reserve history; Jupiter Lend vaults and Earn; Loopscale stats and rate history |

The collector logs how many requests each run made (`collector_runs.detail.calls`); the total is about 8,000 a day.

## Attribution

Market data provided by [CoinGecko](https://www.coingecko.com/en/api). Company market caps, US listings and industry labels from Nasdaq.com (dated in `reference/`). Solana prices and Token-2022 multipliers from Jupiter's Price API.
