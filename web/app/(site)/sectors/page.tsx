import type { Metadata } from "next";
import Link from "next/link";
import { HBarPair } from "@/components/charts";
import { Figure, LeadFigure, PageHeader, Pending, Section, HeroBlock, Stat, StatRow, TableWrap } from "@/components/ui";
import { asOf, getCards, getSectors, type Row, type SectorGroup } from "@/lib/data";
import { fmtInt, fmtShare as fmtPct, fmtUsd, fmtX, num } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Sectors: what holders hold",
  description:
    "Tokenized stocks and ETFs by sector, fund type and listing: holder positions on Solana and all chains against market cap and volume, ETFs against single stocks, fixed income, and US against foreign listings.",
};

const SRC = "CoinGecko /rwas/markets and onchain token info per deployment; sectors from Nasdaq.com listings + hand-checked labels";

type Top = Record<string, { symbol: string; name: string; holders: unknown }[]> | undefined;

function names(top: Top, group: string, k = 3): string {
  return (top?.[group] ?? [])
    .slice(0, k)
    .map((t) => t.symbol)
    .join(", ");
}

function find(rows: SectorGroup[] | undefined, group: string): SectorGroup | undefined {
  return (rows ?? []).find((r) => r.group === group);
}

/** Held relative to value: 1.6x = 1.6 times the holder share its market-cap share would suggest. */
function Ratio({ v }: { v: unknown }) {
  const n = num(v);
  if (n === null) return <span className="text-ink-3">n/a</span>;
  return <span className={n >= 1.15 ? "text-solana" : n <= 0.85 ? "text-ink-3" : "text-ink"}>{fmtX(n)}</span>;
}

function GroupTable({ rows, top, first, solana = true }: { rows: SectorGroup[]; top: Top; first: string; solana?: boolean }) {
  return (
    <TableWrap>
      <table className="data-table">
        <thead>
          <tr>
            <th>{first}</th>
            <th className="num">Underlyings</th>
            <th className="num">Tokens</th>
            <th className="num">Market cap</th>
            <th className="num">Share</th>
            <th className="num">Volume 24 h</th>
            <th className="num">Share</th>
            <th className="num">Holder positions</th>
            <th className="num">Share</th>
            <th className="num">Held vs value</th>
            {solana && (
              <>
                <th className="num">Solana positions</th>
                <th className="num">Share</th>
                <th className="num">Solana DEX vol.</th>
                <th className="num">Solana liquidity</th>
              </>
            )}
            <th>Most held</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.group}>
              <td className="whitespace-nowrap">{r.group}</td>
              <td className="num">{fmtInt(r.underlyings)}</td>
              <td className="num">{fmtInt(r.tokens)}</td>
              <td className="num">{fmtUsd(r.market_cap)}</td>
              <td className="num text-ink-2">{fmtPct(r.market_cap_share)}</td>
              <td className="num">{fmtUsd(r.volume)}</td>
              <td className="num text-ink-2">{fmtPct(r.volume_share)}</td>
              <td className="num">{fmtInt(r.holders_all)}</td>
              <td className="num text-ink-2">{fmtPct(r.holders_all_share)}</td>
              <td className="num">
                <Ratio v={r.held_vs_mcap} />
              </td>
              {solana && (
                <>
                  <td className="num text-solana">{fmtInt(r.holders_solana)}</td>
                  <td className="num text-ink-2">{fmtPct(r.holders_solana_share)}</td>
                  <td className="num">{fmtUsd(r.dex_volume_solana)}</td>
                  <td className="num">{fmtUsd(r.dex_liquidity_solana)}</td>
                </>
              )}
              <td className="whitespace-nowrap text-ink-2">{names(top, r.group) || "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableWrap>
  );
}

