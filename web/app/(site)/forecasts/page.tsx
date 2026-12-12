import type { Metadata } from "next";
import ForecastView, { type SeriesProps } from "@/components/ForecastView";
import { Figure, PageHeader, Pending, Section } from "@/components/ui";
import { asOf, getForecasts } from "@/lib/data";
import { num } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Forecasts for Solana",
  description: "Forecasts for Solana tokenized-stock holders and DEX volume: Bass and log-linear models with bootstrap ranges and an open backtest. All-chain series as context.",
};

const SOURCE: Record<string, string> = {
  "Holder positions, Solana": "CoinGecko onchain holders_chart per Solana mint, weekly",
  "Weekly Solana DEX volume (top 150 pools)": "CoinGecko onchain pool OHLCV (daily), 150 Solana pools",
  "Holder positions, all chains": "CoinGecko onchain holders_chart, every chain, weekly",
};

export default function ForecastsPage() {
  const F = getForecasts();
  const as = asOf();
  const series: SeriesProps[] = (F.series ?? []).map((s) => ({
    scope: s.scope ?? "context",
    note: s.note ?? null,
    name: s.name || "Series",
    unit: s.unit || "usd",
    status: s.status || "",
    n_weeks: num(s.n_weeks),
    history: (s.history ?? []).filter((h) => h && h.d).map((h) => ({ d: h.d, y: num(h.y) })),
    preferred: s.preferred ?? null,
    models: JSON.parse(JSON.stringify(s.models ?? {})),
  }));
  const sol = series.filter((s) => s.scope === "solana");
  const ctx = series.filter((s) => s.scope !== "solana");
  const block = (s: SeriesProps, i: number, kicker?: string) => (
    <Section key={s.name} kicker={kicker ?? (s.scope === "solana" ? `Solana · ${i + 1}` : "Context")} title={s.name} lead={s.note ?? undefined}>
      <Figure source={SOURCE[s.name] ?? F.growth_source ?? "CoinGecko RWA market data, weekly"} asOf={as}>
        <ForecastView s={s} />
      </Figure>
    </Section>
  );
  return (
    <div>
      <PageHeader
        kicker="06 · Forecasts"
        title="Where Solana's tokenized stocks are heading"
        lead="Two simple models fitted to weekly data: a Bass curve, for adoption that saturates, and a log-linear trend, for steady compounding. Each is tested on the last eight weeks it never saw, and every forecast is a range, not a number."
      />
      {series.length === 0 ? (
        <Pending title="Collecting">The models need at least 16 weeks of history: 8 to fit and 8 to test.</Pending>
      ) : (
        <>
          {sol.map((s, i) => block(s, i))}
          {ctx.length > 0 && (
            <>
              <div className="mb-8 mt-4 border-t border-ink pt-6">
                <div className="kicker">Context</div>
                <p className="prose-col mt-2 text-ink-2">The same models on all-chain series, for scale. These are not specific to Solana.</p>
              </div>
              {ctx.map((s, i) => block(s, i, "Context"))}
            </>
          )}
        </>
      )}
      <p className="caption mt-6">No single-number targets. Ranges are the 10th to 90th percentile of a block bootstrap of the residuals. Research only, not investment advice.</p>
    </div>
  );
}
