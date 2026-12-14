import type { Metadata } from "next";
import Link from "next/link";
import { HBarChart, HBarPair, StackedShare, TimeSeries } from "@/components/charts";
import Heatmap from "@/components/Heatmap";
import VenueShare from "@/components/VenueShare";
import { ExtLink, Figure, LeadFigure, PageHeader, Pending, Section, HeroBlock, Stat, StatRow, TableWrap } from "@/components/ui";
import { asOf, getCards, getLiquidity, getPremiumSessions, getSolana, getTradeCosts, type Row } from "@/lib/data";
import { dexName } from "@/lib/dex";
import { issuerColor } from "@/lib/colors";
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

/** One colour per Solana venue family, for the pool diagrams. */
const VENUE_COLORS: [RegExp, string][] = [
  [/^meteora/, "#E4572E"],
  [/^raydium/, "#2F6FDE"],
  [/^orca/, "#F2A541"],
  [/^pump/, "#3FA34D"],
  [/^manifest|^zerofi|^humidifi|^hadron/, "#12A4B6"],
];
function venueColor(dex: unknown): string {
  const s = String(dex ?? "");
  for (const [re, c] of VENUE_COLORS) if (re.test(s)) return c;
  return "#8A8F98";
}

const SOURCE_COLORS: Record<string, string> = {
  "CoinGecko pools": "#7A2EFF",
  "Jupiter, beyond those pools": "#0E9F6E",
  "RFQ fills (Ondo)": "#F2A541",
};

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
  // One view of the market: CoinGecko's pools, what Jupiter's count adds beyond them (prop AMMs, order books),
  // and Ondo's RFQ fills, which neither sees. Jupiter's count includes the pools, so only its excess is added.
  const cgVol = num(js.cg_volume) ?? num(k.dex_volume_24h) ?? 0;
  const jupVol = num(js.jup_volume) ?? 0;
  const rfqDay = num(os.usd_weekday_avg) ?? num(os.usd_24h) ?? 0;
  const rfq24 = num(os.usd_24h) ?? 0;
  const combined = Math.max(cgVol, jupVol) + rfq24;
  const archerBy = Object.fromEntries((A?.issuers ?? []).map((r) => [r.issuer ?? "", r]));
  const issuerNames = [...new Set([...jIss.map((r) => r.issuer ?? ""), ...(S.issuers ?? []).map((r) => r.issuer_name ?? "")])].filter(Boolean);
  const overview = issuerNames
    .map((name) => {
      const j = jIss.find((r) => r.issuer === name);
      const si = (S.issuers ?? []).find((r) => r.issuer_name === name);
      const cg = num(j?.cg_volume) ?? num(si?.dex_volume_solana) ?? 0;
      const jup = num(j?.jup_volume) ?? 0;
      const rfq = name.startsWith("Ondo") ? rfq24 : 0;
      return { issuer: name, tokens: num(j?.mints) ?? num(si?.n_solana), cg, beyond: Math.max(0, jup - cg), jup, rfq, trades: num(j?.jup_trades), archer: num(archerBy[name]?.markets), total: Math.max(cg, jup) + rfq };
    })
    .filter((r) => r.total > 0 || (r.tokens ?? 0) > 0)
    .sort((a, b) => b.total - a.total);
  const overviewStack = overview
    .filter((r) => r.total > 100)
    .flatMap((r) => [
      { issuer: r.issuer, source: "CoinGecko pools", usd: r.cg },
      { issuer: r.issuer, source: "Jupiter, beyond those pools", usd: r.beyond },
      { issuer: r.issuer, source: "RFQ fills (Ondo)", usd: r.rfq },
    ]);
  // RFQ fills by router: live from the collector once tagged, else the dated sample (14 Dec 2026, 67 fills)
  const ROUTER_COLORS: Record<string, string> = { "Jupiter Z": "#0E9F6E", "Jupiter route": "#5C946E", Titan: "#2F6FDE", "Other RFQ": "#F2A541", Direct: "#8A8F98", "Not tagged": "#D9D5CD" };
  const rfqRouters = (O?.routers ?? []).filter((r) => r.router !== "Not tagged" && (num(r.fills) ?? 0) > 0);
  const sample = [
    { router: "Jupiter Z", fills: 40, usd: null },
    { router: "Titan", fills: 23, usd: null },
    { router: "Direct", fills: 3, usd: null },
    { router: "Other RFQ", fills: 1, usd: null },
  ];
  // Ranked by dollars when the live tags carry them (many tiny fills would otherwise dominate); the sample has fill counts only
  const rSrc = rfqRouters.length ? rfqRouters.map((r) => ({ router: r.router ?? "?", fills: num(r.fills) ?? 0, usd: num(r.usd) })) : sample;
  const byUsd = rSrc.some((r) => (r.usd ?? 0) > 0);
  const rVal = (r: { fills: number; usd: number | null }) => (byUsd ? r.usd ?? 0 : r.fills);
  const rTot = rSrc.reduce((a, r) => a + rVal(r), 0);
  const routerRows = rSrc
    .map((r) => ({ ...r, share: rTot ? rVal(r) / rTot : null, avg: r.usd !== null && r.fills ? r.usd / r.fills : null, color: ROUTER_COLORS[r.router] ?? "#8A8F98" }))
    .sort((a, b) => rVal(b) - rVal(a));
  const topPoolChart = tp.slice(0, 12).map((p) => ({ label: `${p.name ?? "?"} · ${dexName(p.dex).split(" ")[0]}`, volume_h24: num(p.volume_h24), color: venueColor(p.dex) }));
  const quoteByStock = Object.values(
    qp.reduce<Record<string, { quote: string; volume_h24: number; pools: number }>>((acc, p) => {
      const q = p.quote ?? "?";
      acc[q] = acc[q] ?? { quote: q, volume_h24: 0, pools: 0 };
      acc[q].volume_h24 += num(p.volume_h24) ?? 0;
      acc[q].pools += 1;
      return acc;
    }, {}),
  )
    .sort((a, b) => b.volume_h24 - a.volume_h24)
    .slice(0, 10);
  const costChart = [...costIssuers]
    .filter((r) => num(r.holder_median_1000) !== null)
    .sort((a, b) => (num(a.holder_median_1000) ?? 0) - (num(b.holder_median_1000) ?? 0)) as Row[];

  return (
    <div>
      <PageHeader
        kicker="04 · Trading on Solana"
        title="Where and when tokenized stocks trade on Solana"
        lead={`Pools, aggregator routes and request-for-quote fills for ${fmtInt(S.n_mints)} Solana stock tokens.`}
      />

      <HeroBlock cols={4} lead={<LeadFigure
            value={fmtUsd(combined)}
            label="traded in Solana stock tokens over 24 hours: pools, aggregator routes and RFQ fills together"
          />}>
          <Stat label="In CoinGecko-indexed pools" value={fmtUsd(k.dex_volume_24h)} sub={`DEX liquidity ${fmtUsd(k.dex_liquidity)}`} />
          <Stat label="Pools trading a stock token" value={fmtInt(S.n_stock_pair_pools)} sub={`${fmtInt(S.n_pools_10k)} with $10k or more`} />
          <Stat label="Tokens with a $10k pool" value={fmtInt(S.n_mints_10k)} sub={`of ${fmtInt(S.n_mints)}`} solana />
          <Stat label="Volume while the NYSE is closed" value={fmtPct(off.closed_share)} sub={`closed for ${fmtPct(off.closed_hours_share)} of hours`} />
      </HeroBlock>

      <Section
        id="overview"
        toc="Overview"
        title="All Solana trading, one view"
        lead={
          <>
            CoinGecko&apos;s pools show {fmtUsd(cgVol)} over 24 hours; Jupiter&apos;s own count of the same tokens, which adds prop AMMs and order books such as Archer, is{" "}
            {fmtUsd(jupVol)}. Ondo&apos;s RFQ fills add {fmtUsd(rfq24)} today, about {fmtUsd(rfqDay)} on a weekday.
          </>
        }
      >
        <div className="grid gap-12 lg:grid-cols-[1fr_1.25fr]">
          <Figure title="24 h volume by issuer and source" sub="Jupiter's count includes the pools; only what it adds is stacked." source="CoinGecko onchain tokens/multi per Solana mint; Jupiter Tokens API v2 (stats24h); Solana RPC (Ondo mint program)" asOf={js.as_of ? String(js.as_of).slice(0, 10) : as}>
            {overviewStack.length ? (
              <StackedShare rows={overviewStack} groupKey="issuer" stackKey="source" valueKey="usd" normalize={false} fmtValue="usd" palette={SOURCE_COLORS} />
            ) : (
              <Pending>No issuer volumes yet.</Pending>
            )}
          </Figure>
          <Figure source="CoinGecko onchain; Jupiter Tokens API v2; Solana RPC (Ondo mint program, Archer markets)" asOf={as} csv={J?.csv_issuers}>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Issuer</th>
                    <th className="num">Tokens</th>
                    <th className="num">Pools</th>
                    <th className="num">Jupiter</th>
                    <th className="num">RFQ</th>
                    <th className="num">Total</th>
                    <th className="num">Trades</th>
                    <th className="num">Archer mkts</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.map((r) => (
                    <tr key={r.issuer}>
                      <td className="whitespace-nowrap">
                        <span className="mr-2 inline-block h-2.5 w-2.5 align-[1px]" style={{ background: issuerColor(r.issuer) }} />
                        {r.issuer.replace(" Tokenized Pre-IPO Assets", "")}
                      </td>
                      <td className="num">{fmtInt(r.tokens)}</td>
                      <td className="num">{fmtUsd(r.cg)}</td>
                      <td className="num">{r.jup ? fmtUsd(r.jup) : <span className="text-ink-3">–</span>}</td>
                      <td className="num">{r.rfq ? fmtUsd(r.rfq) : <span className="text-ink-3">–</span>}</td>
                      <td className="num font-medium text-solana">{fmtUsd(r.total)}</td>
                      <td className="num text-ink-2">{fmtInt(r.trades)}</td>
                      <td className="num text-ink-2">{r.archer ? fmtInt(r.archer) : <span className="text-ink-3">–</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
            <p className="caption mt-3">Total: the larger of pools and Jupiter, plus RFQ fills. Trades: Jupiter&apos;s 24 h buy and sell count.</p>
          </Figure>
        </div>
      </Section>

      {O && (
        <Section
          id="rfq"
          toc="RFQ"
          title="Request for quote: Jupiter Z and Titan"
          lead={
            <>
              An RFQ trade is priced by a market maker on request and settled straight to the wallet; no pool is touched, so pool data never sees it. Ondo&apos;s Solana tokens trade
              almost only this way: {fmtInt(os.fills_7d)} fills worth {fmtUsd(os.usd_7d)} in 7 days, a median fill of {fmtUsd(os.median_fill_7d)}.
            </>
          }
        >
          <StatRow className="mb-10">
            <Stat label="RFQ fills, last 24 h" value={fmtUsd(os.usd_24h)} sub={`${fmtInt(os.fills_24h)} fills`} solana />
            <Stat label="Average weekday" value={num(os.usd_weekday_avg) !== null ? fmtUsd(os.usd_weekday_avg) : "n/a"} sub={num(os.weekdays) ? `over ${fmtInt(os.weekdays)} weekdays` : undefined} solana />
            <Stat label="Ondo's pool volume, 24 h" value={fmtUsd(overview.find((r) => r.issuer.startsWith("Ondo"))?.cg)} sub="the same tokens, in pools" />
            <Stat label="Tokens filled, 7 days" value={fmtInt(os.tokens_7d)} sub={`of ${fmtInt(overview.find((r) => r.issuer.startsWith("Ondo"))?.tokens)} Ondo tokens`} />
          </StatRow>
          <div className="grid gap-12 lg:grid-cols-[1.3fr_1fr]">
            <Figure
              title="Ondo's Solana RFQ fills by day"
              sub="Bought (minted) and sold (redeemed), UTC days."
              source="Solana RPC: every transaction of Ondo's mint program (XzTT4XB8…ondogm)"
              coingecko={false}
              asOf={os.as_of ? String(os.as_of).slice(0, 10) : as}
              csv={O.csv ?? undefined}
            >
              {oDaily.length > 1 ? (
                <TimeSeries data={oDaily} series={[{ key: "buy", name: "Bought (minted)" }, { key: "sell", name: "Sold (redeemed)" }]} stacked />
              ) : (
                <Pending>The daily series fills in over the coming days.</Pending>
              )}
            </Figure>
            <Figure title="Most-filled tokens, 7 days" source="Solana RPC: Ondo mint program" coingecko={false} asOf={os.as_of ? String(os.as_of).slice(0, 10) : as} csv={O.csv_tokens ?? undefined}>
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Token</th>
                      <th className="num">Fills</th>
                      <th className="num">USD</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(O.tokens ?? []).slice(0, 10).map((r) => (
                      <tr key={r.mint ?? ""}>
                        <td>{r.rwa_id ? <Link className="hover:text-solana hover:underline" href={`/stocks/${r.rwa_id}`} prefetch={false}>{r.symbol ?? r.rwa_id}</Link> : (r.symbol ?? r.mint)}</td>
                        <td className="num">{fmtInt(r.fills)}</td>
                        <td className="num">{fmtUsd(r.usd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Figure>
          </div>
          <Figure
            className="mt-12"
            title="Who routed the fills: Jupiter Z or Titan"
            sub={
              rfqRouters.length && os.routers_from
                ? `Dollars filled since ${String(os.routers_from).slice(0, 16).replace("T", " ")} UTC (${fmtInt(os.routers_hours)} hours), ranked by value; fill counts alongside.`
                : "A sample of 67 fills on 14 Dec 2026, 02:26 to 09:12 UTC, by number of fills; the live split by dollars starts with the next collection run."
            }
            source="Solana RPC: Ondo mint program transactions; router from the Jupiter Z order engine (61DF…) or Titan's co-signing key and fee wallet"
            coingecko={false}
            asOf={as}
            csv={O.csv_routers ?? undefined}
          >
            <div className="grid gap-10 lg:grid-cols-[1fr_1fr]">
              <HBarChart data={routerRows as Row[]} x="router" y={byUsd ? "usd" : "fills"} fmt={byUsd ? "usd" : "int"} colorKey="color" maxLabel={14} />
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Router</th>
                      {byUsd ? (
                        <>
                          <th className="num">USD</th>
                          <th className="num">Share of USD</th>
                          <th className="num">Fills</th>
                          <th className="num">Avg fill</th>
                        </>
                      ) : (
                        <>
                          <th className="num">Fills</th>
                          <th className="num">Share</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {routerRows.map((r) => (
                      <tr key={r.router}>
                        <td className="whitespace-nowrap">
                          <span className="mr-2 inline-block h-2.5 w-2.5 align-[1px]" style={{ background: r.color }} />
                          {r.router}
                        </td>
                        {byUsd ? (
                          <>
                            <td className="num">{fmtUsd(r.usd)}</td>
                            <td className="num">{fmtPct(r.share)}</td>
                            <td className="num">{fmtInt(r.fills)}</td>
                            <td className="num">{fmtUsd(r.avg)}</td>
                          </>
                        ) : (
                          <>
                            <td className="num">{fmtInt(r.fills)}</td>
                            <td className="num">{fmtPct(r.share)}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </div>
            <p className="caption mt-3 max-w-[72ch]">
              Jupiter Z fills settle through Jupiter&apos;s order engine. Titan runs no settlement program of its own: its fills are identified by the key that co-signs them
              and the wallet that takes its fee, inferred from the chain and Titan&apos;s RFQ docs, not confirmed by Titan. Jupiter Z also fills xStocks and Backpack tokens; in a
              sample of 150 order-engine fills on 14 Dec, 7% were stock tokens (8 xStocks, 2 Ondo, 1 Backpack), roughly 900 stock fills a day.
            </p>
          </Figure>
        </Section>
      )}

      <Section
        id="venues"
        toc="Venues"
        title="By venue"
        lead={
          <>
            {fmtInt(pairs.pools)} pools trading a stock token, with {fmtUsd(pairs.liquidity)} of liquidity and {fmtUsd(pairs.volume_h24)} of 24 h volume.
            Concentrated-liquidity venues dominate.
          </>
        }
      >
        <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr]">
          <Figure
            title="Share of volume and of liquidity"
            sub="Volume over the period you pick; liquidity is reserves now."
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
        id="depth"
        toc="Depth"
        title="Most tokens have no usable pool"
        lead={`${fmtPct(noPool != null ? noPool / (num(S.n_mints) || 1) : null)} of Solana stock tokens have no pool at all; ${fmtInt(S.n_mints_10k)} of ${fmtInt(S.n_mints)} have one with $10k or more.`}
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

      <Section id="coverage" toc="Coverage" title="Listed, but where is the liquidity?" lead={gapCard?.sentence ?? undefined}>
        <Figure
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
        <Section id="cost" toc="Cost" title="What a trade costs" lead={costCard?.sentence ?? undefined}>
          <StatRow className="mb-10">
            {[100, 1000, 10000].map((usd) => (
              <Stat
                key={usd}
                solana={usd === 1000}
                label={`$${usd.toLocaleString("en-US")} round trip, typical holder's token`}
                value={fmtPct(tsz(usd).holder_median, 2)}
                sub={`median token ${num(tsz(usd).median) !== null ? fmtPct(tsz(usd).median, 2) : "no route"}`}
              />
            ))}
            <Stat label="No route at $10,000" value={fmtPct(num(tsz(10000).routed) !== null ? 1 - (num(tsz(10000).routed) as number) : null)} sub={`of ${fmtInt(ts.mints)} tokens quoted`} />
          </StatRow>
          <div className="grid gap-12 lg:grid-cols-[1fr_1.6fr]">
            <Figure
              title="$1,000 round-trip cost of the typical holder's token, by issuer"
              sub="Buy with USDC and sell straight back: the share lost. Ondo fills by request for quote, so routers find no route."
              source="Jupiter swap quotes, USDC to token and back"
              asOf={as}
              csv={T.csv_issuers}
            >
              <HBarChart data={costChart} x="issuer" y="holder_median_1000" fmt="pct2" maxLabel={18} />
            </Figure>
            <Figure
              title="By issuer and size"
              sub="Round-trip cost of each issuer's typical holder's token."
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
              sub="Quoted tokens whose route touches each venue."
              source="Jupiter swap quotes (route plan labels)"
              asOf={as}
              csv={T.csv_venues}
            >
              <HBarChart data={(T.venues ?? []) as Row[]} x="venue" y="mints" fmt="int" maxLabel={16} />
            </Figure>
          </div>
        </Section>
      )}

      <Section
        id="when"
        toc="Hours"
        title="When they trade"
        lead="Most dollars trade while the NYSE is closed, though less than the share of hours it is closed."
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
        <Section id="premium" toc="Off-hours price" title="Off-hours, the token sets the price" lead={premCard?.sentence ?? undefined}>
          <StatRow className="mb-10">
            <Stat label="Distance from the stock, regular hours" value={fmtPct(pss.regular_abs, 2)} />
            <Stat solana label="Distance from the stock, weekends" value={fmtPct(pss.weekend_abs, 2)} sub={num(pss.weekend_x_regular) !== null ? `${fmtX(pss.weekend_x_regular)} regular hours` : undefined} />
            <Stat label="Right now" value={fmtSigned(pss.latest_median)} sub={pss.latest_session ?? undefined} />
            <Stat label="Token-hours measured" value={fmtInt(pss.obs)} sub={`${fmtInt(pss.tokens)} tokens`} />
          </StatRow>
          <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
            <Figure
              title="Median distance from the stock price, by NYSE session"
              source="Jupiter Price API v3, hourly"
              asOf={as}
              csv={PS.csv}
            >
              <HBarChart data={sesRows} x="session" y="abs_median" fmt="pct2" maxLabel={12} />
            </Figure>
            <Figure
              title="By issuer and session"
              sub="Median distance; signed median underneath."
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
        </Section>
      )}

      <Section toc="Daily volume" title="Daily volume by venue" lead="The 150 busiest Solana stock-token pools today, by venue.">
        <Figure
          source="CoinGecko onchain pool OHLCV (daily)"
          asOf={as}
          csv={L.csv_venue_daily}
          extra={
            outl?.n ? (
              <span>
                {fmtInt(outl.n)} outlier pool-days excluded ({fmtUsd(outl.excluded_volume)})
              </span>
            ) : undefined
          }
        >
          {venue.length > 1 ? <TimeSeries data={venue} series={seriesKeys(venue, "d")} stacked months /> : <Pending>Needs daily pool OHLCV history.</Pending>}
        </Figure>
      </Section>

      <Section toc="Liquidity" title="Liquidity over time" lead="Total pool liquidity by venue, from our own snapshots.">
        <Figure source="Our snapshots of CoinGecko onchain pool reserve_in_usd" asOf={as} csv={L.csv_liquidity_history}>
          {lh.length > 1 ? <TimeSeries data={lh} xKey="t" series={seriesKeys(lh, "t")} stacked /> : <Pending>{lh.length === 1 ? "One snapshot so far; the chart fills in as the collector runs." : "No snapshots yet."}</Pending>}
        </Figure>
      </Section>

      <Section id="pools" toc="Largest pools" title="The largest Solana stock-token pools" lead="By 24 h volume.">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
        <Figure title="Top twelve by volume" source="CoinGecko onchain pools per Solana mint" asOf={as}>
          <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
            {[...new Map(tp.slice(0, 12).map((p) => [venueColor(p.dex), dexName(p.dex).split(" ")[0]])).entries()].map(([c, n]) => (
              <span key={c} className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-3" style={{ background: c }} />
                {n}
              </span>
            ))}
          </div>
          <HBarChart data={topPoolChart as Row[]} x="label" y="volume_h24" fmt="usd" colorKey="color" maxLabel={22} />
        </Figure>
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
        </div>
      </Section>

      <Section
        id="quote"
        kicker="Solana-native"
        toc="Quote pools"
        title="Stocks as quote currency"
        lead={
          <>
            {quoteCard?.sentence} <Link className="link" href="/card/stocks-as-quote" prefetch={false}>The story card</Link>.
          </>
        }
      >
        <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
        <Figure title="Quote stocks by 24 h volume" sub="Summed over the largest stock-quoted pools." source="CoinGecko onchain pools per Solana mint" asOf={as} csv={quoteCard?.csv}>
          <HBarChart data={quoteByStock as unknown as Row[]} x="quote" y="volume_h24" fmt="usd" maxLabel={10} />
        </Figure>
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
        </div>
      </Section>

    </div>
  );
}
