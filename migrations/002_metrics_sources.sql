-- tokenized-stocks-atlas: sources for the metrics layer (all snapshots append-only unless keyed).

-- CoinGecko asset-platform id -> onchain network id (from /onchain/networks).
create table if not exists network_map (
  platform_id  text primary key,
  network_id   text not null,
  name         text,
  ts           timestamptz not null default now()
);

-- /coins/markets for every issuer token (each tokens[].id is a CoinGecko coin id).
create table if not exists token_market_snap (
  ts            timestamptz not null default now(),
  token_id      text not null,
  price         double precision,
  market_cap    double precision,
  fdv           double precision,
  volume        double precision,
  circ_supply   double precision,
  total_supply  double precision,
  raw           jsonb
);
create index if not exists token_market_snap_tok_ts on token_market_snap (token_id, ts desc);

-- Per-chain deployment of each issuer token: /onchain/networks/{net}/tokens/multi (supply, price, reserves).
create table if not exists chain_token_snap (
  ts             timestamptz not null default now(),
  network        text not null,
  address        text not null,
  token_id       text,
  supply         double precision,     -- normalized_total_supply on this chain
  price          double precision,
  market_cap     double precision,
  fdv            double precision,
  reserve_usd    double precision,     -- total pool reserves on this chain
  volume_h24     double precision,
  raw            jsonb
);
create index if not exists chain_token_snap_net_addr_ts on chain_token_snap (network, address, ts desc);

-- Holder count + distribution per chain deployment: /onchain/networks/{net}/tokens/{addr}/info.
create table if not exists holder_snap (
  ts           timestamptz not null default now(),
  network      text not null,
  address      text not null,
  token_id     text,
  holders      bigint,
  top10_pct    double precision,
  p11_20_pct   double precision,
  p21_40_pct   double precision,
  rest_pct     double precision,
  source_ts    timestamptz,
  raw          jsonb
);
create index if not exists holder_snap_net_addr_ts on holder_snap (network, address, ts desc);

-- Pool OHLCV (day + hour), upserted.
create table if not exists pool_ohlcv (
  network       text not null,
  pool_address  text not null,
  tf            text not null,          -- day | hour
  t             timestamptz not null,
  o double precision, h double precision, l double precision, c double precision,
  v_usd         double precision,
  primary key (pool_address, tf, t)
);

-- Daily history per issuer token (/coins/{id}/market_chart, keyless up to 365 d) and per RWA (/rwas/{id}/market_chart, key).
create table if not exists token_history (
  token_id    text not null,
  d           date not null,
  price       double precision,
  market_cap  double precision,
  volume      double precision,
  primary key (token_id, d)
);
create table if not exists rwa_history (
  rwa_id      text not null,
  d           date not null,
  price       double precision,
  market_cap  double precision,
  volume      double precision,
  primary key (rwa_id, d)
);

-- Holder history per chain deployment (/onchain/.../holders_chart, Analyst key).
create table if not exists holder_history (
  network   text not null,
  address   text not null,
  d         date not null,
  holders   bigint,
  primary key (network, address, d)
);
