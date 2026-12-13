import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TimeSeries } from "@/components/charts";
import { ChainLabel, ExtLink, Figure, PageHeader, Pending, Section, ShareBars, Solscan, Stat, StatRow, TableWrap } from "@/components/ui";
import { asOf, dataFileExists, getStockDetail, getStocks, type Deployment, type Token } from "@/lib/data";
import { dexName } from "@/lib/dex";
import { fmtChange, fmtCount, fmtInt, fmtPct, fmtPrice, fmtUsd, fmtX, num } from "@/lib/format";
import { na } from "@/components/word";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const d = getStockDetail(id);
  const s = d?.stock ?? getStocks().rows.find((r) => r.rwa_id === id);
  return { title: s ? `${s.name ?? id} on Solana` : "Stock" };
}

function pct01(v: unknown): number | null {
  const n = num(v);
  if (n === null) return null;
  return n > 1.0001 ? n / 100 : n;
}

/** Price per share; a dagger marks tokens CoinGecko quotes per raw token (shown converted with the multiplier). */
function PriceCell({ t }: { t?: Token }) {
  const perToken = t?.price_basis === "token" && num(t?.price_quoted) !== null;
  const age = num(t?.price_age_h);
  const ageTxt = age === null ? "" : age >= 48 ? `${Math.round(age / 24)} days` : `${Math.round(age)} h`;
  const flag = t?.price_outlier
    ? "More than 20% from the stock price: not used for wallet values"
    : t?.price_stale
      ? `CoinGecko last updated this price ${ageTxt} before its snapshot: wallet values use Jupiter's price or the stock price instead`
      : null;
  return (
    <td className={`num ${flag ? "text-ink-3" : ""}`} title={flag ?? undefined}>
      {na(fmtPrice(t?.price))}
      {flag && <span>{t?.price_outlier ? " ≠" : " ◦"}</span>}
      {perToken && (
        <span className="text-ink-3" title={`CoinGecko quotes ${fmtPrice(t?.price_quoted)} per token; one token is ${num(t?.price_multiplier)?.toPrecision(4)} shares`}>
          {" "}†
        </span>
      )}
    </td>
  );
}

/** +0.12% / −0.89%: a token's price against the stock's median issuer price. */
function fmtDev(v: unknown): string {
  const n = num(v);
  if (n === null) return "n/a";
  const p = n * 100;
  if (Math.abs(p) < 0.005) return "0.00%";
  return `${p > 0 ? "+" : "−"}${Math.abs(p).toFixed(2)}%`;
}

/** "Move · Freeze · Pause · 1% fee": the issuer powers that touch a holder (mint and multiplier are on every token). */
const POWER_TAG: Record<string, string> = { permanent_delegate: "Move", freeze: "Freeze", pause: "Pause", default_frozen: "Allowlist" };
function PowersCell({ t }: { t?: Token }) {
  const c = t?.controls;
  if (!c) return <td className="text-ink-3">n/a</td>;
  const tags = (c.powers ?? []).filter((p) => POWER_TAG[p]).map((p) => POWER_TAG[p]);
  const fee = num(c.fee_bps);
  if (fee !== null && fee > 0) tags.push(`${fee / 100}% fee`);
  const title = [
    c.powers?.includes("permanent_delegate") ? "Permanent delegate: the issuer can move or burn tokens in any wallet" : "No permanent delegate",
    c.kinds?.permanent_delegate ? `(${c.kinds.permanent_delegate === "key" ? "plain key" : "program"})` : "",
    c.paused ? "· paused now" : "",
  ].filter(Boolean).join(" ");
  return (
    <td className="whitespace-nowrap" title={title}>
      {c.paused ? <span className="font-medium">Paused · </span> : null}
      {tags.length ? tags.join(" · ") : <span className="text-ink-3">none</span>}
    </td>
  );
}

/** $1,000 round-trip cost (Jupiter quote); hover shows $100 and $10,000. */
function TradeCell({ t }: { t?: Token }) {
  const c = num(t?.trade_cost_1000);
  const f = (v: unknown) => (num(v) !== null ? fmtPct(v, 2) : t?.trade_quoted ? "no route" : "n/a");
  const title = t?.trade_quoted ? `Round trip: $100 ${f(t?.trade_cost_100)} · $1,000 ${f(t?.trade_cost_1000)} · $10,000 ${f(t?.trade_cost_10000)}` : "Not in the quote sample";
  return (
    <td className={`num ${c === null ? "text-ink-3" : ""}`} title={title}>
      {na(c !== null ? (Math.abs(c) < 0.00005 ? "0.00%" : fmtPct(c, 2)) : t?.trade_quoted ? "no route" : "n/a")}
    </td>
  );
}

