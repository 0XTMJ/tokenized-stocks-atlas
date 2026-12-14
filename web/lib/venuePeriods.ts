import type { VenuePeriod } from "@/components/VenueShare";
import type { Solana } from "@/lib/data";
import { num } from "@/lib/format";

export const VENUE_SOURCE =
  "CoinGecko onchain pools per Solana mint (week: 12-hourly snapshots of every pool; 24 h: latest snapshot); daily pool OHLCV, top pools by volume (48 h to 30 days)";

/** Venue volume for the period switch. Leads with the week's average over every pool (a single rolling 24 h
 *  snapshot taken at a weekend misses the venues that trade on weekdays), then the 24 h snapshot, then 48 h / 7 / 30
 *  complete UTC days of candles for the busiest pools. */
export function venuePeriods(S: Solana): VenuePeriod[] {
  const vw = S.venue_windows ?? {};
  const wk = vw.week_all;
  return [
    ...(wk && (num(wk.days) ?? 0) >= 3
      ? [
          {
            key: "week_all",
            label: "Week",
            rows: (wk.rows ?? []).map((r) => ({ dex: r.dex ?? "", name: r.dex_name, volume: num(r.volume) ?? 0 })),
            note: `average day, ${wk.from} to ${wk.to} (${wk.days} days), every stock-token pool`,
          },
        ]
      : []),
    {
      key: "24h",
      label: "24 h",
      rows: (S.by_dex_stock_pairs ?? []).map((r) => ({ dex: r.dex ?? "", name: r.dex_name, volume: num(r.volume_h24) ?? 0 })),
      note: "rolling 24 hours, every stock-token pool",
    },
    ...(
      [
        ["48h", "48 h"],
        ["7d", "7 days"],
        ["30d", "30 days"],
      ] as const
    ).map(([key, label]) => {
      const w = vw[key];
      return {
        key,
        label,
        rows: (w?.rows ?? []).map((r) => ({ dex: r.dex ?? "", name: r.dex_name, volume: num(r.volume) ?? 0 })),
        note: w ? `${w.from} to ${w.to} (whole UTC days), top pools by volume` : undefined,
      };
    }),
  ];
}

/** Each venue's share of stock-pair pool liquidity right now, for the comparison bar. */
export function liquidityShares(S: Solana): Record<string, number> {
  return Object.fromEntries((S.by_dex_stock_pairs ?? []).filter((r) => r.dex).map((r) => [r.dex as string, num(r.liquidity_share) ?? 0]));
}
