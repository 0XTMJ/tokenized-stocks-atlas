import type { Metadata } from "next";
import { HBarChart } from "@/components/charts";
import { Kpi, KpiGrid, PageHeader, Panel, Pending, Section, TableWrap } from "@/components/ui";
import { asOf, getIssuers, getLiquidity } from "@/lib/data";
import { fmtCount, fmtInt, fmtNum, fmtPct, fmtUsd, num } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Issuers", description: "Who issues tokenized stocks, where, and how much of it lands on Solana." };

export default function IssuersPage() {
  const { rows, csv, hhi_mcap } = getIssuers();
  const liq = getLiquidity();
  const as = asOf();
  const sorted = [...rows].sort((a, b) => (num(b.market_cap) ?? 0) - (num(a.market_cap) ?? 0) || (num(b.n_tokens) ?? 0) - (num(a.n_tokens) ?? 0));
  const totalTokens = rows.reduce((a, r) => a + (num(r.n_tokens) ?? 0), 0);
  const solIssuers = rows.filter((r) => (num(r.n_solana) ?? 0) > 0).length;
  const anyMcap = rows.some((r) => (num(r.market_cap) ?? 0) > 0);
  const anySolHolders = rows.some((r) => (num(r.holders_solana) ?? 0) > 0);
  return (
    <div>
      <PageHeader
        eyebrow="Supply side"
        title="Issuers"
        lead="Each issuer wraps the same underlying stocks in its own token, on its own set of chains. This is where fragmentation comes from."
      />
      <KpiGrid>
        <Kpi label="Issuers" value={fmtInt(rows.length)} />
        <Kpi label="Issuer tokens" value={fmtInt(totalTokens)} />
        <Kpi label="On Solana" solana value={fmtInt(solIssuers)} sub="issuers with Solana mints" />
        <Kpi label="Mcap HHI" value={hhi_mcap != null ? fmtNum(hhi_mcap, 3) : "n/a"} sub={hhi_mcap == null ? "pending: needs per-issuer mcap" : "0 = spread, 1 = one issuer"} />
      </KpiGrid>

      <Section title="Who issues the most tokens" lead="Issuer tokens per issuer; Solana token counts on the right.">
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Issuer tokens" source="CoinGecko /rwas/{id}?tokens=true" asOf={as} csv={csv}>
            <HBarChart data={[...rows].sort((a, b) => (num(b.n_tokens) ?? 0) - (num(a.n_tokens) ?? 0)) as Record<string, unknown>[]} x="issuer_name" y="n_tokens" fmt="int" label="Tokens" maxLabel={18} />
          </Panel>
          <Panel title="Solana tokens per issuer" source="CoinGecko token platforms (Solana mints)" asOf={as} csv={csv}>
            <HBarChart
              data={[...rows].filter((r) => (num(r.n_solana) ?? 0) > 0).sort((a, b) => (num(b.n_solana) ?? 0) - (num(a.n_solana) ?? 0)).map((r) => ({ ...r, chain: "solana" })) as Record<string, unknown>[]}
              x="issuer_name"
              y="n_solana"
              fmt="int"
              label="Solana tokens"
              highlightKey="chain"
              maxLabel={18}
            />
          </Panel>
        </div>
      </Section>

      {(anyMcap || anySolHolders) && (
        <Section title="Market cap and Solana footprint">
          <div className="grid gap-4 lg:grid-cols-2">
            {anyMcap && (
              <Panel title="Tokenized market cap by issuer" source="CoinGecko /rwas/{id}?tokens=true" asOf={as} csv={csv}>
                <HBarChart data={sorted.filter((r) => (num(r.market_cap) ?? 0) > 0) as Record<string, unknown>[]} x="issuer_name" y="market_cap" fmt="usd" maxLabel={18} />
              </Panel>
            )}
            {anySolHolders && (
              <Panel title="Solana holders by issuer" source="CoinGecko onchain token info" asOf={as} csv={csv}>
                <HBarChart
                  data={rows.filter((r) => (num(r.holders_solana) ?? 0) > 0).sort((a, b) => (num(b.holders_solana) ?? 0) - (num(a.holders_solana) ?? 0)).map((r) => ({ ...r, chain: "solana" })) as Record<string, unknown>[]}
                  x="issuer_name"
                  y="holders_solana"
                  fmt="int"
                  highlightKey="chain"
                  maxLabel={18}
                />
              </Panel>
            )}
          </div>
        </Section>
      )}

      <Section title="All issuers">
        {rows.length === 0 ? (
          <Pending>No issuers in this snapshot.</Pending>
        ) : (
          <Panel source="CoinGecko /rwas, onchain token info and pools" asOf={as} csv={csv}>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Issuer</th>
                    <th className="num">Tokens</th>
                    <th className="num">Stocks</th>
                    <th className="num">Mcap</th>
                    <th className="num">Mcap share</th>
                    <th className="num">24h vol</th>
                    <th className="num">Chains</th>
                    <th className="num">Solana tokens</th>
                    <th className="num">Holders</th>
                    <th className="num">Solana holders</th>
                    <th className="num">Solana DEX vol</th>
                    <th className="num">Solana DEX liq</th>
                    <th>Chains</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((r) => (
                    <tr key={r.issuer_id ?? r.issuer_name ?? ""} className={(num(r.n_solana) ?? 0) > 0 ? "solana-row" : ""}>
                      <td>{r.issuer_name ?? r.issuer_id}</td>
                      <td className="num">{fmtInt(r.n_tokens)}</td>
                      <td className="num">{fmtInt(r.n_rwas)}</td>
                      <td className="num">{fmtUsd(r.market_cap)}</td>
                      <td className="num">{fmtPct(r.mcap_share)}</td>
                      <td className="num">{fmtUsd(r.volume)}</td>
                      <td className="num">{fmtCount(r.n_chains)}</td>
                      <td className="num">{fmtInt(r.n_solana)}</td>
                      <td className="num">{fmtInt(r.holders)}</td>
                      <td className="num">{fmtInt(r.holders_solana)}</td>
                      <td className="num">{fmtUsd(r.dex_volume_solana)}</td>
                      <td className="num">{fmtUsd(r.dex_liquidity_solana)}</td>
                      <td className="max-w-[260px] truncate text-muted-foreground" title={(r.chains ?? []).join(", ")}>
                        {(r.chains ?? []).map((c, i) => (
                          <span key={c} className={c === "solana" ? "font-semibold text-foreground" : ""}>
                            {i > 0 ? ", " : ""}
                            {c}
                          </span>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          </Panel>
        )}
      </Section>

      {(liq.coverage?.length ?? 0) > 0 && (
        <p className="text-[12px] text-muted-foreground">
          How much of each issuer&apos;s Solana supply actually has AMM liquidity: see{" "}
          <a className="link" href="/liquidity#coverage">
            Liquidity → AMM coverage
          </a>
          .
        </p>
      )}
    </div>
  );
}
