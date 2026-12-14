import Link from "next/link";
import CardView from "@/components/CardView";
import Heatmap from "@/components/Heatmap";
import { DrillArea, DrillButton } from "@/components/HeroDrill";
import VenueShare from "@/components/VenueShare";
import { CardChart, ForecastChart, HBarChart, HBarPair, TimeSeries, type CardChartSpec } from "@/components/charts";
import { Chapter, Figure, Pending, ShareBars, Stat, StatRow, TableWrap } from "@/components/ui";
import { asOf, getCards, getChains, getForecasts, getLiquidity, getNote, getNoteWeeks, getOverview, getSolana, getWallets, type Card } from "@/lib/data";
import { forecastPoints, unitFmt } from "@/lib/forecast";
import { VENUE_SOURCE, venuePeriods } from "@/lib/venuePeriods";
import { fmtCount, fmtInt, fmtPct, fmtUsd, fmtX, fracWords, num, ordinalWord, signedPct } from "@/lib/format";

export const dynamic = "force-dynamic";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function fmtMonth(d: string) {
  return `${MONTHS[Number(d.slice(5, 7)) - 1] ?? ""} ${d.slice(0, 4)}`;
}

function Lead({ card }: { card?: Card }) {
  return card?.sentence ? <>{card.sentence}</> : null;
}

