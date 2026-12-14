# Tokenized Stocks Atlas: web

Next.js 15 (App Router) site that renders the ETL output. Read-only research; data from the CoinGecko API.

```bash
npm install
npm run dev        # http://localhost:3000, uses the committed snapshot in ./data
npm run build && npm run start
```

## Data

Pages read JSON/CSV at request time from `DATA_DIR` (default `./data`), so a new ETL run shows up without a rebuild.

```bash
DATA_DIR=/path/to/etl/output npm run start
```

Raw files are served at `/data/<file>` (e.g. `/data/csv/stocks.csv`).

## Environment

| Variable | Default | Purpose |
|---|---|---|
| `DATA_DIR` | `./data` | ETL output directory |
| `CONTENT_DIR` | `../docs` | Where `method.md` lives (the repo's `docs/method.md`; the image copies it to `/app/content`) |
| `SOLANA_RPC_URL` | `https://api.mainnet-beta.solana.com` | Server-side RPC for `/wallet` (never sent to the browser) |
| `SITE_URL` | `http://localhost:3000` | Absolute base for OpenGraph URLs |

## Docker

```bash
docker build -t tsa-web .
docker run -p 3000:3000 -v /path/to/etl/output:/data tsa-web
```

The image runs the standalone server as a non-root user on port 3000 with `DATA_DIR=/data` (the committed snapshot is baked in as a fallback).

Market data provided by [CoinGecko](https://www.coingecko.com/en/api).
