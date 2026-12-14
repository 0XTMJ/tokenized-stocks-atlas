import fs from "node:fs";
import path from "node:path";

// Typed, failure-tolerant loaders for the ETL output. Files are read at request
// time from DATA_DIR (default ./data) and cached in memory keyed by mtime, so a new
// snapshot appears without a rebuild. Every field may be null or missing.

export type Num = number | null | undefined;
export type Str = string | null | undefined;
export type Row = Record<string, unknown>;

export function dataDir(): string {
  return path.resolve(process.env.DATA_DIR || path.join(process.cwd(), "data"));
}

const cache = new Map<string, { mtimeMs: number; size: number; value: unknown }>();

/** Resolve a relative path inside DATA_DIR; null if it escapes the directory. */
export function safeDataPath(rel: string): string | null {
  const root = dataDir();
  const full = path.resolve(root, rel);
  if (full !== root && !full.startsWith(root + path.sep)) return null;
  return full;
}

export function readJson<T>(rel: string): T | null {
  const full = safeDataPath(rel);
  if (!full) return null;
  try {
    const st = fs.statSync(full);
    const hit = cache.get(full);
    if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.value as T;
    const value = JSON.parse(fs.readFileSync(full, "utf8")) as T;
    cache.set(full, { mtimeMs: st.mtimeMs, size: st.size, value });
    return value;
  } catch {
    return null;
  }
}

export function dataFileExists(rel: string | null | undefined): boolean {
  if (!rel) return false;
  const full = safeDataPath(rel);
  if (!full) return false;
  try {
    return fs.statSync(full).isFile();
  } catch {
    return false;
  }
}

/** Public URL for a data file (csv/json) served by the /data route. */
export function dataUrl(rel: string | null | undefined): string | null {
  if (!rel) return null;
  return `/data/${rel.replace(/^\/+/, "")}`;
}

function arr<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}

// ---------------------------------------------------------------- types

export interface Attribution {
  text?: Str;
  url?: Str;
}

export interface Coverage {
  generated_at?: Str;
  markets_snapshot?: Str;
  counts?: Record<string, Num>;
  growth_source?: Str;
  holder_history_source?: Str;
  key_tier?: Str;
  collector_last_ok?: Record<string, Str> | null;
  attribution?: Attribution | null;
  [k: string]: unknown;
}

export interface Kpis {
  stock_mcap?: Num;
  etf_mcap?: Num;
  stock_volume?: Num;
  etf_volume?: Num;
  n_stocks?: Num;
  n_etfs?: Num;
  n_issuer_tokens?: Num;
  n_issuers?: Num;
  n_chains?: Num;
  perp_volume?: Num;
  perp_spot_ratio?: Num;
  holder_positions?: Num;
  solana_holder_share?: Num;
  solana_dex_volume_share?: Num;
  solana_dex_liquidity_share?: Num;
  stocks_on_solana?: Num;
  max_issuers_one_stock?: Num;
  offhours_share?: Num;
  offhours_hours_share?: Num;
  tail_bottom60_median?: Num;
  tail_top10_share?: Num;
  mcap_30d_change?: Num;
}

export interface StockRow {
  rwa_id: string;
  symbol?: Str;
  name?: Str;
  asset_type?: Str;
  image?: Str;
  market_cap?: Num;
  volume?: Num;
  mcap_chg_24h?: Num | string;
  perp_volume?: Num;
  perp_oi?: Num;
  perp_x_spot?: Num;
  turnover?: Num;
  n_tokens?: Num;
  n_issuers?: Num;
  n_chains?: Num;
  n_solana_tokens?: Num;
  issuer_hhi?: Num;
  top_issuer?: Str;
  top_issuer_share?: Num;
  holders_all?: Num;
  holders_solana?: Num;
  solana_holders_share?: Num;
  dex_volume_all?: Num;
  dex_volume_solana?: Num;
  solana_dex_volume_share?: Num;
  dex_liquidity_all?: Num;
  dex_liquidity_solana?: Num;
  /** Market cap of the stock's issuer tokens that have a Solana mint (CoinGecko token figures, all chains). */
  mcap_solana?: Num;
  solana_dex_liquidity_share?: Num;
  chain_hhi_holders?: Num;
  pre_ipo?: boolean | null;
  has_detail?: boolean | null;
  /** GICS-style sector and fund type (from analytics/sectors.py); absent in older snapshots. */
  sector?: Str;
  fund_type?: Str;
  listing_group?: Str;
  country?: Str;
}

export interface Overview {
  kpis?: Kpis | null;
  coverage?: Coverage | null;
  growth?: { d: string; market_cap?: Num; volume?: Num; n?: Num }[] | null;
  csv_growth?: Str;
  top_stocks?: StockRow[] | null;
}

export type ChartType = "bar" | "bar_pair" | "stacked_share" | "lorenz" | string;

