import type { Metadata } from "next";
import Link from "next/link";
import CardView from "@/components/CardView";
import { HBarChart, HBarPair, TimeSeries } from "@/components/charts";
import { Figure, HeroBlock, LeadFigure, PageHeader, Pending, Section, Stat, StatRow, TableWrap } from "@/components/ui";
import { asOf, getCards, getPerpFunding, getPerps, getSolana, type Row } from "@/lib/data";
import { SOLANA, venueColor } from "@/lib/colors";
import { fmtInt, fmtPct, fmtUsd, fmtX, num } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Perps on tokenized stocks",
  description:
    "Perpetual futures on the same stocks: far more trading than tokenized spot, most of it on centralised exchanges and Hyperliquid, with Solana's perp venues well behind.",
};

const SRC = "CoinGecko /derivatives/exchanges/{id} (tickers mapped to tokenized stocks)";

/** +0.12% / −0.04% */
function fmtSigned(v: unknown, digits = 2): string {
  const n = num(v);
  if (n === null) return "n/a";
  const p = n * 100;
  if (Math.abs(p) < 0.5 * 10 ** -digits) return `0.${"0".repeat(digits)}%`;
  return `${p > 0 ? "+" : "−"}${Math.abs(p).toFixed(digits)}%`;
}

const KEY = [
  { label: "Solana venues", color: SOLANA },
  { label: "Hyperliquid", color: "#3FA34D" },
  { label: "Other onchain venues", color: "#2F6FDE" },
  { label: "Centralised exchanges", color: "#B8B4AC" },
];

function VenueKey() {
  return (
    <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-ink-2">
      {KEY.map((k) => (
        <span key={k.label} className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-3" style={{ background: k.color }} />
          {k.label}
        </span>
      ))}
    </div>
  );
}

