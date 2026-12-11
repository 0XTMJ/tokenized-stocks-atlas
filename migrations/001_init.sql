-- tokenized-stocks-atlas: raw collection tables (snapshots, append-only).

create table if not exists collector_runs (
  ts      timestamptz not null default now(),
  task    text not null,
  ok      boolean not null,
  n       integer,
  ms      integer,
  error   text,
  detail  jsonb
);
create index if not exists collector_runs_task_ts on collector_runs (task, ts desc);

-- Daily snapshot of /rwas/markets (all ~750 RWAs).
create table if not exists rwa_markets_snap (
  snap_date   date not null,
  rwa_id      text not null,
  symbol      text,
  name        text,
  asset_type  text,
  price       double precision,
  market_cap  double precision,
  volume      double precision,
  raw         jsonb,
  ts          timestamptz not null default now(),
  primary key (snap_date, rwa_id)
);

-- Daily snapshot of /rwas/{id}?tokens&tokenized_market_data&perps_market_data (raw), plus flattened tokens.
create table if not exists rwa_detail_snap (
  snap_date  date not null,
  rwa_id     text not null,
  raw        jsonb,
  ts         timestamptz not null default now(),
  primary key (snap_date, rwa_id)
);

create table if not exists rwa_tokens (
  snap_date     date not null,
  rwa_id        text not null,
  token_id      text not null,
  token_symbol  text,
  issuer_id     text,
  issuer_name   text,
  platforms     jsonb,         -- {coingecko platform id: contract address}
  solana_mint   text,
  perps         jsonb,
  primary key (snap_date, token_id)
);
create index if not exists rwa_tokens_mint on rwa_tokens (solana_mint);

-- Solana pool snapshots per token (liquidity history starts from our first snapshot).
create table if not exists pool_snap (
  ts               timestamptz not null default now(),
  mint             text not null,
  pool_address     text not null,
  dex              text,
  name             text,
  base_token       text,
  quote_token      text,
  reserve_usd      double precision,
  volume_h24       double precision,
  fee_pct          double precision,
  base_liq_usd     double precision,
  quote_liq_usd    double precision,
  price_usd        double precision,
  pool_created_at  timestamptz,
  volume           jsonb,
  transactions     jsonb,
  raw              jsonb
);
create index if not exists pool_snap_mint_ts on pool_snap (mint, ts desc);
create index if not exists pool_snap_pool_ts on pool_snap (pool_address, ts desc);

-- Jupiter price v3 metadata per Solana mint (price, decimals, liquidity, stock price, multiplier).
create table if not exists token_meta (
  ts             timestamptz not null default now(),
  mint           text not null,
  usd_price      double precision,
  decimals       integer,
  liquidity      double precision,
  stock_price    double precision,
  stock_source   text,
  multiplier     double precision,
  new_multiplier double precision,
  raw            jsonb
);
create index if not exists token_meta_mint_ts on token_meta (mint, ts desc);

-- Raw API payloads that need the paid key (holders, tickers, history). Parsed in the analytics layer.
create table if not exists raw_payloads (
  ts        timestamptz not null default now(),
  kind      text not null,     -- holders_chart_max / holders_chart_30d / top_holders / rwa_tickers / rwa_market_chart
  key       text not null,     -- e.g. network:address or rwa_id[:page]
  payload   jsonb
);
create index if not exists raw_payloads_kind_key_ts on raw_payloads (kind, key, ts desc);
