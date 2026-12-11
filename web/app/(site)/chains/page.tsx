import type { Metadata } from "next";
import { HBarChart, StackedShare } from "@/components/charts";
import { ChainLabel, Kpi, KpiGrid, PageHeader, Panel, Pending, Section, TableWrap } from "@/components/ui";
import { asOf, getChains, getOverview } from "@/lib/data";
import { fmtInt, fmtPct, fmtUsd, num } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Chains", description: "Where tokenized stocks live: deployments, holders, DEX volume and liquidity by chain." };

export default function ChainsPage() {
  const { rows, mix, csv, csv_mix } = getChains();
  const k = getOverview().kpis ?? {};
  const as = asOf();
  const sol = rows.find((r) => r.network === "solana");
  const sorted = [...rows].sort((a, b) => (num(b.deployments) ?? 0) - (num(a.deployments) ?? 0));
  const names = Object.fromEntries(rows.map((r) => [r.network, r.network_name || r.network]));
  const has = (key: "holders" | "dex_volume" | "dex_liquidity") => rows.some((r) => (num(r[key]) ?? 0) > 0);
  const metrics: { key: "holders" | "dex_volume" | "dex_liquidity"; title: string; fmt: "int" | "usd"; need: string }[] = [
    { key: "holders", title: "Holder positions", fmt: "int", need: "holder counts per deployment" },
    { key: "dex_volume", title: "DEX volume 24h", fmt: "usd", need: "onchain pool volumes per deployment" },
    { key: "dex_liquidity", title: "DEX liquidity", fmt: "usd", need: "onchain pool reserves per deployment" },
  ];
  const mixMetric = has("holders") ? "holders" : has("dex_volume") ? "dex_volume" : "deployments";
  return (
    <div>
      <PageHeader
        eyebrow="Where they live"
        title="Chains"
        lead="Tokenized stocks are deployed across many chains. Shares below are measured three ways: by holder positions, by DEX volume and by DEX liquidity. Solana is highlighted in violet throughout."
      />
      <KpiGrid>
        <Kpi label="Chains" value={fmtInt(rows.length)} />
        <Kpi label="Solana deployments" solana value={fmtInt(sol?.deployments)} sub={`${fmtPct(sol?.deployments_share)} of all`} />
        <Kpi label="Solana stocks" solana value={fmtInt(sol?.rwas)} sub={`${fmtInt(sol?.issuers)} issuers`} />
        <Kpi label="Solana holders" solana value={fmtPct(k.solana_holder_share ?? sol?.holders_share)} sub="share of holder positions" />
        <Kpi label="Solana DEX vol" solana value={fmtPct(k.solana_dex_volume_share ?? sol?.dex_volume_share)} sub="share of DEX volume" />
        <Kpi label="Solana DEX liq" solana value={fmtPct(k.solana_dex_liquidity_share ?? sol?.dex_liquidity_share)} sub="share of DEX liquidity" />
      </KpiGrid>

      <Section title="Share by chain" lead="Deployments are what issuers ship; holders, volume and liquidity are what users actually use.">
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Deployments" source="CoinGecko /rwas/{id}?tokens=true (token platforms)" asOf={as} csv={csv}>
            <HBarChart data={sorted as unknown as Record<string, unknown>[]} x="network_name" y="deployments" fmt="int" highlightKey="network" />
          </Panel>
          {metrics.map((m) => (
            <Panel key={m.key} title={m.title} source="CoinGecko onchain token info and pools" asOf={as} csv={csv}>
              {has(m.key) ? (
                <HBarChart
                  data={[...rows].filter((r) => (num(r[m.key]) ?? 0) > 0).sort((a, b) => (num(b[m.key]) ?? 0) - (num(a[m.key]) ?? 0)) as unknown as Record<string, unknown>[]}
                  x="network_name"
                  y={m.key}
                  fmt={m.fmt}
                  highlightKey="network"
                />
              ) : (
                <Pending>Pending: needs {m.need}.</Pending>
              )}
            </Panel>
          ))}
        </div>
      </Section>

      <Section
        title="Issuer mix per chain"
        lead={`Which issuers each chain's tokenized stocks come from, by ${mixMetric === "deployments" ? "deployments (holder data pending)" : mixMetric.replace("_", " ")}. Top four issuers shown; the rest fold into Other.`}
      >
        <Panel source="CoinGecko /rwas/{id}?tokens=true + onchain" asOf={as} csv={csv_mix}>
          {mix.length ? <StackedShare rows={mix as Record<string, unknown>[]} groupKey="network" stackKey="issuer_name" valueKey={mixMetric} groupLabel={names as Record<string, string>} /> : <Pending>No issuer mix yet.</Pending>}
        </Panel>
      </Section>

      <Section title="All chains">
        <Panel source="CoinGecko" asOf={as} csv={csv}>
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Chain</th>
                  <th className="num">Deployments</th>
                  <th className="num">Share</th>
                  <th className="num">Stocks</th>
                  <th className="num">Issuers</th>
                  <th className="num">Holders</th>
                  <th className="num">Holder share</th>
                  <th className="num">DEX vol 24h</th>
                  <th className="num">Vol share</th>
                  <th className="num">DEX liquidity</th>
                  <th className="num">Liq share</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.network} className={r.network === "solana" ? "solana-row" : ""}>
                    <td>
                      <ChainLabel network={r.network} name={r.network_name} />
                    </td>
                    <td className="num">{fmtInt(r.deployments)}</td>
                    <td className="num">{fmtPct(r.deployments_share)}</td>
                    <td className="num">{fmtInt(r.rwas)}</td>
                    <td className="num">{fmtInt(r.issuers)}</td>
                    <td className="num">{fmtInt(r.holders)}</td>
                    <td className="num">{fmtPct(r.holders_share)}</td>
                    <td className="num">{fmtUsd(r.dex_volume)}</td>
                    <td className="num">{fmtPct(r.dex_volume_share)}</td>
                    <td className="num">{fmtUsd(r.dex_liquidity)}</td>
                    <td className="num">{fmtPct(r.dex_liquidity_share)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Panel>
      </Section>
    </div>
  );
}