export interface ChartSpec {
  type?: ChartType;
  x?: string;
  y?: string;
  series?: [string, string][] | null;
  stack?: string;
  data?: Row[] | null;
  log?: boolean | null;
  ylabel?: Str;
}

export interface Card {
  id: string;
  title?: Str;
  sentence?: Str;
  chart?: ChartSpec | null;
  csv?: Str;
  source?: Str;
  status?: "ok" | "pending" | string | null;
  detail?: Str;
  caveat?: Str;
  scope?: "solana" | "context" | string | null;
}

export interface Token {
  token_id?: Str;
  name?: Str;
  token_symbol?: Str;
  issuer_id?: Str;
  issuer_name?: Str;
  /** Price per share (Solana tokens: CoinGecko's price divided by the Token-2022 multiplier when it quotes per raw token). */
  price?: Num;
  /** CoinGecko's own price, set only when it quotes per raw token rather than per share. */
  price_quoted?: Num;
  price_basis?: "share" | "token" | "unknown" | null;
  price_multiplier?: Num;
  /** Price per share against the stock's median issuer price (0.01 = 1% dearer). */
  price_vs_median?: Num;
  /** Whether this token's price counts toward the issuer gap (traded, fresh, plausible). */
  price_counted?: boolean | null;
  /** Hours between CoinGecko's last update of this price and its snapshot. */
  price_age_h?: Num;
  /** Older than the guard allows (3 h): not used for wallet values. */
  price_stale?: boolean | null;
  /** More than 20% from the listed stock price (0.5-2x for other references): not used for wallet values. */
  price_outlier?: boolean | null;
  market_cap?: Num;
  volume?: Num;
  solana_mint?: Str;
  perp_volume?: Num;
  perp_oi?: Num;
  /** Issuer powers over this Solana mint (null for tokens with no Solana mint). */
  controls?: MintControls | null;
  /** Round-trip cost (buy with USDC, sell straight back) at $100 / $1k / $10k from Jupiter quotes; null = no route or not sampled. */
  trade_cost_100?: Num;
  trade_cost_1000?: Num;
  trade_cost_10000?: Num;
  /** Whether this mint was in the quote sample (so a null cost means no route). */
  trade_quoted?: boolean | null;
  /** false: an issuer token CoinGecko's /rwas does not list, mapped by hand (reference/extra_tokens.csv). */
  coingecko_listed?: boolean | null;
  /** true: a pre-IPO token folded into this stock (reference/rwa_merges.csv); own price scale, left out of price gaps. */
  pre_ipo?: boolean | null;
}

export interface MintControls {
  /** Keys of CONTROL_POWERS held: permanent_delegate, freeze, pause, mint, multiplier, transfer_fee, default_frozen. */
  powers?: string[];
  fee_bps?: Num;
  paused?: boolean | null;
  hook_reserved?: boolean | null;
  kinds?: Record<string, "key" | "program">;
}

export interface Deployment {
  token_id?: Str;
  issuer_name?: Str;
  network?: Str;
  network_name?: Str;
  address?: Str;
  holders?: Num;
  top10_pct?: Num;
  volume_h24?: Num;
  reserve_usd?: Num;
}

export interface Pool {
  pool_address?: Str;
  name?: Str;
  dex?: Str;
  issuer?: Str;
  reserve_usd?: Num;
  volume_h24?: Num;
  tx_h24?: Num;
  token_id?: Str;
  quote?: Str;
  quote_mint?: Str;
}

export interface StockDetail {
  stock?: StockRow | null;
  tokens?: Token[] | null;
  deployments?: Deployment[] | null;
  pools?: Pool[] | null;
  history?: { d: string; market_cap?: Num; volume?: Num }[] | null;
  history_source?: Str;
  price_gap?: PriceGap | null;
  perps?: PerpTicker[] | null;
  perp_summary?: Pick<PerpStock, "venues" | "tickers" | "oi" | "volume" | "premium" | "perp_price" | "solana_spot" | "spot_vs_perp" | "hl_funding_apr" | "onchain_oi_share"> | null;
}

export interface IssuerRow {
  issuer_id?: Str;
  issuer_name?: Str;
  n_tokens?: Num;
  n_rwas?: Num;
  market_cap?: Num;
  volume?: Num;
  n_solana?: Num;
  n_chains?: Num;
  chains?: string[] | null;
  holders?: Num;
  holders_solana?: Num;
  dex_volume_solana?: Num;
  dex_liquidity_solana?: Num;
  mcap_share?: Num;
}

export interface ChainRow {
  network: string;
  network_name?: Str;
  deployments?: Num;
  rwas?: Num;
  issuers?: Num;
  holders?: Num;
  dex_volume?: Num;
  dex_liquidity?: Num;
  holders_share?: Num;
  dex_volume_share?: Num;
  dex_liquidity_share?: Num;
  deployments_share?: Num;
}