export default function SectorsPage() {
  const S = getSectors();
  const as = asOf();
  const cards = getCards();
  const secCard = cards.find((c) => c.id === "sector-mix");
  const etfCard = cards.find((c) => c.id === "etfs-vs-stocks");
  const sec = (S.sectors ?? []).filter((r) => (num(r.underlyings) ?? 0) > 0);
  const t = S.tech ?? {};
  if (!sec.length) {
    return (
      <div>
        <PageHeader kicker="02 · Sectors" title="What holders hold" />
        <Pending>No sector data in this snapshot yet.</Pending>
      </div>
    );
  }
  const chartSec = sec.filter((r) => (num(r.holders_all_share) ?? 0) > 0.003 || (num(r.holders_solana_share) ?? 0) > 0.003 || (num(r.market_cap_share) ?? 0) > 0.01);
  const pre = find(sec, "Pre-IPO / private");
  const overHeld = [...sec]
    .filter((r) => (num(r.holders_all_share) ?? 0) > 0.02)
    .sort((a, b) => (num(b.held_vs_mcap) ?? 0) - (num(a.held_vs_mcap) ?? 0))[0];

  const kinds = S.kinds ?? [];
  const etf = find(kinds, "ETFs");
  const single = find(kinds, "Single stocks");
  const ft = (S.fund_types ?? []).filter((r) => (num(r.underlyings) ?? 0) > 0);
  const etfTypes = (S.etf_types ?? []).filter((r) => (num(r.underlyings) ?? 0) > 0);
  const bi = find(etfTypes, "Broad index");
  const st = find(etfTypes, "Sector / thematic");
  const fi = find(etfTypes, "Fixed income");
  const cri = find(etfTypes, "Country / region index");
  const etfHolders = num(etf?.holders_all) ?? 0;
  const share = (r?: SectorGroup) => (etfHolders && r ? (num(r.holders_all) ?? 0) / etfHolders : null);

  const listing = (S.stock_listing ?? []).filter((r) => (num(r.underlyings) ?? 0) > 0);
  const usCo = find(listing, "US-listed, US company");
  const frCo = find(listing, "US-listed, foreign company");
  const countries = (S.countries ?? []).filter((r) => r.group !== "United States").slice(0, 10);

  const W = S.wallets;
  const G = W?.groups ?? {};
  const wN = num(W?.wallets);
  const wpct = (k: string, f: "any" | "only" = "any") => (wN ? (num(G[k]?.[f]) ?? 0) / wN : null);
  const secDim = W?.per_dimension?.sector ?? {};
  const withStock = wN !== null ? wN - (num(secDim["0"]) ?? 0) : null;
  const oneSector = withStock ? (num(secDim["1"]) ?? 0) / withStock : null;
  const big = num(W?.wallets_1k);
  const broad = num(t.broad_holders) ?? 0;
  const verdict = broad >= 0.6 ? "Mostly, yes." : broad >= 0.4 ? "About half." : "No: most hold other sectors.";

  return (
    <div>
      <PageHeader
        kicker="02 · Sectors"
        title="Do holders mostly hold tech?"
        lead={`${verdict} Tech broadly (IT plus Communication Services) has ${fmtPct(t.broad_holders)} of single-stock holder positions across chains and ${fmtPct(
          t.broad_solana,
        )} on Solana.`}
      />

      <HeroBlock cols={4} lead={<LeadFigure value={fmtPct(t.broad_solana)} label="of Solana single-stock holder positions are in tech (IT + Communication Services)" />}>
          <Stat label="Information Technology, Solana" value={fmtPct(t.it_solana)} sub={`${fmtPct(t.it_holders)} on all chains · ${fmtPct(t.it_mcap)} of market cap`} solana />
          <Stat label="Pre-IPO, Solana" value={fmtPct(pre?.holders_solana_share)} sub={`${fmtPct(pre?.holders_all_share)} on all chains · ${fmtPct(pre?.market_cap_share)} of market cap`} solana />
          <Stat label="ETFs' share of holder positions" value={fmtPct(etf?.holders_all_share)} sub={`${fmtPct(etf?.holders_solana_share)} on Solana · ${fmtPct(etf?.market_cap_share)} of market cap`} />
          <Stat label="US companies, US-listed" value={fmtPct(usCo?.holders_all_share)} sub="of single-stock positions" />
      </HeroBlock>

      <Section
        title={secCard?.title ?? "Sectors: held against valued"}
        lead={
          <>
            {secCard?.sentence}{" "}
            {overHeld && overHeld.group !== "Pre-IPO / private" && (
              <>
                Among sectors with 2% or more of holders, {overHeld.group} is the most over-held: {fmtPct(overHeld.holders_all_share)} of positions for{" "}
                {fmtPct(overHeld.market_cap_share)} of market cap.{" "}
              </>
            )}
          </>
        }
      >
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure title="Solana: share of holder positions and of DEX volume" source={SRC} asOf={as} csv={S.csv_sectors}>
            <HBarPair
              fmt="share"
              data={chartSec as unknown as Row[]}
              x="label"
              series={[
                ["holders_solana_share", "Share of Solana holder positions"],
                ["dex_volume_solana_share", "Share of Solana DEX volume (24 h)"],
              ]}
            />
          </Figure>
          <Figure title="All chains: share of holder positions and of market cap" source={SRC} asOf={as} csv={S.csv_sectors}>
            <HBarPair
              fmt="share"
              data={chartSec as unknown as Row[]}
              x="label"
              series={[
                ["holders_all_share", "Share of holder positions"],
                ["market_cap_share", "Share of tokenized market cap"],
              ]}
              tone="context"
            />
          </Figure>
        </div>
        <div className="mt-10">
          <Figure
            title="Every sector"
            sub="Held vs value: share of positions ÷ share of market cap."
            source={SRC}
            asOf={as}
            csv={S.csv_sectors}
          >
            <GroupTable rows={sec} top={S.top_by_sector} first="Sector" />
          </Figure>
        </div>
      </Section>

      <Section title={etfCard?.title ?? "ETFs against single stocks"} lead={etfCard?.sentence ?? undefined}>
        <StatRow className="mb-10">
          <Stat label="Single stocks" value={fmtPct(single?.holders_all_share)} sub={`of holder positions · ${fmtInt(single?.underlyings)} companies`} />
          <Stat label="Broad index ETFs" value={fmtPct(share(bi))} sub={`of ETF positions · ${names(S.top_by_fund_type, "Broad index", 2)}`} />
          <Stat label="Country / region index" value={fmtPct(share(cri))} sub={`of ETF positions · ${names(S.top_by_fund_type, "Country / region index", 2)}`} />
          <Stat label="Sector / thematic ETFs" value={fmtPct(share(st))} sub={`of ETF positions · ${fmtInt(st?.underlyings)} funds`} />
          <Stat label="Fixed income" value={fmtUsd(fi?.market_cap)} sub={`market cap · ${fmtInt(fi?.holders_all)} positions in ${fmtInt(fi?.underlyings)} funds`} />
        </StatRow>
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure title="By fund type: holder positions against market cap" sub="All chains." source="CoinGecko /rwas/markets and onchain token info; fund types hand-checked" asOf={as} csv={S.csv_fund_types}>
            <HBarPair
              fmt="share"
              data={ft as unknown as Row[]}
              x="label"
              series={[
                ["holders_all_share", "Share of holder positions"],
                ["market_cap_share", "Share of tokenized market cap"],
              ]}
              tone="context"
            />
          </Figure>
          <Figure title="ETFs only: holder positions against 24 h volume" source="CoinGecko /rwas/markets and onchain token info; fund types hand-checked" asOf={as} csv={S.csv_etf_types}>
            <HBarPair
              fmt="share"
              data={etfTypes as unknown as Row[]}
              x="label"
              series={[
                ["holders_all_share", "Share of ETF holder positions"],
                ["volume_share", "Share of ETF volume (24 h)"],
              ]}
              tone="context"
            />
          </Figure>
        </div>
        <div className="mt-10">
          <Figure title="Every fund type" source="CoinGecko /rwas/markets and onchain token info; fund types hand-checked" asOf={as} csv={S.csv_fund_types}>
            <GroupTable rows={ft} top={S.top_by_fund_type} first="Fund type" />
          </Figure>
        </div>
      </Section>

      <Section
        title="US-listed or foreign"
        lead={`${fmtPct(usCo?.holders_all_share)} of single-stock holder positions are in US companies listed in the US; foreign companies listed in the US (ADRs) have ${fmtPct(
          frCo?.holders_all_share,
        )}.`}
      >
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure title="Single stocks by listing: holder positions on Solana and all chains" source={SRC} asOf={as} csv={S.csv_stock_listing}>
            <HBarPair
              fmt="share"
              data={listing as unknown as Row[]}
              x="label"
              series={[
                ["holders_solana_share", "Share of Solana holder positions"],
                ["holders_all_share", "Share of all holder positions"],
              ]}
            />
          </Figure>
          <Figure title="Foreign companies by country" source={SRC} asOf={as} csv={S.csv_countries}>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Country</th>
                    <th className="num">Companies</th>
                    <th className="num">Positions</th>
                    <th className="num">Solana</th>
                    <th className="num">Market cap</th>
                    <th>Most held</th>
                  </tr>
                </thead>
                <tbody>
                  {countries.map((r) => (
                    <tr key={r.group}>
                      <td className="whitespace-nowrap">{r.group}</td>
                      <td className="num">{fmtInt(r.underlyings)}</td>
                      <td className="num">{fmtInt(r.holders_all)}</td>
                      <td className="num text-solana">{fmtInt(r.holders_solana)}</td>
                      <td className="num">{fmtUsd(r.market_cap)}</td>
                      <td className="whitespace-nowrap text-ink-2">{names(S.top_by_country, r.group) || "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          </Figure>
        </div>
        <div className="mt-10">
          <Figure title="Every listing group" source={SRC} asOf={as} csv={S.csv_listing}>
            <GroupTable rows={(S.listing ?? []).filter((r) => (num(r.underlyings) ?? 0) > 0)} top={S.top_by_listing} first="Listing" />
          </Figure>
        </div>
      </Section>

      <Section
        title="Wallets on Solana, by what they hold"
      >
        {W && wN ? (
          <>
            <StatRow className="mb-6">
              <Stat label="Hold any tech stock (IT + Comm.)" value={fmtPct(wpct("exposure:Tech (IT + Communication)"))} sub={`${fmtInt(G["exposure:Tech (IT + Communication)"]?.any)} wallets`} solana />
              <Stat label="Hold any ETF" value={fmtPct(wpct("kind:ETF"))} sub={`${fmtInt(G["kind:ETF"]?.any)} wallets`} solana />
              <Stat label="Hold any fixed-income fund" value={fmtPct(wpct("type:Fixed income"), 2)} sub={`${fmtInt(G["type:Fixed income"]?.any)} wallets`} solana />
              <Stat label="Hold stocks from one sector only" value={fmtPct(oneSector)} sub="of wallets holding any single stock" solana />
              <Stat label="Hold pre-IPO tokens" value={fmtPct(wpct("sector:Pre-IPO / private"))} sub={`${fmtInt(G["sector:Pre-IPO / private"]?.any)} wallets`} solana />
            </StatRow>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Sector (single stocks)</th>
                    <th className="num">Wallets holding any</th>
                    <th className="num">Share of wallets</th>
                    <th className="num">Hold only this sector</th>
                    <th className="num">Share of $1k+ wallets</th>
                  </tr>
                </thead>
                <tbody>
                  {sec.map((r) => {
                    const g = G[`sector:${r.group}`];
                    if (!g) return null;
                    return (
                      <tr key={r.group}>
                        <td className="whitespace-nowrap">{r.group}</td>
                        <td className="num">{fmtInt(g.any)}</td>
                        <td className="num text-solana">{fmtPct((num(g.any) ?? 0) / wN)}</td>
                        <td className="num">{fmtInt(g.only)}</td>
                        <td className="num text-ink-2">{fmtPct(big ? (num(g.any_1k) ?? 0) / big : null)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableWrap>
            <p className="caption mt-3">A wallet can hold several sectors, so shares add up to more than 100%.</p>
          </>
        ) : (
          <Pending title="Next scan">Added by the next daily wallet scan.</Pending>
        )}
      </Section>

      <Section title="The most-held underlyings and their labels">
        <p className="-mt-2 mb-6 text-[0.95rem]">
          <Link className="link" href="/method#sectors-fund-types-and-listings" prefetch={false}>
            How they are classified →
          </Link>
        </p>
        <Figure source={SRC} asOf={as} csv={S.csv_classification}>
          <TableWrap maxHeight={560}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Symbol</th>
                  <th>Name</th>
                  <th>Sector / holds</th>
                  <th>Type</th>
                  <th>Listing</th>
                  <th className="num">Positions</th>
                  <th className="num">Solana</th>
                  <th className="num">Market cap</th>
                </tr>
              </thead>
              <tbody>
                {(S.most_held ?? []).map((r) => (
                  <tr key={String(r.rwa_id)}>
                    <td className="whitespace-nowrap font-medium">{String(r.symbol ?? "")}</td>
                    <td className="max-w-[14rem] truncate" title={String(r.name ?? "")}>
                      {String(r.name ?? "")}
                    </td>
                    <td className="whitespace-nowrap">{String(r.sector ?? "")}</td>
                    <td className="whitespace-nowrap text-ink-2">{String(r.fund_type ?? "")}</td>
                    <td className="whitespace-nowrap text-ink-2">{String(r.listing_group ?? "")}</td>
                    <td className="num">{fmtInt(r.holders_all)}</td>
                    <td className="num text-solana">{fmtInt(r.holders_solana)}</td>
                    <td className="num">{fmtUsd(r.market_cap)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Figure>
      </Section>
    </div>
  );
}
