// One underlying stock across every issuer's token: NVDAx (xStocks), NVDAon (Ondo), Backpack's NVDA and the rest,
// each with its holders, volume and pool liquidity on Solana and on every chain. Server-only (reads the
// per-stock detail files); shared by the stock picker's API route and the Anthropic-style spotlight.

import { getStockDetail, getStocks, type StockRow } from "@/lib/data";
import { num } from "@/lib/format";

const SHORT: Record<string, string> = {
  "BTech Holdings Limited": "bStocks",
  "Robinhood Assets (Jersey) Limited": "Robinhood",
  "EQX SPC Ltd.": "EQX",
  "Anchored Capital Ltd (BVI)": "Anchored",
  "Ondo Finance": "Ondo",
  "Backpack Securities": "Backpack",
  "Tessera Tokenized Pre-IPO Assets": "Tessera",
  "Republic Tokenized Pre-IPO Assets": "Republic",
};
export const shortIssuer = (s?: string | null) => (s ? SHORT[s] ?? s : "");

export type TokenLine = {
  key: string;
  symbol: string;
  issuer: string;
  issuerFull: string;
  rwaId: string;
  hasDetail: boolean;
  preIpo: boolean;
  chains: number;
  /** holder positions on every chain CoinGecko reports holders for */
  holders: number | null;
  solHolders: number | null;
  /** the token's 24 h volume on every venue (CoinGecko markets) */
  volume: number | null;
  /** onchain DEX volume summed over its deployments */
  dexVolume: number | null;
  solVolume: number | null;
  liquidity: number | null;
  solLiquidity: number | null;
  mint: string | null;
  handMapped: boolean;
};

export type StockTokens = {
  id: string;
  symbol: string;
  name: string;
  sector: string | null;
  issuers: number | null;
  chains: number | null;
  marketCap: number | null;
  lines: TokenLine[];
  /** issuers that list the stock but have no market data yet */
  noData: string[];
};

function sum(xs: (number | null)[]): number | null {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
}

/** Every issuer token of one stock (or several merged ids, e.g. a listed stock and its own pre-IPO asset). */
export function stockTokens(id: string, extra: string[] = [], rows?: StockRow[]): StockTokens | null {
  const all = rows ?? getStocks().rows;
  const S = all.find((r) => r.rwa_id === id);
  const d0 = getStockDetail(id);
  const base = S ?? d0?.stock ?? null;
  if (!base) return null;
  const lines: TokenLine[] = [];
  const noData: string[] = [];
  for (const rid of [id, ...extra]) {
    const s = rid === id ? base : all.find((r) => r.rwa_id === rid);
    const d = rid === id ? d0 : getStockDetail(rid);
    if (!s || !d) continue;
    for (const t of d.tokens ?? []) {
      const deps = (d.deployments ?? []).filter((x) => x.token_id === t.token_id);
      const sol = deps.find((x) => x.network === "solana");
      const line: TokenLine = {
        key: t.token_id ?? `${rid}-${t.token_symbol}`,
        symbol: t.token_symbol ?? "?",
        issuer: shortIssuer(t.issuer_name),
        issuerFull: t.issuer_name ?? "",
        rwaId: rid,
        hasDetail: !!s.has_detail,
        preIpo: !!s.pre_ipo || !!t.pre_ipo,
        chains: deps.length,
        holders: sum(deps.map((x) => num(x.holders))),
        solHolders: sol ? num(sol.holders) : null,
        volume: num(t.volume),
        dexVolume: sum(deps.map((x) => num(x.volume_h24))),
        solVolume: sol ? num(sol.volume_h24) : null,
        liquidity: sum(deps.map((x) => num(x.reserve_usd))),
        solLiquidity: sol ? num(sol.reserve_usd) : null,
        mint: t.solana_mint ?? null,
        handMapped: t.coingecko_listed === false,
      };
      if (line.volume === null && line.holders === null && line.liquidity === null) noData.push(line.issuer);
      else lines.push(line);
    }
  }
  lines.sort((a, b) => (b.holders ?? -1) - (a.holders ?? -1));
  return {
    id,
    symbol: base.symbol ?? id,
    name: base.name ?? base.symbol ?? id,
    sector: base.sector ?? null,
    issuers: num(base.n_issuers),
    chains: num(base.n_chains),
    marketCap: num(base.market_cap),
    lines,
    noData: [...new Set(noData)],
  };
}
