import { readJson, type Num, type Str } from "@/lib/data";

// defi.json (analytics/defi.py): tokenized stocks in Solana lending on Kamino, Jupiter Lend and Loopscale.
// USD amounts; rates are APYs as fractions (0.042 = 4.2% a year).

export type DefiProtocol = "kamino" | "jupiter" | "loopscale";

export interface DefiSummary {
  as_of?: Str;
  supplied_usd?: Num;
  borrowed_against_usd?: Num;
  stock_borrowed_usd?: Num;
  ltv_used?: Num;
  borrow_apy?: Num;
  lend_apy?: Num;
  supply_apy?: Num;
  borrow_apy_min?: Num;
  borrow_apy_max?: Num;
  tokens?: Num;
  issuers?: string[] | null;
  markets?: Num;
  jupiter_positions?: Num;
  loopscale_listed?: Num;
  top_symbol?: Str;
  top_supplied_usd?: Num;
  top_share?: Num;
  top5_share?: Num;
  kamino_history_from?: Str;
  jupiter_history_from?: Str;
  loopscale_history_from?: Str;
}

export interface DefiProtocolRow {
  protocol: DefiProtocol;
  name?: Str;
  supplied_usd?: Num;
  borrowed_against_usd?: Num;
  stock_borrowed_usd?: Num;
  borrow_apy?: Num;
  lend_apy?: Num;
  supply_apy?: Num;
  markets?: Num;
  tokens?: Num;
  positions?: Num;
}

/** A Kamino market, a Jupiter Lend vault, or Loopscale's loans in one principal. */
export interface DefiMarket {
  protocol: DefiProtocol;
  protocol_name?: Str;
  venue?: Str;
  address?: Str;
  collateral?: Str;
  debt_asset?: Str;
  supplied_usd?: Num;
  borrowed_against_usd?: Num;
  stock_borrowed_usd?: Num;
  market_debt_usd?: Num;
  stock_collateral_share?: Num;
  borrow_apy?: Num;
  lend_apy?: Num;
  supply_apy?: Num;
  max_ltv?: Num;
  liquidation_threshold?: Num;
  debt_available_usd?: Num;
  utilization?: Num;
  positions?: Num;
  tokens?: Num;
  curated?: boolean | null;
}

/** One stock token across protocols. */
export interface DefiToken {
  mint: string;
  symbol?: Str;
  rwa_id?: Str;
  name?: Str;
  issuer?: Str;
  supplied_usd?: Num;
  borrowed_against_usd?: Num;
  stock_borrowed_usd?: Num;
  kamino_supplied_usd?: Num;
  jupiter_supplied_usd?: Num;
  loopscale_supplied_usd?: Num;
  kamino_borrowed_against_usd?: Num;
  jupiter_borrowed_against_usd?: Num;
  loopscale_borrowed_against_usd?: Num;
  borrow_apy?: Num;
  min_borrow_apy?: Num;
  supply_apy?: Num;
  stock_borrow_apy?: Num;
  max_ltv?: Num;
  market_cap?: Num;
  supplied_share_of_mcap?: Num;
  ltv_used?: Num;
  protocols?: Num;
  venues?: Num;
}

/** One stock token in one market or vault. */
export interface DefiPosition {
  mint: string;
  symbol?: Str;
  rwa_id?: Str;
  issuer?: Str;
  protocol: DefiProtocol;
  protocol_name?: Str;
  venue?: Str;
  supplied_usd?: Num;
  borrowed_against_usd?: Num;
  borrowed_against_estimated?: boolean | null;
  stock_borrowed_usd?: Num;
  supply_apy?: Num;
  stock_borrow_apy?: Num;
  borrow_apy?: Num;
  lend_apy?: Num;
  max_ltv?: Num;
  debt_asset?: Str;
  positions?: Num;
}

export interface Defi {
  summary?: DefiSummary | null;
  protocols?: DefiProtocolRow[];
  markets?: DefiMarket[];
  tokens?: DefiToken[];
  positions?: DefiPosition[];
  history?: Record<string, unknown>[];
  loopscale_listed?: { mint: string; symbol?: Str; collateral?: boolean; principal?: boolean }[];
  csv?: Str;
  csv_markets?: Str;
  csv_positions?: Str;
  csv_history?: Str;
}

export function getDefi(): Defi {
  return readJson<Defi>("defi.json") ?? {};
}

export const PROTOCOL_NAMES: Record<DefiProtocol, string> = { kamino: "Kamino", jupiter: "Jupiter Lend", loopscale: "Loopscale" };
export const PROTOCOL_URLS: Record<DefiProtocol, string> = {
  kamino: "https://app.kamino.finance",
  jupiter: "https://jup.ag/lend",
  loopscale: "https://app.loopscale.com",
};