export interface ChainMix {
  network?: Str;
  issuer_name?: Str;
  holders?: Num;
  dex_volume?: Num;
  dex_liquidity?: Num;
  deployments?: Num;
}

export interface HolderTop {
  token_id?: Str;
  rwa_id?: Str;
  issuer_name?: Str;
  network?: Str;
  network_name?: Str;
  holders?: Num;
  top10_pct?: Num;
  p11_20_pct?: Num;
  p21_40_pct?: Num;
  rest_pct?: Num;
  symbol?: Str;
  name?: Str;
}

export interface Holders {
  top?: HolderTop[] | null;
  csv_top?: Str;
  series?: Row[] | null;
  series_source?: Str;
  csv_series?: Str;
  concentration?: { median_top10_pct?: Num; by_network?: Record<string, Num> | null; n?: Num } | null;
}

export interface Offhours {
  closed_share?: Num;
  closed_hours_share?: Num;
  weekend_share?: Num;
  weekend_hours_share?: Num;
  window_start?: Str;
  window_end?: Str;
  pools?: Num;
  total_volume?: Num;
  by_bucket?: Record<string, Num> | null;
}

export interface Liquidity {
  by_dex?: { dex?: Str; pools?: Num; liquidity?: Num; volume_h24?: Num; volume_share?: Num; liquidity_share?: Num; turnover?: Num }[] | null;
  csv_by_dex?: Str;
  coverage?: { issuer?: Str; mints?: Num; with_any_pool?: Num; with_10k_pool?: Num; liquidity?: Num }[] | null;
  csv_coverage?: Str;
  quote_pools?: Pool[] | null;
  top_pools?: Pool[] | null;
  venue_daily?: Row[] | null;
  csv_venue_daily?: Str;
  liquidity_history?: Row[] | null;
  csv_liquidity_history?: Str;
  offhours?: Offhours | null;
  offhours_profile?: { dow?: Num; hour?: Num; v_usd?: Num; share?: Num }[] | null;
  csv_offhours?: Str;
  n_mints?: Num;
}

export interface Perps {
  n?: Num;
  perp_volume?: Num;
  perp_oi?: Num;
  spot_volume?: Num;
  tokenized_mcap?: Num;
  ratio?: Num;
  oi_over_mcap?: Num;
  median_ratio?: Num;
  share_perps_bigger?: Num;
  rows?: StockRow[] | null;
  csv?: Str;
}

export interface Tail {
  n?: Num;
  total_volume?: Num;
  top10_share?: Num;
  top50_share?: Num;
  bottom60_n?: Num;
  bottom60_median?: Num;
  bottom60_share?: Num;
  under_1k?: Num;
  under_10k?: Num;
  zero?: Num;
  median?: Num;
  lorenz?: Row[] | null;
  csv?: Str;
}

export interface Backtest {
  fit_end?: Str;
  weeks?: Num;
  mape?: Num;
  coverage_80?: Num;
  bias?: Num;
  points?: { d: string; actual?: Num; p10?: Num; p50?: Num; p90?: Num }[] | null;
}

export interface ForecastModel {
  fitted?: { d: string; y?: Num }[] | null;
  forecast?: { d: string; p10?: Num; p50?: Num; p90?: Num }[] | null;
  params?: Num[] | null;
  param_names?: string[] | null;
  saturation?: Num;
  share_of_saturation_now?: Num;
  peak_adoption_week?: Str;
  weekly_growth?: Num;
  in_sample_mape?: Num;
  backtest?: Backtest | null;
  error?: Str;
}

export interface ForecastSeries {
  name?: Str;
  unit?: Str;
  status?: Str;
  n_weeks?: Num;
  history?: { d: string; y?: Num }[] | null;
  preferred?: Str;
  models?: Record<string, ForecastModel> | null;
  scope?: "solana" | "context" | string | null;
  note?: Str;
}

export interface Forecasts {
  series?: ForecastSeries[] | null;
  growth_source?: Str;
}

export interface NoteSentence {
  text?: Str;
  source?: Str;
  link?: Str;
}

export interface Note {
  week?: Str;
  title?: Str;
  generated_at?: Str;
  summary?: Str;
  sections?: { heading?: Str; sentences?: NoteSentence[] | null }[] | null;
  metrics?: Record<string, { value?: unknown; kind?: Str; shown?: Str }> | null;
  dropped?: unknown[] | null;
  thread?: string[] | null;
  polished?: unknown;
  attribution?: Str;
}

export interface WalletMint {
  mint: string;
  token_id?: Str;
  rwa_id?: Str;
  symbol?: Str;
  name?: Str;
  issuer?: Str;
  holders?: Num;
  top10_pct?: Num;
  p11_20_pct?: Num;
  p21_40_pct?: Num;
  rest_pct?: Num;
  /** USD per share; value = token units x multiplier x price. */
  price?: Num;
  price_basis?: "share" | "token" | "unknown" | null;
  /** Token-2022 scaled-UI multiplier in force now (newMultiplier once effective). */
  multiplier?: Num;
  top40_amounts?: number[] | null;
}