const TRADE_NOTE =
  "$1k round trip: buy $1,000 of the token with USDC and sell it straight back, at Jupiter's quoted route; the share lost to fees and price impact (hover for $100 and $10,000).";

/** +0.12% / −0.04% */
function fmtSigned(v: unknown, digits = 2): string {
  const n = num(v);
  if (n === null) return "n/a";
  const p = n * 100;
  if (Math.abs(p) < 0.5 * 10 ** -digits) return `0.${"0".repeat(digits)}%`;
  return `${p > 0 ? "+" : "−"}${Math.abs(p).toFixed(digits)}%`;
}

const CONTROLS_NOTE =
  "Issuer can: Move = permanent delegate (move or burn tokens in any wallet); Freeze = freeze one wallet; Pause = stop all transfers; Allowlist = new accounts start frozen; fee = charged on every transfer. Every token can also be minted by its issuer.";

const PRICE_FLAG_NOTE = "◦ stale: CoinGecko had not updated the price for over 3 hours. ≠ more than 20% from the stock price. Flagged prices are not used for wallet values (hover for detail).";

const PER_TOKEN_NOTE =
  "Prices are per share. † CoinGecko quotes this token per raw token, so its price is divided by the token's Token-2022 multiplier (hover for CoinGecko's figure).";

