import type { Metadata } from "next";
import Link from "next/link";
import { HBarChart, TimeSeries } from "@/components/charts";
import { ChainLabel, DistributionBar, Figure, LeadFigure, PageHeader, Pending, Section, Solscan, Stat, StatRow, TableWrap } from "@/components/ui";
import WalletsSection from "@/components/WalletsSection";
import { asOf, getChains, getHolders, getSolana, getStocks, getWallets } from "@/lib/data";
import { fmtCount, fmtInt, fmtPct, fmtUsd, num, signedPct } from "@/lib/format";
import { na } from "@/components/word";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Holders on Solana",
  description: "Holder positions in tokenized stocks on Solana: growth, the most-held tokens, and how concentrated they really are. Other chains as context.",
};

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

  return (
    <div>
      <PageHeader
        kicker="01 · Holders on Solana"
        title="Who holds tokenized stocks on Solana"
        lead={
          wallets
            ? `CoinGecko counts holders per token, so a wallet with five stock tokens is five holder positions. Reading every token account from the chain, we count the wallets themselves.`
            : "A holder position is one wallet holding one token. CoinGecko counts holders per token, so a wallet with five stock tokens counts five times."
        }
      />

      <div className="mb-14 grid gap-10 border-t border-ink pt-8 md:grid-cols-[1fr_1.4fr] md:gap-16">
        {wallets ? (
          <LeadFigure
            value={fmtCount(wallets.wallets)}
            label={`unique wallets hold Solana stock tokens, counted from the chain on ${String(wallets.as_of ?? "").slice(0, 10)}. CoinGecko counts ${fmtCount(k.holder_positions)} holder positions on the same tokens (pools and custodians included), ${fmtPct(k.holder_share)} of all chains.`}
          />
        ) : (
          <LeadFigure value={fmtCount(k.holder_positions)} label={`holder positions across ${fmtInt(S.tokens_with_holders)} Solana stock tokens, ${fmtPct(k.holder_share)} of all chains`} />
        )}
        <StatRow className="content-start">
          {wallets && <Stat label="Holder positions" value={fmtCount(k.holder_positions)} sub={`across ${fmtInt(S.tokens_with_holders)} tokens (CoinGecko)`} />}
          <Stat label="Positions, change 30 days" value={signedPct(S.holders_30d_change)} solana />
          <Stat label="Positions, change 90 days" value={signedPct(S.holders_90d_change)} />
          <Stat label="Tokens with 1,000+ holders" value={fmtInt(S.tokens_over_1k_holders)} />
          <Stat label="Held in the top 10 tokens" value={fmtPct(S.holders_top10_tokens_share)} sub="of all Solana holder positions" />
        </StatRow>
      </div>

      {wallets && <WalletsSection w={wallets} showLead={false} />}

      <Section title="Growth" lead="Daily holder positions summed over every Solana stock token, from CoinGecko's holder history per mint. Steps are tokens entering the sum when their history starts.">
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

      <Section title="The most-held Solana stock tokens" lead="Ranked by holders. Mints link to Solscan; names link to the stock's page.">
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
                        <td className="num">{na(fmtInt(t.holders))}</td>
                        <td className="num">{na(fmtPct(pct01(t.top10_pct)))}</td>
                        <td className="num">{na(fmtUsd(t.volume_h24))}</td>
                        <td className="num">{na(fmtUsd(t.reserve_usd))}</td>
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
                        <td className="num text-ink-3">{na(fmtPct(pct01(r.top10_pct)))}</td>
                        <td className="num text-ink-3">{na(fmtPct(pct01(r.excluded_pct)))}</td>
                        <td className="num">{na(fmtPct(pct01(r.top10_owner_pct)))}</td>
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
                          <a className="underline decoration-rule-strong underline-offset-2 hover:text-solana" href={`https://solscan.io/account/${r.address}`} target="_blank" rel="noopener noreferrer">
                            <code className="code">{`${r.address.slice(0, 4)}…${r.address.slice(-4)}`}</code>
                          </a>
                        </td>
                        <td className="text-ink-2">{(r.reason ?? "").replace("CoinGecko label: 1", "CoinGecko label")}</td>
                        <td className="num">{na(fmtInt(r.tokens))}</td>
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

      <Section kicker="Context" title="Other chains" lead="The same measures across every chain CoinGecko tracks holders for. Solana in purple.">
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
                        <td className="num">{na(fmtInt(t.holders))}</td>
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
