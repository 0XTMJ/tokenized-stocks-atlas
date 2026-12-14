import type { Metadata } from "next";
import Link from "next/link";
import { HBarChart, HBarPair, TimeSeries } from "@/components/charts";
import { Figure, LeadFigure, PageHeader, Pending, Section, HeroBlock, Stat, StatRow, TableWrap } from "@/components/ui";
import { asOf, getCards, getIssuerControls, getIssuerGap, getIssuers, getSolana, type IssuerControlRow, type Row } from "@/lib/data";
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
  const chartRows = sol.filter((r) => (num(r.holders_share) ?? 0) > 0.005 || (num(r.dex_volume_share) ?? 0) > 0.005);
  const lead = sol[0];
  const hasJup = sol.some((r) => num(r.jup_volume_solana) !== null);
  const hasRfq = sol.some((r) => num(r.rfq_volume_24h) !== null);
  const hasArcher = sol.some((r) => (num(r.archer_markets) ?? 0) > 0);
  const ondo = sol.find((r) => (r.issuer_name ?? "").startsWith("Ondo"));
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
  const wk = ks?.widest_plain_key;
  const POWER_WORD: Record<string, string> = { mint: "mint", freeze: "freeze", permanent_delegate: "permanent-delegate", pause: "pause" };

  return (
    <div>
      <PageHeader
        kicker="05 · Issuers on Solana"
        title="Who issues tokenized stocks on Solana"
        lead={`${fmtInt(sol.length)} issuers have Solana stock tokens. Each wraps the same underlying shares in its own token, so the same stock can trade as several unrelated tokens.`}
      />

      {lead && (
        <HeroBlock cols={4} lead={<LeadFigure value={fmtPct(lead.holders_share)} label={`of Solana holder positions are in ${lead.issuer_name} tokens`} />}>
            {sol.slice(0, 4).map((r) => (
              <Stat
                key={r.issuer_name ?? ""}
                label={r.issuer_name ?? ""}
                value={fmtInt(r.n_solana)}
                sub={`tokens · ${fmtPct(r.dex_volume_share)} of volume · ${fmtInt(r.with_10k_pool)} with a $10k pool`}
              />
            ))}
        </HeroBlock>
      )}

      <Section title="Holders against trading" lead={card?.sentence ?? undefined}>
        {sol.length ? (
          <div className="grid gap-12 lg:grid-cols-2">
            <Figure title="Share of Solana holder positions and of DEX volume" sub="Issuers under 0.5% of both are left off; they are in the table." source="CoinGecko onchain token info and tokens/multi per Solana mint" asOf={as} csv={S.csv_issuers}>
              <HBarPair
                data={chartRows as Row[]}
                x="issuer_name"
                series={[
                  ["holders_share", "Share of holder positions"],
                  ["dex_volume_share", "Share of DEX volume (24 h)"],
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

      <Section title="Every issuer on Solana">
        <Figure source="CoinGecko /rwas/{id} tokens, onchain token info and pools per Solana mint" asOf={as} csv={S.csv_issuers}>
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Issuer</th>
                  <th className="num">Solana tokens</th>
                  <th className="num">Holder positions</th>
                  <th className="num">Share</th>
                  <th className="num">DEX volume 24 h</th>
                  <th className="num">Share</th>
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
                    <td className="num">{fmtUsd(r.dex_volume_solana)}</td>
                    <td className="num text-ink-2">{fmtPct(r.dex_volume_share)}</td>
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
            DEX volume is CoinGecko&apos;s pool volume. Jupiter 24 h is Jupiter&apos;s own count for the same tokens, which also sees prop AMMs and order books such as Archer.
            {hasRfq && (
              <>
                {" "}
                Ondo&apos;s tokens trade mostly outside both: Ondo mints a token when a buyer is filled through Jupiter Z and burns it when a seller is, so its RFQ fills
                {num(ondo?.rfq_volume_weekday_avg) !== null ? ` (about ${fmtUsd(ondo?.rfq_volume_weekday_avg)} on an average weekday)` : ""} are counted from its mint program instead.{" "}
                <Link className="link" href="/liquidity#missed" prefetch={false}>
                  Trading → what CoinGecko&apos;s pools miss
                </Link>
                .
              </>
            )}
          </p>
        )}
        <p className="caption mt-4">
          Pool depth per issuer, bucket by bucket: <Link className="link" href="/liquidity#depth" prefetch={false}>Trading → depth</Link>.
        </p>
      </Section>


      {ks && (
        <Section id="controls" title="What the issuer can do to your tokens" lead={ctlCard?.sentence ?? undefined}>
          <StatRow className="mb-10">
            <Stat solana label="Holdings the issuer can move or burn" value={fmtPct(ks.permanent_delegate?.holders_pct)} sub={`${fmtInt(ks.permanent_delegate?.mints)} of ${fmtInt(ks.mints)} mints have a permanent delegate`} />
            <Stat label="Holdings the issuer can freeze" value={fmtPct(ks.freeze?.holders_pct)} sub={`${fmtInt(ks.freeze?.mints)} mints; ${fmtInt(ks.pause?.mints)} can also pause all transfers`} />
            <Stat label="Holdings with a transfer fee" value={fmtPct(ks.transfer_fee?.holders_pct)} sub={`${fmtInt(ks.transfer_fee?.mints)} mints, up to ${num(ks.fee_bps_max) != null ? `${(num(ks.fee_bps_max)! / 100).toString()}%` : "n/a"} per transfer`} />
            <Stat label="Tokens paused right now" value={fmtInt(ks.paused_now)} sub={`as of ${String(ks.as_of ?? "").slice(0, 16).replace("T", " ")} UTC`} />
          </StatRow>
          <div className="grid gap-12 lg:grid-cols-[1fr_1.6fr]">
            <Figure
              title="Share of Solana stock-token holdings under each power"
              sub="Holdings are wallet-token pairs (holders per mint, summed)."
              source="Solana RPC: every stock mint account; holders from CoinGecko onchain"
              asOf={as}
              csv={K.csv_mints}
            >
              <HBarChart data={ctlRows as Row[]} x="label" y="holders_pct" fmt="pct" maxLabel={19} />
            </Figure>
            <Figure
              title="Powers by issuer"
              sub="Yes: every one of the issuer's Solana stock mints. Under each power, who holds it: a plain key (one signer) or a program (a multisig vault or issuer program)."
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
            A permanent delegate (a Token-2022 extension) can transfer or burn tokens in any account without the holder&rsquo;s signature: the
            on-chain tool for court orders, sanctions and recovering stolen tokens. Freeze stops one account; pause stops every transfer of the
            token. Allowlist: new token accounts start frozen until the issuer approves them.
            {wk ? ` The widest single plain key: one ${POWER_WORD[wk.power ?? ""] ?? wk.power} key covers ${fmtInt(wk.mints)} ${wk.issuer} mints (${fmtPct(wk.holders_pct)} of holdings).` : ""}{" "}
            {num(ks.hook_reserved?.mints) ? `${fmtInt(ks.hook_reserved?.mints)} mints reserve a transfer hook with no program set yet, so the issuer could add transfer rules later. ` : ""}
            A plain key may itself be an MPC or hardware-wallet setup the chain cannot see. Per token: the &ldquo;Issuer can&rdquo; column on each{" "}
            <Link className="link" href="/stocks" prefetch={false}>stock page</Link>; definitions on <Link className="link" href="/method#issuer-control-powers" prefetch={false}>Method</Link>.
          </p>
        </Section>
      )}

      {G.summary && (
        <Section title="Same stock, different issuer: how far apart are the prices?" lead={gapCard?.sentence ?? undefined}>
          <div className="grid gap-12 lg:grid-cols-2">
            <Figure
              title="Gap between the cheapest and dearest Solana issuer"
              sub={`The ${gapRows.length} most-traded stocks with two or more traded Solana issuer tokens. Prices per share; a token counts if it traded $10k or more in 24 h.`}
              source="CoinGecko /coins/markets (issuer-token prices); Token-2022 multipliers via Jupiter"
              asOf={as}
              csv={G.csv}
            >
              <HBarChart data={gapRows as Row[]} x="label" y="gap_solana" fmt="pct2" />
            </Figure>
            <Figure
              title="Is an issuer usually cheaper or dearer?"
              sub="Each issuer's token against the median issuer price of the same stock, over the listed stocks where it is compared with at least one other issuer (all chains). Issuers compared on five or more stocks."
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
              sub="Median gap between the cheapest and dearest issuer of each listed stock, at every 6-hourly price snapshot: all issuers, and Solana issuer tokens only. Fewer stocks are counted at weekends, when fewer tokens trade $10k."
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
          <p className="caption mt-4">
            Pre-IPO tokens are left out of the medians: each issuer&rsquo;s token is a claim on its own vehicle, with no listed price to anchor it.
            {G.summary.pre_ipo_max?.name
              ? ` ${G.summary.pre_ipo_max.name}'s ${fmtInt(G.summary.pre_ipo_max.n)} traded tokens are ${fmtPct(G.summary.pre_ipo_max.gap)} apart.`
              : ""}{" "}
            Per stock: the “vs median” column on each <Link className="link" href="/stocks" prefetch={false}>stock page</Link>.
          </p>
        </Section>
      )}

      <Section kicker="Context" title="All issuers, all chains" lead={`${fmtInt(rows.length)} issuers and ${fmtInt(totalTokens)} issuer tokens across every chain. Market-cap concentration (HHI, 0 to 10,000): ${hhi_mcap != null ? fmtNum(hhi_mcap, 0) : "n/a"}. Issuers with Solana tokens are marked.`}>
        <div className="grid gap-12 lg:grid-cols-[1fr_2fr]">
          <Figure title="Tokenized market cap by issuer" source="CoinGecko /rwas/{id}?tokens=true" asOf={as} csv={csv}>
            <HBarChart data={sorted.filter((r) => (num(r.market_cap) ?? 0) > 0).slice(0, 12) as Row[]} x="issuer_name" y="market_cap" fmt="usd" maxLabel={18} tone="context" />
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