// ---------------------------------------------------------------- loaders

export interface SolanaKpis {
  holders_rank?: Num;
  volume_rank?: Num;
  liquidity_rank?: Num;
  wallets?: Num;
  wallets_2plus?: Num;
  wallets_5plus?: Num;
  wallets_1k?: Num;
  wallets_as_of?: Str;
  holder_positions?: Num;
  holder_share?: Num;
  dex_volume_share?: Num;
  dex_liquidity_share?: Num;
  dex_volume_24h?: Num;
  dex_liquidity?: Num;
  stocks_with_token?: Num;
  n_stocks?: Num;
  n_mints?: Num;
  n_issuers?: Num;
  pools_10k?: Num;
  mints_10k?: Num;
  offhours_share?: Num;
  offhours_hours_share?: Num;
  weekend_share?: Num;
  weekend_hours_share?: Num;
  holders_30d_change?: Num;
  n_quote_pools?: Num;
  /** Jupiter's own 24 h volume over every Solana stock mint, and its ratio to CoinGecko's pool volume. */
  jup_volume_24h?: Num;
  jup_volume_ratio?: Num;
  /** Ondo's request-for-quote fills (mint + redeem), last 24 h and the average weekday. */
  ondo_rfq_24h?: Num;
  ondo_rfq_weekday_avg?: Num;
}

export interface SolanaDex {
  dex?: Str;
  dex_name?: Str;
  pools?: Num;
  liquidity?: Num;
  volume_h24?: Num;
  mints?: Num;
  volume_share?: Num;
  liquidity_share?: Num;
}

export interface SolanaIssuer {
  issuer_id?: Str;
  issuer_name?: Str;
  n_solana?: Num;
  holders_solana?: Num;
  dex_volume_solana?: Num;
  dex_liquidity_solana?: Num;
  mints?: Num;
  with_any_pool?: Num;
  with_10k_pool?: Num;
  liquidity?: Num;
  holders_share?: Num;
  dex_volume_share?: Num;
  dex_liquidity_share?: Num;
  jup_volume_solana?: Num;
  jup_volume_share?: Num;
  rfq_volume_24h?: Num;
  rfq_volume_weekday_avg?: Num;
  archer_markets?: Num;
  /** All Solana trading, 24 h: the larger of Jupiter's count and pools + RFQ fills (falls back to pool volume). */
  volume_solana?: Num;
  volume_share?: Num;
}

/** Jupiter's own 24 h volume against CoinGecko's pool volume (collector task jup_stats). */
export interface SolanaJupiter {
  summary?: { as_of?: Str; jup_volume?: Num; cg_volume?: Num; ratio?: Num; mints?: Num; traded?: Num };
  issuers?: { issuer?: Str; mints?: Num; cg_volume?: Num; jup_volume?: Num; jup_trades?: Num; traded?: Num; ratio?: Num; jup_share?: Num }[];
  csv?: Str;
  csv_issuers?: Str;
}

/** Ondo's request-for-quote fills on Solana (collector task ondo_flow): mint = buy, redeem = sell. */
export interface OndoFlow {
  summary?: {
    from?: Str; as_of?: Str; usd_24h?: Num; fills_24h?: Num; buy_24h?: Num; sell_24h?: Num; days_7d?: Num; usd_7d?: Num;
    usd_7d_daily?: Num; usd_weekday_avg?: Num; weekdays?: Num; tokens_7d?: Num; fills_7d?: Num; median_fill_7d?: Num;
    /** when router tagging (Jupiter Z, Titan...) starts, and how many hours it covers */
    routers_from?: Str; routers_hours?: Num;
  };
  daily?: { d: string; buy?: Num; sell?: Num; usd?: Num; fills?: Num }[];
  tokens?: { mint?: Str; symbol?: Str; rwa_id?: Str; fills?: Num; usd?: Num }[];
  routers?: { router?: Str; fills?: Num; usd?: Num; tokens?: Num; fill_share?: Num; usd_share?: Num }[];
  csv?: Str;
  csv_tokens?: Str;
  csv_routers?: Str;
}

/** Archer's order-book markets on stock tokens (collector task archer). */
export interface ArcherBlock {
  summary?: {
    as_of?: Str; markets_total?: Num; stock_markets?: Num; stock_tokens?: Num; volume_24h_all?: Num; volume_7d_all?: Num;
    trades_24h_all?: Num; per_market_volume?: boolean; stock_volume_24h?: Num;
  };
  issuers?: { issuer?: Str; markets?: Num; tokens?: Num; volume_24h?: Num }[];
  markets?: { market?: Str; base_mint?: Str; issuer?: Str; symbol?: Str; rwa_id?: Str; volume_24h?: Num; liquidity?: Num }[];
  csv?: Str;
}

