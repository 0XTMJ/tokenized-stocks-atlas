import Link from "next/link";
import CardView from "@/components/CardView";
import Heatmap from "@/components/Heatmap";
import Leaders from "@/components/Leaders";
import TurnoverView from "@/components/TurnoverView";
import { DrillArea, DrillButton } from "@/components/HeroDrill";
import VenueShare from "@/components/VenueShare";
import { CardChart, HBarChart, HBarPair, TimeSeries, type CardChartSpec } from "@/components/charts";
import { Chapter, Figure, Pending, ShareBars, Stat, StatRow, TableWrap } from "@/components/ui";
import { asOf, getCards, getChains, getLiquidity, getMeta, getNote, getNoteWeeks, getPerpFunding, getPerps, getSectors, getSolana, getStocks, getWallets, type Card } from "@/lib/data";
import { PROTOCOL_NAMES, getDefi } from "@/lib/defi";
import { leaderScopes } from "@/lib/leaders";
import { turnoverPoints } from "@/lib/turnover";
import { VENUE_SOURCE, venuePeriods } from "@/lib/venuePeriods";
import { fmtCount, fmtInt, fmtPct, fmtUsd, fmtX, fracWords, num, ordinalWord, signedPct } from "@/lib/format";

export const dynamic = "force-dynamic";

function Lead({ card }: { card?: Card }) {
  return card?.sentence ? <>{card.sentence}</> : null;
}

const DEFI_SOURCE =
  "Kamino API /kamino-market/{market}/reserves/metrics; Jupiter Lend API /lend/v1/borrow/vaults and /earn/tokens; Loopscale API /markets/stats";

/** 4.21%: two decimals below 10%, one above. */
function apy(v: unknown): string {
  const n = num(v);
  if (n === null) return "n/a";
  return `${(n * 100).toFixed(Math.abs(n) < 0.1 ? 2 : 1)}%`;
}