export default async function StockPage({ params }: Props) {
  const { id } = await params;
  const detail = getStockDetail(id);
  const s = detail?.stock ?? getStocks().rows.find((r) => r.rwa_id === id);
  if (!s) notFound();
  const as = asOf();
  const tokens = detail?.tokens ?? [];
  const deps = detail?.deployments ?? [];
  const pools = detail?.pools ?? [];
  const history = detail?.history ?? [];
  const tokenById = new Map(tokens.map((t) => [t.token_id, t]));
  const perps = detail?.perps ?? [];
  const psum = detail?.perp_summary;
  const pg = detail?.price_gap;
  const gapLine = pg
    ? `“vs median” is each token's price per share against the median of the ${fmtInt(pg.n)} issuer tokens that traded $10k or more: ` +
      `${pg.cheapest} is cheapest and ${pg.dearest} dearest, ${fmtPct(pg.gap, 2)} apart` +
      (num(pg.n_solana) !== null && (num(pg.n_solana) ?? 0) >= 2 ? ` (${fmtPct(pg.gap_solana, 2)} among its ${fmtInt(pg.n_solana)} Solana tokens).` : ".") +
      " Grey: not counted."
    : null;
  const chg = num(s.mcap_chg_24h);
  const solDeps = deps.filter((d) => d.network === "solana").sort((a, b) => (num(b.holders) ?? -1) - (num(a.holders) ?? -1));
  const nSol = num(s.n_solana_tokens) ?? solDeps.length;

  // pools by venue
  const venue = new Map<string, { vol: number; liq: number; n: number }>();
  for (const p of pools) {
    const k = dexName(p.dex);
    const v = venue.get(k) ?? { vol: 0, liq: 0, n: 0 };
    v.vol += num(p.volume_h24) ?? 0;
    v.liq += num(p.reserve_usd) ?? 0;
    v.n += 1;
    venue.set(k, v);
  }
  const venues = [...venue.entries()].sort((a, b) => b[1].vol - a[1].vol);

  // other chains: one row per chain
  const byChain = new Map<string, { name: string; holders: number; vol: number; liq: number; n: number }>();
  for (const d of deps as Deployment[]) {
    const k = d.network || "?";
    const v = byChain.get(k) ?? { name: d.network_name || k, holders: 0, vol: 0, liq: 0, n: 0 };
    v.holders += num(d.holders) ?? 0;
    v.vol += num(d.volume_h24) ?? 0;
    v.liq += num(d.reserve_usd) ?? 0;
    v.n += 1;
    byChain.set(k, v);
  }
  const allChains = [...byChain.entries()];
  const chains = allChains.filter(([k, v]) => k === "solana" || v.holders || v.vol || v.liq).sort((a, b) => (a[0] === "solana" ? -1 : b[0] === "solana" ? 1 : b[1].holders - a[1].holders || b[1].vol - a[1].vol));

  return (
    <div>
      <Link href="/stocks" prefetch={false} className="ui text-ink-2 hover:text-solana">
        ← Stocks
      </Link>
      <div className="mt-6">
        <PageHeader
          kicker={
            <span className="flex items-center gap-3">
              {s.image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.image} alt="" width={20} height={20} className="h-5 w-5 rounded-full" />
              )}
              <span>{s.symbol}</span>
              <span>· {s.asset_type === "etf" ? "ETF" : s.pre_ipo ? "Pre-IPO" : "Stock"}</span>
            </span>
          }
          title={`${s.name} on Solana`}
          lead={
            nSol > 0
              ? `${fmtInt(nSol)} Solana token${nSol === 1 ? "" : "s"} with ${fmtInt(s.holders_solana)} holder positions between them: ${fmtPct(s.solana_holders_share)} of this stock's holder positions on every chain.`
              : `${s.name} has no Solana token in this snapshot. Figures for other chains are below as context.`
          }
        />
      </div>

      {nSol > 0 && (
        <StatRow className="mb-14">
          <Stat label="Holders on Solana" value={fmtCount(s.holders_solana)} sub={`${fmtPct(s.solana_holders_share)} of all chains`} solana />
          <Stat label="Solana DEX volume, 24 h" value={fmtUsd(s.dex_volume_solana)} sub={`${fmtPct(s.solana_dex_volume_share)} of onchain volume`} />
          <Stat label="Solana DEX liquidity" value={fmtUsd(s.dex_liquidity_solana)} sub={`${fmtPct(s.solana_dex_liquidity_share)} of onchain liquidity`} />
          <Stat label="Solana pools" value={fmtInt(pools.length)} sub={pools.length ? `${fmtInt(pools.filter((p) => (num(p.reserve_usd) ?? 0) >= 1e4).length)} with $10k or more` : "none indexed"} />
        </StatRow>
      )}

      {!detail && (
        <div className="mb-10">
          <Pending>This name is not in the per-stock detail set, so only its market data is shown.</Pending>
        </div>
      )}

      {detail && nSol > 0 && (
        <>
          <Section title="Its Solana tokens" lead="One row per Solana mint. The mint links to Solscan.">
            <Figure
              sub={[solDeps.some((d) => tokenById.get(d.token_id)?.price_basis === "token") ? PER_TOKEN_NOTE : null, solDeps.some((d) => { const t = tokenById.get(d.token_id); return t?.price_stale || t?.price_outlier; }) ? PRICE_FLAG_NOTE : null, solDeps.some((d) => tokenById.get(d.token_id)?.trade_quoted) ? TRADE_NOTE : null, solDeps.some((d) => tokenById.get(d.token_id)?.controls) ? CONTROLS_NOTE : null].filter(Boolean).join(" ") || undefined}
              source="CoinGecko /rwas/{id}?tokens=true, onchain token info and tokens/multi"
              asOf={as}
            >
              {solDeps.length ? (
                <TableWrap>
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
                        <th className="num">Price</th>
                        <th className="num">$1k round trip</th>
                        <th>Issuer can</th>
                      </tr>
                    </thead>
                    <tbody>
                      {solDeps.map((d, i) => {
                        const t = tokenById.get(d.token_id);
                        return (
                          <tr key={`${d.address}-${i}`}>
                            <td className="font-medium">{t?.token_symbol ?? d.token_id}</td>
                            <td>{d.issuer_name}</td>
                            <td>
                              <Solscan mint={d.address} />
                            </td>
                            <td className="num">{na(fmtInt(d.holders))}</td>
                            <td className="num">{na(fmtPct(pct01(d.top10_pct)))}</td>
                            <td className="num">{na(fmtUsd(d.volume_h24))}</td>
                            <td className="num">{na(fmtUsd(d.reserve_usd))}</td>
                            <PriceCell t={t} />
                            <TradeCell t={t} />
                            <PowersCell t={t} />
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </TableWrap>
              ) : (
                <Pending>Mints are listed but no onchain data was returned for them.</Pending>
              )}
            </Figure>
          </Section>

          <Section title="Pools and venues" lead="Solana pools CoinGecko indexes for these mints, including pools quoted in the stock. Manifest order books appear with no reserve figure.">
            {pools.length ? (
              <div className="grid gap-12 lg:grid-cols-[1fr_2fr]">
                <Figure title="Volume by venue, 24 h" source="CoinGecko onchain pools per Solana mint" asOf={as}>
                  <ShareBars allSolana rows={venues.map(([k, v]) => ({ label: k, value: v.vol, display: fmtUsd(v.vol) }))} />
                </Figure>
                <Figure source="CoinGecko onchain /networks/solana/tokens/{mint}/pools" asOf={as}>
                  <TableWrap maxHeight={520}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Pool</th>
                          <th>Venue</th>
                          <th>Issuer</th>
                          <th className="num">Liquidity</th>
                          <th className="num">Volume 24 h</th>
                          <th className="num">Trades</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pools.map((p, i) => (
                          <tr key={`${p.pool_address}-${i}`}>
                            <td>{p.pool_address ? <ExtLink href={`https://www.geckoterminal.com/solana/pools/${p.pool_address}`}>{p.name || p.pool_address}</ExtLink> : p.name}</td>
                            <td>{dexName(p.dex)}</td>
                            <td>{p.issuer ?? "n/a"}</td>
                            <td className="num">{num(p.reserve_usd) ? fmtUsd(p.reserve_usd) : <span className="word">n/a</span>}</td>
                            <td className="num">{na(fmtUsd(p.volume_h24))}</td>
                            <td className="num">{na(fmtInt(p.tx_h24))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableWrap>
                </Figure>
              </div>
            ) : (
              <Pending>No Solana pools are indexed for this stock&apos;s mints.</Pending>
            )}
          </Section>
        </>
      )}


      {perps.length > 0 && psum && (
        <Section
          kicker="Context"
          title="Perps on this stock"
          lead={`${(num(psum.tickers) ?? 0) > (num(psum.venues) ?? 0) ? `${fmtInt(psum.tickers)} perps on ${fmtInt(psum.venues)} venues carry` : `${fmtInt(psum.venues)} perp venues carry`} ${fmtUsd(psum.oi)} of open interest.${num(psum.spot_vs_perp) !== null ? ` Its Solana tokens trade ${fmtSigned(psum.spot_vs_perp)} against the OI-weighted perp price.` : ""}`}
        >
          <Figure
            sub="Perp vs index: each venue's price against its own index. Funding as the venue reports it, per funding interval (intervals differ by venue); Hyperliquid's is also shown a year."
            source="CoinGecko /derivatives/exchanges/{id}"
            asOf={as}
          >
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Venue</th>
                    <th>Ticker</th>
                    <th className="num">Price</th>
                    <th className="num">Perp vs index</th>
                    <th className="num">Funding</th>
                    <th className="num">Open interest</th>
                    <th className="num">Volume 24 h</th>
                  </tr>
                </thead>
                <tbody>
                  {perps.slice(0, 15).map((p, i) => (
                    <tr key={`${p.venue}-${p.symbol}-${i}`} className={p.solana ? "solana-row" : ""}>
                      <td className="whitespace-nowrap">
                        {p.venue}
                        {p.onchain ? <span className="text-ink-3"> · onchain</span> : null}
                      </td>
                      <td className="text-ink-2">{p.symbol}</td>
                      <td className="num">{na(fmtPrice(p.last))}</td>
                      <td className="num">{na(fmtSigned(p.premium))}</td>
                      <td className="num text-ink-2">
                        {na(num(p.funding) === null ? "n/a" : fmtSigned(p.funding, 3))}
                        {num(p.funding_apr) !== null ? (
                          <>
                            {" "}({fmtSigned(p.funding_apr, 1)} <span className="word">a year</span>)
                          </>
                        ) : (
                          ""
                        )}
                      </td>
                      <td className="num">{na(fmtUsd(p.oi))}</td>
                      <td className="num">{na(fmtUsd(p.volume))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          </Figure>
        </Section>
      )}

      <Section kicker="Context" title="Other chains" lead={`${fmtInt(s.n_tokens)} tokens from ${fmtInt(s.n_issuers)} issuers on ${fmtInt(s.n_chains)} chains. Solana first, then by holders.`}>
        {chains.length ? (
          <Figure source="CoinGecko /rwas/{id}?tokens=true, onchain token info and tokens/multi" asOf={as}>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Chain</th>
                    <th className="num">Tokens</th>
                    <th className="num">Holders</th>
                    <th className="num">DEX volume 24 h</th>
                    <th className="num">DEX liquidity</th>
                  </tr>
                </thead>
                <tbody>
                  {chains.map(([k, v]) => (
                    <tr key={k} className={k === "solana" ? "solana-row" : ""}>
                      <td>
                        <ChainLabel network={k} name={v.name} />
                      </td>
                      <td className="num">{na(fmtInt(v.n))}</td>
                      <td className="num">{v.holders ? fmtInt(v.holders) : <span className="word">n/a</span>}</td>
                      <td className="num">{v.vol ? fmtUsd(v.vol) : <span className="word">n/a</span>}</td>
                      <td className="num">{v.liq ? fmtUsd(v.liq) : <span className="word">n/a</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
            {allChains.length > chains.length && (
              <p className="caption mt-2">
                Plus {allChains.length - chains.length} chain{allChains.length - chains.length === 1 ? "" : "s"} with tokens but no onchain holder or DEX data:{" "}
                {allChains.filter((c) => !chains.includes(c)).map(([, v]) => v.name).join(", ")}.
              </p>
            )}
          </Figure>
        ) : (
          <Pending>No deployments in this snapshot.</Pending>
        )}

        <StatRow className="mt-12">
          <Stat label="Tokenized market cap, all chains" value={fmtUsd(s.market_cap)} sub={chg != null ? `${fmtChange(chg)} in 24 h` : undefined} />
          <Stat label="Volume, all venues, 24 h" value={fmtUsd(s.volume)} />
          <Stat label="Perps ÷ tokenized spot" value={fmtX(s.perp_x_spot)} sub={`perps ${fmtUsd(s.perp_volume)} in 24 h`} />
          <Stat label="Largest issuer" value={fmtPct(s.top_issuer_share)} sub={s.top_issuer ?? undefined} />
        </StatRow>

        {history.length > 1 && (
          <div className="mt-12 grid gap-12 lg:grid-cols-2">
            <Figure title="Tokenized market cap, all chains" source={detail?.history_source || "CoinGecko RWA market chart"} asOf={as}>
              <TimeSeries data={history as Record<string, unknown>[]} series={[{ key: "market_cap", name: "Market cap" }]} tone="context" months />
            </Figure>
            <Figure title="Volume, all chains" source={detail?.history_source || "CoinGecko RWA market chart"} asOf={as}>
              <TimeSeries data={history as Record<string, unknown>[]} series={[{ key: "volume", name: "Volume" }]} tone="context" months />
            </Figure>
          </div>
        )}

        {tokens.length > 0 && (
          <Figure
            className="mt-12"
            title="Every issuer token"
            sub={[gapLine, tokens.some((t) => t.price_basis === "token") ? PER_TOKEN_NOTE : null, tokens.some((t) => t.price_stale || t.price_outlier) ? PRICE_FLAG_NOTE : null].filter(Boolean).join(" ") || undefined}
            source="CoinGecko /rwas/{id}?tokens=true, /coins/markets"
            asOf={as}
          >
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>Issuer</th>
                    <th className="num">Price</th>
                    <th className="num">vs median</th>
                    <th className="num">Market cap</th>
                    <th className="num">Volume 24 h</th>
                    <th>Solana mint</th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.map((t, i) => (
                    <tr key={`${t.token_id}-${i}`} className={t.solana_mint ? "solana-row" : ""}>
                      <td>{t.token_id ? <ExtLink href={`https://www.coingecko.com/en/coins/${t.token_id}`}>{t.token_symbol || t.name || t.token_id}</ExtLink> : t.token_symbol || "n/a"}</td>
                      <td>{t.issuer_name ?? "n/a"}</td>
                      <PriceCell t={t} />
                      <td
                        className={`num ${t.price_counted ? "" : "text-ink-3"}`}
                        title={t.price_counted ? undefined : "Not counted in the gap: under $10k traded in 24 h, a stale price, or no price"}
                      >
                        {na(fmtDev(t.price_vs_median))}
                      </td>
                      <td className="num">{na(fmtUsd(t.market_cap))}</td>
                      <td className="num">{na(fmtUsd(t.volume))}</td>
                      <td>{t.solana_mint ? <Solscan mint={t.solana_mint} /> : <span className="text-ink-3">none</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          </Figure>
        )}

        {dataFileExists(`stock/${id}.json`) && (
          <p className="caption mt-6">
            Raw data:{" "}
            <a className="underline decoration-rule-strong underline-offset-2" href={`/data/stock/${id}.json`}>
              stock/{id}.json
            </a>
          </p>
        )}
      </Section>
    </div>
  );
}