export default function Home() {
  const S = getSolana();
  const k = S.kpis ?? {};
  const ov = getOverview().kpis ?? {};
  const cards = getCards();
  const card = (id: string) => cards.find((c) => c.id === id && c.status !== "pending" && c.sentence);
  const as = asOf();
  const liq = getLiquidity();
  const F = getForecasts();
  const solFc = (F.series ?? []).filter((s) => s.scope === "solana" && s.status === "ok");
  const holdFc = solFc.find((s) => /holder/i.test(s.name ?? ""));
  const volFc = solFc.find((s) => /volume/i.test(s.name ?? ""));
  const weeks = getNoteWeeks();
  const note = weeks[0] ? getNote(weeks[0]) : null;
  const usedIds = new Set(["sector-mix", "etfs-vs-stocks", "solana-holder-growth", "solana-venues", "amm-gap", "weekend-market", "solana-issuers", "stocks-as-quote", "holders-vs-volume", "perps-eat-spot"]);
  const moreContext = cards.filter((c) => c.scope === "context" && !usedIds.has(c.id) && c.sentence);
  const depth = (S.depth ?? []).map((r) => ({ bucket: r.bucket, mints: num(r.mints) }));
  const issuers = (S.issuers ?? []).filter((r) => (num(r.n_solana) ?? 0) > 0);
  const top = (S.top_tokens ?? []).slice(0, 8);
  const volLead = [...issuers].sort((a, b) => (num(b.dex_volume_share) ?? 0) - (num(a.dex_volume_share) ?? 0))[0];
  const issuerHeadline =
    issuers.length > 1 && volLead && volLead.issuer_name !== issuers[0].issuer_name
      ? `${issuers[0].issuer_name} has the holders; ${volLead.issuer_name} has the trading.`
      : issuers.length
        ? `${issuers[0].issuer_name} leads Solana on holders and trading.`
        : "Issuers on Solana";
  const hb = holdFc ? holdFc.models?.[holdFc.preferred ?? ""]?.backtest : null;
  const hEnd = holdFc ? holdFc.models?.[holdFc.preferred ?? ""]?.forecast?.slice(-1)[0] : null;
  const vb = volFc ? volFc.models?.[volFc.preferred ?? ""]?.backtest : null;

  // ---------------------------------------------------------------- hero drill-down panels
  const openHours = num(k.offhours_hours_share) !== null ? 1 - (num(k.offhours_hours_share) as number) : null;
  const openVol = num(k.offhours_share) !== null ? 1 - (num(k.offhours_share) as number) : null;
  const perHourX = openHours && openVol && openHours < 1 ? openVol / openHours / ((1 - openVol) / (1 - openHours)) : null;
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
  const sectorCard = card("sector-mix");
  const etfCard = card("etfs-vs-stocks");
  const panels = {
    holders: {
      title: `Where tokenized-stock holders are: ${fmtPct(k.holder_share)} on Solana`,
      body: (
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure
            title="Share of tokenized-stock holders, by chain"
            sub="Holders summed token by token across every issuer's tokens on each chain."
            source="CoinGecko onchain token info per deployment"
            asOf={as}
            csv={ch.csv}
          >
            <ShareBars rows={chainShare("holders_share")} />
          </Figure>
          <Figure
            title="Solana's share of holders over time"
            sub="Daily, summed from CoinGecko's per-token holder history. That history does not cover every token, so it can sit a few points away from the snapshot figure."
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
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure title="Share of onchain DEX volume, 24 h, by chain" sub={`Solana ranks ${ordinalWord(k.volume_rank)} on volume.`} source="CoinGecko onchain token info per deployment" asOf={as} csv={ch.csv}>
            <ShareBars rows={chainShare("dex_volume_share")} />
          </Figure>
          <Figure title="Share of holders against share of volume" sub="The chains with the most holders are not the ones with the most trading." source="CoinGecko onchain token info per deployment" asOf={as} csv={ch.csv}>
            <HBarPair data={pairChains as Record<string, unknown>[]} x="chain" series={[["holders_share", "Share of holders"], ["dex_volume_share", "Share of DEX volume"]]} fmt="pct" />
          </Figure>
        </div>
      ),
    },
    wallets: {
      title: k.wallets ? `${fmtCount(k.wallets)} wallets hold Solana stock tokens` : "Holders on Solana",
      body: (
        <div className="grid gap-12 lg:grid-cols-2">
          {walletHist.length >= 7 ? (
            <Figure title="Unique wallets holding Solana stock tokens, daily" source="Solana token accounts via Helius" asOf={as} csv={W?.csv_history}>
              <TimeSeries data={walletHist as Record<string, unknown>[]} series={[{ key: "wallets", name: "Wallets" }]} fmt="int" height={240} />
            </Figure>
          ) : (
            <Figure
              title="Holder positions on Solana, daily"
              sub={`The daily count of unique wallets started on ${walletHist[0]?.d ?? "the latest scan"}, so the longer trend uses holder positions (one wallet holding one token): ${signedPct(k.holders_30d_change)} in 30 days.`}
              source="CoinGecko onchain holders_chart per Solana mint"
              asOf={as}
              csv={card("solana-holder-growth")?.csv}
            >
              <TimeSeries data={(S.holder_series ?? []) as Record<string, unknown>[]} series={[{ key: "holders", name: "Holder positions" }]} fmt="int" height={240} months />
            </Figure>
          )}
          <div className="grid gap-10">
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
        <div className="grid gap-12 lg:grid-cols-[1.5fr_1fr]">
          <Figure title="Solana DEX volume in stock tokens, by week" sub="Complete weeks, summed from daily pool volume." source="CoinGecko onchain pool OHLCV (daily), Solana stock-token pools" asOf={as} csv={liq.csv_venue_daily}>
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
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure title="Solana tokens, by issuer" sub={`${fmtInt(k.n_mints)} Solana tokens in all; one stock can have several issuers' tokens.`} source="CoinGecko /rwas/{id} tokens" asOf={as} csv={S.csv_issuers}>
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
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure title="Solana stock tokens by the liquidity of their deepest pool" sub={`${fmtInt(S.n_mints_10k)} of ${fmtInt(S.n_mints)} tokens have a pool with $10k or more.`} source="CoinGecko onchain pools per Solana mint" asOf={as} csv={S.csv_depth}>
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
        <div className="grid gap-12 lg:grid-cols-[1fr_1fr]">
          <Figure
            title="Share of volume against share of the week's hours"
            sub={
              perHourX
                ? `An hour with the NYSE open sees about ${fmtX(perHourX)} the volume of an hour with it closed. Closed hours still carry most of the dollars because there are so many more of them.`
                : undefined
            }
            source={`CoinGecko onchain pool OHLCV (hourly), top ${fmtInt(liq.offhours?.pools)} Solana pools by volume, ${liq.offhours?.window_start ?? ""} to ${liq.offhours?.window_end ?? ""}; NYSE calendar`}
            asOf={as}
            csv={liq.csv_offhours}
          >
            <HBarPair data={sessionRows} x="session" series={[["volume", "Share of volume"], ["hours", "Share of hours"]]} fmt="pct" />
          </Figure>
          <Figure title="Volume by hour of the week, US Eastern time" sub="Outlined cells are the NYSE regular session." source="CoinGecko onchain pool OHLCV (hourly)" asOf={as} csv={liq.csv_offhours}>
            <Heatmap cells={liq.offhours_profile ?? []} />
          </Figure>
        </div>
      ),
    },
  };

  return (
    <div>
      {/* ------------------------------------------------------------ hero */}
      <header className="pb-12 sm:pb-16">
        <div className="kicker mb-5">BasisPoint Atlas · Snapshot {as ?? "n/a"}</div>
        <h1 className="display max-w-[16ch] text-[2.75rem] text-ink sm:text-[4.25rem]">Tokenized stocks on Solana</h1>
        <p className="standfirst prose-col mt-5">Who holds them, where and when they trade, which issuers lead, and where it is heading.</p>

        <DrillArea panels={panels}>
          <div className="mt-12 grid gap-10 border-t border-ink pt-8 md:grid-cols-[1.1fr_1fr] md:gap-16">
            <div>
              <div className="flex items-start gap-6 sm:gap-10">
                <DrillButton id="holders" className="max-w-[12rem]">
                  <div className="display text-[4rem] leading-none text-solana sm:text-[5.5rem]">{fmtPct(k.holder_share)}</div>
                  <div className="mt-2 text-[0.875rem] leading-snug text-ink-2">of all tokenized-stock holders, on every chain, are on Solana</div>
                </DrillButton>
                <div className="pt-10 text-[1.5rem] text-ink-3 display italic sm:pt-14">vs</div>
                <DrillButton id="volume" className="max-w-[12rem]">
                  <div className="display text-[4rem] leading-none text-green sm:text-[5.5rem]">{fmtPct(k.dex_volume_share)}</div>
                  <div className="mt-2 text-[0.875rem] leading-snug text-ink-2">of all onchain DEX trading in tokenized stocks happens on Solana</div>
                </DrillButton>
              </div>
              <p className="display mt-6 max-w-[34ch] text-[1.375rem] leading-snug text-ink">
                {k.holders_rank === 1
                  ? "Solana holds more tokenized-stock holders than any other chain"
                  : `Solana has the ${ordinalWord(k.holders_rank)}-largest share of tokenized-stock holders`}
                , but carries {(num(k.dex_volume_share) ?? 0) < (num(k.holder_share) ?? 0) ? "only " : ""}
                {fracWords(k.dex_volume_share)} of the onchain trading.
              </p>
              <p className="caption mt-3 max-w-[60ch]">
                Shares across {fmtInt(ov.n_chains)} chains. Holders are counted token by token, as CoinGecko reports them, so a wallet holding five tokens counts five
                times ({fmtCount(k.holder_positions)} &ldquo;holder positions&rdquo; on Solana)
                {k.wallets ? `; counted once each from the chain, ${fmtCount(k.wallets)} unique Solana wallets hold them` : ""}. {fmtPct(k.dex_liquidity_share)} of DEX
                liquidity sits on Solana.
              </p>
            </div>
            <StatRow className="content-start sm:!grid-cols-2">
              <DrillButton id="wallets">
                {k.wallets ? (
                  <Stat label="Wallets holding Solana stock tokens" value={fmtCount(k.wallets)} sub={`${fmtCount(k.holder_positions)} holder positions, ${signedPct(k.holders_30d_change)} in 30 days`} solana />
                ) : (
                  <Stat label="Holder positions on Solana" value={fmtCount(k.holder_positions)} sub={k.holders_30d_change != null ? `${signedPct(k.holders_30d_change)} in 30 days` : undefined} solana />
                )}
              </DrillButton>
              <DrillButton id="dexvol">
                <Stat label="Solana DEX volume, 24 h" value={fmtUsd(k.dex_volume_24h)} sub={`DEX liquidity ${fmtUsd(k.dex_liquidity)}`} />
              </DrillButton>
              <DrillButton id="stocks">
                <Stat label="Stocks with a Solana token" value={fmtInt(k.stocks_with_token)} sub={`of ${fmtInt(k.n_stocks)} tokenized stocks; ${fmtInt(k.n_mints)} Solana tokens`} />
              </DrillButton>
              <DrillButton id="pools">
                <Stat label="Pools with $10k+ liquidity" value={fmtInt(k.pools_10k)} sub={`${fmtInt(k.mints_10k)} of ${fmtInt(k.n_mints)} tokens have one`} />
              </DrillButton>
              <DrillButton id="offhours">
                <Stat
                  label="Volume traded while the NYSE is closed"
                  value={fmtPct(k.offhours_share)}
                  sub={
                    openHours != null && openVol != null
                      ? `The NYSE is open only ${fmtPct(openHours)} of the week, yet those hours carry ${fmtPct(openVol)} of volume`
                      : undefined
                  }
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
        headline={k.wallets ? `${fmtInt(k.wallets)} wallets hold tokenized stocks on Solana.` : k.holders_30d_change != null ? `Holder positions on Solana ${(num(k.holders_30d_change) ?? 0) >= 0 ? "rose" : "fell"} ${fmtPct(Math.abs(num(k.holders_30d_change) ?? 0))} in thirty days.` : "Who holds them"}
        lead={`${fmtCount(k.holder_positions)} holder positions across ${fmtInt(S.tokens_with_holders)} Solana stock tokens. ${fmtInt(S.tokens_over_1k_holders)} tokens have more than a thousand holders, and the ten most-held take ${fmtPct(S.holders_top10_tokens_share)} of all positions.${k.wallets ? ` Of the wallets, ${fmtCount(k.wallets_2plus)} hold two or more different stocks and ${fmtCount(k.wallets_1k)} hold $1,000 or more.` : ""}`}
        more={{ href: "/holders", label: "Holders" }}
      >
        <div className="grid gap-12 lg:grid-cols-[1.5fr_1fr]">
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

      {/* ------------------------------------------------------------ 02 sectors */}
      <Chapter
        n="02"
        kicker="What they hold"
        headline={sectorCard?.title ?? "What holders hold, by sector"}
        lead={sectorCard?.sentence ?? undefined}
        more={{ href: "/sectors", label: "Sectors" }}
      >
        {sectorCard || etfCard ? (
          <div className="grid gap-12 lg:grid-cols-2">
            {sectorCard && (
              <Figure title="Holders against value, by sector" sub="Single stocks; pre-IPO and crypto-linked companies as their own groups." source={sectorCard.source} asOf={as} csv={sectorCard.csv}>
                <CardChart chart={sectorCard.chart as CardChartSpec} />
              </Figure>
            )}
            {etfCard && (
              <Figure title={etfCard.title ?? "ETFs against single stocks"} sub={etfCard.sentence ?? undefined} source={etfCard.source} asOf={as} csv={etfCard.csv}>
                <CardChart chart={etfCard.chart as CardChartSpec} />
              </Figure>
            )}
          </div>
        ) : (
          <Pending>Needs sector labels.</Pending>
        )}
      </Chapter>

      {/* ------------------------------------------------------------ 03 where */}
      <Chapter
        n="03"
        kicker="Where they trade"
        headline={`${fmtPct(1 - (num(S.n_mints_10k) ?? 0) / (num(S.n_mints) || 1))} of Solana stock tokens have no pool with over $10k in it.`}
        lead={<Lead card={card("solana-venues")} />}
        more={{ href: "/liquidity", label: "Trading on Solana" }}
      >
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure
            title="Share of volume by venue"
            sub="Pools where the stock token is the base asset (against USDC, SOL and the like). Prop AMMs quote from one market maker's own price feed; order books match bids and asks onchain."
            source={VENUE_SOURCE}
            asOf={as}
            csv={S.csv_by_dex_stock_pairs}
          >
            <VenueShare periods={venuePeriodsList} />
          </Figure>
          <Figure
            title="Most Solana stock tokens have no usable pool"
            sub={`Solana tokens by the liquidity of their deepest pool. ${fmtInt(S.n_mints_10k)} of ${fmtInt(S.n_mints)} have a pool with $10k or more.`}
            source="CoinGecko onchain pools per Solana mint"
            asOf={as}
            csv={S.csv_depth}
          >
            <HBarChart data={depth as Record<string, unknown>[]} x="bucket" y="mints" fmt="int" maxLabel={16} />
          </Figure>
        </div>
        {card("amm-gap") && (
          <p className="display mt-10 max-w-[44ch] border-l-2 border-solana pl-5 text-[1.375rem] leading-snug text-ink">{card("amm-gap")!.sentence}</p>
        )}
      </Chapter>

      {/* ------------------------------------------------------------ 04 when */}
      <Chapter
        n="04"
        kicker="When they trade"
        headline={k.offhours_share != null ? `${fmtPct(k.offhours_share)} of Solana stock-token volume trades while the NYSE is closed.` : "When they trade"}
        lead={
          liq.offhours
            ? `The NYSE is open for only ${fmtPct(openHours)} of the week's hours, yet those hours carry ${fmtPct(openVol)} of the volume${perHourX ? `: an open hour sees about ${fmtX(perHourX)} the trading of a closed one` : ""}. Most dollars still change hands while it is shut, because most hours are shut hours. Weekends took ${fmtPct(
                k.weekend_share,
              )} of volume in ${fmtPct(k.weekend_hours_share)} of the time (${liq.offhours.window_start} to ${liq.offhours.window_end}).`
            : undefined
        }
        more={{ href: "/liquidity#when", label: "Hour by hour" }}
      >
        {liq.offhours_profile?.length ? (
          <Figure
            title="Volume by hour of the week, US Eastern time"
            sub="Outlined cells are the NYSE regular session."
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

      {/* ------------------------------------------------------------ 05 issuers */}
      <Chapter
        n="05"
        kicker="Issuers on Solana"
        headline={issuerHeadline}
        lead={<Lead card={card("solana-issuers")} />}
        more={{ href: "/issuers", label: "Issuers" }}
      >
        <Figure source="CoinGecko /rwas/{id} tokens, onchain token info and pools per Solana mint" asOf={as} csv={S.csv_issuers}>
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Issuer</th>
                  <th className="num">Solana tokens</th>
                  <th className="num">Holder positions</th>
                  <th className="num">Share of holders</th>
                  <th className="num">DEX volume 24 h</th>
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
                    <td className="num">{fmtUsd(r.dex_volume_solana)}</td>
                    <td className="num">{fmtPct(r.dex_volume_share)}</td>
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
      </Chapter>

      {/* ------------------------------------------------------------ 06 native */}
      <Chapter
        n="06"
        kicker="Solana-native behaviour"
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

      {/* ------------------------------------------------------------ 07 context */}
      <Chapter n="07" kicker="Solana in context" headline={`Across every chain, perps on the same stocks trade ${fmtX(ov.perp_spot_ratio)} their tokenized spot volume.`} more={{ href: "/chains", label: "Solana vs other chains" }}>
        <div className="grid gap-14 lg:grid-cols-2">
          {card("holders-vs-volume") && <CardView card={card("holders-vs-volume")!} asOf={as} />}
          {card("perps-eat-spot") && <CardView card={card("perps-eat-spot")!} asOf={as} />}
        </div>
        {moreContext.length > 0 && (
          <div className="mt-14">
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
        <p className="caption mt-6">
          All chains, for scale: tokenized stocks worth {fmtUsd(ov.stock_mcap)} across {fmtInt(ov.n_chains)} chains and {fmtInt(ov.n_issuers)} issuers.
        </p>
      </Chapter>

      {/* ------------------------------------------------------------ 08 forecasts */}
      <Chapter
        n="08"
        kicker="Forecasts"
        headline={
          holdFc && hEnd
            ? `By ${fmtMonth(hEnd.d)}, Solana holder positions land between ${fmtCount(hEnd.p10)} and ${fmtCount(hEnd.p90)} in four cases out of five.`
            : "Forecasts"
        }
        lead={
          hb ? (
            <>
              A Bass adoption curve fitted to weekly holder positions. Tested on the last {hb.weeks ?? 8} weeks it never saw, its median path was off by {fmtPct(hb.mape, 1)}
              {vb ? (
                <>
                  . Weekly DEX volume is far noisier: the same test missed by {fmtPct(vb.mape, 0)}, so its range is wide and shown only as a trend.
                </>
              ) : (
                "."
              )}
            </>
          ) : undefined
        }
        more={{ href: "/forecasts", label: "Forecasts and backtests" }}
      >
        {holdFc ? (
          <Figure source="CoinGecko onchain holders_chart per Solana mint, weekly" asOf={as}>
            <ForecastChart points={forecastPoints(holdFc)} fmt={unitFmt(holdFc.unit)} />
          </Figure>
        ) : (
          <Pending>Needs at least 16 weeks of holder history.</Pending>
        )}
      </Chapter>

      {/* ------------------------------------------------------------ note */}
      <section className="mt-6 border-t border-ink pt-8">
        <div className="kicker mb-3">Weekly note · {note?.week ?? "pending"}</div>
        {note ? (
          <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
            <div>
              <h2 className="display text-[1.75rem] text-ink">{note.title || note.week}</h2>
              {note.summary && <p className="prose-col mt-2 text-ink-2">{note.summary}</p>}
            </div>
            <Link href={`/notes/${note.week}`} prefetch={false} className="text-[0.9375rem] text-ink underline decoration-rule-strong underline-offset-4 hover:text-solana">
              Read the note →
            </Link>
          </div>
        ) : (
          <Pending>The first weekly note is generated after the next ETL run.</Pending>
        )}
      </section>
    </div>
  );
}
