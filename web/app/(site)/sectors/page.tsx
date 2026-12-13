import type { Metadata } from "next";
import Link from "next/link";
import { HBarPair } from "@/components/charts";
import { Figure, LeadFigure, PageHeader, Pending, Section, Stat, StatRow, TableWrap } from "@/components/ui";
import { asOf, getCards, getSectors, type Row, type SectorGroup } from "@/lib/data";
import { fmtInt, fmtPct as fmtPctRaw, fmtUsd, fmtX, num } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Sectors: what holders hold",
  description:
    "Tokenized stocks and ETFs by sector, fund type and listing: holder positions on Solana and all chains against market cap and volume, ETFs against single stocks, fixed income, and US against foreign listings.",
};

const SRC = "CoinGecko /rwas/markets and onchain token info per deployment; sectors from Nasdaq.com listings + hand-checked labels";

/** Like fmtPct, but a small positive share shows as "<0.1%" instead of rounding to "0%". */
function fmtPct(v: unknown, digits?: number): string {
  const n = num(v);
  const d = digits ?? 1;
  if (n !== null && n > 0 && n * 100 < 0.5 * 10 ** -d) return `<${(10 ** -d).toFixed(d)}%`;
  return fmtPctRaw(v, digits);
}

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
        <PageHeader kicker="Sectors" title="What holders hold" />
        <Pending>No sector data in this snapshot yet.</Pending>
      </div>
    );
  }
  const chartSec = sec.filter((r) => (num(r.holders_all_share) ?? 0) > 0.003 || (num(r.holders_solana_share) ?? 0) > 0.003 || (num(r.market_cap_share) ?? 0) > 0.01);
  const it = find(sec, "Information Technology");
  const pre = find(sec, "Pre-IPO / private");
  const crypto = find(sec, "Crypto-linked");
  const solTop = [...sec].sort((a, b) => (num(b.holders_solana) ?? 0) - (num(a.holders_solana) ?? 0));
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
  const fiAll = find(ft, "Fixed income");
  const levAll = find(ft, "Leveraged / inverse");
  const cri = find(etfTypes, "Country / region index");
  const etfHolders = num(etf?.holders_all) ?? 0;
  const share = (r?: SectorGroup) => (etfHolders && r ? (num(r.holders_all) ?? 0) / etfHolders : null);

  const listing = (S.stock_listing ?? []).filter((r) => (num(r.underlyings) ?? 0) > 0);
  const usCo = find(listing, "US-listed, US company");
  const frCo = find(listing, "US-listed, foreign company");
  const foreign = find(listing, "Foreign-listed (HK, Korea)");
  const countries = (S.countries ?? []).filter((r) => r.group !== "United States").slice(0, 10);

  const W = S.wallets;
  const G = W?.groups ?? {};
  const wN = num(W?.wallets);
  const wpct = (k: string, f: "any" | "only" = "any") => (wN ? (num(G[k]?.[f]) ?? 0) / wN : null);
  const secDim = W?.per_dimension?.sector ?? {};
  const withStock = wN !== null ? wN - (num(secDim["0"]) ?? 0) : null;
  const oneSector = withStock ? (num(secDim["1"]) ?? 0) / withStock : null;
  const big = num(W?.wallets_1k);
  const bigPct = (k: string) => (big ? (num(G[k]?.any_1k) ?? 0) / big : null);
  const cov = S.coverage ?? {};
  const broad = num(t.broad_holders) ?? 0;
  const verdict = broad >= 0.6 ? "Mostly, yes." : broad >= 0.4 ? "About half." : "No: most hold other sectors.";
  const itRatio = (num(t.it_holders) ?? 0) / (num(t.it_mcap) || 1);
  const itVsCap = itRatio < 0.95 ? "a little less than" : itRatio > 1.05 ? "more than" : "in line with";

  return (
    <div>
      <PageHeader
        kicker="Sectors"
        title="Do holders mostly hold tech?"
        lead={`${verdict} Tech broadly, the Information Technology sector plus Communication Services (Alphabet, Meta, Netflix, Take-Two), has ${fmtPct(
          t.broad_holders,
        )} of holder positions in tokenized single stocks across chains and ${fmtPct(t.broad_solana)} on Solana. The Information Technology sector alone has ${fmtPct(
          t.it_holders,
        )}, ${itVsCap} its ${fmtPct(t.it_mcap)} of market cap; on Solana it is ${fmtPct(t.it_solana)}, because pre-IPO names take ${fmtPct(
          pre?.holders_solana_share,
        )} of Solana positions.`}
      />

      <div className="mb-14 grid gap-10 border-t border-ink pt-8 md:grid-cols-[1fr_1.4fr] md:gap-16">
        <LeadFigure value={fmtPct(t.broad_solana)} label="of Solana holder positions in single stocks are in tech broadly (IT + Communication Services)" />
        <StatRow className="content-start">
          <Stat label="Information Technology, Solana" value={fmtPct(t.it_solana)} sub={`${fmtPct(t.it_holders)} on all chains · ${fmtPct(t.it_mcap)} of market cap`} solana />
          <Stat label="Pre-IPO, Solana" value={fmtPct(pre?.holders_solana_share)} sub={`${fmtPct(pre?.holders_all_share)} on all chains · ${fmtPct(pre?.market_cap_share)} of market cap`} solana />
          <Stat label="ETFs' share of holder positions" value={fmtPct(etf?.holders_all_share)} sub={`${fmtPct(etf?.holders_solana_share)} on Solana · ${fmtPct(etf?.market_cap_share)} of market cap`} />
          <Stat label="US companies, US-listed" value={fmtPct(usCo?.holders_all_share)} sub={`of single-stock positions · foreign companies ${fmtPct(frCo?.holders_all_share)}`} />
        </StatRow>
      </div>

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
            {num(t.spacex_holders_share) !== null && (
              <>
                SpaceX, listed on Nasdaq and filed here under Industrials (aerospace), alone has {fmtPct(t.spacex_holders_share)} of single-stock positions; counted as tech, tech broadly would be {fmtPct((num(t.broad_holders) ?? 0) + (num(t.spacex_holders_share) ?? 0))}.
              </>
            )}
          </>
        }
      >
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure title="Solana: share of holder positions and of DEX volume" sub="Single stocks, by the company's sector." source={SRC} asOf={as} csv={S.csv_sectors}>
            <HBarPair
              data={chartSec as unknown as Row[]}
              x="label"
              series={[
                ["holders_solana_share", "Share of Solana holder positions"],
                ["dex_volume_solana_share", "Share of Solana DEX volume (24 h)"],
              ]}
              fmt="pct"
            />
          </Figure>
          <Figure title="All chains: share of holder positions and of market cap" sub="Above its market-cap bar, a sector has more holders than its value suggests." source={SRC} asOf={as} csv={S.csv_sectors}>
            <HBarPair
              data={chartSec as unknown as Row[]}
              x="label"
              series={[
                ["holders_all_share", "Share of holder positions"],
                ["market_cap_share", "Share of tokenized market cap"],
              ]}
              fmt="pct"
              tone="context"
            />
          </Figure>
        </div>
        <div className="mt-10">
          <Figure
            title="Every sector"
            sub="Held vs value = share of holder positions ÷ share of market cap; above 1× means more holders than the sector's value would suggest. Positions count a wallet once per token."
            source={SRC}
            asOf={as}
            csv={S.csv_sectors}
          >
            <GroupTable rows={sec} top={S.top_by_sector} first="Sector" />
          </Figure>
        </div>
        {crypto && it && (
          <p className="caption mt-4">
            Value and holders part ways at the extremes: crypto-linked companies (Strategy, Circle, Coinbase, miners and token treasuries) are {fmtPct(crypto.market_cap_share)} of market cap but{" "}
            {fmtPct(crypto.holders_all_share)} of holder positions; pre-IPO tokens are {fmtPct(pre?.market_cap_share)} of market cap but {fmtPct(pre?.holders_all_share)} of positions. Solana&apos;s most-held sector is{" "}
            {solTop[0]?.group}, then {solTop[1]?.group}.
          </p>
        )}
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
          <Figure title="By fund type: holder positions against market cap" sub="All chains. Single stocks are one type; ETFs split by what they hold." source="CoinGecko /rwas/markets and onchain token info; fund types hand-checked" asOf={as} csv={S.csv_fund_types}>
            <HBarPair
              data={ft as unknown as Row[]}
              x="label"
              series={[
                ["holders_all_share", "Share of holder positions"],
                ["market_cap_share", "Share of tokenized market cap"],
              ]}
              fmt="pct"
              tone="context"
            />
          </Figure>
          <Figure title="ETFs only: holder positions against 24 h volume" sub="Leveraged funds trade far more than they are held; fixed income is held for value, not by many wallets." source="CoinGecko /rwas/markets and onchain token info; fund types hand-checked" asOf={as} csv={S.csv_etf_types}>
            <HBarPair
              data={etfTypes as unknown as Row[]}
              x="label"
              series={[
                ["holders_all_share", "Share of ETF holder positions"],
                ["volume_share", "Share of ETF volume (24 h)"],
              ]}
              fmt="pct"
              tone="context"
            />
          </Figure>
        </div>
        <div className="mt-10">
          <Figure title="Every fund type" sub="Shares are of all tokenized stocks and ETFs." source="CoinGecko /rwas/markets and onchain token info; fund types hand-checked" asOf={as} csv={S.csv_fund_types}>
            <GroupTable rows={ft} top={S.top_by_fund_type} first="Fund type" />
          </Figure>
        </div>
        {fiAll && bi && st && (
          <p className="caption mt-4">
            Index against sector funds: the {fmtInt(bi.underlyings)} broad index ETFs have {fmtInt(bi.holders_per_underlying)} positions each on average, the {fmtInt(st.underlyings)} sector and thematic ETFs{" "}
            {fmtInt(st.holders_per_underlying)}. Fixed income ({fmtInt(fiAll.underlyings)} funds: Treasury bills, Treasuries, corporate and high-yield bonds, CLOs) is {fmtPct(fiAll.market_cap_share, 1)} of all tokenized value and{" "}
            {fmtPct(fiAll.holders_all_share, 1)} of holder positions{levAll ? `; leveraged and inverse ETFs are ${fmtPct(levAll.volume_share)} of all volume.` : "."}
          </p>
        )}
      </Section>

      <Section
        title="US-listed or foreign"
        lead={`${fmtPct(usCo?.holders_all_share)} of single-stock holder positions are in US companies listed in the US. Foreign companies listed in the US (ADRs such as Alibaba, SK Hynix and TSMC) have ${fmtPct(
          frCo?.holders_all_share,
        )}, and shares listed abroad (Hong Kong, Korea) ${fmtPct(foreign?.holders_all_share, 2)}. Pre-IPO companies are not listed anywhere.`}
      >
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure title="Single stocks by listing: holder positions on Solana and all chains" source={SRC} asOf={as} csv={S.csv_stock_listing}>
            <HBarPair
              data={listing as unknown as Row[]}
              x="label"
              series={[
                ["holders_solana_share", "Share of Solana holder positions"],
                ["holders_all_share", "Share of all holder positions"],
              ]}
              fmt="pct"
            />
          </Figure>
          <Figure title="Foreign companies by country" sub="Single stocks whose company is outside the US, wherever listed." source={SRC} asOf={as} csv={S.csv_countries}>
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
          <Figure title="Every listing group" sub="ETFs are grouped by where their exposure is." source={SRC} asOf={as} csv={S.csv_listing}>
            <GroupTable rows={(S.listing ?? []).filter((r) => (num(r.underlyings) ?? 0) > 0)} top={S.top_by_listing} first="Listing" />
          </Figure>
        </div>
      </Section>

      <Section
        title="Wallets on Solana, by what they hold"
        lead="Holder positions count a wallet once per token. The daily wallet scan reads every Solana stock-token account and keeps, per wallet, which groups it holds, then stores only the counts."
      >
        {W && wN ? (
          <>
            <StatRow className="mb-6">
              <Stat label="Hold any tech stock (IT + Comm.)" value={fmtPct(wpct("exposure:Tech (IT + Communication)"))} sub={`${fmtInt(G["exposure:Tech (IT + Communication)"]?.any)} wallets`} solana />
              <Stat label="Hold any ETF" value={fmtPct(wpct("kind:ETF"))} sub={`${fmtInt(G["kind:ETF"]?.any)} wallets · ${fmtPct(wpct("kind:ETF", "only"))} hold only ETFs`} solana />
              <Stat label="Hold any fixed-income fund" value={fmtPct(wpct("type:Fixed income"), 2)} sub={`${fmtInt(G["type:Fixed income"]?.any)} wallets`} solana />
              <Stat label="Hold stocks from one sector only" value={fmtPct(oneSector)} sub="of wallets holding any single stock" solana />
              <Stat label="Hold pre-IPO tokens" value={fmtPct(wpct("sector:Pre-IPO / private"))} sub={`${fmtInt(G["sector:Pre-IPO / private"]?.any)} wallets`} solana />
            </StatRow>
            {big ? (
              <p className="caption mb-8">
                Among the {fmtInt(big)} wallets worth $1,000 or more: {fmtPct(bigPct("exposure:Tech (IT + Communication)"))} hold a tech stock, {fmtPct(bigPct("kind:ETF"))} hold an ETF and{" "}
                {fmtPct(bigPct("type:Fixed income"), 1)} a fixed-income fund. Scan of {String(W.as_of ?? "").slice(0, 10)}; {fmtInt(wN)} wallets.
              </p>
            ) : null}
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
            <p className="caption mt-3">Source: Helius getProgramAccountsV2 (every token account of every Solana stock mint), aggregated daily; no wallet address is stored. A wallet can hold several sectors, so shares add up to more than 100%.</p>
          </>
        ) : (
          <Pending title="Next scan">The daily wallet scan adds these counts from its next run. Holder positions above are already live.</Pending>
        )}
      </Section>

      <Section title="The most-held underlyings and their labels" lead={`All ${fmtInt(cov.rwas)} stocks and ETFs are classified (${fmtInt(cov.unclassified)} unclassified): ${fmtInt(cov.by_source?.["Nasdaq industry"])} from Nasdaq.com's industry labels mapped to GICS-style sectors, ${fmtInt(cov.by_source?.["hand-checked"])} hand-checked (every ETF, pre-IPO and foreign listing, crypto-linked companies and GICS corrections). How: `}>
        <p className="-mt-4 mb-6 text-[0.95rem]">
          <Link className="link" href="/method#sectors-fund-types-and-listings" prefetch={false}>
            Method → sectors, fund types and listings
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
