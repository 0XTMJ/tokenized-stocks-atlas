import type { Metadata } from "next";
import { HBarChart, HBarPair, TimeSeries } from "@/components/charts";
import { Figure, LeadFigure, PageHeader, Pending, Section, HeroBlock, Stat, StatRow, TableWrap } from "@/components/ui";
import { asOf, getCards, getChains, getIssuerControls, getIssuerGap, getIssuers, getSolana, type IssuerControlRow, type Row } from "@/lib/data";
import { chainColor, issuerColor } from "@/lib/colors";
import { fmtCount, fmtInt, fmtNum, fmtPct, fmtUsd, num } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Issuers on Solana",
  description: "xStocks, Backpack, Ondo and the rest on Solana: tokens, holders, DEX volume and liquidity per issuer. All issuers on all chains as context.",
};

/** +0.03% / −0.04% */
function fmtSignedPct(v: unknown): string {
  const n = num(v);
  if (n === null) return "n/a";
  const p = n * 100;
  if (Math.abs(p) < 0.005) return "0.00%";
  return `${p > 0 ? "+" : "−"}${Math.abs(p).toFixed(2)}%`;
}

/** One cell of the powers matrix: Yes / No / share of the issuer's mints, with who holds the key underneath. */
function PowerCell({ r, p, kind }: { r: IssuerControlRow; p: keyof IssuerControlRow; kind?: boolean }) {
  const v = num(r[p]);
  const k = kind ? (r[`${String(p)}_kind` as keyof IssuerControlRow] as string | null | undefined) : null;
  const keys = kind ? num(r[`${String(p)}_keys` as keyof IssuerControlRow]) : null;
  if (v === null) return <td className="text-ink-3">n/a</td>;
  return (
    <td className={v > 0 ? "" : "text-ink-3"}>
      {v >= 0.9995 ? "Yes" : v <= 0.0005 ? "No" : fmtPct(v)}
      {v > 0 && k && (
        <div className="text-[0.6875rem] leading-tight text-ink-3" title={keys != null ? `${fmtInt(keys)} distinct key${keys === 1 ? "" : "s"} across its mints` : undefined}>
          {k.toLowerCase()}
          {keys != null && keys > 1 ? ` · ${fmtInt(keys)} keys` : ""}
        </div>
      )}
    </td>
  );
}

