// Top tokenized equities by volume, liquidity and holders, on every chain and on Solana alone.
// Pure functions over stocks.json rows, shared by the home page and /stocks.

import type { StockRow } from "@/lib/data";
import { fmtCount, fmtUsd, num } from "@/lib/format";

export type LeaderRow = { id: string; label: string; value: number; display: string; href?: string };
export type LeaderMetric = { key: string; title: string; sub: string; rows: LeaderRow[] };
export type LeaderScope = { key: "all" | "solana"; label: string; metrics: LeaderMetric[] };

/** Equity only: stocks and ETFs, leaving out commodity and fixed-income funds when the snapshot labels them. */
export function isEquity(r: StockRow): boolean {
  if (r.asset_type !== "stock" && r.asset_type !== "etf") return false;
  return r.fund_type !== "Commodity" && r.fund_type !== "Fixed income";
}

type Def = { key: string; title: string; sub: string; field: keyof StockRow; usd: boolean };

const DEFS: Record<"all" | "solana", Def[]> = {
  all: [
    { key: "volume", title: "Most traded", sub: "24 h volume, every venue and chain (DEXs and centralised exchanges)", field: "volume", usd: true },
    { key: "liquidity", title: "Deepest liquidity", sub: "DEX pool liquidity, every chain", field: "dex_liquidity_all", usd: true },
    { key: "holders", title: "Most held", sub: "Holder positions, every chain", field: "holders_all", usd: false },
  ],
  solana: [
    { key: "volume", title: "Most traded", sub: "24 h DEX volume, Solana pools", field: "dex_volume_solana", usd: true },
    { key: "liquidity", title: "Deepest liquidity", sub: "DEX pool liquidity, Solana", field: "dex_liquidity_solana", usd: true },
    { key: "holders", title: "Most held", sub: "Holder positions, Solana mints", field: "holders_solana", usd: false },
  ],
};

function ranked(rows: StockRow[], field: keyof StockRow): StockRow[] {
  return rows
    .filter((r) => (num(r[field]) ?? 0) > 0)
    .sort((a, b) => (num(b[field]) ?? 0) - (num(a[field]) ?? 0));
}

export function leaderScopes(rows: StockRow[], n = 5): LeaderScope[] {
  const eq = rows.filter(isEquity);
  const build = (key: "all" | "solana", label: string): LeaderScope => ({
    key,
    label,
    metrics: DEFS[key].map((d) => ({
      key: d.key,
      title: d.title,
      sub: d.sub,
      rows: ranked(eq, d.field)
        .slice(0, n)
        .map((r) => {
          const v = num(r[d.field]) ?? 0;
          return {
            id: r.rwa_id,
            label: r.name || r.symbol || r.rwa_id,
            value: v,
            display: d.usd ? fmtUsd(v) : fmtCount(v),
            href: r.has_detail ? `/stocks/${r.rwa_id}` : undefined,
          };
        }),
    })),
  });
  return [build("all", "All chains"), build("solana", "Solana")];
}

/** 1-based rank of a stock among equities by a field (null if it has none). */
export function rankOf(rows: StockRow[], id: string, field: keyof StockRow): { rank: number; of: number } | null {
  const r = ranked(rows.filter(isEquity), field);
  const i = r.findIndex((x) => x.rwa_id === id);
  return i < 0 ? null : { rank: i + 1, of: r.length };
}
