import type { Metadata } from "next";
import Link from "next/link";
import { HBarChart, HBarPair, TimeSeries } from "@/components/charts";
import Heatmap from "@/components/Heatmap";
import VenueShare from "@/components/VenueShare";
import { ExtLink, Figure, LeadFigure, PageHeader, Pending, Section, HeroBlock, Stat, StatRow, TableWrap } from "@/components/ui";
import { asOf, dataUrl, getCards, getLiquidity, getPremiumSessions, getSolana, getTradeCosts, type Row } from "@/lib/data";
import { dexName } from "@/lib/dex";
import { fmtInt, fmtPct, fmtUsd, fmtX, num } from "@/lib/format";
import { VENUE_SOURCE, liquidityShares, venuePeriods } from "@/lib/venuePeriods";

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

/** Round-trip cost cell: 0.12%, or "no route" when the mint was quoted but Jupiter found none at that size. */
function CostCell({ v, quoted = true }: { v: unknown; quoted?: boolean }) {
  const n = num(v);
  if (n === null) return <td className="num text-ink-3">{quoted ? "no route" : "n/a"}</td>;
  // a quote can return a hair more than it took (rounding, a stale pool): show it as 0.00% unless it is material
  const txt = n > -0.00005 && n < 0.00005 ? "0.00%" : fmtPct(n, 2);
  return <td className={`num ${n > 0.05 ? "text-ink-2" : ""}`}>{txt}</td>;
}

/** +0.12% / −0.04% */
function fmtSigned(v: unknown, digits = 2): string {
  const n = num(v);
  if (n === null) return "n/a";
  const p = n * 100;
  if (Math.abs(p) < 0.5 * 10 ** -digits) return `0.${"0".repeat(digits)}%`;
  return `${p > 0 ? "+" : "−"}${Math.abs(p).toFixed(digits)}%`;
}