export interface SolanaTopToken {
  token_id?: Str;
  rwa_id?: Str;
  symbol?: Str;
  token_symbol?: Str;
  issuer_name?: Str;
  address?: Str;
  holders?: Num;
  top10_pct?: Num;
  volume_h24?: Num;
  reserve_usd?: Num;
}

export interface Solana {
  kpis?: SolanaKpis | null;
  by_dex_stock_pairs?: SolanaDex[] | null;
  csv_by_dex_stock_pairs?: Str;
  pool_kinds?: { kind?: Str; pools?: Num; liquidity?: Num; volume_h24?: Num }[] | null;
  n_pools?: Num;
  n_pools_10k?: Num;
  n_stock_pair_pools?: Num;
  depth?: { bucket: string; mints?: Num; share?: Num }[] | null;
  csv_depth?: Str;
  depth_by_issuer?: Row[] | null;
  n_mints_10k?: Num;
  n_mints_any_pool?: Num;
  n_mints?: Num;
  issuers?: SolanaIssuer[] | null;
  csv_issuers?: Str;
  top_tokens?: SolanaTopToken[] | null;
  csv_top_tokens?: Str;
  holders_top10_tokens_share?: Num;
  tokens_with_holders?: Num;
  tokens_over_1k_holders?: Num;
  holder_series?: { d: string; holders?: Num }[] | null;
  holders_30d_change?: Num;
  holders_90d_change?: Num;
  holder_share_series?: { d: string; share?: Num }[] | null;
  weekly_volume?: { d: string; volume?: Num }[] | null;
  jupiter?: SolanaJupiter | null;
  ondo_flow?: OndoFlow | null;
  archer?: ArcherBlock | null;
  venue_windows?: Record<string, { from?: Str; to?: Str; days?: Num; rows?: { dex?: Str; dex_name?: Str; volume?: Num; volume_share?: Num }[] }> | null;
}

/** Wallet concentration on Solana (collector task "wallets"): aggregates only, no addresses. */
type Band = { label: string; lo: number; hi: number | null; wallets: Num; value: Num };
export interface Wallets {
  as_of?: Str;
  source?: Str;
  mints_total?: Num;
  mints_scanned?: Num;
  mints_failed?: Num;
  mints_priced?: Num;
  stocks_scanned?: Num;
  token_accounts?: Num;
  wallets?: Num;
  positions?: Num;
  positions_unpriced?: Num;
  unpriced_position_share?: Num;
  cg_positions?: Num;
  excluded?: Record<"program" | "issuer" | "custodian", { owners: Num; value: Num; positions: Num }>;
  program_sample?: { n: Num; groups: Record<string, Num>; programs: { program: string; label: string; share: Num }[] };
  at_least_stocks?: Record<string, Num>;
  at_least_value?: Record<string, Num>;
  by_stocks?: Band[];
  by_tokens?: Record<string, Num>;
  value_bands?: Band[];
  by_issuers?: Record<string, Num>;
  cross?: Record<string, { n: Num; "2": Num; "5": Num }>;
  value?: { total?: Num; top10_wallets?: Num; top100_wallets?: Num; top1pct?: Num; top10pct?: Num; median?: Num; mean?: Num };
  mean_stocks?: Num;
  cdf_value?: { usd: number; below: Num }[];
  cdf_stocks?: { stocks: number; below: Num }[];
  history?: { d: string; wallets?: Num; stocks_2plus?: Num; stocks_5plus?: Num; usd_500?: Num; usd_1k?: Num; usd_10k?: Num }[];
  csv?: Str;
  csv_history?: Str;
}

export function getWallets(): Wallets | null {
  const w = readJson<Wallets>("wallets.json");
  return w && w.wallets ? w : null;
}

export function getSolana(): Solana {
  return readJson<Solana>("solana.json") ?? {};
}

export function getOverview(): Overview {
  return readJson<Overview>("overview.json") ?? {};
}

export function getMeta(): Coverage {
  return readJson<Coverage>("meta.json") ?? getOverview().coverage ?? {};
}

export function getCards(): Card[] {
  const c = readJson<{ cards?: Card[] }>("cards.json");
  return arr<Card>(c?.cards).filter((x) => x && typeof x.id === "string");
}

export function getCard(id: string): Card | null {
  return getCards().find((c) => c.id === id) ?? null;
}

export function getStocks(): { rows: StockRow[]; csv?: Str; as_of?: Str } {
  const s = readJson<{ rows?: StockRow[]; csv?: Str; as_of?: Str }>("stocks.json");
  return { rows: arr<StockRow>(s?.rows).filter((r) => r && r.rwa_id), csv: s?.csv, as_of: s?.as_of };
}