export default function Home() {
  const S = getSolana();
  const k = S.kpis ?? {};
  const cards = getCards();
  const card = (id: string) => cards.find((c) => c.id === id && c.status !== "pending" && c.sentence);
  const as = asOf();
  const liq = getLiquidity();
  const tech = getSectors().tech ?? {};
  const weeks = getNoteWeeks();
  const note = weeks[0] ? getNote(weeks[0]) : null;
  const usedIds = new Set(["sector-mix", "etfs-vs-stocks", "solana-holder-growth", "solana-venues", "amm-gap", "weekend-market", "solana-issuers", "stocks-as-quote", "holders-vs-volume", "perps-eat-spot", "perp-basis"]);
  const moreContext = cards.filter((c) => c.scope === "context" && !usedIds.has(c.id) && c.sentence);
  const depth = (S.depth ?? []).map((r) => ({ bucket: r.bucket, mints: num(r.mints) }));
  const issuers = (S.issuers ?? []).filter((r) => (num(r.n_solana) ?? 0) > 0);
  const top = (S.top_tokens ?? []).slice(0, 8);
  // all Solana trading (pools, venues CoinGecko misses, Ondo's RFQ fills) when the build has it; else pool volume
  const hasVol = issuers.some((r) => num(r.volume_solana) !== null);
  const issVol = (r: (typeof issuers)[number]) => (hasVol ? r.volume_solana : r.dex_volume_solana);
  const issVolShare = (r: (typeof issuers)[number]) => (hasVol ? r.volume_share : r.dex_volume_share);
  const volLead = [...issuers].sort((a, b) => (num(issVolShare(b)) ?? 0) - (num(issVolShare(a)) ?? 0))[0];
  const issuerHeadline =
    issuers.length > 1 && volLead && volLead.issuer_name !== issuers[0].issuer_name
      ? `${issuers[0].issuer_name} has the holders; ${volLead.issuer_name} has the trading.`
      : issuers.length
        ? `${issuers[0].issuer_name} leads Solana on holders and trading.`
        : "Issuers on Solana";
  const stocks = getStocks();
  const leaders = leaderScopes(stocks.rows);
  const turn = turnoverPoints(stocks.rows);
  const allLead = (leaders.find((l) => l.key === "solana") ?? leaders[0])?.metrics.map((m) => m.rows[0]?.label) ?? [];
  const leadersHeadline =
    allLead.length === 3 && allLead.every((x) => x && x === allLead[0])
      ? `On Solana, ${allLead[0]} leads on volume, liquidity and holders.`
      : allLead.length === 3 && allLead[0]
        ? `On Solana, ${allLead[0]} leads on volume${allLead[1] === allLead[0] ? " and liquidity" : `, ${allLead[1]} on liquidity`}${allLead[2] === allLead[0] ? " and holders" : `, ${allLead[2]} on holders`}.`
        : "The biggest tokenized stocks";

  // ---------------------------------------------------------------- hero drill-down panels
  const openHours = num(k.offhours_hours_share) !== null ? 1 - (num(k.offhours_hours_share) as number) : null;
  const openVol = num(k.offhours_share) !== null ? 1 - (num(k.offhours_share) as number) : null;
  const ch = getChains();
  const W = getWallets();
  const chainShare = (key: "holders_share" | "dex_volume_share" | "dex_liquidity_share") => {
    const rows = [...ch.rows].sort((a, b) => (num(b[key]) ?? 0) - (num(a[key]) ?? 0));
    const shown = rows.slice(0, 6);
    const rest = rows.slice(6).reduce((s, r) => s + (num(r[key]) ?? 0), 0);
    return [
      ...shown.map((r) => ({ label: r.network_name ?? r.network, value: num(r[key]), display: fmtPct(r[key]), solana: r.network === "solana" })),
      ...(rows.length > 6 ? [{ label: `${rows.length - 6} other chains`, value: rest, display: fmtPct(rest) }] : []),
    ];
  };
  const pairChains = [...ch.rows]
    .sort((a, b) => Math.max(num(b.holders_share) ?? 0, num(b.dex_volume_share) ?? 0) - Math.max(num(a.holders_share) ?? 0, num(a.dex_volume_share) ?? 0))
    .slice(0, 5)
    .map((r) => ({ chain: r.network_name ?? r.network, holders_share: r.holders_share, dex_volume_share: r.dex_volume_share }));
  const ob = liq.offhours?.by_bucket ?? {};
  const obTot = Object.values(ob).reduce<number>((s, v) => s + (num(v) ?? 0), 0);
  const weekendHours = num(k.weekend_hours_share);
  const sessionRows =
    obTot > 0 && openHours != null && weekendHours != null
      ? [
          { session: "NYSE open", volume: (num(ob["NYSE open"]) ?? 0) / obTot, hours: openHours },
          { session: "Weekday, closed", volume: ((num(ob["Weekday overnight"]) ?? 0) + (num(ob["Holiday"]) ?? 0)) / obTot, hours: 1 - openHours - weekendHours },
          { session: "Weekend", volume: (num(ob["Weekend"]) ?? 0) / obTot, hours: weekendHours },
        ]
      : [];
  const walletHist = (W?.history ?? []).filter((r) => num(r.wallets) !== null);
  const venuePeriodsList = venuePeriods(S);
  // DeFi, perps, context and method chapters
  const D = getDefi();
  const defi = D.summary;
  const defiAsOf = defi?.as_of ? `${defi.as_of.slice(0, 16).replace("T", " ")} UTC` : null;
  const defiProtos = (D.protocols ?? []).map((r) => ({ ...r, label: r.name ?? PROTOCOL_NAMES[r.protocol] })) as Record<string, unknown>[];
  const pf = getPerpFunding().summary;
  const perpRatio = getPerps().ratio;
  const meta = getMeta();
  const nChains = ch.rows.length;
  const liqLead = k.liquidity_rank === 1 ? " and the deepest DEX liquidity" : "";
  const contextHeadline =
    k.holders_rank === 1
      ? `Tokenized stocks live on ${fmtInt(nChains)} chains. Solana has the most holders${liqLead}, and ranks ${ordinalWord(k.volume_rank)} on trading.`
      : `Tokenized stocks live on ${fmtInt(nChains)} chains. Solana ranks ${ordinalWord(k.holders_rank)} on holders and ${ordinalWord(k.volume_rank)} on trading.`;
  const sectorCard = card("sector-mix");
  const etfCard = card("etfs-vs-stocks");
  const panels = {
    holders: {
      title: `Where tokenized-stock holders are: ${fmtPct(k.holder_share)} on Solana`,
      body: (
        <div className="grid gap-8 lg:grid-cols-2">
          <Figure
            title="Share of tokenized-stock holders, by chain"
            source="CoinGecko onchain token info per deployment"
            asOf={as}
            csv={ch.csv}
          >
            <ShareBars rows={chainShare("holders_share")} />
          </Figure>
          <Figure
            title="Solana's share of holders over time"
            source="CoinGecko onchain holders_chart, every chain"
            asOf={as}
          >
            <TimeSeries data={(S.holder_share_series ?? []) as Record<string, unknown>[]} series={[{ key: "share", name: "Solana share" }]} fmt="pct" height={240} months />
          </Figure>
        </div>
      ),
    },
    volume: {
      title: `Where tokenized stocks trade onchain: ${fmtPct(k.dex_volume_share)} on Solana`,
      body: (
        <div className="grid gap-8 lg:grid-cols-2">
          <Figure title="Share of onchain DEX volume, 24 h, by chain" sub={`Solana ranks ${ordinalWord(k.volume_rank)} on volume.`} source="CoinGecko onchain token info per deployment" asOf={as} csv={ch.csv}>
            <ShareBars rows={chainShare("dex_volume_share")} />
          </Figure>
          <Figure title="Share of holders against share of volume" source="CoinGecko onchain token info per deployment" asOf={as} csv={ch.csv}>
            <HBarPair data={pairChains as Record<string, unknown>[]} x="chain" series={[["holders_share", "Share of holders"], ["dex_volume_share", "Share of DEX volume"]]} fmt="pct" />
          </Figure>
        </div>
      ),
    },
    wallets: {
      title: k.wallets ? `${fmtCount(k.wallets)} wallets hold Solana stock tokens` : "Holders on Solana",
      body: (
        <div className="grid gap-8 lg:grid-cols-2">
          {walletHist.length >= 7 ? (
            <Figure title="Unique wallets holding Solana stock tokens, daily" source="Solana token accounts via Helius" asOf={as} csv={W?.csv_history}>
              <TimeSeries data={walletHist as Record<string, unknown>[]} series={[{ key: "wallets", name: "Wallets" }]} fmt="int" height={240} />
            </Figure>
          ) : (
            <Figure
              title="Holder positions on Solana, daily"
              source="CoinGecko onchain holders_chart per Solana mint"
              asOf={as}
              csv={card("solana-holder-growth")?.csv}
            >
              <TimeSeries data={(S.holder_series ?? []) as Record<string, unknown>[]} series={[{ key: "holders", name: "Holder positions" }]} fmt="int" height={240} months />
            </Figure>
          )}
          <div className="grid gap-7">
            <Figure title="Wallets by number of different stocks held" source="Solana token accounts via Helius" asOf={as} csv={W?.csv}>
              <ShareBars
                allSolana
                rows={(W?.by_stocks ?? []).map((b) => ({ label: `${b.label} ${b.label === "1" ? "stock" : "stocks"}`, value: num(b.wallets), display: fmtCount(b.wallets) }))}
              />
            </Figure>
            <Figure title="Wallets by value held" source="Solana token accounts via Helius; CoinGecko prices" asOf={as} csv={W?.csv}>
              <ShareBars allSolana rows={(W?.value_bands ?? []).map((b) => ({ label: b.label ?? "", value: num(b.wallets), display: fmtCount(b.wallets) }))} />
            </Figure>
          </div>
        </div>
      ),
    },
    dexvol: {
      title: `Solana DEX volume in stock tokens: ${fmtUsd(k.dex_volume_24h)} in the last 24 hours`,
      body: (
        <div className="grid gap-8 lg:grid-cols-[1.5fr_1fr]">
          <Figure title="Solana DEX volume in stock tokens, by week" sub="Complete weeks." source="CoinGecko onchain pool OHLCV (daily), Solana stock-token pools" asOf={as} csv={liq.csv_venue_daily}>
            <TimeSeries data={(S.weekly_volume ?? []) as Record<string, unknown>[]} series={[{ key: "volume", name: "Weekly volume" }]} fmt="usd" height={240} months />
          </Figure>
          <Figure title="Share of volume by venue" source={VENUE_SOURCE} asOf={as} csv={S.csv_by_dex_stock_pairs}>
            <VenueShare periods={venuePeriodsList} />
          </Figure>
        </div>
      ),
    },
    stocks: {
      title: `${fmtInt(k.stocks_with_token)} of ${fmtInt(k.n_stocks)} tokenized stocks have a Solana token`,
      body: (
        <div className="grid gap-8 lg:grid-cols-2">
          <Figure title="Solana tokens, by issuer" source="CoinGecko /rwas/{id} tokens" asOf={as} csv={S.csv_issuers}>
            <ShareBars
              allSolana
              rows={[...issuers].sort((a, b) => (num(b.n_solana) ?? 0) - (num(a.n_solana) ?? 0)).map((r) => ({ label: r.issuer_name ?? "", value: num(r.n_solana), display: fmtInt(r.n_solana) }))}
            />
          </Figure>
          <Figure title="Share of Solana holder positions, by issuer" source="CoinGecko onchain token info per Solana mint" asOf={as} csv={S.csv_issuers}>
            <ShareBars allSolana rows={[...issuers].sort((a, b) => (num(b.holders_share) ?? 0) - (num(a.holders_share) ?? 0)).map((r) => ({ label: r.issuer_name ?? "", value: num(r.holders_share), display: fmtPct(r.holders_share) }))} />
          </Figure>
        </div>
      ),
    },
    pools: {
      title: `${fmtInt(k.pools_10k)} Solana pools hold $10k or more`,
      body: (
        <div className="grid gap-8 lg:grid-cols-2">
          <Figure title="Solana stock tokens by the liquidity of their deepest pool" source="CoinGecko onchain pools per Solana mint" asOf={as} csv={S.csv_depth}>
            <HBarChart data={depth as Record<string, unknown>[]} x="bucket" y="mints" fmt="int" maxLabel={16} />
          </Figure>
          <Figure title="Tokens with a $10k pool, by issuer" source="CoinGecko onchain pools per Solana mint" asOf={as} csv={liq.csv_coverage}>
            <ShareBars
              allSolana
              rows={(liq.coverage ?? []).map((r) => {
                const m = num(r.mints) ?? 0;
                const w = num(r.with_10k_pool) ?? 0;
                return { label: r.issuer ?? "", value: m ? w / m : 0, display: `${fmtInt(w)} of ${fmtInt(m)}` };
              })}
            />
          </Figure>
        </div>
      ),
    },
    offhours: {
      title: `${fmtPct(k.offhours_share)} of Solana stock-token volume trades while the NYSE is closed`,
      body: (
        <div className="grid gap-8 lg:grid-cols-[1fr_1fr]">
          <Figure
            title="Share of volume against share of the week's hours"
            source={`CoinGecko onchain pool OHLCV (hourly), top ${fmtInt(liq.offhours?.pools)} Solana pools by volume, ${liq.offhours?.window_start ?? ""} to ${liq.offhours?.window_end ?? ""}; NYSE calendar`}
            asOf={as}
            csv={liq.csv_offhours}
          >
            <HBarPair data={sessionRows} x="session" series={[["volume", "Share of volume"], ["hours", "Share of hours"]]} fmt="pct" />
          </Figure>
          <Figure title="Volume by hour of the week, US Eastern time" sub="Outlined: NYSE regular session." source="CoinGecko onchain pool OHLCV (hourly)" asOf={as} csv={liq.csv_offhours}>
            <Heatmap cells={liq.offhours_profile ?? []} />
          </Figure>
        </div>
      ),
    },
  };

  return (
    <div>
      {/* ------------------------------------------------------------ hero */}
      <header className="pb-6 sm:pb-8">
        <div className="kicker mb-3">BasisPoint Atlas · Snapshot {as ?? "n/a"}</div>
        <h1 className="display max-w-[20ch] text-[2.5rem] text-ink sm:text-[3.5rem]">Tokenized stocks on Solana</h1>
        <p className="standfirst prose-col mt-3">Who holds them, which issuers lead, and where and when they trade.</p>

        <DrillArea panels={panels}>
          <div className="mt-6 grid gap-7 border-t border-ink pt-6 md:grid-cols-[1.1fr_1fr] md:gap-10">
            <div>
              <div className="flex items-start gap-6 sm:gap-7">
                <DrillButton id="holders" className="max-w-[12rem]">
                  <div className="display text-[3.5rem] leading-none text-solana sm:text-[4.5rem]">{fmtPct(k.holder_share)}</div>
                  <div className="mt-2 text-[0.875rem] leading-snug text-ink-2">of all tokenized-stock holders, on every chain, are on Solana</div>
                </DrillButton>
                <div className="pt-8 text-[1.5rem] text-ink-3 display italic sm:pt-11">vs</div>
                <DrillButton id="volume" className="max-w-[12rem]">
                  <div className="display text-[3.5rem] leading-none text-green sm:text-[4.5rem]">{fmtPct(k.dex_volume_share)}</div>
                  <div className="mt-2 text-[0.875rem] leading-snug text-ink-2">of all onchain DEX trading in tokenized stocks happens on Solana</div>
                </DrillButton>
              </div>
              <p className="display mt-4 max-w-[34ch] text-[1.375rem] leading-snug text-ink">
                {k.holders_rank === 1
                  ? "Solana holds more tokenized-stock holders than any other chain"
                  : `Solana has the ${ordinalWord(k.holders_rank)}-largest share of tokenized-stock holders`}
                , but carries {(num(k.dex_volume_share) ?? 0) < (num(k.holder_share) ?? 0) ? "only " : ""}
                {fracWords(k.dex_volume_share)} of the onchain trading.
              </p>
            </div>
            <StatRow className="content-start sm:!grid-cols-2">
              <DrillButton id="wallets">
                {k.wallets ? (
                  <Stat label="Wallets holding Solana stock tokens" value={fmtCount(k.wallets)} solana />
                ) : (
                  <Stat label="Holder positions on Solana" value={fmtCount(k.holder_positions)} sub={k.holders_30d_change != null ? `${signedPct(k.holders_30d_change)} in 30 days` : undefined} solana />
                )}
              </DrillButton>
              <DrillButton id="dexvol">
                <Stat label="Solana DEX volume, 24 h" value={fmtUsd(k.dex_volume_24h)} sub={`DEX liquidity ${fmtUsd(k.dex_liquidity)}`} />
              </DrillButton>
              <DrillButton id="stocks">
                <Stat label="Stocks with a Solana token" value={fmtInt(k.stocks_with_token)} sub={`of ${fmtInt(k.n_stocks)} tokenized stocks`} />
              </DrillButton>
              <DrillButton id="pools">
                <Stat label="Pools with $10k+ liquidity" value={fmtInt(k.pools_10k)} />
              </DrillButton>
              <DrillButton id="offhours">
                <Stat
                  label="Volume traded while the NYSE is closed"
                  value={fmtPct(k.offhours_share)}
                />
              </DrillButton>
            </StatRow>
          </div>
        </DrillArea>
      </header>

      {/* ------------------------------------------------------------ 01 holders */}
      <Chapter
        n="01"
        kicker="Who holds them"
        toc="Holders"
        headline={k.wallets ? `${fmtInt(k.wallets)} wallets hold tokenized stocks on Solana.` : k.holders_30d_change != null ? `Holder positions on Solana ${(num(k.holders_30d_change) ?? 0) >= 0 ? "rose" : "fell"} ${fmtPct(Math.abs(num(k.holders_30d_change) ?? 0))} in thirty days.` : "Who holds them"}
        lead={k.wallets ? `${fmtCount(k.wallets_2plus)} hold two or more different stocks; ${fmtCount(k.wallets_1k)} hold $1,000 or more.` : `${fmtInt(S.tokens_over_1k_holders)} tokens have more than a thousand holders.`}
        more={{ href: "/holders", label: "Holders" }}
      >
        <div className="grid gap-8 lg:grid-cols-[1.5fr_1fr]">
          <Figure title="Holder positions on Solana, daily" source="CoinGecko onchain holders_chart per Solana mint" asOf={as} csv={card("solana-holder-growth")?.csv}>
            <TimeSeries data={(S.holder_series ?? []) as Record<string, unknown>[]} series={[{ key: "holders", name: "Holder positions" }]} fmt="int" height={260} months />
          </Figure>
          <Figure
            title="Most-held Solana tokens"
            source="CoinGecko onchain token info"
            asOf={as}
            csv={S.csv_top_tokens}
          >
            <ShareBars
              allSolana
              rows={top.map((t) => ({
                label: `${t.token_symbol ?? t.symbol ?? "?"} · ${t.issuer_name ?? ""}`,
                value: num(t.holders),
                display: fmtCount(t.holders),
                href: t.rwa_id ? `/stocks/${t.rwa_id}` : undefined,
              }))}
            />
          </Figure>
        </div>
      </Chapter>

      {/* ------------------------------------------------------------ 02 issuers */}
      <Chapter
        n="02"
        kicker="Issuers on Solana"
        toc="Issuers"
        headline={issuerHeadline}
        lead={<Lead card={card("solana-issuers")} />}
        more={{ href: "/issuers", label: "Issuers" }}
      >
        <Figure
          source={`CoinGecko /rwas/{id} tokens, onchain token info and pools per Solana mint${hasVol ? "; Jupiter Tokens API; Ondo's mint program" : ""}`}
          asOf={as}
          csv={S.csv_issuers}
        >
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Issuer</th>
                  <th className="num">Solana tokens</th>
                  <th className="num">Holder positions</th>
                  <th className="num">Share of holders</th>
                  <th className="num">{hasVol ? "Volume 24 h" : "DEX volume 24 h"}</th>
                  <th className="num">Share of volume</th>
                  <th className="num">DEX liquidity</th>
                  <th className="num">Tokens with a $10k pool</th>
                </tr>
              </thead>
              <tbody>
                {issuers.map((r) => (
                  <tr key={r.issuer_name ?? ""}>
                    <td>{r.issuer_name}</td>
                    <td className="num">{fmtInt(r.n_solana)}</td>
                    <td className="num">{fmtInt(r.holders_solana)}</td>
                    <td className="num">{fmtPct(r.holders_share)}</td>
                    <td className="num">{fmtUsd(issVol(r))}</td>
                    <td className="num">{fmtPct(issVolShare(r))}</td>
                    <td className="num">{fmtUsd(r.dex_liquidity_solana)}</td>
                    <td className="num">
                      {fmtInt(r.with_10k_pool)} <span className="text-ink-3">of {fmtInt(r.mints)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Figure>
        {hasVol && (
          <p className="caption mt-4 max-w-[72ch]">
            Volume is all Solana trading, not only CoinGecko&apos;s pools: the larger of Jupiter&apos;s count across venues (prop AMMs and order books included)
            and pool volume plus Ondo&apos;s request-for-quote fills, so nothing is counted twice. Liquidity is pool liquidity.
          </p>
        )}
      </Chapter>

      {/* ------------------------------------------------------------ 02 leaders */}
      <Chapter
        n="03"
        kicker="The biggest names"
        toc="Top five"
        headline={leadersHeadline}
        lead="The five stocks and ETFs with the most trading, the deepest pools and the most holders, on Solana or every chain."
        more={{ href: "/stocks", label: "Stocks and Sectors" }}
      >
        <Figure source="CoinGecko /rwas/markets and /rwas/{id}, onchain token info and pools per deployment" asOf={stocks.as_of ?? as} csv={stocks.csv}>
          <Leaders scopes={leaders} initial="solana" />
        </Figure>
      </Chapter>

      {/* ------------------------------------------------------------ 03 sectors */}
      <Chapter
        n="04"
        kicker="What they hold"
        toc="Sectors"
        headline={num(tech.broad_solana) !== null ? `Tech has ${fmtPct(tech.broad_solana)} of Solana single-stock holders.` : "What holders hold, by sector"}
        more={{ href: "/stocks#sectors", label: "Stocks and Sectors" }}
      >
        {sectorCard || etfCard ? (
          <div className="grid gap-8 lg:grid-cols-2">
            {sectorCard && (
              <Figure title="Holders against value, by sector" source={sectorCard.source} asOf={as} csv={sectorCard.csv}>
                <CardChart chart={sectorCard.chart as CardChartSpec} />
              </Figure>
            )}
            {etfCard && (
              <Figure title={etfCard.title ?? "ETFs against single stocks"} source={etfCard.source} asOf={as} csv={etfCard.csv}>
                <CardChart chart={etfCard.chart as CardChartSpec} />
              </Figure>
            )}
          </div>
        ) : (
          <Pending>Needs sector labels.</Pending>
        )}
        {turn.length > 5 && (
          <Figure className="mt-8" source="CoinGecko onchain token info and tokens/multi per Solana mint; /coins/markets for token market caps" asOf={as} csv={stocks.csv}>
            <TurnoverView points={turn} height={320} />
          </Figure>
        )}
      </Chapter>

      {/* ------------------------------------------------------------ 05 where */}
      <Chapter
        n="05"
        kicker="Where they trade"
        toc="Trading"
        headline={`${fmtPct(1 - (num(S.n_mints_10k) ?? 0) / (num(S.n_mints) || 1))} of Solana stock tokens have no pool with over $10k in it.`}
        lead={<Lead card={card("solana-venues")} />}
        more={{ href: "/liquidity", label: "Trading on Solana" }}
      >
        <div className="grid gap-8 lg:grid-cols-2">
          <Figure
            title="Share of volume by venue"
            source={VENUE_SOURCE}
            asOf={as}
            csv={S.csv_by_dex_stock_pairs}
          >
            <VenueShare periods={venuePeriodsList} />
          </Figure>
          <Figure
            title="Most Solana stock tokens have no usable pool"
            sub="Tokens by the liquidity of their deepest pool."
            source="CoinGecko onchain pools per Solana mint"
            asOf={as}
            csv={S.csv_depth}
          >
            <HBarChart data={depth as Record<string, unknown>[]} x="bucket" y="mints" fmt="int" maxLabel={16} />
          </Figure>
        </div>
      </Chapter>

      {/* ------------------------------------------------------------ 06 when */}
      <Chapter
        n="06"
        kicker="When they trade"
        toc="Hours"
        headline={k.offhours_share != null ? `${fmtPct(k.offhours_share)} of Solana stock-token volume trades while the NYSE is closed.` : "When they trade"}
        lead={
          liq.offhours
            ? `The NYSE is open ${fmtPct(openHours)} of the week, yet those hours carry ${fmtPct(openVol)} of the volume.`
            : undefined
        }
        more={{ href: "/liquidity#when", label: "Hour by hour" }}
      >
        {liq.offhours_profile?.length ? (
          <Figure
            title="Volume by hour of the week, US Eastern time"
            sub="Outlined: NYSE regular session."
            source={`CoinGecko onchain pool OHLCV (hourly), top ${fmtInt(liq.offhours?.pools)} Solana pools by volume; NYSE calendar`}
            asOf={as}
            csv={liq.csv_offhours}
          >
            <Heatmap cells={liq.offhours_profile} />
          </Figure>
        ) : (
          <Pending>Needs hourly pool OHLCV.</Pending>
        )}
      </Chapter>

      {/* ------------------------------------------------------------ 06 native */}
      <Chapter
        n="07"
        kicker="Solana-native behaviour"
        toc="Native"
        headline={k.n_quote_pools ? `${fmtInt(k.n_quote_pools)} pools use a tokenized stock as their quote currency.` : "Stocks as quote currency"}
        lead={card("stocks-as-quote")?.sentence ?? undefined}
        more={{ href: "/liquidity#quote", label: "The pools" }}
      >
        {card("stocks-as-quote") && (
          <Figure title="Most used quote stocks, by number of pools" source={card("stocks-as-quote")!.source} asOf={as} csv={card("stocks-as-quote")!.csv}>
            <CardChart chart={card("stocks-as-quote")!.chart as CardChartSpec} />
          </Figure>
        )}
      </Chapter>

      {/* ------------------------------------------------------------ 08 defi */}
      <Chapter
        n="08"
        kicker="Solana DeFi"
        toc="DeFi"
        headline={defi ? `${fmtUsd(defi.supplied_usd)} of tokenized stocks are deposited in Solana lending.` : "Tokenized stocks in Solana lending"}
        lead={
          defi
            ? `${fmtUsd(defi.borrowed_against_usd)} is borrowed against them, at ${apy(defi.borrow_apy)} a year on average, across Kamino, Jupiter Lend and Loopscale.`
            : undefined
        }
        more={{ href: "/defi", label: "DeFi" }}
      >
        {defi && defiProtos.length > 0 ? (
          <Figure title="Deposited and borrowed against, by protocol" source={DEFI_SOURCE} asOf={defiAsOf} csv={D.csv_markets} coingecko={false}>
            <HBarPair
              data={defiProtos}
              x="label"
              fmt="usd"
              series={[
                ["supplied_usd", "Stocks deposited"],
                ["borrowed_against_usd", "Borrowed against them"],
              ]}
            />
          </Figure>
        ) : (
          <Pending>The DeFi collector reads Kamino, Jupiter Lend and Loopscale every six hours.</Pending>
        )}
      </Chapter>

      {/* ------------------------------------------------------------ 09 perps */}
      <Chapter
        n="09"
        kicker="Perps"
        toc="Perps"
        headline={num(perpRatio) !== null ? `Across every chain, perps on the same stocks trade ${fmtX(perpRatio)} their tokenized spot volume.` : "Perps on the same stocks"}
        lead={
          pf
            ? `${fmtPct(pf.onchain_oi_share)} of stock-perp open interest sits on onchain venues. Solana's perp venues (${(pf.solana_venues ?? []).join(", ")}) list ${fmtInt(pf.solana_tickers)} stock perps with ${fmtUsd(pf.solana_oi)} of open interest.`
            : undefined
        }
        more={{ href: "/perps", label: "Perps" }}
      >
        <div className="grid gap-9 lg:grid-cols-[1.2fr_1fr]">
          {card("perps-eat-spot") ? <CardView card={card("perps-eat-spot")!} asOf={as} /> : <Pending>No perp data in this snapshot yet.</Pending>}
          {pf && (
            <StatRow className="content-start sm:!grid-cols-2">
              <Stat label="Stock-perp open interest" value={fmtUsd(pf.oi)} sub={`${fmtX(pf.oi_over_tokenized_mcap)} the tokenized market cap`} />
              <Stat label="Venues listing stock perps" value={fmtInt(pf.venues)} sub={`${fmtInt(pf.onchain_venues)} onchain`} />
              <Stat solana label="Solana perp venues' open interest" value={fmtUsd(pf.solana_oi)} />
              <Stat label="Solana spot against the perp" value={fmtPct(pf.spot_vs_perp_abs_median)} sub="median gap, either side" />
            </StatRow>
          )}
        </div>
      </Chapter>

      {/* ------------------------------------------------------------ 10 context */}
      <Chapter n="10" kicker="Solana in context" toc="Context" headline={contextHeadline} lead={card("holders-vs-volume")?.sentence ?? undefined} more={{ href: "/chains", label: "Solana vs." }}>
        <div className="grid gap-8 lg:grid-cols-2">
          <Figure title="Share of tokenized-stock holders, by chain" source="CoinGecko onchain token info per deployment" asOf={as} csv={ch.csv}>
            <ShareBars rows={chainShare("holders_share")} />
          </Figure>
          <Figure title="Share of DEX liquidity in tokenized stocks, by chain" sub={k.liquidity_rank ? `Solana ranks ${ordinalWord(k.liquidity_rank)} on liquidity.` : undefined} source="CoinGecko onchain token info per deployment" asOf={as} csv={ch.csv}>
            <ShareBars rows={chainShare("dex_liquidity_share")} />
          </Figure>
        </div>
        {moreContext.length > 0 && (
          <div className="mt-9">
            <h3 className="kicker mb-2">More context</h3>
            <ul>
              {moreContext.map((c) => (
                <li key={c.id} className="rule-top grid gap-1 py-4 sm:grid-cols-[14rem_1fr] sm:gap-6">
                  <Link href={`/card/${c.id}`} prefetch={false} className="text-[0.875rem] font-medium text-ink hover:text-solana">
                    {c.title} →
                  </Link>
                  <p className="display text-[1.125rem] leading-snug text-ink-2">{c.sentence}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Chapter>

      {/* ------------------------------------------------------------ 11 newsletter */}
      <Chapter n="11" kicker={`Newsletter${note?.week ? ` · ${note.week}` : ""}`} toc="Newsletter" more={{ href: "/notes", label: "All newsletters" }}>
        {note ? (
          <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
            <div>
              <h2 className="display text-[1.75rem] text-ink">{note.title || note.week}</h2>
              {note.summary && <p className="prose-col mt-2 text-ink-2">{note.summary}</p>}
            </div>
            <Link href={`/notes/${note.week}`} prefetch={false} className="text-[0.9375rem] text-ink underline decoration-rule-strong underline-offset-4 hover:text-solana">
              Read the newsletter →
            </Link>
          </div>
        ) : (
          <Pending>The first newsletter is generated after the next ETL run.</Pending>
        )}
      </Chapter>

      {/* ------------------------------------------------------------ 12 wallet */}
      <Chapter
        n="12"
        kicker="Your wallet"
        toc="Wallet"
        headline="Where does your wallet sit?"
        lead={`Paste a Solana address or connect Phantom (public key only) to see your tokenized stocks, what they are worth, and where you rank${
          k.wallets ? ` among the ${fmtCount(k.wallets)} Solana wallets that hold them` : ""
        }, by value and by stocks held.`}
        more={{ href: "/wallet", label: "Wallet" }}
      >
        <Link
          href="/wallet"
          prefetch={false}
          className="inline-block border border-ink px-5 py-2.5 text-[0.9375rem] text-ink hover:border-solana hover:text-solana"
        >
          Look up a wallet →
        </Link>
      </Chapter>

      {/* ------------------------------------------------------------ 13 method */}
      <Chapter
        n="13"
        kicker="Method"
        toc="Method"
        headline="Every number names its source."
        lead={`Built on the CoinGecko API: ${fmtInt(meta.rwas_stock_etf)} tokenized stocks and ETFs, ${fmtInt(meta.issuer_tokens)} issuer tokens, ${fmtInt(
          meta.solana_mints,
        )} Solana mints and ${fmtInt(meta.solana_pools)} Solana pools, with wallets read from the chain and quotes from Jupiter. Definitions, coverage gaps and live collector status are on the method page.`}
        more={{ href: "/method", label: "Method" }}
      />
    </div>
  );
}
