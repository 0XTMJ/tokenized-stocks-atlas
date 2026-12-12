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