const SAFE_ID = /^[a-z0-9][a-z0-9._-]{0,200}$/i;

export function getStockDetail(id: string): StockDetail | null {
  if (!SAFE_ID.test(id)) return null;
  return readJson<StockDetail>(`stock/${id}.json`);
}

export function getIssuers(): { rows: IssuerRow[]; csv?: Str; hhi_mcap?: Num } {
  const s = readJson<{ rows?: IssuerRow[]; csv?: Str; hhi_mcap?: Num }>("issuers.json");
  return { rows: arr<IssuerRow>(s?.rows), csv: s?.csv, hhi_mcap: s?.hhi_mcap };
}

export function getChains(): { rows: ChainRow[]; mix: ChainMix[]; csv?: Str; csv_mix?: Str } {
  const s = readJson<{ rows?: ChainRow[]; mix?: ChainMix[]; csv?: Str; csv_mix?: Str }>("chains.json");
  return { rows: arr<ChainRow>(s?.rows).filter((r) => r && r.network), mix: arr<ChainMix>(s?.mix), csv: s?.csv, csv_mix: s?.csv_mix };
}

export function getHolders(): Holders {
  return readJson<Holders>("holders.json") ?? {};
}

export function getLiquidity(): Liquidity {
  return readJson<Liquidity>("liquidity.json") ?? {};
}

export function getPerps(): Perps {
  return readJson<Perps>("perps.json") ?? {};
}

export function getTail(): Tail {
  return readJson<Tail>("tail.json") ?? {};
}

export function getForecasts(): Forecasts {
  return readJson<Forecasts>("forecasts.json") ?? {};
}

export function getNoteWeeks(): string[] {
  const idx = readJson<{ weeks?: unknown[] }>("notes/index.json");
  return arr<unknown>(idx?.weeks)
    .map((w) => (typeof w === "string" ? w : (w as { week?: string })?.week))
    .filter((w): w is string => typeof w === "string" && SAFE_ID.test(w))
    .sort()
    .reverse();
}

export function getNote(week: string): Note | null {
  if (!SAFE_ID.test(week)) return null;
  return readJson<Note>(`notes/${week}.json`);
}

export function getWalletMints(): { mints: WalletMint[]; note?: Str } {
  const w = readJson<{ mints?: WalletMint[]; note?: Str }>("wallet_mints.json");
  return { mints: arr<WalletMint>(w?.mints).filter((m) => m && typeof m.mint === "string"), note: w?.note };
}

/** As-of label for footers: markets snapshot date, else generation time. */
export function asOf(): string | null {
  const m = getMeta();
  return (m.markets_snapshot as string) || (m.generated_at ? String(m.generated_at).slice(0, 16).replace("T", " ") + " UTC" : null);
}

// ------------------------------------------------------------------ sectors (analytics/sectors.py)
export interface SectorGroup {
  group: string;
  label?: Str;
  underlyings?: Num;
  tokens?: Num;
  solana_tokens?: Num;
  market_cap?: Num;
  volume?: Num;
  holders_all?: Num;
  holders_solana?: Num;
  dex_volume_solana?: Num;
  dex_liquidity_solana?: Num;
  market_cap_share?: Num;
  volume_share?: Num;
  holders_all_share?: Num;
  holders_solana_share?: Num;
  dex_volume_solana_share?: Num;
  dex_liquidity_solana_share?: Num;
  held_vs_mcap?: Num;
  held_vs_volume?: Num;
  holders_per_underlying?: Num;
}

export interface SectorWallets {
  as_of?: Str;
  wallets?: Num;
  wallets_1k?: Num;
  groups?: Record<string, { any?: Num; any_1k?: Num; only?: Num }>;
  per_dimension?: Record<string, Record<string, Num>>;
}

export interface Sectors {
  sectors?: SectorGroup[];
  fund_types?: SectorGroup[];
  etf_types?: SectorGroup[];
  listing?: SectorGroup[];
  stock_listing?: SectorGroup[];
  countries?: SectorGroup[];
  exposure?: SectorGroup[];
  kinds?: SectorGroup[];
  csv_sectors?: Str;
  csv_fund_types?: Str;
  csv_etf_types?: Str;
  csv_listing?: Str;
  csv_stock_listing?: Str;
  csv_countries?: Str;
  csv_exposure?: Str;
  csv_kinds?: Str;
  csv_classification?: Str;
  tech?: Record<string, Num>;
  top_by_sector?: Record<string, { symbol: string; name: string; holders: Num }[]>;
  top_by_fund_type?: Record<string, { symbol: string; name: string; holders: Num }[]>;
  top_by_country?: Record<string, { symbol: string; name: string; holders: Num }[]>;
  top_by_listing?: Record<string, { symbol: string; name: string; holders: Num }[]>;
  coverage?: { rwas?: Num; stocks?: Num; etfs?: Num; unclassified?: Num; unclassified_list?: Row[]; by_source?: Record<string, Num>; listings_as_of?: Str };
  most_held?: Row[];
  wallets?: SectorWallets | null;
}

