import type { Metadata } from "next";
import Link from "next/link";
import { HBarChart, HBarPair, LogScatter, type ScatterPoint } from "@/components/charts";
import Leaders from "@/components/Leaders";
import StockExplorer, { type StockOption } from "@/components/StockExplorer";
import StocksTable, { type SlimStock } from "@/components/StocksTable";
import { Figure, HeroBlock, LeadFigure, PageHeader, Pending, Section, SourceFooter, Stat, StatRow, TableWrap } from "@/components/ui";
import { asOf, getSectors, getStocks, type Row, type SectorGroup, type StockRow } from "@/lib/data";
import { GREEN, SOLANA } from "@/lib/colors";
import { fmtCount, fmtInt, fmtShare as fmtPct, fmtUsd, fmtX, num } from "@/lib/format";
import { isEquity, leaderScopes } from "@/lib/leaders";
import { stockTokens } from "@/lib/stockTokens";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Stocks and Sectors",
  description:
    "Tokenized stocks on Solana: the top five by volume, liquidity and holders, any stock across its issuers, holders by sector, ETFs, listings, turnover, and every stock with a Solana token.",
};

const SRC = "CoinGecko /rwas/markets and onchain token info per deployment; sectors from Nasdaq.com listings + hand-checked labels";
const TECH = ["Information Technology", "Communication Services"];
const IT_COLOR = SOLANA;
const COMM_COLOR = GREEN;

/** Held relative to value: 1.6x = 1.6 times the holder share its market-cap share would suggest. */
function Ratio({ v }: { v: unknown }) {
  const n = num(v);
  if (n === null) return <span className="text-ink-3">n/a</span>;
  return <span className={n >= 1.15 ? "text-solana" : n <= 0.85 ? "text-ink-3" : "text-ink"}>{fmtX(n)}</span>;
}

function find(rows: SectorGroup[] | undefined, group: string): SectorGroup | undefined {
  return (rows ?? []).find((r) => r.group === group);
}

/** The most-held Solana underlyings in a group, by Solana holders: "NVDA, AAPL, ANT". */
function topSol(rows: StockRow[], pred: (r: StockRow) => boolean, k = 4): string {
  return rows
    .filter((r) => pred(r) && (num(r.holders_solana) ?? 0) > 0)
    .sort((a, b) => (num(b.holders_solana) ?? 0) - (num(a.holders_solana) ?? 0))
    .slice(0, k)
    .map((r) => r.symbol ?? r.rwa_id)
    .join(", ");
}

function GroupTable({ rows, first, top }: { rows: SectorGroup[]; first: string; top: (group: string) => string }) {
  return (
    <TableWrap>
      <table className="data-table">
        <thead>
          <tr>
            <th>{first}</th>
            <th>Most held on Solana</th>
            <th className="num">Solana positions</th>
            <th className="num">Share</th>
            <th className="num">Solana DEX vol.</th>
            <th className="num">Solana liquidity</th>
            <th className="num border-l border-rule pl-3">Positions, all chains</th>
            <th className="num">Share</th>
            <th className="num">Market cap</th>
            <th className="num">Share</th>
            <th className="num">Held vs value</th>
            <th className="num">Underlyings</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.group}>
              <td className="whitespace-nowrap">{r.group}</td>
              <td className="whitespace-nowrap text-ink-2">{top(r.group) || "–"}</td>
              <td className="num text-solana">{fmtInt(r.holders_solana)}</td>
              <td className="num text-ink-2">{fmtPct(r.holders_solana_share)}</td>
              <td className="num">{fmtUsd(r.dex_volume_solana)}</td>
              <td className="num">{fmtUsd(r.dex_liquidity_solana)}</td>
              <td className="num border-l border-rule pl-3">{fmtInt(r.holders_all)}</td>
              <td className="num text-ink-2">{fmtPct(r.holders_all_share)}</td>
              <td className="num">{fmtUsd(r.market_cap)}</td>
              <td className="num text-ink-2">{fmtPct(r.market_cap_share)}</td>
              <td className="num">
                <Ratio v={r.held_vs_mcap} />
              </td>
              <td className="num">{fmtInt(r.underlyings)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableWrap>
  );
}

