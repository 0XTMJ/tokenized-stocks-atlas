import type { Metadata } from "next";
import { HBarPair, TimeSeries } from "@/components/charts";
import Heatmap from "@/components/Heatmap";
import { ExtLink, Kpi, KpiGrid, PageHeader, Panel, Pending, Section, TableWrap } from "@/components/ui";
import { asOf, getLiquidity, type Row } from "@/lib/data";
import { fmtInt, fmtPct, fmtUsd, fmtX, num } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Solana liquidity", description: "Where tokenized stocks trade on Solana: venues, AMM coverage per issuer, off-hours trading." };

function seriesKeys(rows: Row[], xKey: string) {
  if (!rows.length) return [];
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r).filter((k) => k !== xKey)))];
  const tot = (k: string) => rows.reduce((a, r) => a + (num(r[k]) ?? 0), 0);
  return keys
    .map((k) => ({ key: k, t: tot(k) }))
    .filter((k) => k.t > 0)
    .sort((a, b) => b.t - a.t)
    .map((k) => ({ key: k.key, name: k.key }));
}

export default function LiquidityPage() {
  const L = getLiquidity();
  const as = asOf();
  const byDex = (L.by_dex ?? []).filter((d) => d && d.dex);
  const totLiq = byDex.reduce((a, d) => a + (num(d.liquidity) ?? 0), 0);
  const totVol = byDex.reduce((a, d) => a + (num(d.volume_h24) ?? 0), 0);
  const cov = L.coverage ?? [];
  const venue = (L.venue_daily ?? []) as Row[];
  const lh = (L.liquidity_history ?? []) as Row[];
  const off = L.offhours ?? {};
  const prof = L.offhours_profile ?? [];
  const qp = L.quote_pools ?? [];
  const tp = L.top_pools ?? [];
  const hasOff = num(off.closed_share) !== null;
  const buckets = Object.entries(off.by_bucket ?? {}).filter(([, v]) => num(v) !== null);
  const bucketTot = buckets.reduce((a, [, v]) => a + (num(v) ?? 0), 0);

  return (
    <div>
      <PageHeader
        eyebrow="Solana"
        title="Solana liquidity"
        lead={`Where tokenized stocks trade on Solana, from the AMM pools CoinGecko indexes for ${fmtInt(L.n_mints)} tokenized-stock mints. Order-book venues such as Manifest are not in CoinGecko pool data, so they are a known blind spot.`}
      />
      <KpiGrid>
        <Kpi label="AMM liquidity" solana value={fmtUsd(totLiq)} sub={`${fmtInt(byDex.reduce((a, d) => a + (num(d.pools) ?? 0), 0))} pools`} />
        <Kpi label="AMM volume 24h" solana value={fmtUsd(totVol)} sub={totLiq ? `turnover ${fmtX(totVol / totLiq)}` : undefined} />
        <Kpi label="Venues" value={fmtInt(byDex.length)} sub={byDex[0]?.dex ? `top: ${[...byDex].sort((a, b) => (num(b.volume_h24) ?? 0) - (num(a.volume_h24) ?? 0))[0].dex}` : undefined} />
        <Kpi label="Off-hours share" value={fmtPct(off.closed_share)} sub={hasOff ? `vs ${fmtPct(off.closed_hours_share)} of hours` : "pending: needs hourly OHLCV"} />
      </KpiGrid>

      <Section title="Venue share by DEX" lead="Share of 24h AMM volume and of AMM liquidity, by venue.">
        <Panel source="CoinGecko onchain pools per Solana mint" asOf={as} csv={L.csv_by_dex}>
          {byDex.length ? (
            <HBarPair
              data={[...byDex].sort((a, b) => (num(b.volume_share) ?? 0) - (num(a.volume_share) ?? 0)) as Row[]}
              x="dex"
              series={[
                ["volume_share", "Share of 24h volume"],
                ["liquidity_share", "Share of liquidity"],
              ]}
              fmt="pct"
            />
          ) : (
            <Pending>No pools yet.</Pending>
          )}
        </Panel>
      </Section>

      <Section title="Daily volume by venue" lead="Stacked daily DEX volume in Solana tokenized-stock pools. Top four venues shown, the rest fold into Other.">
        <Panel source="CoinGecko onchain pool OHLCV (daily)" asOf={as} csv={L.csv_venue_daily}>
          {venue.length > 1 ? <TimeSeries data={venue} series={seriesKeys(venue, "d")} stacked /> : <Pending>Pending: needs daily pool OHLCV history; collecting.</Pending>}
        </Panel>
      </Section>

      <Section title="Liquidity history" lead="Total AMM liquidity by venue from our own periodic snapshots of CoinGecko pool reserves (not a CoinGecko history endpoint), so it starts when our collector started.">
        <Panel source="Our snapshots of CoinGecko onchain pool reserve_in_usd" asOf={as} csv={L.csv_liquidity_history}>
          {lh.length ? (
            <>
              <TimeSeries data={lh} xKey="t" series={seriesKeys(lh, "t")} stacked />
              {lh.length < 3 && <p className="mt-2 text-[11px] text-muted-foreground">Only {lh.length} snapshot(s) so far; the line fills in as the collector runs.</p>}
            </>
          ) : (
            <Pending>Pending: no snapshots yet.</Pending>
          )}
        </Panel>
      </Section>

      <Section
        id="coverage"
        title="AMM coverage per issuer"
        lead="How many of each issuer's Solana tokens have any AMM pool, and a pool with at least $10k of liquidity."
      >
        <Panel
          source="CoinGecko onchain pools per Solana mint"
          asOf={as}
          csv={L.csv_coverage}
          sub={
            <>
              Coverage gap: issuers whose tokens trade mainly on order-book venues (e.g. Manifest, or the issuer&apos;s own venue) look illiquid here
              because CoinGecko pool data covers AMMs. Low coverage means &quot;no indexed AMM liquidity&quot;, not necessarily &quot;no market&quot;.
            </>
          }
        >
          {cov.length ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <HBarPair
                data={cov as Row[]}
                x="issuer"
                series={[
                  ["mints", "Solana tokens"],
                  ["with_10k_pool", "With a $10k+ AMM pool"],
                ]}
                fmt="int"
              />
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Issuer</th>
                      <th className="num">Mints</th>
                      <th className="num">Any pool</th>
                      <th className="num">$10k+ pool</th>
                      <th className="num">Liquidity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cov.map((c) => (
                      <tr key={c.issuer ?? ""}>
                        <td>{c.issuer}</td>
                        <td className="num">{fmtInt(c.mints)}</td>
                        <td className="num">{fmtInt(c.with_any_pool)}</td>
                        <td className="num">{fmtInt(c.with_10k_pool)}</td>
                        <td className="num">{fmtUsd(c.liquidity)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </div>
          ) : (
            <Pending>No coverage data yet.</Pending>
          )}
        </Panel>
      </Section>

      <Section
        title="Off-hours trading"
        lead="Share of Solana tokenized-stock DEX volume that trades while the NYSE is closed, against the share of hours that are closed hours. If on-chain trading were spread evenly, the two would match."
      >
        {hasOff ? (
          <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
            <Panel title="Closed-market volume vs closed hours" source="CoinGecko onchain pool OHLCV (hourly); NYSE calendar" asOf={off.window_end ?? as} csv={L.csv_offhours}>
              <div className="space-y-3 text-[13px]">
                {[
                  ["Volume while NYSE closed", off.closed_share, "var(--cat-1)"],
                  ["Hours NYSE is closed", off.closed_hours_share, "var(--cat-other)"],
                  ["Volume on weekends", off.weekend_share, "var(--cat-1)"],
                  ["Hours that are weekend", off.weekend_hours_share, "var(--cat-other)"],
                ].map(([l, v, c]) => (
                  <div key={l as string}>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">{l as string}</span>
                      <span className="tabular-nums">{fmtPct(v)}</span>
                    </div>
                    <div className="mt-1 h-2.5 rounded-sm bg-muted">
                      <div className="h-full rounded-sm" style={{ width: `${Math.min(100, (num(v) ?? 0) * 100)}%`, background: c as string }} />
                    </div>
                  </div>
                ))}
                <p className="text-[11px] text-muted-foreground">
                  Window {off.window_start ?? "n/a"} to {off.window_end ?? "n/a"}, {fmtInt(off.pools)} pools, {fmtUsd(off.total_volume)} volume.
                </p>
                {buckets.length > 0 && (
                  <ul className="border-t pt-2 text-[12px]">
                    {buckets.map(([b, v]) => (
                      <li key={b} className="flex justify-between">
                        <span className="text-muted-foreground">{b}</span>
                        <span className="tabular-nums">
                          {fmtUsd(v)} · {fmtPct(bucketTot ? (num(v) ?? 0) / bucketTot : null)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Panel>
            <Panel title="Hour-of-week volume (ET)" source="CoinGecko onchain pool OHLCV (hourly)" asOf={off.window_end ?? as} csv={L.csv_offhours}>
              {prof.length ? <Heatmap cells={prof} /> : <Pending>Pending: hourly profile not available.</Pending>}
            </Panel>
          </div>
        ) : (
          <Pending>Pending: needs hourly pool OHLCV for the top Solana pools (CoinGecko onchain OHLCV); collecting.</Pending>
        )}
      </Section>

      <Section title="Stocks as quote currency" lead="Solana pools that price some other token (often a memecoin) in a tokenized stock.">
        <Panel source="CoinGecko onchain pools per Solana mint" asOf={as}>
          {qp.length ? (
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Pool</th>
                    <th>Quote stock</th>
                    <th>DEX</th>
                    <th className="num">Liquidity</th>
                    <th className="num">24h vol</th>
                  </tr>
                </thead>
                <tbody>
                  {[...qp]
                    .sort((a, b) => (num(b.reserve_usd) ?? 0) - (num(a.reserve_usd) ?? 0))
                    .map((p, i) => (
                      <tr key={`${p.pool_address}-${i}`}>
                        <td>{p.pool_address ? <ExtLink href={`https://www.geckoterminal.com/solana/pools/${p.pool_address}`}>{p.name || p.pool_address}</ExtLink> : p.name}</td>
                        <td>{p.quote ?? "n/a"}</td>
                        <td>{p.dex ?? "n/a"}</td>
                        <td className="num">{fmtUsd(p.reserve_usd)}</td>
                        <td className="num">{fmtUsd(p.volume_h24)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </TableWrap>
          ) : (
            <Pending>No stock-quoted pools found.</Pending>
          )}
        </Panel>
      </Section>

      <Section title="Top Solana pools" lead="Largest tokenized-stock AMM pools on Solana by liquidity.">
        <Panel source="CoinGecko onchain pools per Solana mint" asOf={as}>
          {tp.length ? (
            <TableWrap maxHeight={560}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Pool</th>
                    <th>DEX</th>
                    <th>Issuer</th>
                    <th className="num">Liquidity</th>
                    <th className="num">24h vol</th>
                    <th className="num">24h txs</th>
                  </tr>
                </thead>
                <tbody>
                  {tp.map((p, i) => (
                    <tr key={`${p.pool_address}-${i}`}>
                      <td>{p.pool_address ? <ExtLink href={`https://www.geckoterminal.com/solana/pools/${p.pool_address}`}>{p.name || p.pool_address}</ExtLink> : p.name}</td>
                      <td>{p.dex ?? "n/a"}</td>
                      <td>{p.issuer ?? "n/a"}</td>
                      <td className="num">{fmtUsd(p.reserve_usd)}</td>
                      <td className="num">{fmtUsd(p.volume_h24)}</td>
                      <td className="num">{fmtInt(p.tx_h24)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          ) : (
            <Pending>No pools yet.</Pending>
          )}
        </Panel>
      </Section>
    </div>
  );
}
