import type { Metadata } from "next";
import Link from "next/link";
import { HBarChart, HBarPair, TimeSeries } from "@/components/charts";
import Heatmap from "@/components/Heatmap";
import { ExtLink, Figure, LeadFigure, PageHeader, Pending, Section, Stat, StatRow, TableWrap } from "@/components/ui";
import { asOf, dataUrl, getCards, getLiquidity, getSolana, type Row } from "@/lib/data";
import { dexName } from "@/lib/dex";
import { fmtInt, fmtPct, fmtUsd, fmtX, num } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Trading on Solana",
  description: "Where and when tokenized stocks trade on Solana: venues, pool depth, issuer coverage, the hours outside the NYSE session, and pools quoted in stocks.",
};

const BUCKETS = ["No pool", "Under $1k", "$1k to $10k", "$10k to $100k", "$100k to $1M", "$1M and over"];

/** Rename dex-id keys to display names and drop the empty months before trading started. */
function venueRows(rows: Row[], xKey: string) {
  const renamed = rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k === xKey ? k : dexName(k), v])));
  const total = (r: Row) => Object.entries(r).reduce((a, [k, v]) => (k === xKey ? a : a + (num(v) ?? 0)), 0);
  const first = renamed.findIndex((r) => total(r) > 1e5);
  return first > 0 ? renamed.slice(first) : renamed;
}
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