export default function StocksPage() {
  const { rows, csv, as_of } = getStocks();
  const S = getSectors();
  const as = asOf();
  const eq = rows.filter(isEquity);

  // ---------------------------------------------------------------- the stock picker
  const options: StockOption[] = rows
    .filter((r) => (num(r.n_tokens) ?? 0) > 0 && r.has_detail)
    .map((r) => ({ id: r.rwa_id, symbol: r.symbol ?? "", name: r.name ?? r.rwa_id, holders: num(r.holders_all), sol: num(r.holders_solana) }))
    .sort((a, b) => (b.holders ?? 0) - (a.holders ?? 0));
  const quick = [...options]
    .filter((o) => eq.some((r) => r.rwa_id === o.id))
    .sort((a, b) => (b.sol ?? 0) - (a.sol ?? 0))
    .slice(0, 8);
  const first = options.find((o) => o.id === "nvidia") ?? quick[0];
  const initial = first ? stockTokens(first.id, [], rows) : null;

  // ---------------------------------------------------------------- sectors
  const sec = (S.sectors ?? []).filter((r) => (num(r.underlyings) ?? 0) > 0);
  const t = S.tech ?? {};
  const pre = find(sec, "Pre-IPO / private");
  const chartSec = sec
    .filter((r) => (num(r.holders_solana_share) ?? 0) > 0.003 || (num(r.dex_volume_solana_share) ?? 0) > 0.003)
    .sort((a, b) => (num(b.holders_solana_share) ?? 0) - (num(a.holders_solana_share) ?? 0));
  const solTop = (group: string) => topSol(rows, (r) => r.sector === group);

  // what "tech" is made of on Solana: IT and Communication Services single stocks, by Solana holders
  const techRows = rows.filter((r) => TECH.includes(r.sector ?? "") && (num(r.holders_solana) ?? 0) > 0);
  const techTotal = techRows.reduce((s, r) => s + (num(r.holders_solana) ?? 0), 0);
  const inside = [...techRows]
    .sort((a, b) => (num(b.holders_solana) ?? 0) - (num(a.holders_solana) ?? 0))
    .slice(0, 12)
    .map((r) => ({
      label: r.symbol ?? r.rwa_id,
      holders: num(r.holders_solana),
      color: r.sector === "Information Technology" ? IT_COLOR : COMM_COLOR,
    }));
  const top5Tech = techTotal ? inside.slice(0, 5).reduce((s, r) => s + (r.holders ?? 0), 0) / techTotal : null;

  const kinds = S.kinds ?? [];
  const etf = find(kinds, "ETFs");
  const single = find(kinds, "Single stocks");
  const ft = (S.fund_types ?? []).filter((r) => (num(r.underlyings) ?? 0) > 0);
  const etfTypes = (S.etf_types ?? []).filter((r) => (num(r.underlyings) ?? 0) > 0);
  const bi = find(etfTypes, "Broad index");
  const st = find(etfTypes, "Sector / thematic");
  const fi = find(etfTypes, "Fixed income");
  const etfHolders = num(etf?.holders_all) ?? 0;
  const etfShare = (r?: SectorGroup) => (etfHolders && r ? (num(r.holders_all) ?? 0) / etfHolders : null);

  const listing = (S.stock_listing ?? []).filter((r) => (num(r.underlyings) ?? 0) > 0);
  const usCo = find(listing, "US-listed, US company");
  const frCo = find(listing, "US-listed, foreign company");
  const countries = (S.countries ?? []).filter((r) => r.group !== "United States").slice(0, 10);

  const W = S.wallets;
  const G = W?.groups ?? {};
  const wN = num(W?.wallets);
  const big = num(W?.wallets_1k);

  // ---------------------------------------------------------------- turnover: holders against volume, Solana
  const turnRows = eq
    .map((r) => {
      const h = num(r.holders_solana) ?? 0;
      const v = num(r.dex_volume_solana) ?? 0;
      const l = num(r.dex_liquidity_solana) ?? 0;
      return { r, h, v, l, perHolder: h > 0 ? v / h : 0, perLiq: l > 0 ? v / l : null };
    })
    .filter((x) => x.h >= 500 && x.v >= 1000);
  const groupOf = (r: StockRow) =>
    r.pre_ipo || r.sector === "Pre-IPO / private"
      ? "Pre-IPO"
      : r.asset_type === "etf"
        ? "ETF"
        : TECH.includes(r.sector ?? "")
          ? "Tech"
          : r.sector === "Crypto-linked"
            ? "Crypto-linked"
            : "Other stocks";
  const GROUP_COLORS: Record<string, string> = { Tech: SOLANA, "Pre-IPO": "#F2A541", ETF: "#2F6FDE", "Crypto-linked": "#E4572E", "Other stocks": "#8A8F98" };
  const points: ScatterPoint[] = turnRows.map((x) => ({
    label: `${x.r.symbol ?? x.r.rwa_id} · ${x.r.name ?? ""}`,
    x: x.h,
    y: x.v,
    color: GROUP_COLORS[groupOf(x.r)],
    sub: `${fmtUsd(x.perHolder)} traded per holder`,
  }));
  const medPerHolder = (() => {
    const v = turnRows.map((x) => x.perHolder).sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)] : null;
  })();
  const hot = [...turnRows].sort((a, b) => b.perHolder - a.perHolder).slice(0, 10);
  const cold = [...turnRows].filter((x) => x.h >= 10000).sort((a, b) => a.perHolder - b.perHolder).slice(0, 10);

  // ---------------------------------------------------------------- every stock
  const slim: SlimStock[] = rows.map((r) => ({
    id: r.rwa_id,
    symbol: r.symbol || "",
    name: r.name || r.rwa_id,
    type: r.asset_type === "stock" ? "stock" : r.asset_type === "etf" ? "etf" : "other",
    preIpo: !!r.pre_ipo,
    detail: !!r.has_detail,
    mcap: num(r.market_cap),
    vol: num(r.volume),
    chg: num(r.mcap_chg_24h),
    perpX: num(r.perp_x_spot),
    issuers: num(r.n_issuers),
    chains: num(r.n_chains),
    solHolders: num(r.solana_holders_share),
    topIssuerShare: num(r.top_issuer_share),
    topIssuer: r.top_issuer ?? null,
    solTokens: num(r.n_solana_tokens),
    solHoldersN: num(r.holders_solana),
    solVol: num(r.dex_volume_solana),
    solLiq: num(r.dex_liquidity_solana),
    holdersAll: num(r.holders_all),
    sector: r.sector ?? null,
    fundType: r.fund_type ?? null,
    listing: r.listing_group ?? null,
  }));
  const onSol = slim.filter((s) => (s.solTokens ?? 0) > 0).length;

  return (
    <div>
      <PageHeader
        kicker="03 · Stocks and Sectors"
        title="What trades, and what holders hold"
        lead={`${onSol.toLocaleString()} of ${slim.length.toLocaleString()} tokenized stocks and ETFs have a Solana token.`}
      />

      {/* 1 ------------------------------------------------------------ top five */}
      <Section id="leaders" toc="Top five" title="The top five by volume, liquidity and holders" lead="Stocks and ETFs; commodity and bond funds left out.">
        <Figure source="CoinGecko /rwas/markets and /rwas/{id}, onchain token info and pools per deployment" asOf={as_of ?? null} csv={csv}>
          <Leaders scopes={leaderScopes(rows)} initial="solana" />
        </Figure>
      </Section>

      {/* 2 ------------------------------------------------------------ one stock, every issuer */}
      <Section
        id="stock"
        toc="Select a stock"
        title="One stock, every issuer"
        lead="Enter a stock to see its holders, volume and liquidity split across the issuers that tokenize it."
      >
        <Figure source="CoinGecko /rwas/{id}?tokens=true, onchain token info and tokens/multi per deployment" asOf={as}>
          <StockExplorer options={options} initial={initial} quick={quick} />
        </Figure>
      </Section>

      {/* 3 ------------------------------------------------------------ sector overview */}
      {sec.length ? (
        <Section
          id="sectors"
          toc="Sectors"
          title="Do holders mostly hold tech?"
          lead={`Yes, on Solana: tech has ${fmtPct(t.broad_solana)} of single-stock holder positions (${fmtPct(t.broad_holders)} across chains).`}
        >
          <HeroBlock cols={4} lead={<LeadFigure value={fmtPct(t.broad_solana)} label="of Solana single-stock holder positions are in tech" />}>
            <Stat label="Top five tech names" value={fmtPct(top5Tech)} sub={`of tech holders: ${inside.slice(0, 5).map((r) => r.label).join(", ")}`} solana />
            <Stat label="Pre-IPO, Solana" value={fmtPct(pre?.holders_solana_share)} sub={`${fmtPct(pre?.market_cap_share)} of market cap`} solana />
            <Stat label="ETFs" value={fmtPct(etf?.holders_solana_share)} sub={`of Solana positions · ${fmtPct(etf?.market_cap_share)} of value`} />
            <Stat label="US companies" value={fmtPct(usCo?.holders_all_share)} sub="of single-stock positions" />
          </HeroBlock>
          <div className="grid gap-12 lg:grid-cols-2">
            <Figure title="What tech is made of on Solana" sub="Solana holders of each underlying, all issuers together." source={SRC} asOf={as} csv={S.csv_classification}>
              <div className="mb-3 flex gap-5 text-[12px] text-ink-2">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-3" style={{ background: IT_COLOR }} />
                  Information technology
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-3" style={{ background: COMM_COLOR }} />
                  Communication services
                </span>
              </div>
              <HBarChart data={inside as Row[]} x="label" y="holders" fmt="int" colorKey="color" maxLabel={12} />
            </Figure>
            <Figure title="Solana: share of holders and of volume, by sector" source={SRC} asOf={as} csv={S.csv_sectors}>
              <HBarPair
                fmt="share"
                data={chartSec as unknown as Row[]}
                x="label"
                series={[
                  ["holders_solana_share", "Holder positions"],
                  ["dex_volume_solana_share", "DEX volume (24 h)"],
                ]}
                maxLabel={20}
              />
            </Figure>
          </div>
        </Section>
      ) : (
        <Section id="sectors" toc="Sectors" title="Sectors">
          <Pending>No sector data in this snapshot yet.</Pending>
        </Section>
      )}

      {/* 4 ------------------------------------------------------------ every sector */}
      {sec.length > 0 && (
        <Section id="every-sector" toc="Every sector" title="Every sector" lead="Held vs value: share of positions ÷ share of market cap.">
          <Figure source={SRC} asOf={as} csv={S.csv_sectors}>
            <GroupTable rows={sec} first="Sector" top={solTop} />
          </Figure>
          {W && wN ? (
            <Figure className="mt-10" title="Wallets on Solana holding each sector" sub="A wallet can hold several sectors." source="Solana token accounts via Helius; sectors as above" asOf={as}>
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Sector</th>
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
            </Figure>
          ) : null}
        </Section>
      )}

      {/* 5 ------------------------------------------------------------ ETFs */}
      {ft.length > 0 && (
        <Section
          id="etfs"
          toc="ETFs"
          title="ETFs against single stocks"
          lead={`ETFs are ${fmtPct(etf?.market_cap_share)} of tokenized value but ${fmtPct(etf?.holders_all_share)} of holder positions.`}
        >
          <StatRow className="mb-10">
            <Stat label="Single stocks" value={fmtPct(single?.holders_all_share)} sub={`of positions · ${fmtInt(single?.underlyings)} companies`} />
            <Stat label="Broad index ETFs" value={fmtPct(etfShare(bi))} sub={`of ETF positions · ${topSol(rows, (r) => r.fund_type === "Broad index", 2)}`} />
            <Stat label="Sector / thematic ETFs" value={fmtPct(etfShare(st))} sub={`of ETF positions · ${fmtInt(st?.underlyings)} funds`} />
            <Stat label="Fixed income" value={fmtUsd(fi?.market_cap)} sub={`market cap · ${fmtInt(fi?.holders_all)} positions`} />
          </StatRow>
          <div className="grid gap-12 lg:grid-cols-2">
            <Figure title="By fund type: holders against market cap" sub="All chains." source="CoinGecko /rwas/markets and onchain token info; fund types hand-checked" asOf={as} csv={S.csv_fund_types}>
              <HBarPair
                fmt="share"
                data={ft as unknown as Row[]}
                x="label"
                series={[
                  ["holders_all_share", "Holder positions"],
                  ["market_cap_share", "Market cap"],
                ]}
                tone="context"
                maxLabel={20}
              />
            </Figure>
            <Figure title="ETFs only: holders against 24 h volume" source="CoinGecko /rwas/markets and onchain token info; fund types hand-checked" asOf={as} csv={S.csv_etf_types}>
              <HBarPair
                fmt="share"
                data={etfTypes as unknown as Row[]}
                x="label"
                series={[
                  ["holders_all_share", "ETF holder positions"],
                  ["volume_share", "ETF volume (24 h)"],
                ]}
                tone="context"
                maxLabel={20}
              />
            </Figure>
          </div>
          <Figure className="mt-10" title="Every fund type" source="CoinGecko /rwas/markets and onchain token info; fund types hand-checked" asOf={as} csv={S.csv_fund_types}>
            <GroupTable rows={ft} first="Fund type" top={(g) => topSol(rows, (r) => r.fund_type === g)} />
          </Figure>
        </Section>
      )}

      {/* 6 ------------------------------------------------------------ listing */}
      {listing.length > 0 && (
        <Section
          id="listing"
          toc="US or foreign"
          title="US-listed or foreign"
          lead={`US companies listed in the US have ${fmtPct(usCo?.holders_all_share)} of single-stock positions; US-listed foreign companies (ADRs) ${fmtPct(frCo?.holders_all_share)}.`}
        >
          <div className="grid gap-12 lg:grid-cols-2">
            <Figure title="Single stocks by listing" source={SRC} asOf={as} csv={S.csv_stock_listing}>
              <HBarPair
                fmt="share"
                data={listing as unknown as Row[]}
                x="label"
                series={[
                  ["holders_solana_share", "Solana holder positions"],
                  ["holders_all_share", "All holder positions"],
                ]}
                maxLabel={20}
              />
            </Figure>
            <Figure title="Foreign companies by country" source={SRC} asOf={as} csv={S.csv_countries}>
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Country</th>
                      <th className="num">Companies</th>
                      <th className="num">Solana</th>
                      <th className="num">All chains</th>
                      <th>Most held on Solana</th>
                    </tr>
                  </thead>
                  <tbody>
                    {countries.map((r) => (
                      <tr key={r.group}>
                        <td className="whitespace-nowrap">{r.group}</td>
                        <td className="num">{fmtInt(r.underlyings)}</td>
                        <td className="num text-solana">{fmtInt(r.holders_solana)}</td>
                        <td className="num">{fmtInt(r.holders_all)}</td>
                        <td className="whitespace-nowrap text-ink-2">{topSol(rows, (x) => x.country === r.group, 3) || "–"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Figure>
          </div>
        </Section>
      )}

      {/* turnover ------------------------------------------------------ holders against volume */}
      {turnRows.length > 5 && (
        <Section
          id="turnover"
          toc="Turnover"
          title="Held against traded"
          lead={`The typical Solana stock token trades ${fmtUsd(medPerHolder)} a day per holder. Points above the cloud trade far more than their holder count suggests.`}
        >
          <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr]">
            <Figure title="Solana holders against 24 h Solana DEX volume" sub="Underlyings with 500+ Solana holders and $1k+ volume; all issuers together." source="CoinGecko onchain token info and tokens/multi per Solana mint" asOf={as} csv={csv}>
              <LogScatter
                points={points}
                xLabel="Solana holders"
                yLabel="DEX volume, 24 h"
                groups={Object.entries(GROUP_COLORS).map(([label, color]) => ({ label, color }))}
              />
            </Figure>
            <div className="grid content-start gap-10">
              <Figure title="Highest turnover" sub="24 h volume per holder.">
                <TurnTable rows={hot} />
              </Figure>
              <Figure title="Widely held, rarely traded" sub="10,000+ holders, lowest volume per holder.">
                <TurnTable rows={cold} />
              </Figure>
            </div>
          </div>
        </Section>
      )}

      {/* 7 ------------------------------------------------------------ every stock */}
      <Section id="all" toc="Every stock" title="Every stock, most held first">
        <p className="-mt-3 mb-5 text-[0.875rem]">
          <Link className="link" href="/method#sectors-fund-types-and-listings" prefetch={false}>
            How sectors are assigned →
          </Link>
        </p>
        <StocksTable rows={slim} />
        <SourceFooter source="CoinGecko /rwas/markets and /rwas/{id}; sectors from Nasdaq.com listings + hand-checked labels" asOf={as_of ?? null} csv={csv} />
      </Section>
    </div>
  );
}

function TurnTable({ rows }: { rows: { r: StockRow; h: number; v: number; perHolder: number }[] }) {
  return (
    <TableWrap>
      <table className="data-table">
        <thead>
          <tr>
            <th>Stock</th>
            <th className="num">Holders</th>
            <th className="num">Volume</th>
            <th className="num">Per holder</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ r, h, v, perHolder }) => (
            <tr key={r.rwa_id}>
              <td className="max-w-[10rem] truncate" title={r.name ?? ""}>
                {r.has_detail ? (
                  <Link className="hover:text-solana hover:underline" href={`/stocks/${r.rwa_id}`} prefetch={false}>
                    {r.symbol ?? r.rwa_id}
                  </Link>
                ) : (
                  (r.symbol ?? r.rwa_id)
                )}
              </td>
              <td className="num">{fmtCount(h)}</td>
              <td className="num">{fmtUsd(v)}</td>
              <td className="num text-solana">{fmtUsd(perHolder)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableWrap>
  );
}
