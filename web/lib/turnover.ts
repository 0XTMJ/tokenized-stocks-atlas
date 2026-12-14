// Held against traded, stock by stock: each underlying's Solana holders and the market cap of its Solana
// tokens, against its 24 h Solana DEX volume. Pure functions over stocks.json rows, shared by / and /stocks.

import type { StockRow } from "@/lib/data";
import { SOLANA } from "@/lib/colors";
import { num } from "@/lib/format";
import { isEquity } from "@/lib/leaders";

export type TurnPoint = {
  id: string;
  symbol: string;
  name: string;
  detail: boolean;
  group: string;
  holders: number | null;
  mcap: number | null;
  vol: number;
};

const TECH = ["Information Technology", "Communication Services"];

export const TURN_GROUPS: { label: string; color: string }[] = [
  { label: "Tech", color: SOLANA },
  { label: "Pre-IPO", color: "#F2A541" },
  { label: "ETF", color: "#2F6FDE" },
  { label: "Crypto-linked", color: "#E4572E" },
  { label: "Other stocks", color: "#8A8F98" },
];

function groupOf(r: StockRow): string {
  if (r.pre_ipo || r.sector === "Pre-IPO / private") return "Pre-IPO";
  if (r.asset_type === "etf") return "ETF";
  if (TECH.includes(r.sector ?? "")) return "Tech";
  if (r.sector === "Crypto-linked") return "Crypto-linked";
  return "Other stocks";
}

/** Stocks and ETFs with $1k+ of Solana DEX volume and either 500+ Solana holders or $100k+ of Solana-token market cap. */
export function turnoverPoints(rows: StockRow[]): TurnPoint[] {
  return rows
    .filter(isEquity)
    .map((r) => {
      const h = num(r.holders_solana);
      const m = num(r.mcap_solana);
      return {
        id: r.rwa_id,
        symbol: r.symbol || r.rwa_id,
        name: r.name || r.rwa_id,
        detail: !!r.has_detail,
        group: groupOf(r),
        holders: h !== null && h >= 500 ? h : null,
        mcap: m !== null && m >= 100_000 ? m : null,
        vol: num(r.dex_volume_solana) ?? 0,
      };
    })
    .filter((p) => p.vol >= 1000 && (p.holders !== null || p.mcap !== null));
}

/** Median 24 h volume per Solana holder. */
export function medianPerHolder(points: TurnPoint[]): number | null {
  const v = points.filter((p) => p.holders).map((p) => p.vol / (p.holders as number)).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : null;
}
