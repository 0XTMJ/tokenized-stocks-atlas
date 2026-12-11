import type { Metadata } from "next";
import Link from "next/link";
import { HBarChart, TimeSeries } from "@/components/charts";
import { ChainLabel, DistributionBar, DistributionLegend, Kpi, KpiGrid, PageHeader, Panel, Pending, Section, TableWrap } from "@/components/ui";
import { asOf, getChains, getHolders, getOverview, getStocks } from "@/lib/data";
import { fmtInt, fmtPct, num } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Holders", description: "Cross-chain holder positions in tokenized stocks, and how concentrated they are." };

function pct01(v: unknown): number | null {
  const n = num(v);
  if (n === null) return null;
  return n > 1.0001 ? n / 100 : n;
}

export default function HoldersPage() {
  const h = getHolders();
  const k = getOverview().kpis ?? {};
  const chains = getChains().rows;
  const stockNames = new Map(getStocks().rows.map((r) => [r.rwa_id, r]));
  const as = asOf();
  const top = (h.top ?? []).filter((t) => t && (t.token_id || t.rwa_id));
  const withHolders = top.filter((t) => (num(t.holders) ?? 0) > 0);
  const series = (h.series ?? []) as Record<string, unknown>[];
  const seriesKeys = series.length
    ? [...new Set(series.flatMap((r) => Object.keys(r).filter((x) => x !== "d")))]
        .map((key) => ({ key, last: num(series[series.length - 1][key]) ?? 0 }))
        .sort((a, b) => (b.key === "solana" ? 1 : 0) - (a.key === "solana" ? 1 : 0) || b.last - a.last)
    : [];
  const chainName = Object.fromEntries(chains.map((c) => [c.network, c.network_name || c.network]));
  const conc = h.concentration ?? {};
  const byNet = Object.entries(conc.by_network ?? {}).filter(([, v]) => num(v) != null);

  return (
    <div>
      <PageHeader
        eyebrow="Demand side"
        title="Holders"
        lead="Holder positions are wallets holding more than zero of a token deployment. One person can hold several tokens on several chains, so these are positions, not people."
      />
      <KpiGrid>
        <Kpi label="Holder positions" value={num(k.holder_positions) ? fmtInt(k.holder_positions) : "n/a"} sub={num(k.holder_positions) ? "all chains" : "pending: needs holder counts"} />
        <Kpi label="Solana share" solana value={fmtPct(k.solana_holder_share)} sub="of holder positions" />
        <Kpi label="Median top-10" value={fmtPct(pct01(conc.median_top10_pct))} sub={`share held by 10 largest (n=${fmtInt(conc.n)})`} />
        <Kpi label="Deployments tracked" value={fmtInt(top.length)} />
      </KpiGrid>

      <Section title="Holder positions by chain">
        <Panel source="CoinGecko onchain token info (holders)" asOf={as} csv={getChains().csv}>
          {chains.some((c) => (num(c.holders) ?? 0) > 0) ? (
            <HBarChart
              data={[...chains].filter((c) => (num(c.holders) ?? 0) > 0).sort((a, b) => (num(b.holders) ?? 0) - (num(a.holders) ?? 0)) as unknown as Record<string, unknown>[]}
              x="network_name"
              y="holders"
              fmt="int"
              highlightKey="network"
            />
          ) : (
            <Pending>Pending: needs holder counts per deployment (CoinGecko onchain token info). The collector is gathering them.</Pending>
          )}
        </Panel>
      </Section>

      <Section title="Holder history" lead="Holder positions over time, by chain.">
        <Panel source={h.series_source || "CoinGecko onchain token info (daily snapshots)"} asOf={as} csv={h.csv_series}>
          {series.length > 1 ? (
            <TimeSeries data={series} series={seriesKeys.map((s) => ({ key: s.key, name: chainName[s.key] || s.key }))} fmt="int" />
          ) : (
            <Pending>Pending: needs at least two daily holder snapshots; collecting.</Pending>
          )}
        </Panel>
      </Section>

      {byNet.length > 0 && (
        <Section title="Concentration by chain" lead="Median share of supply held by each deployment's 10 largest holders.">
          <Panel source="CoinGecko onchain token info (top holders)" asOf={as}>
            <HBarChart data={byNet.map(([network, v]) => ({ network, name: chainName[network] || network, v: pct01(v) }))} x="name" y="v" fmt="pct" highlightKey="network" />
          </Panel>
        </Section>
      )}

      <Section title="Top deployments by holders" lead="Where the supply sits: top-10 / 11-20 / 21-40 / everyone else.">
        <Panel source="CoinGecko onchain token info (holders + top holders)" asOf={as} csv={h.csv_top} extra={<DistributionLegend />}>
          {top.length === 0 ? (
            <Pending>No deployments yet.</Pending>
          ) : (
            <>
              {withHolders.length === 0 && <p className="mb-3 text-[12px] text-muted-foreground">Holder counts are pending for this snapshot; the list shows the deployments being tracked.</p>}
              <TableWrap maxHeight={640}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Token</th>
                      <th>Issuer</th>
                      <th>Chain</th>
                      <th className="num">Holders</th>
                      <th className="num">Top 10</th>
                      <th style={{ minWidth: 180 }}>Distribution</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...top]
                      .sort((a, b) => (num(b.holders) ?? -1) - (num(a.holders) ?? -1))
                      .map((t, i) => {
                        const st = t.rwa_id ? stockNames.get(t.rwa_id) : undefined;
                        const label = t.symbol || st?.symbol || t.token_id;
                        return (
                          <tr key={`${t.token_id}-${t.network}-${i}`} className={t.network === "solana" ? "solana-row" : ""}>
                            <td>
                              {t.rwa_id && st?.has_detail ? (
                                <Link href={`/stocks/${t.rwa_id}`} className="hover:underline">
                                  {label} <span className="text-muted-foreground">{t.name || st?.name}</span>
                                </Link>
                              ) : (
                                <>
                                  {label} <span className="text-muted-foreground">{t.name || st?.name}</span>
                                </>
                              )}
                            </td>
                            <td>{t.issuer_name ?? "n/a"}</td>
                            <td>
                              <ChainLabel network={t.network} name={t.network_name} />
                            </td>
                            <td className="num">{fmtInt(t.holders)}</td>
                            <td className="num">{fmtPct(pct01(t.top10_pct))}</td>
                            <td>
                              <DistributionBar
                                parts={[
                                  { label: "top 10", value: pct01(t.top10_pct) },
                                  { label: "11-20", value: pct01(t.p11_20_pct) },
                                  { label: "21-40", value: pct01(t.p21_40_pct) },
                                  { label: "rest", value: pct01(t.rest_pct) },
                                ]}
                              />
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </TableWrap>
            </>
          )}
        </Panel>
      </Section>
    </div>
  );
}