export default function PerpsPage() {
  const P = getPerpFunding();
  const ps = P.summary;
  const PV = getPerps();
  const S = getSolana();
  const k = S.kpis ?? {};
  const as = asOf();
  const cards = getCards();
  const perpCard = cards.find((c) => c.id === "perp-basis");
  const eatCard = cards.find((c) => c.id === "perps-eat-spot" && c.sentence);

  if (!ps) {
    return (
      <div>
        <PageHeader kicker="06 · Perps" title="Perps on tokenized stocks" />
        <Pending>No perp data in this snapshot yet.</Pending>
      </div>
    );
  }

  const venues = (P.venues ?? []).map((v) => ({ ...v, label: v.venue ?? v.ex, color: venueColor(v) }));
  const onchain = venues.filter((v) => v.onchain).sort((a, b) => (num(b.oi) ?? 0) - (num(a.oi) ?? 0));
  const sol = venues.filter((v) => v.solana);
  const hl = venues.find((v) => /hyperliquid/i.test(v.ex));
  const solOi = num(ps.solana_oi) ?? sol.reduce((s, v) => s + (num(v.oi) ?? 0), 0);
  const solVol = sol.reduce((s, v) => s + (num(v.volume) ?? 0), 0);
  const onchainVol = onchain.reduce((s, v) => s + (num(v.volume) ?? 0), 0);
  const hlOi = num(hl?.oi);
  const hlVol = num(hl?.volume);
  const spotSol = num(k.jup_volume_24h) ?? num(k.dex_volume_24h);
  const perpVol = num(ps.volume);
  const hlOverSol = hlOi && solOi ? hlOi / solOi : null;

  const scale = [
    { label: "All stock perps", volume: perpVol, color: "#B8B4AC" },
    { label: "Onchain perps", volume: onchainVol, color: "#2F6FDE" },
    { label: "Hyperliquid perps", volume: hlVol, color: "#3FA34D" },
    { label: "Solana perp venues", volume: solVol, color: SOLANA },
    { label: "Solana spot tokens", volume: spotSol, color: "#0E9F6E" },
  ].filter((r) => num(r.volume) !== null);

  const onchainChart = onchain.slice(0, 12).map((v) => ({ label: v.label, oi: num(v.oi), volume: num(v.volume) }));

  return (
    <div>
      <PageHeader
        kicker="06 · Perps"
        title="Far more trading happens in perps, and Solana's perps are behind"
        lead={`Stock and ETF perps traded ${fmtUsd(perpVol)} in 24 hours across ${fmtInt(ps.venues)} venues, about ${fmtX(perpVol && spotSol ? perpVol / spotSol : null)} Solana's stock-token spot trading. Hyperliquid holds ${fmtX(hlOverSol)} the open interest of Solana's perp venues combined.`}
      />

      <HeroBlock cols={4} lead={<LeadFigure value={fmtUsd(perpVol)} solana={false} label="traded in stock and ETF perps in 24 hours, every venue" />}>
        <Stat label="Perps against tokenized spot" value={fmtX(PV.ratio)} sub={`volume, ${fmtInt(PV.n)} stocks on every chain`} />
        <Stat label="Open interest" value={fmtUsd(ps.oi)} sub={`${fmtX(ps.oi_over_tokenized_mcap)} the tokenized market cap`} />
        <Stat label="Hyperliquid open interest" value={fmtUsd(hlOi)} sub={`${fmtInt(hl?.stocks)} stocks listed`} />
        <Stat solana label="Solana perp venues' open interest" value={fmtUsd(solOi)} sub={(ps.solana_venues ?? []).join(", ")} />
      </HeroBlock>

      <Section
        id="solana-vs-hl"
        toc="Solana vs HL"
        title="Onchain perps: Hyperliquid leads, Solana trails"
        lead={`${fmtPct(ps.onchain_oi_share)} of stock-perp open interest sits on ${fmtInt(ps.onchain_venues)} onchain venues. Solana's ${fmtInt(sol.length)} venues list ${fmtInt(ps.solana_tickers)} stock perps with ${fmtUsd(solOi)} of open interest; Hyperliquid alone has ${fmtUsd(hlOi)}.`}
      >
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure title="Onchain venues: open interest and 24 h volume" source={SRC} asOf={as} csv={P.csv_venues}>
            <HBarPair
              data={onchainChart as Row[]}
              x="label"
              series={[
                ["oi", "Open interest"],
                ["volume", "Volume, 24 h"],
              ]}
              fmt="usd"
              colors={["#2F6FDE", "#F2A541"]}
              maxLabel={18}
              log
            />
          </Figure>
          <Figure title="Every onchain venue" source={SRC} asOf={as} csv={P.csv_venues}>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Venue</th>
                    <th className="num">Stocks</th>
                    <th className="num">Open interest</th>
                    <th className="num">Volume 24 h</th>
                    <th className="num">Paying funding</th>
                  </tr>
                </thead>
                <tbody>
                  {onchain.map((v) => (
                    <tr key={v.ex} className={v.solana ? "solana-row" : ""}>
                      <td className="whitespace-nowrap">
                        <span className="mr-2 inline-block h-2.5 w-2.5 align-[1px]" style={{ background: v.color }} />
                        <span className={v.solana ? "font-medium text-solana" : ""}>{v.label}</span>
                      </td>
                      <td className="num">{fmtInt(v.stocks)}</td>
                      <td className="num">{fmtUsd(v.oi)}</td>
                      <td className="num">{fmtUsd(v.volume)}</td>
                      <td className="num text-ink-2">{fmtPct(v.funding_live)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          </Figure>
        </div>
      </Section>

      <Section id="scale" toc="Perps vs spot" title="Perps against spot, 24 hours" lead="The same stocks, by where they trade.">
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure title="24 h volume" sub="Solana spot: Jupiter's count of Solana stock-token trading." source={`${SRC}; Jupiter Tokens API v2`} asOf={as}>
            <HBarChart data={scale as Row[]} x="label" y="volume" fmt="usd" colorKey="color" maxLabel={18} log />
          </Figure>
          {eatCard && <CardView card={eatCard} asOf={as} />}
        </div>
      </Section>

      <Section id="venues" toc="All venues" title="Open interest by venue" lead="Centralised exchanges hold most of it.">
        <Figure source={SRC} asOf={as} csv={P.csv_venues}>
          <VenueKey />
          <HBarChart data={venues.slice(0, 16) as unknown as Row[]} x="label" y="oi" fmt="usd" colorKey="color" maxLabel={18} />
        </Figure>
      </Section>

      <Section id="stocks" toc="Stocks" title="The stocks with the most perp open interest" lead={perpCard?.sentence ?? undefined}>
        <StatRow className="mb-10">
          <Stat solana label="Solana spot vs perp, typical gap" value={fmtPct(ps.spot_vs_perp_abs_median, 2)} sub={`median over ${fmtInt(ps.spot_vs_perp_n)} stocks`} />
          <Stat label="Open interest paying funding now" value={fmtPct(ps.funding_live_share)} sub={ps.nyse_open ? "NYSE open at this snapshot" : "NYSE closed at this snapshot"} />
          <Stat label="Hyperliquid funding, a year" value={fmtSigned(ps.hl_funding_apr, 1)} sub={`OI-weighted, ${fmtInt(ps.hl_stocks)} stocks`} />
        </StatRow>
        <Figure sub="Hyperliquid funding is annualised from its hourly rate." source="CoinGecko /derivatives/exchanges/{id}; Solana prices from /coins/markets" asOf={as} csv={P.csv}>
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Stock</th>
                  <th className="num">Venues</th>
                  <th className="num">Solana venues</th>
                  <th className="num">Open interest</th>
                  <th className="num">Volume 24 h</th>
                  <th className="num">Onchain share</th>
                  <th className="num">Solana spot vs perp</th>
                  <th className="num">Hyperliquid funding</th>
                </tr>
              </thead>
              <tbody>
                {(P.stocks ?? []).slice(0, 20).map((r) => (
                  <tr key={r.rwa_id}>
                    <td className="max-w-[12rem] truncate font-medium" title={r.name ?? ""}>
                      <Link className="link" href={`/stocks/${r.rwa_id}`} prefetch={false}>
                        {r.symbol ?? r.rwa_id}
                      </Link>
                    </td>
                    <td className="num">{fmtInt(r.venues)}</td>
                    <td className={`num ${num(r.solana_venues) ? "text-solana" : "text-ink-3"}`}>{fmtInt(r.solana_venues)}</td>
                    <td className="num">{fmtUsd(r.oi)}</td>
                    <td className="num">{fmtUsd(r.volume)}</td>
                    <td className="num text-ink-2">{fmtPct(r.onchain_oi_share)}</td>
                    <td className={`num ${num(r.spot_vs_perp) === null ? "text-ink-3" : ""}`}>{num(r.spot_vs_perp) === null ? "no Solana price" : fmtSigned(r.spot_vs_perp)}</td>
                    <td className="num text-ink-2">{num(r.hl_funding_apr) === null ? "n/a" : fmtSigned(r.hl_funding_apr, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Figure>
      </Section>

      {(P.history ?? []).length >= 4 && (
        <Section id="funding" toc="Funding" title="Basis and funding over time">
          <Figure source={SRC} asOf={as} csv={P.csv_history}>
            <TimeSeries
              data={(P.history ?? []) as Row[]}
              xKey="t"
              fmt="pct2"
              series={[
                { key: "premium", name: "Perp premium over index" },
                { key: "funding_live_share", name: "Share of OI paying funding" },
              ]}
            />
          </Figure>
        </Section>
      )}
    </div>
  );
}
