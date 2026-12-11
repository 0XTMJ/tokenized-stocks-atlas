# Demo script (3 minutes)

Record at 1440×900, dark theme, browser zoom 110%. Numbers below are filled from the live site on recording day; read them off the screen, don't memorise.

| Time | Screen | Say |
| --- | --- | --- |
| 0:00–0:15 | Home, top | "Tokenized stocks are crypto's fastest-growing long tail: over a thousand of them on CoinGecko. How big are they really, who holds them, and is the growth real? This is the Tokenized Stocks Atlas, built on CoinGecko's RWA and onchain APIs." |
| 0:15–0:50 | KPI strip, then cards: Perps eat spot → The weekend market → Where holders live | "Three findings. One: perps on the same stocks trade [N×] the tokenized spot. Two: [X%] of Solana tokenized-stock DEX volume trades while Wall Street is closed, against [Y%] of the hours. Three: Solana has [Z%] of holder positions, [rank] among chains. Every card is one chart, one sentence, a CSV and an embed." Click **Embed**, show the iframe snippet. |
| 0:50–1:30 | `/stocks` → search "Tesla" → drilldown | "Fragmentation: Tesla exists as [N] tokens from [M] issuers on [K] chains. Here's each deployment's holders, DEX volume and liquidity, and the Solana pools behind it. Solana's share depends on how you measure it, so we show all three." Scroll to pools. |
| 1:30–1:55 | `/liquidity` | "On Solana: venue share by DEX, the off-hours heatmap, and the AMM gap: [issuer]'s Solana tokens mostly have no AMM pool, because they trade on order books that CoinGecko's pool data doesn't cover. We say that on the page." |
| 1:55–2:25 | `/forecasts` | "Adoption curves: Bass diffusion and a log-linear baseline, with 10–90% bands. Here's the backtest: fitted eight weeks ago, the forecast missed by [MAPE] and the band caught [coverage]. No single-number targets." |
| 2:25–2:45 | `/notes/[week]` | "The weekly note is written by code: detectors find what changed, sentences come from templates whose every number is a placeholder filled from data, and each claim is re-checked; failed claims are dropped and listed." Show the thread draft. |
| 2:45–3:00 | `/wallet` → paste an address → `/method` | "Paste or connect a Solana wallet, read-only, to see where you sit in each holder distribution. Method, coverage gaps and every endpoint are on the method page. Data: CoinGecko API." |