export function getSectors(): Sectors {
  return readJson<Sectors>("sectors.json") ?? {};
}

// ---------------------------------------------------------------- issuer price gap

export interface PriceGap {
  n?: Num;
  gap?: Num;
  n_solana?: Num;
  gap_solana?: Num;
  cheapest?: Str;
  dearest?: Str;
}

export interface IssuerGap {
  summary?: {
    min_volume?: Num;
    max_stale_h?: Num;
    stocks?: Num;
    median_gap?: Num;
    share_over_half_pct?: Num;
    n_over_1pct?: Num;
    solana_stocks?: Num;
    solana_median_gap?: Num;
    solana_n_over_1pct?: Num;
    widest_liquid?: { rwa_id?: Str; name?: Str; gap?: Num; cheapest?: Str; dearest?: Str } | null;
    pre_ipo_stocks?: Num;
    pre_ipo_max?: { rwa_id?: Str; name?: Str; gap?: Num; n?: Num } | null;
  };
  issuers?: { issuer_name?: Str; stocks?: Num; median_dev?: Num; mean_abs_dev?: Num; cheapest?: Num; dearest?: Num; solana?: boolean | null }[];
  history?: { t: string; median_gap?: Num; stocks?: Num; solana_median_gap?: Num; solana_stocks?: Num }[];
  assets?: (PriceGap & { rwa_id: string; symbol?: Str; name?: Str; asset_type?: Str; pre_ipo?: boolean | null; volume?: Num; median?: Num })[];
  csv?: Str;
  csv_issuers?: Str;
  csv_history?: Str;
}

export function getIssuerGap(): IssuerGap {
  return readJson<IssuerGap>("issuer_gap.json") ?? {};
}

// ---------------------------------------------------------------- issuer control powers

export interface PowerShare {
  mints?: Num;
  holders_pct?: Num;
  mcap_pct?: Num;
}

export interface IssuerControlRow {
  issuer: string;
  mints?: Num;
  holders?: Num;
  market_cap?: Num;
  token_2022?: Num;
  permanent_delegate?: Num;
  freeze?: Num;
  pause?: Num;
  mint?: Num;
  multiplier?: Num;
  transfer_fee?: Num;
  default_frozen?: Num;
  hook_reserved?: Num;
  paused_now?: Num;
  mint_kind?: Str;
  freeze_kind?: Str;
  permanent_delegate_kind?: Str;
  pause_kind?: Str;
  mint_keys?: Num;
  freeze_keys?: Num;
  permanent_delegate_keys?: Num;
  pause_keys?: Num;
  fee_bps_min?: Num;
  fee_bps_max?: Num;
}

export interface WidestKey {
  power?: Str;
  mints?: Num;
  holders?: Num;
  issuer?: Str;
  kind?: Str;
  holders_pct?: Num;
}

export interface IssuerControls {
  summary?: {
    as_of?: Str;
    mints?: Num;
    holders?: Num;
    issuers?: Num;
    token_2022_pct?: Num;
    permanent_delegate?: PowerShare;
    freeze?: PowerShare;
    pause?: PowerShare;
    mint?: PowerShare;
    multiplier?: PowerShare;
    transfer_fee?: PowerShare;
    default_frozen?: PowerShare;
    hook_set?: PowerShare;
    hook_reserved?: PowerShare;
    paused_now?: Num;
    issuers_delegate?: string[];
    issuers_no_delegate?: string[];
    issuers_fee?: string[];
    issuers_default_frozen?: string[];
    fee_bps_max?: Num;
    plain_key_any?: PowerShare;
    widest_key?: WidestKey | null;
    widest_plain_key?: WidestKey | null;
  };
  issuers?: IssuerControlRow[];
  powers?: { key: string; label: string }[];
  csv?: Str;
  csv_mints?: Str;
}

export function getIssuerControls(): IssuerControls {
  return readJson<IssuerControls>("issuer_controls.json") ?? {};
}

// ---------------------------------------------------------------- cost to trade (Jupiter round-trip quotes)

export interface TradeSize {
  quoted?: Num;
  routed?: Num;
  median?: Num;
  holder_median?: Num;
  under_1pct?: Num;
  over_5pct_or_none?: Num;
}

