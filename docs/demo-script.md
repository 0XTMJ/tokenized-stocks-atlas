# Demo script (3 minutes)

Record at 1440×900 on https://atlas.basispoint.xyz, browser zoom 100%. The figures below are from 13–14 Dec 2026 (a weekend, so DEX volume is low and the "weekend" premium is live). The site updates hourly, the wallet scan, quotes and issuer-powers scan daily, and perps twice a day, so read the numbers off the screen rather than from here. Anchors (`#cost`, `#controls`…) jump straight to each section.

| Time | Screen | Say |
| --- | --- | --- |
| 0:00–0:15 | Home, hero | "An atlas of tokenized stocks on Solana, built on CoinGecko's RWA and onchain APIs. Solana has 42% of all tokenized-stock holder positions, more than any other chain, but about a sixth of onchain DEX volume. The site explains that gap." |
| 0:15–0:35 | **Holders →**, then `/sectors` | "We read every token account of every Solana stock mint and grouped them by wallet: 855,000 wallets, 298,000 holding two or more stocks. But only 8,000 hold $1,000 or more, the median holds 27 cents, and the top 1% hold 96% of the value. What they hold: over 40% of the $1,000-plus wallets own an IT stock. We keep totals only, never addresses." |
| 0:35–1:05 | `/liquidity`, then `#cost`, then `#premium` | "Meteora, Raydium CLMM and Orca carry over 90% of the volume, but only 121 of 1,098 tokens have a $10k pool. So we priced real trades: Jupiter quotes for buying $1,000 and selling straight back. On the typical holder's token that costs 0.19%; for the typical Ondo token there's no route at all, even for $100. And off-hours, the token sets the price: 0.21% from the stock in NYSE hours, 0.41% at weekends, drifting from Friday's close." |
| 1:05–1:35 | `/issuers`, then `#controls` | "xStocks has the holders, but Backpack, on just 79 tokens, has 70% of the trading, half of it Anthropic, and issuers price the same stock within a median 0.22% of each other. Then we read every mint account: 97% of holdings are in Token-2022 tokens the issuer can move or burn from any wallet, a permanent delegate. Ondo is the big exception. Every token can be frozen; PreStocks takes 1% on every transfer." |
| 1:35–1:55 | `/stocks` → Nvidia | "Every stock with a Solana token. Nvidia: each mint linked to Solscan, its $1,000 round-trip cost, what its issuer can do to holders, its pools, and perps on the same stock on 75 venues. Stale CoinGecko prices are flagged and kept out of wallet values." |
| 1:55–2:10 | `/forecasts` | "Forecasts are ranges, never a single number. The holder curve missed by about 7% on eight weeks it never saw; DEX volume missed by 76%, and we show that instead of hiding it." |
| 2:10–2:25 | `/notes` (latest week) | "The weekly note is written by code: every number filled from data, every claim re-checked, and failed claims dropped and listed. It leads with Solana." |
| 2:25–2:45 | `/wallet` | "Paste any Solana wallet, read-only: what it holds at a guarded price per share, where it ranks in each token, and its percentile among all 855,000 wallets." |
| 2:45–3:00 | `/chains#perps` | "Other chains and perps are context. Perps on 611 of these stocks hold $14.7 billion of open interest, four times the tokens themselves; Solana spot sits within a median 0.35% of the perp. Every chart names its source. Data: CoinGecko API." |

## Backup lines (if a section is slow to load or there's time)

- **Gold** (`/chains`, Beyond Solana): "The gold-ETF token GLDx has four times the Solana holders of every physical-gold token combined."
- **Stocks as money** (`/liquidity`): "Something only Solana does: 1,550 launchpad pools, mostly memecoins, use a tokenized stock as their quote currency."
- **Pre-IPO** (`/issuers`): "OpenAI's four pre-IPO tokens are 24% apart: there's no listed price to anchor them."
- **Multipliers** (`/method`): "CoinGecko quotes 133 of 186 split-adjusted Token-2022 tokens per raw token, not per share; we convert them before any value is shown."