const SESSION_ORDER = ["Regular", "Pre-market", "After-hours", "Overnight", "Weekend"];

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
  const PS = getPremiumSessions();
  const pss = PS.summary;
  const premCard = cards.find((c) => c.id === "session-premium");
  const sesRows = (PS.sessions ?? []) as unknown as Row[];
  const premIssuers = [...new Set((PS.issuers ?? []).map((r) => r.issuer ?? ""))].filter(Boolean);
  const premCell = (iss: string, ses: string) => (PS.issuers ?? []).find((r) => r.issuer === iss && r.session === ses);
  const premSeriesKeys = premIssuers.filter((i) => (PS.series ?? []).some((r) => num(r[i]) !== null));
  const T = getTradeCosts();
  const ts = T.summary;
  const costCard = cards.find((c) => c.id === "cost-to-trade");
  const tsz = (usd: number) => ts?.by_size?.[String(usd)] ?? {};
  const costIssuers = (T.issuers ?? []).filter((r) => (num(r.quoted) ?? 0) >= 5);
  const J = S.jupiter ?? null;
  const js = J?.summary ?? {};
  const jIss = (J?.issuers ?? []).filter((r) => (num(r.jup_volume) ?? 0) > 0 || (num(r.cg_volume) ?? 0) > 0);
  const O = S.ondo_flow ?? null;
  const os = O?.summary ?? {};
  const oDaily = (O?.daily ?? []) as Row[];
  const A = S.archer ?? null;
  const asum = A?.summary ?? {};
  const costChart = [...costIssuers]
    .filter((r) => num(r.holder_median_1000) !== null)
    .sort((a, b) => (num(a.holder_median_1000) ?? 0) - (num(b.holder_median_1000) ?? 0)) as Row[];

  return (
    <div>
      <PageHeader
        kicker="03 · Trading on Solana"
        title="Where and when tokenized stocks trade on Solana"
        lead={`From the pools CoinGecko indexes for ${fmtInt(S.n_mints)} Solana stock tokens, and hourly candles for the ${fmtInt(off.pools)} busiest of them.`}
      />

      <HeroBlock cols={4} lead={<LeadFigure
            value={fmtUsd(k.dex_volume_24h)}
            label={
              num(k.jup_volume_24h) !== null
                ? `Solana DEX volume in tokenized stocks over 24 hours, summed per token in CoinGecko's pools. Jupiter, which also sees prop AMMs and order books, counts ${fmtUsd(k.jup_volume_24h)}.`
                : "Solana DEX volume in tokenized stocks over 24 hours, summed per token"
            }
          />}>
          <Stat label="DEX liquidity" value={fmtUsd(k.dex_liquidity)} />
          <Stat label="Pools trading a stock token" value={fmtInt(S.n_stock_pair_pools)} sub={`${fmtInt(S.n_pools_10k)} with $10k or more`} />
          <Stat label="Tokens with a $10k pool" value={fmtInt(S.n_mints_10k)} sub={`of ${fmtInt(S.n_mints)}`} solana />
          <Stat label="Volume while the NYSE is closed" value={fmtPct(off.closed_share)} sub={`closed for ${fmtPct(off.closed_hours_share)} of hours`} />
      </HeroBlock>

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
            )}{" "}
            Shares lead with a week&apos;s average over every pool, because one 24 h snapshot taken at a weekend misses the venues that trade on weekdays.
          </>
        }
      >
        <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr]">
          <Figure
            title="Share of volume and of liquidity"
            sub="Volume over the period you pick; liquidity is pool reserves now. Prop AMMs quote from one market maker's own price feed; order books match bids and asks onchain and report no reserves."
            source={VENUE_SOURCE}
            asOf={as}
            csv={S.csv_by_dex_stock_pairs}
          >
            {byDex.length ? <VenueShare periods={venuePeriods(S)} compare={{ label: "Share of liquidity now", shares: liquidityShares(S) }} /> : <Pending>No pools yet.</Pending>}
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
        id="missed"
        title="Trading that CoinGecko's pools miss"
        lead={
          <>
            CoinGecko adds up the pools it indexes.
            {num(js.ratio) !== null && (
              <>
                {" "}
                Jupiter&apos;s own count of trades in the same {fmtInt(js.mints)} tokens is {fmtX(js.ratio)} that: {fmtUsd(js.jup_volume)} against {fmtUsd(js.cg_volume)} over 24 hours.
                The difference is prop AMMs and order books that CoinGecko&apos;s pool data leaves out.
              </>
            )}{" "}
            Two markets sit outside any pool: Ondo&apos;s tokens fill by request for quote, and Archer runs an order book CoinGecko does not index.
          </>
        }
      >
        <div className="grid gap-14">
          {jIss.length > 0 && (
            <Figure
              title="CoinGecko's pools against Jupiter's count, 24 hours, by issuer"
              sub="Same tokens, same rolling 24 hours (snapshots a few hours apart). Jupiter counts trades on venues it routes through, including prop AMMs and order books; it is a second measure of the same market, not an addition to it. Ondo's request-for-quote fills appear in neither and are counted below."
              source="Jupiter Tokens API v2 (stats24h); CoinGecko onchain tokens/multi per Solana mint"
              asOf={js.as_of ? String(js.as_of).slice(0, 10) : as}
              csv={J?.csv_issuers}
            >
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Issuer</th>
                      <th className="num">Solana tokens</th>
                      <th className="num">Traded on Jupiter</th>
                      <th className="num">CoinGecko pools</th>
                      <th className="num">Jupiter</th>
                      <th className="num">Jupiter ÷ CoinGecko</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jIss.map((r) => (
                      <tr key={r.issuer ?? ""}>
                        <td>{r.issuer}</td>
                        <td className="num">{fmtInt(r.mints)}</td>
                        <td className="num">{fmtInt(r.traded)}</td>
                        <td className="num">{fmtUsd(r.cg_volume)}</td>
                        <td className="num">{fmtUsd(r.jup_volume)}</td>
                        <td className="num">{num(r.ratio) !== null ? fmtX(r.ratio) : <span className="text-ink-3">n/a</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Figure>
          )}

          {O && (
            <div className="grid gap-12 lg:grid-cols-[1fr_1.3fr]">
              <Figure
                title="Ondo: filled on request, not in pools"
                sub="Ondo's Solana tokens trade through Jupiter Z: a buyer's order is filled by Ondo minting the token (MintWithUsdc) and a seller's by Ondo burning it (RedeemForUsdc). No pool is involved, so CoinGecko's pools and Jupiter's router quotes show next to nothing for Ondo. Counted here from every transaction of Ondo's mint program; the dollar figure is the USDC or USDT leg."
                source="Solana RPC: every transaction of Ondo's mint program (XzTT4XB8…ondogm)"
                coingecko={false}
                asOf={os.as_of ? String(os.as_of).slice(0, 10) : as}
                csv={O.csv_tokens ?? undefined}
              >
                <StatRow className="mb-8">
                  <Stat label="Fills, last 24 h" value={fmtUsd(os.usd_24h)} sub={`${fmtInt(os.fills_24h)} fills · ${fmtUsd(os.buy_24h)} bought, ${fmtUsd(os.sell_24h)} sold`} solana />
                  <Stat
                    label="Average weekday"
                    value={num(os.usd_weekday_avg) !== null ? fmtUsd(os.usd_weekday_avg) : "n/a"}
                    sub={num(os.weekdays) ? `over ${fmtInt(os.weekdays)} whole weekdays` : "after the first whole weekday"}
                  />
                  <Stat label="Average fill, 7 days" value={fmtUsd(os.median_fill_7d)} sub={`${fmtInt(os.fills_7d)} fills in ${fmtInt(os.tokens_7d)} tokens`} />
                </StatRow>
                {(O.tokens ?? []).length > 0 && (
                  <TableWrap>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Ondo token, last 7 days</th>
                          <th className="num">Fills</th>
                          <th className="num">USD</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(O.tokens ?? []).slice(0, 10).map((r) => (
                          <tr key={r.mint ?? ""}>
                            <td>{r.rwa_id ? <Link href={`/stocks/${r.rwa_id}`}>{r.symbol ?? r.rwa_id}</Link> : (r.symbol ?? r.mint)}</td>
                            <td className="num">{fmtInt(r.fills)}</td>
                            <td className="num">{fmtUsd(r.usd)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableWrap>
                )}
              </Figure>
              <Figure
                title="Ondo's Solana fills by day"
                sub={`Bought (minted) and sold (redeemed), whole UTC days, since our collector started reading Ondo's mint program${os.from ? ` (${String(os.from).slice(0, 10)})` : ""}. Most fills come during US market hours.`}
                source="Solana RPC: Ondo mint program transactions"
                coingecko={false}
                asOf={os.as_of ? String(os.as_of).slice(0, 10) : as}
                csv={O.csv ?? undefined}
              >
                {oDaily.length > 1 ? (
                  <TimeSeries data={oDaily} series={[{ key: "buy", name: "Bought (minted)" }, { key: "sell", name: "Sold (redeemed)" }]} stacked />
                ) : (
                  <Pending>The daily series fills in as the collector reads Ondo&apos;s mint program every 6 hours.</Pending>
                )}
              </Figure>
            </div>
          )}

          {A && (
            <Figure
              title="Archer: an onchain order book CoinGecko does not index"
              sub={`Archer lists ${fmtInt(asum.stock_markets)} markets on ${fmtInt(asum.stock_tokens)} stock tokens, out of ${fmtInt(asum.markets_total)} markets in all, read from the chain. Its protocol volume over every market (crypto included) was ${fmtUsd(asum.volume_24h_all)} in 24 hours and ${fmtUsd(asum.volume_7d_all)} in 7 days, so its stock volume is at most that. ${
                asum.per_market_volume ? "Per-market volume is from Archer's market stats." : "Archer publishes volume per market only to API-key holders, so the stock share is not split out here."
              } Jupiter's count above includes Archer trades it routes.`}
              source="Solana RPC getProgramAccounts (Archer program, market accounts); Archer /v1/stats/dimensions"
                coingecko={false}
              asOf={asum.as_of ? String(asum.as_of).slice(0, 10) : as}
              csv={A.csv ?? undefined}
            >
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Issuer</th>
                      <th className="num">Archer markets</th>
                      <th className="num">Tokens</th>
                      {asum.per_market_volume && <th className="num">Volume 24 h</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {(A.issuers ?? []).map((r) => (
                      <tr key={r.issuer ?? ""}>
                        <td>{r.issuer}</td>
                        <td className="num">{fmtInt(r.markets)}</td>
                        <td className="num">{fmtInt(r.tokens)}</td>
                        {asum.per_market_volume && <td className="num">{fmtUsd(r.volume_24h)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Figure>
          )}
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


      {ts && (
        <Section id="cost" title="What a trade costs" lead={costCard?.sentence ?? undefined}>
          <StatRow className="mb-10">
            {[100, 1000, 10000].map((usd) => (
              <Stat
                key={usd}
                solana={usd === 1000}
                label={`$${usd.toLocaleString("en-US")} round trip, typical holder's token`}
                value={fmtPct(tsz(usd).holder_median, 2)}
                sub={`median token ${num(tsz(usd).median) !== null ? fmtPct(tsz(usd).median, 2) : "no route"} · ${fmtPct(tsz(usd).under_1pct)} cost 1% or less`}
              />
            ))}
            <Stat label="No route at $10,000" value={fmtPct(num(tsz(10000).routed) !== null ? 1 - (num(tsz(10000).routed) as number) : null)} sub={`of ${fmtInt(ts.mints)} tokens quoted`} />
          </StatRow>
          <div className="grid gap-12 lg:grid-cols-[1fr_1.6fr]">
            <Figure
              title="$1,000 round-trip cost of the typical holder's token, by issuer"
              sub="Buy $1,000 of the token with USDC, sell the tokens straight back: the share lost. Median over each issuer's quoted tokens, weighted by holders. Issuers with five or more tokens quoted; an issuer whose typical token has no route is left off (Ondo fills by request for quote, which these quotes leave out)."
              source="Jupiter swap quotes, USDC to token and back"
              asOf={as}
              csv={T.csv_issuers}
            >
              <HBarChart data={costChart} x="issuer" y="holder_median_1000" fmt="pct2" maxLabel={18} />
            </Figure>
            <Figure
              title="By issuer and size"
              sub="Round-trip cost of each issuer's typical holder's token (median weighted by holders); the plain median over tokens is in the CSV. “No route at $10k” is the share of quoted tokens Jupiter could not route at $10,000 (or that already cost over 25% at a smaller size). Jupiter's router quotes leave out request-for-quote liquidity, so Ondo tokens, which fill that way during US market hours, show no route here even though they trade."
              source="Jupiter swap quotes"
              asOf={as}
              csv={T.csv_issuers}
            >
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Issuer</th>
                      <th className="num">Quoted</th>
                      <th className="num">$100</th>
                      <th className="num">$1,000</th>
                      <th className="num">$10,000</th>
                      <th className="num">No route at $10k</th>
                    </tr>
                  </thead>
                  <tbody>
                    {costIssuers.map((r) => (
                      <tr key={r.issuer}>
                        <td className="max-w-[12rem] truncate" title={r.issuer}>
                          {r.issuer}
                        </td>
                        <td className="num">{fmtInt(r.quoted)}</td>
                        <CostCell v={r.holder_median_100} />
                        <CostCell v={r.holder_median_1000} />
                        <CostCell v={r.holder_median_10000} />
                        <td className="num text-ink-2">{fmtPct(num(r.routed_10000) !== null ? 1 - (num(r.routed_10000) as number) : null)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Figure>
          </div>
          <div className="mt-12 grid gap-12 lg:grid-cols-[1.6fr_1fr]">
            <Figure
              title="The most-held tokens"
              sub="Round-trip cost at each size, and the deepest indexed pool touching the token. A token can be cheap to trade with no deep pool when Jupiter routes it through an order book or a prop AMM."
              source="Jupiter swap quotes; pools from CoinGecko onchain"
              asOf={as}
              csv={T.csv}
            >
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Token</th>
                      <th>Issuer</th>
                      <th className="num">Holders</th>
                      <th className="num">Deepest pool</th>
                      <th className="num">$100</th>
                      <th className="num">$1,000</th>
                      <th className="num">$10,000</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(T.mints ?? []).slice(0, 25).map((r) => (
                      <tr key={r.mint}>
                        <td className="font-medium">
                          {r.rwa_id ? (
                            <Link className="link" href={`/stocks/${r.rwa_id}`} prefetch={false}>
                              {r.symbol ?? r.rwa_id}
                            </Link>
                          ) : (
                            r.symbol
                          )}
                        </td>
                        <td className="max-w-[10rem] truncate" title={r.issuer ?? ""}>
                          {r.issuer}
                        </td>
                        <td className="num">{fmtInt(r.holders)}</td>
                        <td className="num text-ink-2">{num(r.best_pool) !== null ? fmtUsd(r.best_pool) : "none"}</td>
                        <CostCell v={r.cost_100} />
                        <CostCell v={r.cost_1000} />
                        <CostCell v={r.cost_10000} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Figure>
            <Figure
              title="Venues in $1,000 buy routes"
              sub="How many quoted tokens' $1,000 buy route touches each venue (a route can split across several)."
              source="Jupiter swap quotes (route plan labels)"
              asOf={as}
              csv={T.csv_venues}
            >
              <HBarChart data={(T.venues ?? []) as Row[]} x="venue" y="mints" fmt="int" maxLabel={16} />
            </Figure>
          </div>
          <p className="caption mt-4">
            Quotes from Jupiter&rsquo;s router for {fmtInt(ts.mints)} Solana stock tokens (every token with {fmtInt(ts.min_holders)}+ holders and each
            issuer&rsquo;s {fmtInt(ts.per_issuer)} most-held; {fmtPct(ts.holders_pct)} of holdings), taken {String(ts.as_of ?? "").slice(0, 16).replace("T", " ")} UTC. Cost
            includes pool fees and price impact on both legs, not network or front-end fees. Typical holder&rsquo;s token: the median weighted by
            holders. Per token: the round-trip column on each <Link className="link" href="/stocks" prefetch={false}>stock page</Link>; definitions on{" "}
            <Link className="link" href="/method#cost-to-trade" prefetch={false}>Method</Link>.
          </p>
        </Section>
      )}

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


      {pss && sesRows.length > 0 && (
        <Section id="premium" title="Off-hours, the token sets the price" lead={premCard?.sentence ?? undefined}>
          <StatRow className="mb-10">
            <Stat label="Distance from the stock, regular hours" value={fmtPct(pss.regular_abs, 2)} sub="median over token-hours" />
            <Stat solana label="Distance from the stock, weekends" value={fmtPct(pss.weekend_abs, 2)} sub={num(pss.weekend_x_regular) !== null ? `${fmtX(pss.weekend_x_regular)} regular hours; signed median ${fmtSigned(pss.weekend_median)}` : "no weekend hours yet"} />
            <Stat label="Right now" value={fmtSigned(pss.latest_median)} sub={`${pss.latest_session ?? ""} · median distance ${fmtPct(pss.latest_abs, 2)}`} />
            <Stat label="Token-hours measured" value={fmtInt(pss.obs)} sub={`${fmtInt(pss.tokens)} tokens over ${fmtInt(pss.hours)} hours`} />
          </StatRow>
          <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
            <Figure
              title="Median distance from the stock price, by NYSE session"
              sub="Token price per share against the issuer's stock price, every hour, for Solana stock tokens with $10k+ of Jupiter liquidity."
              source="Jupiter Price API v3, hourly"
              asOf={as}
              csv={PS.csv}
            >
              <HBarChart data={sesRows} x="session" y="abs_median" fmt="pct2" maxLabel={12} />
            </Figure>
            <Figure
              title="By issuer and session"
              sub="Median distance from the stock price; the signed median (above or below) underneath. Sessions in US Eastern time: pre-market 4:00–9:30, after-hours to 20:00, overnight 20:00–4:00 between trading days, weekend Friday 20:00 to Sunday 20:00 and holidays."
              source="Jupiter Price API v3, hourly"
              asOf={as}
              csv={PS.csv_issuers}
            >
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Issuer</th>
                      {SESSION_ORDER.filter((x) => (pss.sessions_seen ?? []).includes(x)).map((x) => (
                        <th key={x} className="num">
                          {x}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {premIssuers.map((iss) => (
                      <tr key={iss}>
                        <td className="max-w-[12rem] truncate" title={iss}>
                          {iss}
                        </td>
                        {SESSION_ORDER.filter((x) => (pss.sessions_seen ?? []).includes(x)).map((x) => {
                          const c = premCell(iss, x);
                          return (
                            <td key={x} className="num">
                              {c ? fmtPct(c.abs_median, 2) : <span className="text-ink-3">n/a</span>}
                              {c && <div className="text-[0.6875rem] leading-tight text-ink-3">{fmtSigned(c.median)}</div>}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Figure>
          </div>
          {(PS.series ?? []).length >= 12 && (
            <Figure className="mt-12" title="Median premium to the stock, hour by hour" sub="Signed: above zero, tokens trade above the stock price." source="Jupiter Price API v3, hourly" asOf={as} csv={PS.csv_series}>
              <TimeSeries
                data={(PS.series ?? []) as Row[]}
                xKey="t"
                fmt="pct2"
                series={[{ key: "median", name: "All Solana stock tokens" }, ...premSeriesKeys.map((k) => ({ key: k, name: k }))]}
              />
            </Figure>
          )}
          <p className="caption mt-4">
            The stock price is the issuer&rsquo;s own feed as Jupiter shows it. It follows pre-market, after-hours and overnight trading and stops moving
            from Friday night to Sunday night, so weekend figures are measured against Friday&rsquo;s last price: what the token market thinks happened
            since. Pre-IPO tokens are left out, and any token-hour more than 25% from the stock is treated as a broken price. Hourly since{" "}
            {String(pss.from ?? "").slice(0, 10)}. Definitions on <Link className="link" href="/method#premium-to-the-stock-by-nyse-session" prefetch={false}>Method</Link>.
          </p>
        </Section>
      )}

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
