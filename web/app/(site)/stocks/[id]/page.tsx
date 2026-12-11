import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StackedShare, TimeSeries } from "@/components/charts";
import { ChainLabel, ExtLink, Kpi, KpiGrid, Panel, Pending, Section, TableWrap } from "@/components/ui";
import { asOf, dataFileExists, getStockDetail, getStocks, type Deployment } from "@/lib/data";
import { fmtChange, fmtCount, fmtInt, fmtNum, fmtPct, fmtPrice, fmtUsd, fmtX, num, shortAddr } from "@/lib/format";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const d = getStockDetail(id);
  const s = d?.stock ?? getStocks().rows.find((r) => r.rwa_id === id);
  return { title: s ? `${s.name ?? id} (${s.symbol ?? ""})` : "Stock" };
}

function pct01(v: unknown): number | null {
  const n = num(v);
  if (n === null) return null;
  return n > 1.0001 ? n / 100 : n;
}

export default async function StockPage({ params }: Props) {
  const { id } = await params;
  const detail = getStockDetail(id);
  const row = detail?.stock ?? getStocks().rows.find((r) => r.rwa_id === id);
  if (!row) notFound();
  const s = row;
  const as = asOf();
  const tokens = detail?.tokens ?? [];
  const deps = detail?.deployments ?? [];
  const pools = detail?.pools ?? [];
  const history = detail?.history ?? [];
  const tokenById = new Map(tokens.map((t) => [t.token_id, t]));
  const chg = num(s.mcap_chg_24h);

  // fragmentation matrix: issuer x chain
  const chainSet = new Map<string, string>();
  for (const d of deps) if (d.network) chainSet.set(d.network, d.network_name || d.network);
  const chains = [...chainSet.entries()].sort((a, b) => (a[0] === "solana" ? -1 : b[0] === "solana" ? 1 : a[1].localeCompare(b[1])));
  const issuers = new Map<string, Deployment[]>();
  for (const d of deps) {
    const k = d.issuer_name || "Unknown issuer";
    issuers.set(k, [...(issuers.get(k) ?? []), d]);
  }
  const issuerRows = [...issuers.entries()].sort((a, b) => b[1].length - a[1].length);
  const hasHolders = deps.some((d) => (num(d.holders) ?? 0) > 0);
  const hasDexVol = deps.some((d) => (num(d.volume_h24) ?? 0) > 0);
  const maxHolders = Math.max(0, ...deps.map((d) => num(d.holders) ?? 0));

  return (
    <div>
      <Link href="/stocks" className="link text-[12px]">
        ← All stocks
      </Link>
      <div className="mb-6 mt-3 flex items-center gap-3">
        {s.image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={s.image} alt="" width={36} height={36} className="h-9 w-9 rounded-full bg-muted" />
        )}
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold sm:text-2xl">
            {s.name} <span className="text-muted-foreground">{s.symbol}</span>
          </h1>
          <div className="mt-0.5 flex flex-wrap gap-2 text-[11px] uppercase tracking-wider text-muted-foreground">
            <span>{s.asset_type}</span>
            {s.pre_ipo && <span className="rounded-sm border px-1">pre-IPO</span>}
            <span>as of {as ?? "n/a"}</span>
          </div>
        </div>
      </div>

      <KpiGrid>
        <Kpi
          label="Tokenized mcap"
          value={fmtUsd(s.market_cap)}
          sub={chg != null ? <span className={chg > 0 ? "text-positive" : chg < 0 ? "text-negative" : ""}>{fmtChange(chg)} 24h</span> : "24h n/a"}
        />
        <Kpi label="24h volume" value={fmtUsd(s.volume)} sub={`turnover ${fmtPct(s.turnover)}`} />
        <Kpi label="Perps ÷ spot" value={fmtX(s.perp_x_spot)} sub={`perps ${fmtUsd(s.perp_volume)}`} />
        <Kpi label="Tokens" value={fmtCount(s.n_tokens)} sub={`${fmtCount(s.n_issuers)} issuers`} />
        <Kpi label="Chains" value={fmtCount(s.n_chains)} sub={s.chain_hhi_holders != null ? `holder HHI ${fmtNum(s.chain_hhi_holders, 2)}` : `${deps.length || "n/a"} deployments`} />
        <Kpi label="Solana tokens" solana value={fmtCount(s.n_solana_tokens)} sub={`DEX vol ${fmtUsd(s.dex_volume_solana)}`} />
        <Kpi label="Solana holders" solana value={fmtPct(s.solana_holders_share)} sub={`${fmtCount(s.holders_solana)} of ${fmtCount(s.holders_all)}`} />
        <Kpi label="Top issuer" value={fmtPct(s.top_issuer_share)} sub={s.top_issuer ?? "n/a"} />
      </KpiGrid>

      {!detail && (
        <div className="mt-6">
          <Pending>Detail pending: this name is not yet in the per-stock detail set (issuer tokens, deployments, pools). Market data above is from the markets snapshot.</Pending>
        </div>
      )}

      {num(s.perp_volume) != null && (
        <div className="surface mt-4 flex flex-col gap-1 p-4 text-[13px] sm:flex-row sm:items-center sm:gap-4">
          <span className="eyebrow shrink-0">Perps vs spot</span>
          <span>
            Perpetual futures on {s.symbol || s.name} traded <b>{fmtUsd(s.perp_volume)}</b> in 24 h against <b>{fmtUsd(s.volume)}</b> across all its
            tokenized spot tokens: <b>{fmtX(s.perp_x_spot)}</b>. Perp open interest {fmtUsd(s.perp_oi)} vs tokenized market cap {fmtUsd(s.market_cap)}.
          </span>
        </div>
      )}

      {detail && (
        <>
          <Section title="History" lead="Tokenized market cap and 24h volume summed across issuer tokens.">
            {history.length > 1 ? (
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Tokenized market cap" source={detail.history_source || "CoinGecko"} asOf={as}>
                  <TimeSeries data={history as Record<string, unknown>[]} series={[{ key: "market_cap", name: "Market cap" }]} />
                </Panel>
                <Panel title="24h volume" source={detail.history_source || "CoinGecko"} asOf={as}>
                  <TimeSeries data={history as Record<string, unknown>[]} series={[{ key: "volume", name: "Volume" }]} />
                </Panel>
              </div>
            ) : (
              <Pending>History pending: needs daily snapshots or a CoinGecko key tier with RWA history; the collector is accumulating it.</Pending>
            )}
          </Section>

          <Section
            title="Fragmentation"
            lead={`${fmtCount(s.n_tokens)} tokens from ${fmtCount(s.n_issuers)} issuers on ${fmtCount(s.n_chains)} chains. Each cell is one issuer's deployment on one chain${
              hasHolders ? "; shading = holder count" : "; holder counts pending, so cells show presence"
            }.`}
          >
            {deps.length === 0 ? (
              <Pending>No deployments in this snapshot.</Pending>
            ) : (
              <div className="grid gap-4">
                <Panel source="CoinGecko /rwas/{id}?tokens=true + onchain token info" asOf={as}>
                  <TableWrap>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Issuer</th>
                          {chains.map(([n, name]) => (
                            <th key={n} className="num" style={n === "solana" ? { color: "var(--solana)" } : undefined}>
                              {name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {issuerRows.map(([issuer, ds]) => (
                          <tr key={issuer}>
                            <td>{issuer}</td>
                            {chains.map(([n]) => {
                              const hit = ds.filter((d) => d.network === n);
                              if (!hit.length) return <td key={n} className="num text-muted-foreground/40">·</td>;
                              const h = hit.reduce((a, d) => a + (num(d.holders) ?? 0), 0);
                              const op = hasHolders && maxHolders ? 0.12 + 0.75 * Math.sqrt(h / maxHolders) : 0;
                              return (
                                <td
                                  key={n}
                                  className="num"
                                  style={hasHolders ? { background: `color-mix(in srgb, ${n === "solana" ? "var(--solana)" : "var(--cat-1)"} ${Math.round(op * 100)}%, transparent)` } : undefined}
                                  title={`${issuer} on ${n}: ${hit.length} deployment(s)${hasHolders ? `, ${fmtInt(h)} holders` : ""}`}
                                >
                                  {hasHolders ? fmtCount(h) : <span className={n === "solana" ? "text-solana" : "text-foreground"}>●</span>}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableWrap>
                </Panel>
                {(hasHolders || hasDexVol) && (
                  <div className="grid gap-4 lg:grid-cols-2">
                    {hasHolders && (
                      <Panel title="Holders by chain, split by issuer" source="CoinGecko onchain token info" asOf={as}>
                        <StackedShare rows={deps as Record<string, unknown>[]} groupKey="network" stackKey="issuer_name" valueKey="holders" normalize={false} fmtValue="int" />
                      </Panel>
                    )}
                    {hasDexVol && (
                      <Panel title="DEX volume by chain, split by issuer" source="CoinGecko onchain pools" asOf={as}>
                        <StackedShare rows={deps as Record<string, unknown>[]} groupKey="network" stackKey="issuer_name" valueKey="volume_h24" normalize={false} fmtValue="usd" />
                      </Panel>
                    )}
                  </div>
                )}
              </div>
            )}
          </Section>

          <Section title="Issuer tokens">
            <Panel source="CoinGecko /rwas/{id}?tokens=true" asOf={as}>
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Token</th>
                      <th>Issuer</th>
                      <th className="num">Price</th>
                      <th className="num">Mcap</th>
                      <th className="num">24h vol</th>
                      <th className="num">Perp vol</th>
                      <th>Solana mint</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tokens.map((t, i) => (
                      <tr key={`${t.token_id}-${i}`} className={t.solana_mint ? "solana-row" : ""}>
                        <td>
                          {t.token_id ? <ExtLink href={`https://www.coingecko.com/en/coins/${t.token_id}`}>{t.token_symbol || t.name || t.token_id}</ExtLink> : t.token_symbol || "n/a"}
                        </td>
                        <td>{t.issuer_name ?? "n/a"}</td>
                        <td className="num">{fmtPrice(t.price)}</td>
                        <td className="num">{fmtUsd(t.market_cap)}</td>
                        <td className="num">{fmtUsd(t.volume)}</td>
                        <td className="num">{fmtUsd(t.perp_volume)}</td>
                        <td>{t.solana_mint ? <ExtLink href={`https://solscan.io/token/${t.solana_mint}`}>{shortAddr(t.solana_mint)}</ExtLink> : <span className="text-muted-foreground">-</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Panel>
          </Section>

          <Section title="Deployments" lead="Every chain deployment of every issuer token: holders, concentration, DEX activity.">
            <Panel source="CoinGecko onchain token info + pools" asOf={as}>
              <TableWrap maxHeight={520}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Chain</th>
                      <th>Issuer</th>
                      <th>Token</th>
                      <th className="num">Holders</th>
                      <th className="num">Top-10 share</th>
                      <th className="num">DEX vol 24h</th>
                      <th className="num">DEX liquidity</th>
                      <th>Address</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...deps]
                      .sort((a, b) => (a.network === "solana" ? -1 : 0) - (b.network === "solana" ? -1 : 0) || (num(b.holders) ?? -1) - (num(a.holders) ?? -1))
                      .map((d, i) => (
                        <tr key={`${d.token_id}-${d.network}-${i}`} className={d.network === "solana" ? "solana-row" : ""}>
                          <td>
                            <ChainLabel network={d.network} name={d.network_name} />
                          </td>
                          <td>{d.issuer_name ?? "n/a"}</td>
                          <td className="text-muted-foreground">{tokenById.get(d.token_id)?.token_symbol ?? d.token_id ?? "n/a"}</td>
                          <td className="num">{fmtInt(d.holders)}</td>
                          <td className="num">{fmtPct(pct01(d.top10_pct))}</td>
                          <td className="num">{fmtUsd(d.volume_h24)}</td>
                          <td className="num">{fmtUsd(d.reserve_usd)}</td>
                          <td className="text-muted-foreground" title={d.address ?? undefined}>
                            {d.network === "solana" && d.address ? <ExtLink href={`https://solscan.io/token/${d.address}`}>{shortAddr(d.address)}</ExtLink> : shortAddr(d.address)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </TableWrap>
            </Panel>
          </Section>

          <Section title="Solana pools" lead="AMM pools CoinGecko indexes for this stock's Solana mints. Order-book venues (e.g. Manifest) are not covered.">
            {pools.length === 0 ? (
              <Pending>No Solana AMM pools found for this stock&apos;s mints in this snapshot.</Pending>
            ) : (
              <Panel source="CoinGecko onchain /networks/solana/tokens/{mint}/pools" asOf={as}>
                <TableWrap>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Pool</th>
                        <th>DEX</th>
                        <th>Issuer</th>
                        <th className="num">Liquidity</th>
                        <th className="num">24h vol</th>
                        <th className="num">24h txs</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pools.map((p, i) => (
                        <tr key={`${p.pool_address}-${i}`}>
                          <td>{p.pool_address ? <ExtLink href={`https://www.geckoterminal.com/solana/pools/${p.pool_address}`}>{p.name || shortAddr(p.pool_address)}</ExtLink> : p.name}</td>
                          <td>{p.dex ?? "n/a"}</td>
                          <td>{p.issuer ?? "n/a"}</td>
                          <td className="num">{fmtUsd(p.reserve_usd)}</td>
                          <td className="num">{fmtUsd(p.volume_h24)}</td>
                          <td className="num">{fmtInt(p.tx_h24)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              </Panel>
            )}
          </Section>
          {dataFileExists(`stock/${id}.json`) && (
            <p className="text-[11px] text-muted-foreground">
              Raw data:{" "}
              <a className="link" href={`/data/stock/${id}.json`}>
                stock/{id}.json
              </a>
            </p>
          )}
        </>
      )}
    </div>
  );
}