export interface TradeCosts {
  summary?: {
    as_of?: Str;
    sizes?: number[];
    mints?: Num;
    holders_covered?: Num;
    holders_pct?: Num;
    by_size?: Record<string, TradeSize>;
    no_10k_pool?: Num;
    no_10k_pool_under_1pct?: Num;
    with_10k_pool?: Num;
    cheapest_1k?: { symbol?: Str; issuer?: Str; cost?: Num } | null;
    top_venue_1k?: { venue?: Str; mints?: Num } | null;
    min_holders?: Num;
    per_issuer?: Num;
  };
  issuers?: (Record<string, Num | Str> & { issuer: string; quoted?: Num; holders?: Num })[];
  mints?: { mint: string; rwa_id?: Str; symbol?: Str; issuer?: Str; holders?: Num; best_pool?: Num; cost_100?: Num; cost_1000?: Num; cost_10000?: Num }[];
  venues?: { venue?: Str; mints?: Num; holders?: Num }[];
  csv?: Str;
  csv_long?: Str;
  csv_issuers?: Str;
  csv_venues?: Str;
}

export function getTradeCosts(): TradeCosts {
  return readJson<TradeCosts>("trade_costs.json") ?? {};
}

// ---------------------------------------------------------------- perps on the same stocks: funding and basis

export interface PerpStock {
  rwa_id: string;
  symbol?: Str;
  name?: Str;
  /** Distinct venues listing a perp on this stock. */
  venues?: Num;
  /** Perp tickers (a venue can list the same stock more than once). */
  tickers?: Num;
  oi?: Num;
  volume?: Num;
  /** OI-weighted perp price against each venue's index (0.001 = 0.1% above). */
  premium?: Num;
  perp_price?: Num;
  solana_spot?: Num;
  /** Median Solana issuer-token price per share against the OI-weighted perp price. */
  spot_vs_perp?: Num;
  hl_funding_apr?: Num;
  onchain_oi_share?: Num;
  funding_live_share?: Num;
  /** Solana venues listing a perp on this stock. */
  solana_venues?: Num;
  pre_ipo?: boolean | null;
}

export interface PerpVenue {
  ex: string;
  venue?: Str;
  onchain?: boolean | null;
  solana?: boolean | null;
  stocks?: Num;
  oi?: Num;
  volume?: Num;
  funding_live?: Num;
  premium?: Num;
}

export interface PerpTicker {
  venue?: Str;
  symbol?: Str;
  last?: Num;
  index?: Num;
  premium?: Num;
  /** Venue-reported funding per interval (fraction). */
  funding?: Num;
  funding_apr?: Num;
  oi?: Num;
  volume?: Num;
  onchain?: boolean | null;
  solana?: boolean | null;
}

export interface PerpFunding {
  summary?: {
    as_of?: Str;
    nyse_open?: boolean | null;
    stocks?: Num;
    tickers?: Num;
    venues?: Num;
    oi?: Num;
    volume?: Num;
    onchain_oi_share?: Num;
    onchain_venues?: Num;
    solana_tickers?: Num;
    solana_oi?: Num;
    solana_venues?: string[];
    premium_oiw?: Num;
    premium_abs_median?: Num;
    funding_live_share?: Num;
    hl_funding_apr?: Num;
    hl_stocks?: Num;
    spot_vs_perp_n?: Num;
    spot_vs_perp_median?: Num;
    spot_vs_perp_abs_median?: Num;
    oi_over_tokenized_mcap?: Num;
  };
  stocks?: PerpStock[];
  venues?: PerpVenue[];
  history?: { t: string; oi?: Num; premium?: Num; funding_live_share?: Num; nyse_open?: boolean | null }[];
  csv?: Str;
  csv_venues?: Str;
  csv_tickers?: Str;
  csv_history?: Str;
}

export function getPerpFunding(): PerpFunding {
  return readJson<PerpFunding>("perp_funding.json") ?? {};
}

// ---------------------------------------------------------------- premium to the underlying, by NYSE session

export interface SessionStat {
  session: string;
  issuer?: Str;
  obs?: Num;
  hours?: Num;
  tokens?: Num;
  /** Median of token price per share / underlying stock price - 1. */
  median?: Num;
  abs_median?: Num;
  share_above?: Num;
  p90_abs?: Num;
}

export interface PremiumSessions {
  summary?: {
    from?: Str;
    to?: Str;
    hours?: Num;
    tokens?: Num;
    obs?: Num;
    min_liquidity?: Num;
    regular_abs?: Num;
    weekend_abs?: Num;
    weekend_x_regular?: Num;
    regular_median?: Num;
    weekend_median?: Num;
    sessions_seen?: string[];
    latest_session?: Str;
    latest_median?: Num;
    latest_abs?: Num;
  };
  sessions?: SessionStat[];
  issuers?: SessionStat[];
  series?: (Record<string, Num | Str> & { t: string; session?: Str })[];
  latest?: { rwa_id: string; symbol?: Str; name?: Str; premium?: Num }[];
  csv?: Str;
  csv_issuers?: Str;
  csv_series?: Str;
  csv_latest?: Str;
}

export function getPremiumSessions(): PremiumSessions {
  return readJson<PremiumSessions>("premium_sessions.json") ?? {};
}
