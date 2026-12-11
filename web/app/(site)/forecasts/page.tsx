import type { Metadata } from "next";
import ForecastView, { type SeriesProps } from "@/components/ForecastView";
import { PageHeader, Panel, Pending, Section } from "@/components/ui";
import { asOf, getForecasts } from "@/lib/data";
import { num } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Forecasts", description: "Honest adoption forecasts for tokenized stocks: Bass diffusion and log-linear models with bootstrap bands and an open backtest." };

export default function ForecastsPage() {
  const F = getForecasts();
  const as = asOf();
  const series: SeriesProps[] = (F.series ?? []).map((s) => ({
    name: s.name || "Series",
    unit: s.unit || "usd",
    status: s.status || "",
    n_weeks: num(s.n_weeks),
    history: (s.history ?? []).filter((h) => h && h.d).map((h) => ({ d: h.d, y: num(h.y) })),
    preferred: s.preferred ?? null,
    models: JSON.parse(JSON.stringify(s.models ?? {})),
  }));
  return (
    <div>
      <PageHeader
        eyebrow="Adoption"
        title="Forecasts"
        lead="Two simple models of adoption, fitted to weekly data: a Bass diffusion curve (adoption that saturates) and a log-linear trend (steady compounding). Each is backtested on the last 8 weeks it never saw, and every forecast is a band, not a number."
      />
      {series.length === 0 ? (
        <Pending title="Collecting">
          Forecasts need price history; collecting. The models fit weekly tokenized market cap and holder counts and need at least 16 weeks (8 to fit, 8 to backtest).
          {F.growth_source ? ` Growth source: ${F.growth_source}.` : ""}
        </Pending>
      ) : (
        series.map((s) => (
          <Section key={s.name} title={s.name}>
            <Panel source={F.growth_source || "CoinGecko RWA market data (weekly)"} asOf={as}>
              <ForecastView s={s} />
            </Panel>
          </Section>
        ))
      )}
      <p className="mt-6 text-[11px] text-muted-foreground">No single-number targets; bands are 10th–90th percentile of a residual bootstrap. Research only, not investment advice.</p>
    </div>
  );
}
