import type { Metadata } from "next";
import Link from "next/link";
import { HBarChart, HBarPair, TimeSeries } from "@/components/charts";
import { Figure, LeadFigure, PageHeader, Pending, Section, Stat, StatRow, TableWrap } from "@/components/ui";
import { asOf, getCards, getIssuerGap, getIssuers, getSolana, type Row } from "@/lib/data";
import { fmtCount, fmtInt, fmtNum, fmtPct, fmtUsd, num } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Issuers on Solana",
  description: "xStocks, Backpack, Ondo and the rest on Solana: tokens, holders, DEX volume and liquidity per issuer. All issuers on all chains as context.",
};

/** +0.03% / −0.04% */
function fmtSignedPct(v: unknown): string {
  const n = num(v);
  if (n === null) return "n/a";
  const p = n * 100;
  if (Math.abs(p) < 0.005) return "0.00%";
  return `${p > 0 ? "+" : "−"}${Math.abs(p).toFixed(2)}%`;
}

export default function IssuersPage() {
  const S = getSolana();
  const { rows, csv, hhi_mcap } = getIssuers();
  const as = asOf();
  const card = getCards().find((c) => c.id === "solana-issuers");
  const sol = (S.issuers ?? []).filter((r) => (num(r.n_solana) ?? 0) > 0);
  const chartRows = sol.filter((r) => (num(r.holders_share) ?? 0) > 0.005 || (num(r.dex_volume_share) ?? 0) > 0.005);
  const lead = sol[0];
  const sorted = [...rows].sort((a, b) => (num(b.market_cap) ?? 0) - (num(a.market_cap) ?? 0) || (num(b.n_tokens) ?? 0) - (num(a.n_tokens) ?? 0));
  const totalTokens = rows.reduce((a, r) => a + (num(r.n_tokens) ?? 0), 0);
  const G = getIssuerGap();
  const gapCard = getCards().find((c) => c.id === "issuer-gap");
  const gapRows = (G.assets ?? [])
    .filter((r) => !r.pre_ipo && (num(r.n_solana) ?? 0) >= 2)
    .slice(0, 15)
    .map((r) => ({ label: r.symbol ?? r.rwa_id, gap_solana: r.gap_solana, gap: r.gap }));
  const gapIssuers = (G.issuers ?? []).filter((r) => (num(r.stocks) ?? 0) >= 5);
  const gapHist = G.history ?? [];

  return (
    <div>
      <PageHeader
        kicker="04 · Issuers on Solana"
        title="Who issues tokenized stocks on Solana"
        lead={`${fmtInt(sol.length)} issuers have Solana stock tokens. Each wraps the same underlying shares in its own token, so the same stock can trade as several unrelated tokens.`}
      />

      {lead && (
        <div className="mb-14 grid gap-10 border-t border-ink pt-8 md:grid-cols-[1fr_1.4fr] md:gap-16">
          <LeadFigure value={fmtPct(lead.holders_share)} label={`of Solana holder positions are in ${lead.issuer_name} tokens`} />
          <StatRow className="content-start">
            {sol.slice(0, 4).map((r) => (
              <Stat
                key={r.issuer_name ?? ""}
                label={r.issuer_name ?? ""}
                value={fmtInt(r.n_solana)}
                sub={`tokens · ${fmtPct(r.dex_volume_share)} of volume · ${fmtInt(r.with_10k_pool)} with a $10k pool`}
              />
            ))}
          </StatRow>
        </div>
      )}

      <Section title="Holders against trading" lead={card?.sentence ?? undefined}>
        {sol.length ? (
          <div className="grid gap-12 lg:grid-cols-2">
            <Figure title="Share of Solana holder positions and of DEX volume" sub="Issuers under 0.5% of both are left off; they are in the table." source="CoinGecko onchain token info and tokens/multi per Solana mint" asOf={as} csv={S.csv_issuers}>
              <HBarPair
                data={chartRows as Row[]}
                x="issuer_name"
                series={[
                  ["holders_share", "Share of holder positions"],
                  ["dex_volume_share", "Share of DEX volume (24 h)"],
                ]}
                fmt="pct"
              />
            </Figure>
            <Figure title="Solana tokens, and how many have a $10k pool" source="CoinGecko onchain pools per Solana mint" asOf={as} csv={S.csv_issuers}>
              <HBarPair
                data={sol as Row[]}
                x="issuer_name"
                series={[
                  ["n_solana", "Solana tokens"],
                  ["with_10k_pool", "With a $10k+ pool"],
                ]}
                fmt="int"
              />
            </Figure>
          </div>
        ) : (
          <Pending>No Solana issuer data in this snapshot.</Pending>
        )}
      </Section>

      <Section title="Every issuer on Solana">
        <Figure source="CoinGecko /rwas/{id} tokens, onchain token info and pools per Solana mint" asOf={as} csv={S.csv_issuers}>
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Issuer</th>
                  <th className="num">Solana tokens</th>
                  <th className="num">Holder positions</th>
                  <th className="num">Share</th>
                  <th className="num">DEX volume 24 h</th>
                  <th className="num">Share</th>
                  <th className="num">DEX liquidity</th>
                  <th className="num">Share</th>
                  <th className="num">Any pool</th>
                  <th className="num">$10k+ pool</th>
                </tr>
              </thead>
              <tbody>
                {sol.map((r) => (
                  <tr key={r.issuer_name ?? ""}>
                    <td>{r.issuer_name}</td>
                    <td className="num">{fmtInt(r.n_solana)}</td>
                    <td className="num">{fmtInt(r.holders_solana)}</td>
                    <td className="num text-ink-2">{fmtPct(r.holders_share)}</td>
                    <td className="num">{fmtUsd(r.dex_volume_solana)}</td>
                    <td className="num text-ink-2">{fmtPct(r.dex_volume_share)}</td>
                    <td className="num">{fmtUsd(r.dex_liquidity_solana)}</td>
                    <td className="num text-ink-2">{fmtPct(r.dex_liquidity_share)}</td>
                    <td className="num">{fmtInt(r.with_any_pool)}</td>
                    <td className="num">{fmtInt(r.with_10k_pool)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Figure>
        <p className="caption mt-4">
          Pool depth per issuer, bucket by bucket: <Link className="link" href="/liquidity#depth" prefetch={false}>Trading → depth</Link>.
        </p>
      </Section>

      {G.summary && (
        <Section title="Same stock, different issuer: how far apart are the prices?" lead={gapCard?.sentence ?? undefined}>
          <div className="grid gap-12 lg:grid-cols-2">
            <Figure
              title="Gap between the cheapest and dearest Solana issuer"
              sub={`The ${gapRows.length} most-traded stocks with two or more traded Solana issuer tokens. Prices per share; a token counts if it traded $10k or more in 24 h.`}
              source="CoinGecko /coins/markets (issuer-token prices); Token-2022 multipliers via Jupiter"
              asOf={as}
              csv={G.csv}
            >
              <HBarChart data={gapRows as Row[]} x="label" y="gap_solana" fmt="pct2" />
            </Figure>
            <Figure
              title="Is an issuer usually cheaper or dearer?"
              sub="Each issuer's token against the median issuer price of the same stock, over the listed stocks where it is compared with at least one other issuer (all chains). Issuers compared on five or more stocks."
              source="CoinGecko /coins/markets"
              asOf={as}
              csv={G.csv_issuers}
            >
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Issuer</th>
                      <th className="num">Stocks</th>
                      <th className="num">Median vs others</th>
                      <th className="num">Typical distance</th>
                      <th className="num">Cheapest</th>
                      <th className="num">Dearest</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gapIssuers.map((r) => (
                      <tr key={r.issuer_name ?? ""} className={r.solana ? "solana-row" : ""}>
                        <td className="max-w-[14rem] truncate" title={r.issuer_name ?? ""}>
                          {r.issuer_name}
                        </td>
                        <td className="num">{fmtInt(r.stocks)}</td>
                        <td className="num">{fmtSignedPct(r.median_dev)}</td>
                        <td className="num text-ink-2">{fmtPct(r.mean_abs_dev, 2)}</td>
                        <td className="num">{fmtInt(r.cheapest)}</td>
                        <td className="num">{fmtInt(r.dearest)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Figure>
          </div>
          {gapHist.length >= 4 && (
            <Figure
              className="mt-12"
              title="Median gap over time"
              sub="Median gap between the cheapest and dearest issuer of each listed stock, at every 6-hourly price snapshot: all issuers, and Solana issuer tokens only. Fewer stocks are counted at weekends, when fewer tokens trade $10k."
              source="CoinGecko /coins/markets"
              asOf={as}
              csv={G.csv_history}
            >
              <TimeSeries
                data={gapHist as Row[]}
                xKey="t"
                fmt="pct2"
                series={[
                  { key: "solana_median_gap", name: "Solana issuers" },
                  { key: "median_gap", name: "All issuers" },
                ]}
              />
            </Figure>
          )}
          <p className="caption mt-4">
            Pre-IPO tokens are left out of the medians: each issuer&rsquo;s token is a claim on its own vehicle, with no listed price to anchor it.
            {G.summary.pre_ipo_max?.name
              ? ` ${G.summary.pre_ipo_max.name}'s ${fmtInt(G.summary.pre_ipo_max.n)} traded tokens are ${fmtPct(G.summary.pre_ipo_max.gap)} apart.`
              : ""}{" "}
            Per stock: the “vs median” column on each <Link className="link" href="/stocks" prefetch={false}>stock page</Link>.
          </p>
        </Section>
      )}

      <Section kicker="Context" title="All issuers, all chains" lead={`${fmtInt(rows.length)} issuers and ${fmtInt(totalTokens)} issuer tokens across every chain. Market-cap concentration (HHI, 0 to 10,000): ${hhi_mcap != null ? fmtNum(hhi_mcap, 0) : "n/a"}. Issuers with Solana tokens are marked.`}>
        <div className="grid gap-12 lg:grid-cols-[1fr_2fr]">
          <Figure title="Tokenized market cap by issuer" source="CoinGecko /rwas/{id}?tokens=true" asOf={as} csv={csv}>
            <HBarChart data={sorted.filter((r) => (num(r.market_cap) ?? 0) > 0).slice(0, 12) as Row[]} x="issuer_name" y="market_cap" fmt="usd" maxLabel={18} tone="context" />
          </Figure>
          <Figure source="CoinGecko /rwas, onchain token info and pools" asOf={as} csv={csv}>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Issuer</th>
                    <th className="num">Tokens</th>
                    <th className="num">Market cap</th>
                    <th className="num">Share</th>
                    <th className="num">Volume 24 h</th>
                    <th className="num">Chains</th>
                    <th className="num">Holders</th>
                    <th className="num">Solana tokens</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((r) => (
                    <tr key={r.issuer_id ?? r.issuer_name ?? ""} className={(num(r.n_solana) ?? 0) > 0 ? "solana-row" : ""}>
                      <td className="max-w-[16rem] truncate" title={r.issuer_name ?? ""}>
                        {r.issuer_name ?? r.issuer_id}
                      </td>
                      <td className="num">{fmtInt(r.n_tokens)}</td>
                      <td className="num">{fmtUsd(r.market_cap)}</td>
                      <td className="num text-ink-2">{fmtPct(r.mcap_share)}</td>
                      <td className="num">{fmtUsd(r.volume)}</td>
                      <td className="num">{fmtCount(r.n_chains)}</td>
                      <td className="num">{fmtInt(r.holders)}</td>
                      <td className={`num ${(num(r.n_solana) ?? 0) > 0 ? "text-solana" : "text-ink-3"}`}>{fmtInt(r.n_solana)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          </Figure>
        </div>
      </Section>
    </div>
  );
}
