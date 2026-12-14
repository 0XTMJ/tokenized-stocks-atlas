import type { Metadata } from "next";
import Link from "next/link";
import { HBarChart, TimeSeries } from "@/components/charts";
import { DrillArea, DrillButton } from "@/components/HeroDrill";
import { ChainLabel, DistributionBar, Figure, HeroBlock, LeadFigure, PageHeader, Pending, Section, ShareBars, Solscan, Stat, TableWrap } from "@/components/ui";
import WalletsSection from "@/components/WalletsSection";
import { asOf, getChains, getHolders, getSolana, getStocks, getWalletMints, getWallets } from "@/lib/data";
import { fmtCount, fmtInt, fmtPct, fmtUsd, num, signedPct } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Holders on Solana",
  description: "Holder positions in tokenized stocks on Solana: growth, the most-held tokens, and how concentrated they really are. Other chains as context.",
};

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-05" -> "5 Dec" */
function dayMon(d: string): string {
  return `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1] ?? ""}`;
}

function pct01(v: unknown): number | null {
  const n = num(v);
  if (n === null) return null;
  return n > 1.0001 ? n / 100 : n;
}

export default function HoldersPage() {
  const S = getSolana();
  const k = S.kpis ?? {};
  const h = getHolders();
  const { rows: chains, csv: chainsCsv } = getChains();
  const stocks = new Map(getStocks().rows.map((r) => [r.rwa_id, r]));
  const as = asOf();
  const wallets = getWallets();
  const top = S.top_tokens ?? [];
  const ex = (h as Record<string, unknown>).exclusions as { n_mints?: number; median_top10?: number; median_top10_owner?: number; median_excluded?: number } | undefined;
  const perMint = (((h as Record<string, unknown>).per_mint_ex ?? []) as { mint: string; symbol?: string; issuer?: string; top10_pct?: number; excluded_pct?: number; top10_owner_pct?: number }[]).filter((r) => r && r.mint);
  const exList = (((h as Record<string, unknown>).exclusion_list ?? []) as { address: string; reason?: string; tokens?: number }[]).slice(0, 15);
  const holderCount = new Map(top.map((t) => [t.address, num(t.holders)]));
  const perMintTop = [...perMint].sort((a, b) => (holderCount.get(b.mint) ?? 0) - (holderCount.get(a.mint) ?? 0) || (num(b.top10_owner_pct) ?? 0) - (num(a.top10_owner_pct) ?? 0)).slice(0, 20);

  // other chains (context)
  const series = (h.series ?? []) as Record<string, unknown>[];
  const chainName = Object.fromEntries(chains.map((c) => [c.network, c.network_name || c.network]));
  const seriesKeys = series.length
    ? [...new Set(series.flatMap((r) => Object.keys(r).filter((x) => x !== "d")))]
        .map((key) => ({ key, last: num(series[series.length - 1][key]) ?? 0 }))
        .sort((a, b) => (b.key === "solana" ? 1 : 0) - (a.key === "solana" ? 1 : 0) || b.last - a.last)
    : [];
  const recent = series.filter((r) => String(r.d) >= "2025-07-01");
  const byNetRaw = h.concentration?.by_network;
  const byNet = byNetRaw && !Array.isArray(byNetRaw) ? Object.entries(byNetRaw).filter(([, v]) => num(v) != null) : [];
  const crossTop = (h.top ?? []).filter((t) => t && (num(t.holders) ?? 0) > 0).slice(0, 15);

  // ---------------------------------------------------------------- click-to-chart panels for the headline numbers
  const hs = (S.holder_series ?? []).filter((r) => num(r.holders) !== null) as { d: string; holders: number }[];
  const lastN = (n: number) => hs.slice(-n - 1) as unknown as Record<string, unknown>[];
  const step = (every: number, count: number) => {
    // net change over consecutive blocks of `every` days, newest last
    const out: { period: string; change: number }[] = [];
    for (let i = 0; i < count; i++) {
      const end = hs.length - 1 - i * every;
      const start = end - every;
      if (start < 0) break;
      out.unshift({ period: `to ${dayMon(hs[end].d)}`, change: (hs[end].holders ?? 0) - (hs[start].holders ?? 0) });
    }
    return out;
  };
  const mintHolders = getWalletMints()
    .mints.map((m) => ({ ...m, h: num(m.holders) ?? 0 }))
    .sort((a, b) => b.h - a.h);
  const mintTotal = mintHolders.reduce((s2, m) => s2 + m.h, 0);
  const BANDS: [number, number, string][] = [
    [0, 1, "No holders"],
    [1, 100, "1 to 99"],
    [100, 1000, "100 to 999"],
    [1000, 10000, "1k to 10k"],
    [10000, 100000, "10k to 100k"],
    [100000, Infinity, "100k or more"],
  ];
  const holderBands = BANDS.map(([lo, hi, label]) => ({ band: label, tokens: mintHolders.filter((m) => m.h >= lo && m.h < hi).length }));
  const over1kByIssuer = Object.entries(
    mintHolders.reduce<Record<string, [number, number]>>((acc, m) => {
      const k2 = m.issuer ?? "Other";
      acc[k2] = acc[k2] ?? [0, 0];
      acc[k2][1] += 1;
      if (m.h >= 1000) acc[k2][0] += 1;
      return acc;
    }, {}),
  ).sort((a, b) => b[1][0] - a[1][0] || b[1][1] - a[1][1]);
  const topN = [1, 5, 10, 25, 50, 100].map((n) => ({
    n: `Top ${n}`,
    share: mintTotal ? mintHolders.slice(0, n).reduce((s2, m) => s2 + m.h, 0) / mintTotal : null,
  }));
  const positionsSrc = "CoinGecko onchain holders_chart per Solana mint";
  const panels = {
    wallets: {
      title: wallets ? `${fmtCount(wallets.wallets)} wallets hold Solana stock tokens` : "Holders on Solana",
      body: wallets ? (
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure title="Wallets by number of different stocks held" source="Solana token accounts via Helius" asOf={as} csv={wallets.csv}>
            <ShareBars allSolana rows={(wallets.by_stocks ?? []).map((b) => ({ label: `${b.label} ${b.label === "1" ? "stock" : "stocks"}`, value: num(b.wallets), display: fmtCount(b.wallets) }))} />
          </Figure>
          <Figure title="Wallets by value held" sub="Most wallets hold a few dollars; a few hundred hold most of the value." source="Solana token accounts via Helius; CoinGecko prices" asOf={as} csv={wallets.csv}>
            <ShareBars allSolana rows={(wallets.value_bands ?? []).map((b) => ({ label: b.label ?? "", value: num(b.wallets), display: fmtCount(b.wallets) }))} />
          </Figure>
        </div>
      ) : (
        <Pending>Needs the wallet scan.</Pending>
      ),
    },
    positions: {
      title: `${fmtCount(k.holder_positions)} holder positions on Solana`,
      body: (
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure title="Holder positions on Solana, daily" sub="One wallet holding one token is one position." source={positionsSrc} asOf={as} csv={h.csv_series}>
            <TimeSeries data={hs as unknown as Record<string, unknown>[]} series={[{ key: "holders", name: "Holder positions" }]} fmt="int" height={240} months />
          </Figure>
          <Figure title="Holder positions by chain" source="CoinGecko onchain token info (holders)" asOf={as} csv={chainsCsv}>
            <HBarChart
              data={[...chains].filter((c) => (num(c.holders) ?? 0) > 0).sort((a, b) => (num(b.holders) ?? 0) - (num(a.holders) ?? 0)).slice(0, 8) as unknown as Record<string, unknown>[]}
              x="network_name"
              y="holders"
              fmt="int"
              highlightKey="network"
            />
          </Figure>
        </div>
      ),
    },
    d30: {
      title: `Holder positions ${signedPct(S.holders_30d_change)} in 30 days`,
      body: (
        <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr]">
          <Figure title="Holder positions, last 30 days" source={positionsSrc} asOf={as} csv={h.csv_series}>
            <TimeSeries data={lastN(30)} series={[{ key: "holders", name: "Holder positions" }]} fmt="int" height={240} zero={false} />
          </Figure>
          <Figure title="Positions added each week" sub="Net change over each of the last 8 weeks, by the day each week ends." source={positionsSrc} asOf={as}>
            <HBarChart data={step(7, 8)} x="period" y="change" fmt="int" maxLabel={10} />
          </Figure>
        </div>
      ),
    },
    d90: {
      title: `Holder positions ${signedPct(S.holders_90d_change)} in 90 days`,
      body: (
        <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr]">
          <Figure title="Holder positions, last 90 days" sub="Steps are tokens entering the sum when their history starts, as well as real growth." source={positionsSrc} asOf={as} csv={h.csv_series}>
            <TimeSeries data={lastN(90)} series={[{ key: "holders", name: "Holder positions" }]} fmt="int" height={240} zero={false} />
          </Figure>
          <Figure title="Positions added every 30 days" sub="Net change over each of the last six 30-day blocks, by the day each ends." source={positionsSrc} asOf={as}>
            <HBarChart data={step(30, 6)} x="period" y="change" fmt="int" maxLabel={10} />
          </Figure>
        </div>
      ),
    },
    over1k: {
      title: `${fmtInt(S.tokens_over_1k_holders)} Solana stock tokens have more than 1,000 holders`,
      body: (
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure title="Solana stock tokens by number of holders" sub={`All ${fmtInt(mintHolders.length)} Solana stock tokens.`} source="CoinGecko onchain token info per Solana mint" asOf={as}>
            <HBarChart data={holderBands} x="band" y="tokens" fmt="int" maxLabel={14} />
          </Figure>
          <Figure title="Tokens with 1,000+ holders, by issuer" source="CoinGecko onchain token info per Solana mint" asOf={as}>
            <ShareBars allSolana rows={over1kByIssuer.map(([iss, [n1k, n]]) => ({ label: iss, value: n1k, display: `${fmtInt(n1k)} of ${fmtInt(n)}` }))} />
          </Figure>
        </div>
      ),
    },
    top10: {
      title: `The ten most-held tokens take ${fmtPct(S.holders_top10_tokens_share)} of all positions`,
      body: (
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure title="Share of Solana holder positions, ten most-held tokens" source="CoinGecko onchain token info per Solana mint" asOf={as} csv={S.csv_top_tokens}>
            <ShareBars
              allSolana
              rows={mintHolders.slice(0, 10).map((m) => ({
                label: `${m.symbol ?? "?"} · ${m.issuer ?? ""}`,
                value: mintTotal ? m.h / mintTotal : null,
                display: fmtPct(mintTotal ? m.h / mintTotal : null, 1),
                href: m.rwa_id ? `/stocks/${m.rwa_id}` : undefined,
              }))}
            />
          </Figure>
          <Figure title="How much the most-held tokens take together" sub={`Share of all positions held in the N most-held of ${fmtInt(mintHolders.length)} tokens.`} source="CoinGecko onchain token info per Solana mint" asOf={as}>
            <HBarChart data={topN} x="n" y="share" fmt="pct" maxLabel={10} />
          </Figure>
        </div>
      ),
    },
  };

  return (
    <div>
      <PageHeader
        kicker="01 · Holders on Solana"
        title="Who holds tokenized stocks on Solana"
        lead="How many people really hold tokenized stocks on Solana, how much each holds, and how fast that is growing. We count wallets straight from the chain, leaving out pools, programs and custodians, then follow holder positions over time and how concentrated each token is once that plumbing is taken out."
      />

      <DrillArea panels={panels}>
        <HeroBlock
          lead={
            <DrillButton id={wallets ? "wallets" : "positions"}>
              {wallets ? (
                <LeadFigure
                  value={fmtCount(wallets.wallets)}
                  label={`unique wallets hold Solana stock tokens, counted from the chain on ${dayMon(String(wallets.as_of ?? ""))} ${String(wallets.as_of ?? "").slice(0, 4)}. Each wallet counts once, however many stocks it holds.`}
                />
              ) : (
                <LeadFigure value={fmtCount(k.holder_positions)} label={`holder positions across ${fmtInt(S.tokens_with_holders)} Solana stock tokens, ${fmtPct(k.holder_share)} of all chains`} />
              )}
            </DrillButton>
          }
        >
          {wallets && (
            <DrillButton id="positions">
              <Stat label="Holder positions" value={fmtCount(k.holder_positions)} sub={`one wallet in one token; ${fmtInt(S.tokens_with_holders)} tokens (CoinGecko)`} />
            </DrillButton>
          )}
          <DrillButton id="positions">
            <Stat label="Solana's share, all chains" value={fmtPct(k.holder_share)} sub="of tokenized-stock holder positions" solana />
          </DrillButton>
          <DrillButton id="d30">
            <Stat label="Positions, change 30 days" value={signedPct(S.holders_30d_change)} solana />
          </DrillButton>
          <DrillButton id="d90">
            <Stat label="Positions, change 90 days" value={signedPct(S.holders_90d_change)} />
          </DrillButton>
          <DrillButton id="over1k">
            <Stat label="Tokens with 1,000+ holders" value={fmtInt(S.tokens_over_1k_holders)} />
          </DrillButton>
          <DrillButton id="top10">
            <Stat label="Held in the top 10 tokens" value={fmtPct(S.holders_top10_tokens_share)} sub="of all Solana holder positions" />
          </DrillButton>
        </HeroBlock>
      </DrillArea>

      <Section id="growth" toc="Growth in holder positions" title="How holder positions have grown" lead="Daily holder positions summed over every Solana stock token, from CoinGecko's holder history per mint. Steps are tokens entering the sum when their history starts.">
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure title="Holder positions on Solana" source="CoinGecko onchain holders_chart per Solana mint" asOf={as} csv={h.csv_series}>
            {(S.holder_series ?? []).length > 1 ? (
              <TimeSeries data={(S.holder_series ?? []) as Record<string, unknown>[]} series={[{ key: "holders", name: "Holder positions" }]} fmt="int" months />
            ) : (
              <Pending>Needs holder history.</Pending>
            )}
          </Figure>
          <Figure title="Solana's share of holder positions, all chains" source="CoinGecko onchain holders_chart, every chain" asOf={as} csv={h.csv_series}>
            {(S.holder_share_series ?? []).length > 1 ? (
              <TimeSeries data={(S.holder_share_series ?? []) as Record<string, unknown>[]} series={[{ key: "share", name: "Solana share" }]} fmt="pct" months />
            ) : (
              <Pending>Needs holder history.</Pending>
            )}
          </Figure>
        </div>
      </Section>

      {wallets && <WalletsSection w={wallets} showLead={false} />}

      <Section id="most-held" toc="Most-held tokens" title="The most-held Solana stock tokens" lead="Ranked by holders. Mints link to Solscan; names link to the stock's page.">
        <Figure source="CoinGecko onchain token info and tokens/multi" asOf={as} csv={S.csv_top_tokens}>
          {top.length ? (
            <TableWrap maxHeight={680}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>Issuer</th>
                    <th>Mint</th>
                    <th className="num">Holders</th>
                    <th className="num">Top 10 hold</th>
                    <th className="num">DEX volume 24 h</th>
                    <th className="num">DEX liquidity</th>
                  </tr>
                </thead>
                <tbody>
                  {top.map((t, i) => {
                    const st = t.rwa_id ? stocks.get(t.rwa_id) : undefined;
                    return (
                      <tr key={`${t.address}-${i}`}>
                        <td>
                          {st?.has_detail ? (
                            <Link href={`/stocks/${t.rwa_id}`} prefetch={false} className="hover:text-solana">
                              <span className="font-medium">{t.token_symbol ?? t.symbol}</span> <span className="text-ink-3">{st?.name}</span>
                            </Link>
                          ) : (
                            <>
                              <span className="font-medium">{t.token_symbol ?? t.symbol}</span> <span className="text-ink-3">{st?.name}</span>
                            </>
                          )}
                        </td>
                        <td>{t.issuer_name}</td>
                        <td>
                          <Solscan mint={t.address} />
                        </td>
                        <td className="num">{fmtInt(t.holders)}</td>
                        <td className="num">{fmtPct(pct01(t.top10_pct))}</td>
                        <td className="num">{fmtUsd(t.volume_h24)}</td>
                        <td className="num">{fmtUsd(t.reserve_usd)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableWrap>
          ) : (
            <Pending>Needs holder counts.</Pending>
          )}
        </Figure>
      </Section>

      <Section
        id="concentration"
        toc="Concentration"
        title="How concentrated, once pools and custodians are taken out"
        lead={
          ex ? (
            <>
              Taken at face value, the ten largest holders of the median Solana stock token hold {fmtPct(pct01(ex.median_top10))} of it. Most of that is AMM pools, issuer
              and custody wallets: removing addresses CoinGecko labels as pools, our own pool list, and any address in the top 40 of five or more tokens leaves the ten largest
              owners with a median {fmtPct(pct01(ex.median_top10_owner))} ({fmtInt(ex.n_mints)} mints with top-holder data).
            </>
          ) : undefined
        }
      >
        {perMintTop.length ? (
          <div className="grid gap-12 lg:grid-cols-[1.6fr_1fr]">
            <Figure title="Top-10 share before and after exclusions" sub="The 20 most-held tokens with top-holder data." source="CoinGecko onchain top_holders per Solana mint" asOf={as} csv={(h as Record<string, string>).csv_per_mint_ex}>
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Token</th>
                      <th>Issuer</th>
                      <th className="num">Top 10, raw</th>
                      <th className="num">Excluded</th>
                      <th className="num">Top 10 owners</th>
                    </tr>
                  </thead>
                  <tbody>
                    {perMintTop.map((r) => (
                      <tr key={r.mint}>
                        <td className="font-medium">{r.symbol}</td>
                        <td>{r.issuer}</td>
                        <td className="num text-ink-3">{fmtPct(pct01(r.top10_pct))}</td>
                        <td className="num text-ink-3">{fmtPct(pct01(r.excluded_pct))}</td>
                        <td className="num">{fmtPct(pct01(r.top10_owner_pct))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Figure>
            <Figure title="Excluded addresses" sub="The largest, by how many Solana stock tokens they appear in." source="CoinGecko onchain top_holders labels; our pool list" asOf={as} csv={(h as Record<string, string>).csv_exclusions}>
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Address</th>
                      <th>Reason</th>
                      <th className="num">Tokens</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exList.map((r) => (
                      <tr key={r.address}>
                        <td>
                          <a className="figure text-[0.8125rem] underline decoration-rule-strong underline-offset-2 hover:text-solana" href={`https://solscan.io/account/${r.address}`} target="_blank" rel="noopener noreferrer">
                            {r.address.slice(0, 4)}…{r.address.slice(-4)}
                          </a>
                        </td>
                        <td className="text-ink-2">{(r.reason ?? "").replace("CoinGecko label: 1", "CoinGecko label")}</td>
                        <td className="num">{fmtInt(r.tokens)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Figure>
          </div>
        ) : (
          <Pending>Needs top-holder data for Solana mints.</Pending>
        )}
      </Section>

      <Section id="other-chains" toc="Other chains" kicker="Context" title="Other chains" lead="The same measures across every chain CoinGecko tracks holders for. Solana in purple.">
        <div className="grid gap-12 lg:grid-cols-2">
          <Figure title="Holder positions by chain" source="CoinGecko onchain token info (holders)" asOf={as} csv={chainsCsv}>
            <HBarChart
              data={[...chains].filter((c) => (num(c.holders) ?? 0) > 0).sort((a, b) => (num(b.holders) ?? 0) - (num(a.holders) ?? 0)) as unknown as Record<string, unknown>[]}
              x="network_name"
              y="holders"
              fmt="int"
              highlightKey="network"
            />
          </Figure>
          <Figure title="Holder positions over time, by chain" source={h.series_source || "CoinGecko onchain holders_chart"} asOf={as} csv={h.csv_series}>
            {recent.length > 1 ? (
              <TimeSeries data={recent} series={seriesKeys.map((s) => ({ key: s.key, name: chainName[s.key] || s.key }))} fmt="int" months />
            ) : (
              <Pending>Needs holder history.</Pending>
            )}
          </Figure>
          {byNet.length > 0 && (
            <Figure title="Median top-10 share, by chain" sub="Raw (no exclusions), deployments with 100+ holders." source="CoinGecko onchain token info" asOf={as}>
              <HBarChart data={byNet.map(([network, v]) => ({ network, name: chainName[network] || network, v: pct01(v) }))} x="name" y="v" fmt="pct" highlightKey="network" />
            </Figure>
          )}
          <Figure title="Most-held tokens on any chain" sub="Bars split each token's supply: top 10 holders, 11 to 20, 21 to 40, everyone else." source="CoinGecko onchain token info" asOf={as} csv={h.csv_top}>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>Chain</th>
                    <th className="num">Holders</th>
                    <th style={{ minWidth: 120 }}>Distribution</th>
                  </tr>
                </thead>
                <tbody>
                  {crossTop.map((t, i) => {
                    const st = t.rwa_id ? stocks.get(t.rwa_id) : undefined;
                    return (
                      <tr key={`${t.token_id}-${i}`} className={t.network === "solana" ? "solana-row" : ""}>
                        <td>
                          {st?.symbol ?? t.token_id} <span className="text-ink-3">{t.issuer_name}</span>
                        </td>
                        <td>
                          <ChainLabel network={t.network} name={t.network_name} />
                        </td>
                        <td className="num">{fmtInt(t.holders)}</td>
                        <td>
                          <DistributionBar
                            solana={t.network === "solana"}
                            parts={[
                              { label: "top 10", value: pct01(t.top10_pct) },
                              { label: "11-20", value: pct01(t.p11_20_pct) },
                              { label: "21-40", value: pct01(t.p21_40_pct) },
                              { label: "rest", value: pct01(t.rest_pct) },
                            ]}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableWrap>
          </Figure>
        </div>
      </Section>
    </div>
  );
}
