// Display names for CoinGecko onchain dex ids on Solana (mirrors analytics/reference.py DEX_NAMES).
export const DEX_NAMES: Record<string, string> = {
  raydium: "Raydium",
  "raydium-clmm": "Raydium CLMM",
  "raydium-launchlab": "Raydium LaunchLab",
  orca: "Orca",
  meteora: "Meteora",
  "meteora-damm-v2": "Meteora DAMM v2",
  "meteora-dbc": "Meteora DBC",
  "meteora-dlmm-pro": "Meteora DLMM Pro",
  pumpswap: "PumpSwap",
  "pump-fun": "Pump.fun",
  stonkfun: "Stonkfun",
  manifest: "Manifest",
  zerofi: "ZeroFi",
  hadron: "Hadron",
  humidifi: "HumidiFi",
  byreal: "Byreal",
  fluxbeam: "FluxBeam",
  "pancakeswap-v3-solana": "PancakeSwap v3",
};

export function dexName(id: unknown): string {
  const s = String(id ?? "");
  return DEX_NAMES[s] ?? s;
}

/** How each Solana venue makes a market. AMM: liquidity providers' pools priced by a curve (constant-product,
 *  concentrated liquidity, bins). Prop AMM: one market maker's vault quoting from its own price feed.
 *  Order book: an onchain central limit order book. */
export type VenueType = "AMM" | "Prop AMM" | "Onchain order book";
export const VENUE_TYPES: VenueType[] = ["AMM", "Prop AMM", "Onchain order book"];
const VENUE_TYPE: Record<string, VenueType> = {
  zerofi: "Prop AMM",
  humidifi: "Prop AMM",
  hadron: "Prop AMM",
  solfi: "Prop AMM",
  "tessera-v": "Prop AMM",
  goonfi: "Prop AMM",
  obric: "Prop AMM",
  manifest: "Onchain order book",
  phoenix: "Onchain order book",
  openbook: "Onchain order book",
  "openbook-v2": "Onchain order book",
};
export function venueType(id: unknown): VenueType {
  return VENUE_TYPE[String(id ?? "")] ?? "AMM";
}
