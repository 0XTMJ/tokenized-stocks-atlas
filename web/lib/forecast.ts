import type { ForecastPoint } from "@/components/charts";
import type { ForecastSeries } from "./data";
import { num } from "./format";

/** Merge history, model fit and forecast band into one date-keyed series for ForecastChart. */
export function forecastPoints(s: ForecastSeries, modelName?: string | null): ForecastPoint[] {
  const m = (modelName && s.models?.[modelName]) || (s.preferred && s.models?.[s.preferred]) || Object.values(s.models ?? {})[0];
  const byDate = new Map<string, ForecastPoint>();
  const get = (d: string) => byDate.get(d) ?? (byDate.set(d, { d }), byDate.get(d)!);
  const hist = (s.history ?? []).filter((h) => h && h.d);
  for (const h of hist) get(h.d).y = num(h.y);
  for (const p of m?.fitted ?? []) get(p.d).fitted = num(p.y);
  const last = hist[hist.length - 1];
  if (last && m?.forecast?.length) {
    const lp = get(last.d);
    lp.p10 = lp.p50 = lp.p90 = num(last.y);
  }
  for (const p of m?.forecast ?? []) Object.assign(get(p.d), { p10: num(p.p10), p50: num(p.p50), p90: num(p.p90) });
  return [...byDate.values()].sort((a, b) => a.d.localeCompare(b.d));
}

export function unitFmt(u?: string | null): "usd" | "int" | "pct" | "num" {
  if (u === "usd") return "usd";
  if (u === "count" || u === "int" || u === "holders") return "int";
  if (u === "pct" || u === "share") return "pct";
  return "num";
}