export default function TradingPage() {
  const L = getLiquidity();
  const S = getSolana();
  const k = S.kpis ?? {};
  const as = asOf();
  const cards = getCards();
  const quoteCard = cards.find((c) => c.id === "stocks-as-quote");
  const gapCard = cards.find((c) => c.id === "amm-gap");
  const byDex = (S.by_dex_stock_pairs ?? []).filter((d) => d && d.dex);
  const kinds = Object.fromEntries((S.pool_kinds ?? []).map((r) => [r.kind ?? "", r]));
  const pairs = kinds["stock pair"] ?? {};
  const depth = (S.depth ?? []).map((r) => ({ bucket: r.bucket, mints: num(r.mints) }));
  const dbi = (S.depth_by_issuer ?? []) as Row[];
  const noPool = num(depth.find((d) => d.bucket === "No pool")?.mints);
  const cov = L.coverage ?? [];
  const venue = venueRows((L.venue_daily ?? []) as Row[], "d");
  const lh = venueRows((L.liquidity_history ?? []) as Row[], "t");
  const off = L.offhours ?? {};
  const prof = L.offhours_profile ?? [];
  const qp = L.quote_pools ?? [];
  const tp = L.top_pools ?? [];
  const buckets = Object.entries(off.by_bucket ?? {}).filter(([, v]) => num(v) !== null);
  const bucketTot = buckets.reduce((a, [, v]) => a + (num(v) ?? 0), 0);
  const outl = (L as Record<string, unknown>).ohlcv_outliers as { rule?: string; n?: number; excluded_volume?: number; csv?: string } | undefined;
  const manifest = byDex.find((d) => d.dex === "manifest");

  return (
    <div>
      <PageHeader
        kicker="02 · Trading on Solana"
        title="Where and when tokenized stocks trade on Solana"
        lead={`From the pools CoinGecko indexes for ${fmtInt(S.n_mints)} Solana stock tokens, and hourly candles for the ${fmtInt(off.pools)} busiest of them.`}
      />

      <div className="mb-14 grid gap-10 border-t border-ink pt-8 md:grid-cols-[1fr_1.4fr] md:gap-16">
        <LeadFigure value={fmtUsd(k.dex_volume_24h)} label="Solana DEX volume in tokenized stocks over 24 hours, summed per token" />
        <StatRow className="content-start">
          <Stat label="DEX liquidity" value={fmtUsd(k.dex_liquidity)} />
          <Stat label="Pools trading a stock token" value={fmtInt(S.n_stock_pair_pools)} sub={`${fmtInt(S.n_pools_10k)} with $10k or more`} />
          <Stat label="Tokens with a $10k pool" value={fmtInt(S.n_mints_10k)} sub={`of ${fmtInt(S.n_mints)}`} solana />
          <Stat label="Volume while the NYSE is closed" value={fmtPct(off.closed_share)} sub={`closed for ${fmtPct(off.closed_hours_share)} of hours`} />
        </StatRow>
      </div>

      <Section
        id="venues"
        title="By venue"
        lead={
          <>
            Pools where a stock token is the base asset (against USDC, SOL and the like): {fmtInt(pairs.pools)} pools, {fmtUsd(pairs.liquidity)} of liquidity and{" "}
            {fmtUsd(pairs.volume_h24)} of 24 h volume. Concentrated-liquidity venues dominate.
            {manifest && (
              <>
                {" "}
                Manifest lists {fmtInt(manifest.pools)} order-book markets with {fmtUsd(manifest.volume_h24)} of volume; CoinGecko gives order books no reserve figure, so they
                show no liquidity here.
              </>
            )}
          </>
        }
      >
        <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr]">
          <Figure title="Share of volume and of liquidity" source="CoinGecko onchain pools per Solana mint" asOf={as} csv={S.csv_by_dex_stock_pairs}>
            {byDex.length ? (
              <HBarPair
                data={byDex.slice(0, 8) as Row[]}
                x="dex_name"
                series={[
                  ["volume_share", "Share of 24 h volume"],
                  ["liquidity_share", "Share of liquidity"],
                ]}
                fmt="pct"
              />
            ) : (
              <Pending>No pools yet.</Pending>
            )}
          </Figure>
          <Figure source="CoinGecko onchain pools per Solana mint" asOf={as} csv={S.csv_by_dex_stock_pairs}>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Venue</th>
                    <th className="num">Pools</th>
                    <th className="num">Tokens</th>
                    <th className="num">Liquidity</th>
                    <th className="num">Volume 24 h</th>
                    <th className="num">Turnover</th>
                  </tr>
                </thead>
                <tbody>
                  {byDex.map((d) => (
                    <tr key={d.dex ?? ""}>
                      <td>{d.dex_name ?? d.dex}</td>
                      <td className="num">{fmtInt(d.pools)}</td>
                      <td className="num">{fmtInt(d.mints)}</td>
                      <td className="num">{num(d.liquidity) ? fmtUsd(d.liquidity) : <span className="text-ink-3">n/a</span>}</td>
                      <td className="num">{fmtUsd(d.volume_h24)}</td>
                      <td className="num">{num(d.liquidity) ? fmtX((num(d.volume_h24) ?? 0) / (num(d.liquidity) as number)) : <span className="text-ink-3">n/a</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          </Figure>
        </div>
      </Section>

      <Section
        id="depth"
        title="Most tokens have no usable pool"
        lead={`Each Solana stock token, placed by the liquidity of its deepest stock-pair pool. ${fmtPct(noPool != null ? noPool / (num(S.n_mints) || 1) : null)} have no stock-pair pool at all; ${fmtInt(S.n_mints_10k)} of ${fmtInt(S.n_mints)} have one with $10k or more.`}
      >
        <div className="grid gap-12">
          <Figure className="max-w-[640px]" title="Solana stock tokens by deepest pool" source="CoinGecko onchain pools per Solana mint" asOf={as} csv={S.csv_depth}>
            <HBarChart data={depth as Row[]} x="bucket" y="mints" fmt="int" maxLabel={16} />
          </Figure>
          <Figure title="By issuer" source="CoinGecko onchain pools per Solana mint" asOf={as} csv={S.csv_depth}>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Issuer</th>
                    {BUCKETS.map((b) => (
                      <th key={b} className="num">
                        {b}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...dbi]
                    .sort((a, b) => BUCKETS.reduce((s, x) => s + (num(b[x]) ?? 0), 0) - BUCKETS.reduce((s, x) => s + (num(a[x]) ?? 0), 0))
                    .map((r) => (
                      <tr key={String(r.issuer)}>
                        <td>{String(r.issuer)}</td>
                        {BUCKETS.map((b) => (
                          <td key={b} className={`num ${num(r[b]) ? "" : "text-ink-3"}`}>
                            {fmtInt(r[b])}
                          </td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              </table>
            </TableWrap>
          </Figure>
        </div>
      </Section>

      <Section id="coverage" title="Listed, but where is the liquidity?" lead={gapCard?.sentence ?? undefined}>
        <Figure
          sub="Coverage counts any pool touching the token, including pools quoted in it. Tokens that trade mainly on an order book or the issuer's own venue look illiquid here: low coverage means no indexed AMM liquidity, not necessarily no market."
          source="CoinGecko onchain pools per Solana mint"
          asOf={as}
          csv={L.csv_coverage}
        >
          {cov.length ? (
            <div className="grid gap-12 lg:grid-cols-2">
              <HBarPair
                data={cov as Row[]}
                x="issuer"
                series={[
                  ["mints", "Solana tokens"],
                  ["with_10k_pool", "With a $10k+ pool"],
                ]}
                fmt="int"
              />
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Issuer</th>
                      <th className="num">Tokens</th>
                      <th className="num">Any pool</th>
                      <th className="num">$10k+ pool</th>
                      <th className="num">Share</th>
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
                        <td className="num">{fmtPct(num(c.mints) ? (num(c.with_10k_pool) ?? 0) / (num(c.mints) as number) : null)}</td>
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
        </Figure>
      </Section>

      <Section
        id="when"
        title="When they trade"
        lead="If onchain trading were spread evenly over the week, the share of volume traded while the NYSE is closed would match the share of hours it is closed. It is lower, but most dollars still trade outside the session."
      >
        {num(off.closed_share) !== null ? (
          <div className="grid gap-12 lg:grid-cols-[1fr_2.2fr]">
            <Figure title="Volume against hours" source="CoinGecko onchain pool OHLCV (hourly); NYSE calendar" asOf={off.window_end ?? as} csv={L.csv_offhours}>
              <div className="space-y-4 text-[0.875rem]">
                {(
                  [
                    ["Volume while the NYSE is closed", off.closed_share, "var(--solana)"],
                    ["Hours the NYSE is closed", off.closed_hours_share, "var(--grey)"],
                    ["Volume on weekends", off.weekend_share, "var(--solana)"],
                    ["Hours that are weekend", off.weekend_hours_share, "var(--grey)"],
                  ] as const
                ).map(([l, v, c]) => (
                  <div key={l}>
                    <div className="flex justify-between gap-3">
                      <span className="text-ink-2">{l}</span>
                      <span className="figure">{fmtPct(v)}</span>
                    </div>
                    <div className="mt-1.5 h-2 bg-wash">
                      <div className="h-full" style={{ width: `${Math.min(100, (num(v) ?? 0) * 100)}%`, background: c }} />
                    </div>
                  </div>
                ))}
                {buckets.length > 0 && (
                  <table className="data-table mt-2">
                    <tbody>
                      {buckets.map(([b, v]) => (
                        <tr key={b}>
                          <td className="text-ink-2">{b}</td>
                          <td className="num">{fmtUsd(v)}</td>
                          <td className="num">{fmtPct(bucketTot ? (num(v) ?? 0) / bucketTot : null)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <p className="caption">
                  {off.window_start} to {off.window_end}; {fmtInt(off.pools)} pools; {fmtUsd(off.total_volume)} of volume.
                </p>
              </div>
            </Figure>
            <Figure title="Volume by hour of the week, US Eastern time" sub="Outlined cells are the NYSE regular session." source="CoinGecko onchain pool OHLCV (hourly)" asOf={off.window_end ?? as} csv={L.csv_offhours}>
              {prof.length ? <Heatmap cells={prof} /> : <Pending>Hourly profile not available.</Pending>}
            </Figure>
          </div>
        ) : (
          <Pending>Needs hourly pool OHLCV for the top Solana pools.</Pending>
        )}
      </Section>

      <Section title="Daily volume by venue" lead="Daily volume in the 150 Solana stock-token pools with the most 24 h volume today, by venue. Picking today's busiest pools understates the past: pools that have since died are missing.">
        <Figure
          source="CoinGecko onchain pool OHLCV (daily)"
          asOf={as}
          csv={L.csv_venue_daily}
          extra={
            outl?.n ? (
              <span>
                {fmtInt(outl.n)} outlier pool-days excluded ({fmtUsd(outl.excluded_volume)}):{" "}
                <a className="underline decoration-rule-strong underline-offset-2" href={dataUrl(outl.csv) ?? "#"} download>
                  list
                </a>
              </span>
            ) : undefined
          }
        >
          {venue.length > 1 ? <TimeSeries data={venue} series={seriesKeys(venue, "d")} stacked months /> : <Pending>Needs daily pool OHLCV history.</Pending>}
        </Figure>
      </Section>

      <Section title="Liquidity over time" lead="Total pool liquidity by venue from our own snapshots of CoinGecko pool reserves. CoinGecko has no reserve history, so this starts when our collector did.">
        <Figure source="Our snapshots of CoinGecko onchain pool reserve_in_usd" asOf={as} csv={L.csv_liquidity_history}>
          {lh.length > 1 ? <TimeSeries data={lh} xKey="t" series={seriesKeys(lh, "t")} stacked /> : <Pending>{lh.length === 1 ? "One snapshot so far; the chart fills in as the collector runs." : "No snapshots yet."}</Pending>}
        </Figure>
      </Section>

      <Section
        id="quote"
        kicker="Solana-native"
        title="Stocks as quote currency"
        lead={
          <>
            {quoteCard?.sentence} This is how Solana&apos;s launchpads use tokenized stocks: as the money
            a new token is priced in. <Link className="link" href="/card/stocks-as-quote" prefetch={false}>The story card</Link>.
          </>
        }
      >
        <Figure title="The largest stock-quoted pools" source="CoinGecko onchain pools per Solana mint" asOf={as} csv={quoteCard?.csv}>
          {qp.length ? (
            <TableWrap maxHeight={560}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Pool</th>
                    <th>Quote stock</th>
                    <th>Venue</th>
                    <th className="num">Liquidity</th>
                    <th className="num">Volume 24 h</th>
                  </tr>
                </thead>
                <tbody>
                  {[...qp]
                    .sort((a, b) => (num(b.volume_h24) ?? 0) - (num(a.volume_h24) ?? 0))
                    .map((p, i) => (
                      <tr key={`${p.pool_address}-${i}`}>
                        <td>{p.pool_address ? <ExtLink href={`https://www.geckoterminal.com/solana/pools/${p.pool_address}`}>{p.name || p.pool_address}</ExtLink> : p.name}</td>
                        <td>{p.quote ?? "n/a"}</td>
                        <td>{dexName(p.dex)}</td>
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
        </Figure>
      </Section>

      <Section title="The largest Solana stock-token pools" lead="By 24 h volume.">
        <Figure source="CoinGecko onchain pools per Solana mint" asOf={as}>
          {tp.length ? (
            <TableWrap maxHeight={560}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Pool</th>
                    <th>Venue</th>
                    <th>Issuer</th>
                    <th className="num">Liquidity</th>
                    <th className="num">Volume 24 h</th>
                    <th className="num">Trades 24 h</th>
                  </tr>
                </thead>
                <tbody>
                  {tp.map((p, i) => (
                    <tr key={`${p.pool_address}-${i}`}>
                      <td>{p.pool_address ? <ExtLink href={`https://www.geckoterminal.com/solana/pools/${p.pool_address}`}>{p.name || p.pool_address}</ExtLink> : p.name}</td>
                      <td>{dexName(p.dex)}</td>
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
        </Figure>
      </Section>
    </div>
  );
}