export default function IssuersPage() {
  const S = getSolana();
  const { rows, csv, hhi_mcap } = getIssuers();
  const as = asOf();
  const card = getCards().find((c) => c.id === "solana-issuers");
  const sol = (S.issuers ?? []).filter((r) => (num(r.n_solana) ?? 0) > 0);
  const ondo = sol.find((r) => (r.issuer_name ?? "").startsWith("Ondo"));
  // all Solana trading (pools, venues CoinGecko misses, Ondo's RFQ fills) when the build has it; else pool volume
  const hasVol = sol.some((r) => num(r.volume_solana) !== null);
  const volShareKey = hasVol ? "volume_share" : "dex_volume_share";
  const chartRows = sol.filter((r) => (num(r.holders_share) ?? 0) > 0.005 || (num(r[volShareKey]) ?? 0) > 0.005);
  const lead = sol[0];
  const hasJup = sol.some((r) => num(r.jup_volume_solana) !== null);
  const hasRfq = sol.some((r) => num(r.rfq_volume_24h) !== null);
  const hasArcher = sol.some((r) => (num(r.archer_markets) ?? 0) > 0);
  const sorted = [...rows].sort((a, b) => (num(b.market_cap) ?? 0) - (num(a.market_cap) ?? 0) || (num(b.n_tokens) ?? 0) - (num(a.n_tokens) ?? 0));
  const totalTokens = rows.reduce((a, r) => a + (num(r.n_tokens) ?? 0), 0);
  const G = getIssuerGap();
  const gapCard = getCards().find((c) => c.id === "issuer-gap");
  const gapRows = (G.assets ?? [])
    .filter((r) => !r.pre_ipo && (num(r.n_solana) ?? 0) >= 2)
    .slice(0, 15)
    .map((r) => ({ label: r.symbol ?? r.rwa_id, gap_solana: r.gap_solana, gap: r.gap }));
  const gapIssuers = (G.issuers ?? []).filter((r) => (num(r.stocks) ?? 0) >= 5);
  const gapHist = G.history ?? [];
  const K = getIssuerControls();
  const ks = K.summary;
  const ctlCard = getCards().find((c) => c.id === "issuer-controls");
  const ctlRows = (K.powers ?? [])
    .filter((p) => p.key !== "transfer_hook")
    .map((p) => ({ label: p.label, holders_pct: (ks?.[p.key as keyof NonNullable<typeof ks>] as { holders_pct?: number } | undefined)?.holders_pct ?? null }))
    .filter((r) => r.holders_pct !== null)
    .sort((a, b) => (b.holders_pct ?? 0) - (a.holders_pct ?? 0));

  // Ondo: a top-three issuer by value on every chain, a small one by Solana holders; its Solana trading is RFQ.
  const ondoAll = rows.find((r) => (r.issuer_name ?? "").startsWith("Ondo"));
  const ondoFlow = S.ondo_flow?.summary ?? {};
  const ch = getChains();
  const netName = Object.fromEntries(ch.rows.map((r) => [r.network, r.network_name ?? r.network]));
  const ondoChains = ch.mix
    .filter((m) => (m.issuer_name ?? "").startsWith("Ondo") && (num(m.holders) ?? 0) > 0)
    .sort((a, b) => (num(b.holders) ?? 0) - (num(a.holders) ?? 0))
    .map((m) => ({ chain: netName[m.network ?? ""] ?? m.network, holders: num(m.holders), color: chainColor(m.network) }));
  const ondoSolShare = num(ondo?.holders_solana) !== null && num(ondoAll?.holders) ? (num(ondo?.holders_solana) as number) / (num(ondoAll?.holders) as number) : null;
  const ondoMcapRank = ondoAll ? 1 + sorted.filter((r) => (num(r.market_cap) ?? 0) > (num(ondoAll.market_cap) ?? 0)).length : null;

  return (
    <div>
      <PageHeader
        kicker="02 · Issuers on Solana"
        title="Who issues tokenized stocks on Solana"
        lead={`${fmtInt(sol.length)} issuers have Solana stock tokens, so the same stock can trade as several unrelated tokens.`}
      />

      {lead && (
        <HeroBlock cols={4} lead={<LeadFigure value={fmtPct(lead.holders_share)} label={`of Solana holder positions are in ${lead.issuer_name} tokens`} />}>
            {sol.slice(0, 4).map((r) => (
              <Stat
                key={r.issuer_name ?? ""}
                label={r.issuer_name ?? ""}
                value={fmtInt(r.n_solana)}
                sub={`tokens · ${fmtPct(r[volShareKey])} of volume`}
              />
            ))}
        </HeroBlock>
      )}

      <Section toc="Holders vs trading" title="Holders against trading" lead={card?.sentence ?? undefined}>
        {sol.length ? (
          <div className="grid gap-12 lg:grid-cols-2">
            <Figure
              title={`Share of Solana holder positions and of ${hasVol ? "trading" : "DEX volume"}`}
              source={`CoinGecko onchain token info and tokens/multi per Solana mint${hasVol ? "; Jupiter Tokens API; Ondo's mint program" : ""}`}
              asOf={as}
              csv={S.csv_issuers}
            >
              <HBarPair
                data={chartRows as Row[]}
                x="issuer_name"
                series={[
                  ["holders_share", "Share of holder positions"],
                  [volShareKey, hasVol ? "Share of Solana trading (24 h)" : "Share of DEX volume (24 h)"],
                ]}
                fmt="pct"
              />
            </Figure>
            <Figure title="Solana tokens, and how many have a $10k pool" source="CoinGecko onchain pools per Solana mint" asOf={as} csv={S.csv_issuers}>
              <HBarPair
                data={sol as Row[]}
                x="issuer_name"
                series={[
                  ["n_solana", "Solana tokens"],
                  ["with_10k_pool", "With a $10k+ pool"],
                ]}
                fmt="int"
              />
            </Figure>
          </div>
        ) : (
          <Pending>No Solana issuer data in this snapshot.</Pending>
        )}
      </Section>

      {ondoAll && ondo && (
        <Section
          id="ondo"
          toc="Ondo"
          title="Ondo: large everywhere, small in Solana wallets"
          lead={
            <>
              Ondo is the {ondoMcapRank === 1 ? "largest" : ondoMcapRank === 2 ? "second-largest" : ondoMcapRank === 3 ? "third-largest" : `${ondoMcapRank}th-largest`} issuer by tokenized value
              ({fmtUsd(ondoAll.market_cap)}, {fmtPct(ondoAll.mcap_share)} of the market), but only {fmtPct(ondoSolShare)} of its holder positions are on Solana. On Solana its tokens
              trade by request for quote rather than in pools.
            </>
          }
        >
          <div className="grid gap-12 lg:grid-cols-[1fr_1fr]">
            <div className="grid grid-cols-2 content-start gap-x-6 gap-y-7">
              <Stat label="Market cap, all chains" value={fmtUsd(ondoAll.market_cap)} sub={`${fmtPct(ondoAll.mcap_share)} of tokenized stocks`} />
              <Stat label="Holder positions, all chains" value={fmtCount(ondoAll.holders)} sub={`${fmtInt(ondoAll.n_tokens)} tokens on ${fmtInt(ondoAll.n_chains)} chains`} />
              <Stat solana label="Holder positions on Solana" value={fmtCount(ondo.holders_solana)} sub={`${fmtPct(ondo.holders_share)} of Solana positions`} />
              <Stat solana label="Solana tokens" value={fmtInt(ondo.n_solana)} sub={`the most of any issuer · ${fmtInt(ondo.with_10k_pool)} with a $10k pool`} />
              <Stat solana label="RFQ fills, average weekday" value={num(ondoFlow.usd_weekday_avg) !== null ? fmtUsd(ondoFlow.usd_weekday_avg) : "n/a"} sub={`against ${fmtUsd(ondo.dex_volume_solana)} in pools, 24 h`} />
              <Stat label="Volume, all chains, 24 h" value={fmtUsd(ondoAll.volume)} sub="mostly centralised exchanges, Ethereum and BNB Chain" />
            </div>
            <Figure title="Ondo holder positions by chain" source="CoinGecko onchain token info per deployment" asOf={as} csv={ch.csv_mix}>
              {ondoChains.length ? <HBarChart data={ondoChains as Row[]} x="chain" y="holders" fmt="int" colorKey="color" maxLabel={14} /> : <Pending>No holder counts by chain yet.</Pending>}
            </Figure>
          </div>
          <p className="caption mt-4 max-w-[72ch]">
            Solana holder counts checked against Jupiter&apos;s (NVDAon 2,504 vs 2,503 here). Holder counts on some EVM chains are incomplete in CoinGecko&apos;s onchain data, so
            Ondo&apos;s all-chain total is a floor.
          </p>
        </Section>
      )}

      <Section toc="Every issuer" title="Every issuer on Solana">
        <Figure source="CoinGecko /rwas/{id} tokens, onchain token info and pools per Solana mint" asOf={as} csv={S.csv_issuers}>
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Issuer</th>
                  <th className="num">Solana tokens</th>
                  <th className="num">Holder positions</th>
                  <th className="num">Share</th>
                  {hasVol && <th className="num">Volume 24 h</th>}
                  {hasVol && <th className="num">Share</th>}
                  <th className="num">{hasVol ? "In pools 24 h" : "DEX volume 24 h"}</th>
                  {!hasVol && <th className="num">Share</th>}
                  <th className="num">DEX liquidity</th>
                  <th className="num">Share</th>
                  <th className="num">Any pool</th>
                  <th className="num">$10k+ pool</th>
                  {hasJup && <th className="num">Jupiter 24 h</th>}
                  {hasRfq && <th className="num">RFQ fills 24 h</th>}
                  {hasArcher && <th className="num">Archer markets</th>}
                </tr>
              </thead>
              <tbody>
                {sol.map((r) => (
                  <tr key={r.issuer_name ?? ""}>
                    <td>{r.issuer_name}</td>
                    <td className="num">{fmtInt(r.n_solana)}</td>
                    <td className="num">{fmtInt(r.holders_solana)}</td>
                    <td className="num text-ink-2">{fmtPct(r.holders_share)}</td>
                    {hasVol && <td className="num">{fmtUsd(r.volume_solana)}</td>}
                    {hasVol && <td className="num text-ink-2">{fmtPct(r.volume_share)}</td>}
                    <td className="num">{fmtUsd(r.dex_volume_solana)}</td>
                    {!hasVol && <td className="num text-ink-2">{fmtPct(r.dex_volume_share)}</td>}
                    <td className="num">{fmtUsd(r.dex_liquidity_solana)}</td>
                    <td className="num text-ink-2">{fmtPct(r.dex_liquidity_share)}</td>
                    <td className="num">{fmtInt(r.with_any_pool)}</td>
                    <td className="num">{fmtInt(r.with_10k_pool)}</td>
                    {hasJup && <td className="num">{fmtUsd(r.jup_volume_solana)}</td>}
                    {hasRfq && <td className={`num ${num(r.rfq_volume_24h) !== null ? "" : "text-ink-3"}`}>{num(r.rfq_volume_24h) !== null ? fmtUsd(r.rfq_volume_24h) : "n/a"}</td>}
                    {hasArcher && <td className={`num ${num(r.archer_markets) ? "" : "text-ink-3"}`}>{fmtInt(r.archer_markets)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Figure>
        {(hasJup || hasRfq) && (
          <p className="caption mt-4 max-w-[70ch]">
            {hasVol
              ? "Volume 24 h is all Solana trading: the larger of Jupiter's count and pool volume plus RFQ fills, so nothing is counted twice. "
              : ""}
            {hasVol ? "In pools" : "DEX volume"} is CoinGecko&apos;s pool volume; Jupiter 24 h also counts prop AMMs and order books.
            {hasRfq &&
              ` Ondo's RFQ fills are counted from its mint program${num(ondo?.rfq_volume_weekday_avg) !== null ? `: about ${fmtUsd(ondo?.rfq_volume_weekday_avg)} on an average weekday` : ""}.`}
          </p>
        )}
      </Section>


      {ks && (
        <Section id="controls" toc="Issuer powers" title="What the issuer can do to your tokens" lead={ctlCard?.sentence ?? undefined}>
          <StatRow className="mb-10">
            <Stat solana label="Holdings the issuer can move or burn" value={fmtPct(ks.permanent_delegate?.holders_pct)} sub={`${fmtInt(ks.permanent_delegate?.mints)} of ${fmtInt(ks.mints)} mints have a permanent delegate`} />
            <Stat label="Holdings the issuer can freeze" value={fmtPct(ks.freeze?.holders_pct)} sub={`${fmtInt(ks.freeze?.mints)} mints`} />
            <Stat label="Holdings with a transfer fee" value={fmtPct(ks.transfer_fee?.holders_pct)} sub={`${fmtInt(ks.transfer_fee?.mints)} mints, up to ${num(ks.fee_bps_max) != null ? `${(num(ks.fee_bps_max)! / 100).toString()}%` : "n/a"} per transfer`} />
            <Stat label="Tokens paused right now" value={fmtInt(ks.paused_now)} sub={`as of ${String(ks.as_of ?? "").slice(0, 16).replace("T", " ")} UTC`} />
          </StatRow>
          <div className="grid gap-12 lg:grid-cols-[1fr_1.6fr]">
            <Figure
              title="Share of Solana stock-token holdings under each power"
              source="Solana RPC: every stock mint account; holders from CoinGecko onchain"
              asOf={as}
              csv={K.csv_mints}
            >
              <HBarChart data={ctlRows as Row[]} x="label" y="holders_pct" fmt="pct" maxLabel={19} />
            </Figure>
            <Figure
              title="Powers by issuer"
              sub="Yes: every one of the issuer's mints. Under each: who holds the key."
              source="Solana RPC getMultipleAccounts (jsonParsed mint accounts and the authority accounts)"
              asOf={as}
              csv={K.csv}
            >
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Issuer</th>
                      <th className="num">Mints</th>
                      <th className="num">Holdings</th>
                      <th>Move or burn</th>
                      <th>Freeze</th>
                      <th>Pause</th>
                      <th>Mint</th>
                      <th>Transfer fee</th>
                      <th>Allowlist</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(K.issuers ?? []).map((r) => (
                      <tr key={r.issuer}>
                        <td className="max-w-[12rem] truncate" title={r.issuer}>
                          {r.issuer}
                        </td>
                        <td className="num">{fmtInt(r.mints)}</td>
                        <td className="num">{fmtInt(r.holders)}</td>
                        <PowerCell r={r} p="permanent_delegate" kind />
                        <PowerCell r={r} p="freeze" kind />
                        <PowerCell r={r} p="pause" kind />
                        <PowerCell r={r} p="mint" kind />
                        <td className={(num(r.transfer_fee) ?? 0) > 0 ? "" : "text-ink-3"}>
                          {(num(r.transfer_fee) ?? 0) > 0
                            ? `${num(r.fee_bps_min) === num(r.fee_bps_max) ? "" : `${(num(r.fee_bps_min)! / 100).toString()}–`}${(num(r.fee_bps_max)! / 100).toString()}%${(num(r.transfer_fee) ?? 0) < 0.9995 ? ` (${fmtPct(r.transfer_fee)})` : ""}`
                            : "No"}
                        </td>
                        <td className={(num(r.default_frozen) ?? 0) > 0 ? "" : "text-ink-3"}>{(num(r.default_frozen) ?? 0) >= 0.9995 ? "Yes" : (num(r.default_frozen) ?? 0) > 0 ? fmtPct(r.default_frozen) : "No"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Figure>
          </div>
          <p className="caption mt-4">
            A permanent delegate can move or burn tokens in any account without the holder&rsquo;s signature.
          </p>
        </Section>
      )}

      {G.summary && (
        <Section toc="Price gaps" title="Same stock, different issuer: how far apart are the prices?" lead={gapCard?.sentence ?? undefined}>
          <div className="grid gap-12 lg:grid-cols-2">
            <Figure
              title="Gap between the cheapest and dearest Solana issuer"
              sub="Price per share; tokens trading $10k+ in 24 h."
              source="CoinGecko /coins/markets (issuer-token prices); Token-2022 multipliers via Jupiter"
              asOf={as}
              csv={G.csv}
            >
              <HBarChart data={gapRows as Row[]} x="label" y="gap_solana" fmt="pct2" />
            </Figure>
            <Figure
              title="Is an issuer usually cheaper or dearer?"
              sub="Each issuer's token against the stock's median issuer price."
              source="CoinGecko /coins/markets"
              asOf={as}
              csv={G.csv_issuers}
            >
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Issuer</th>
                      <th className="num">Stocks</th>
                      <th className="num">Median vs others</th>
                      <th className="num">Typical distance</th>
                      <th className="num">Cheapest</th>
                      <th className="num">Dearest</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gapIssuers.map((r) => (
                      <tr key={r.issuer_name ?? ""} className={r.solana ? "solana-row" : ""}>
                        <td className="max-w-[14rem] truncate" title={r.issuer_name ?? ""}>
                          {r.issuer_name}
                        </td>
                        <td className="num">{fmtInt(r.stocks)}</td>
                        <td className="num">{fmtSignedPct(r.median_dev)}</td>
                        <td className="num text-ink-2">{fmtPct(r.mean_abs_dev, 2)}</td>
                        <td className="num">{fmtInt(r.cheapest)}</td>
                        <td className="num">{fmtInt(r.dearest)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Figure>
          </div>
          {gapHist.length >= 4 && (
            <Figure
              className="mt-12"
              title="Median gap over time"
              sub="Cheapest against dearest issuer, median across stocks."
              source="CoinGecko /coins/markets"
              asOf={as}
              csv={G.csv_history}
            >
              <TimeSeries
                data={gapHist as Row[]}
                xKey="t"
                fmt="pct2"
                series={[
                  { key: "solana_median_gap", name: "Solana issuers" },
                  { key: "median_gap", name: "All issuers" },
                ]}
              />
            </Figure>
          )}
          <p className="caption mt-4">Pre-IPO tokens are left out of the medians.</p>
        </Section>
      )}

      <Section kicker="Context" toc="All chains" title="All issuers, all chains" lead={`${fmtInt(rows.length)} issuers and ${fmtInt(totalTokens)} issuer tokens across every chain; market-cap concentration (HHI) ${hhi_mcap != null ? fmtNum(hhi_mcap, 0) : "n/a"} of 10,000.`}>
        <div className="grid gap-12 lg:grid-cols-[1fr_2fr]">
          <Figure title="Tokenized market cap by issuer" source="CoinGecko /rwas/{id}?tokens=true" asOf={as} csv={csv}>
            <HBarChart data={sorted.filter((r) => (num(r.market_cap) ?? 0) > 0).slice(0, 12).map((r) => ({ ...r, color: issuerColor(r.issuer_name) })) as Row[]} x="issuer_name" y="market_cap" fmt="usd" maxLabel={18} colorKey="color" />
          </Figure>
          <Figure source="CoinGecko /rwas, onchain token info and pools" asOf={as} csv={csv}>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Issuer</th>
                    <th className="num">Tokens</th>
                    <th className="num">Market cap</th>
                    <th className="num">Share</th>
                    <th className="num">Volume 24 h</th>
                    <th className="num">Chains</th>
                    <th className="num">Holders</th>
                    <th className="num">Solana tokens</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((r) => (
                    <tr key={r.issuer_id ?? r.issuer_name ?? ""} className={(num(r.n_solana) ?? 0) > 0 ? "solana-row" : ""}>
                      <td className="max-w-[16rem] truncate" title={r.issuer_name ?? ""}>
                        {r.issuer_name ?? r.issuer_id}
                      </td>
                      <td className="num">{fmtInt(r.n_tokens)}</td>
                      <td className="num">{fmtUsd(r.market_cap)}</td>
                      <td className="num text-ink-2">{fmtPct(r.mcap_share)}</td>
                      <td className="num">{fmtUsd(r.volume)}</td>
                      <td className="num">{fmtCount(r.n_chains)}</td>
                      <td className="num">{fmtInt(r.holders)}</td>
                      <td className={`num ${(num(r.n_solana) ?? 0) > 0 ? "text-solana" : "text-ink-3"}`}>{fmtInt(r.n_solana)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          </Figure>
        </div>
      </Section>
    </div>
  );
}
