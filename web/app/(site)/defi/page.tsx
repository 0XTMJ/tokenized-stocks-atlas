import type { Metadata } from "next";
import Link from "next/link";
import { HBarPair, TimeSeries } from "@/components/charts";
import { ExtLink, Figure, HeroBlock, LeadFigure, PageHeader, Pending, Section, Stat, StatRow, TableWrap } from "@/components/ui";
import { dataFileExists, type Row } from "@/lib/data";
import { PROTOCOL_NAMES, PROTOCOL_URLS, getDefi, type DefiProtocol } from "@/lib/defi";
import { fmtDate, fmtInt, fmtPct, fmtShare, fmtUsd, num } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Tokenized stocks in Solana DeFi",
  description:
    "Where tokenized stocks are used in Solana lending: how much is deposited on Kamino, Jupiter Lend and Loopscale, how much is borrowed against them, and the rates borrowers pay and lenders earn.",
};

const SOURCE_KAMINO = "Kamino API /kamino-market/{market}/reserves/metrics";
const SOURCE_JUP = "Jupiter Lend API /lend/v1/borrow/vaults and /earn/tokens";
const SOURCE_LOOPSCALE = "Loopscale API /markets/stats and /rates/principal_collateral/history";
const SOURCE_ALL = `${SOURCE_KAMINO}; ${SOURCE_JUP}; ${SOURCE_LOOPSCALE}`;

/** 4.21%: two decimals below 10%, one above. */
function apy(v: unknown): string {
  const n = num(v);
  if (n === null) return "n/a";
  return `${(n * 100).toFixed(Math.abs(n) < 0.1 ? 2 : 1)}%`;
}

function ApyCell({ v, dim }: { v: unknown; dim?: boolean }) {
  return <td className={`num ${num(v) === null || dim ? "text-ink-3" : ""}`}>{apy(v)}</td>;
}

function StockName({ id, children }: { id?: string | null; children: React.ReactNode }) {
  if (!id || !dataFileExists(`stock/${id}.json`)) return <>{children}</>;
  return (
    <Link className="link" href={`/stocks/${id}`} prefetch={false}>
      {children}
    </Link>
  );
}

export default function DefiPage() {
  const D = getDefi();
  const s = D.summary;
  if (!s) {
    return (
      <div>
        <PageHeader kicker="Solana DeFi" title="Tokenized stocks in Solana lending" />
        <Pending>The DeFi collector has not run yet. It reads Kamino, Jupiter Lend and Loopscale every six hours.</Pending>
      </div>
    );
  }
  const as = s.as_of ? `${s.as_of.slice(0, 16).replace("T", " ")} UTC` : null;
  const protos = D.protocols ?? [];
  const p = (k: DefiProtocol) => protos.find((r) => r.protocol === k);
  const markets = D.markets ?? [];
  const tokens = D.tokens ?? [];
  const positions = D.positions ?? [];
  const hist = (D.history ?? []) as Row[];
  const borrowing = markets.filter((m) => (num(m.borrowed_against_usd) ?? 0) > 0);
  const cheapest = [...borrowing].sort((a, b) => (num(a.borrow_apy) ?? 9) - (num(b.borrow_apy) ?? 9))[0];
  const dearest = [...borrowing].sort((a, b) => (num(b.borrow_apy) ?? 0) - (num(a.borrow_apy) ?? 0))[0];
  const shorts = positions.filter((r) => (num(r.stock_borrowed_usd) ?? 0) >= 1000).sort((a, b) => (num(b.stock_borrowed_usd) ?? 0) - (num(a.stock_borrowed_usd) ?? 0));
  const ls = p("loopscale");
  const jup = p("jupiter");
  const kam = p("kamino");
  const topTokens = tokens.slice(0, 12).map((t) => ({ ...t, label: t.symbol ?? t.mint.slice(0, 4) })) as Row[];
  const protoBars = protos.map((r) => ({ ...r, label: r.name ?? PROTOCOL_NAMES[r.protocol] })) as Row[];
  const issuers = s.issuers ?? [];
  const hasHist = hist.length >= 7;

  return (
    <div>
      <PageHeader
        kicker="05 · Solana DeFi"
        title="Tokenized stocks as collateral in Solana lending"
        lead={`${fmtUsd(s.supplied_usd)} of tokenized stocks sit in Kamino, Jupiter Lend and Loopscale, and ${fmtUsd(
          s.borrowed_against_usd,
        )} is borrowed against them, at ${apy(s.borrow_apy)} a year on average.`}
      />

      <HeroBlock
        cols={3}
        lead={<LeadFigure value={fmtUsd(s.supplied_usd)} label={`of tokenized stocks deposited in Solana lending, across ${fmtInt(s.tokens)} stock tokens`} />}
      >
        <Stat solana label="Borrowed against them" value={fmtUsd(s.borrowed_against_usd)} sub={`${fmtPct(s.ltv_used)} of the stocks deposited`} />
        <Stat label="Borrowers pay, on average" value={apy(s.borrow_apy)} sub={`${apy(s.borrow_apy_min)} to ${apy(s.borrow_apy_max)} by market`} />
        <Stat label="Lenders of that debt earn" value={apy(s.lend_apy)} sub="stablecoin supply rate, weighted by debt" />
        <Stat label="Stock tokens borrowed" value={fmtUsd(s.stock_borrowed_usd)} sub="borrowing the stock itself, Kamino only" />
        <Stat label={`${s.top_symbol ?? "Largest"} share of deposits`} value={fmtPct(s.top_share)} sub={`top 5 tokens: ${fmtPct(s.top5_share)}`} />
        <Stat label="Jupiter Lend positions" value={fmtInt(s.jupiter_positions)} sub={`in ${fmtInt(jup?.markets)} stock vaults`} />
      </HeroBlock>

      <Section
        id="protocols"
        toc="Protocols"
        title="Where the stocks are deposited"
        lead={
          <>
            Kamino holds {fmtPct((num(kam?.supplied_usd) ?? 0) / (num(s.supplied_usd) || 1))} of the stocks deposited, in {fmtInt(kam?.markets)} markets
            built around them; Jupiter Lend holds {fmtPct((num(jup?.supplied_usd) ?? 0) / (num(s.supplied_usd) || 1))} in {fmtInt(jup?.markets)} vaults.
            Loopscale lists {fmtInt(s.loopscale_listed)} stock tokens as collateral but holds only {fmtUsd(ls?.supplied_usd)} of them.
            {issuers.length > 0 && <> The tokens come from {issuers.join(", ").replace(/, ([^,]*)$/, " and $1")}.</>}
          </>
        }
      >
        <div className="grid gap-12 lg:grid-cols-[1fr_1.5fr]">
          <Figure title="Deposited and borrowed against, by protocol" source={SOURCE_ALL} asOf={as} csv={D.csv_markets} coingecko={false}>
            <HBarPair
              data={protoBars}
              x="label"
              fmt="usd"
              series={[
                ["supplied_usd", "Stocks deposited"],
                ["borrowed_against_usd", "Borrowed against them"],
              ]}
            />
          </Figure>
          <Figure title="The three protocols" sub="Debt-weighted rates. Kamino and Jupiter Lend rates float with use; Loopscale loans are fixed-rate." source={SOURCE_ALL} asOf={as} csv={D.csv_markets} coingecko={false}>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Protocol</th>
                    <th className="num">Stocks deposited</th>
                    <th className="num">Borrowed against</th>
                    <th className="num">Borrow APY</th>
                    <th className="num">Lend APY</th>
                    <th className="num">Stock tokens</th>
                  </tr>
                </thead>
                <tbody>
                  {protos.map((r) => (
                    <tr key={r.protocol}>
                      <td className="font-medium">
                        <ExtLink href={PROTOCOL_URLS[r.protocol]}>{r.name ?? PROTOCOL_NAMES[r.protocol]}</ExtLink>
                      </td>
                      <td className="num">{fmtUsd(r.supplied_usd)}</td>
                      <td className="num">{fmtUsd(r.borrowed_against_usd)}</td>
                      <ApyCell v={r.borrow_apy} />
                      <ApyCell v={r.lend_apy} />
                      <td className="num">{fmtInt(r.tokens)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          </Figure>
        </div>
      </Section>

      <Section
        id="stocks"
        toc="Stocks used"
        title="Which stocks are used"
        lead={
          tokens.length > 0 ? (
            <>
              {tokens[0].symbol} alone is {fmtPct(s.top_share)} of the stocks deposited
              {num(tokens[0].supplied_share_of_mcap) !== null && <>, and {fmtPct(tokens[0].supplied_share_of_mcap)} of its own market cap sits in these protocols</>}. The five largest
              tokens are {fmtPct(s.top5_share)} of the total
              {tokens.length > 5 && <>, and the other {fmtInt(tokens.length - 5)} share the remaining {fmtPct(1 - (num(s.top5_share) ?? 0))}</>}.
            </>
          ) : undefined
        }
      >
        <div className="grid gap-12 lg:grid-cols-[1fr_1.6fr]">
          <Figure title="Deposited and borrowed against, by stock token" source={SOURCE_ALL} asOf={as} csv={D.csv} coingecko={false}>
            <HBarPair
              data={topTokens}
              x="label"
              fmt="usd"
              series={[
                ["supplied_usd", "Deposited"],
                ["borrowed_against_usd", "Borrowed against"],
              ]}
            />
          </Figure>
          <Figure
            title="Every stock token in Solana lending"
            sub="Borrow APY is the cheapest market for that token. Share of market cap uses the token's CoinGecko market cap (all chains). Kamino's borrowing is split across a market's collateral by borrowing power, so per-token figures there are estimates."
            source={`${SOURCE_ALL}; market cap from CoinGecko /coins/markets`}
            asOf={as}
            csv={D.csv}
          >
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>Issuer</th>
                    <th className="num">Deposited</th>
                    <th className="num">Borrowed against</th>
                    <th className="num">Cheapest borrow</th>
                    <th className="num">Max LTV</th>
                    <th className="num">Of market cap</th>
                    <th>Where</th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.map((t) => {
                    const where = (["kamino", "jupiter", "loopscale"] as DefiProtocol[]).filter((k) => (num((t as unknown as Row)[`${k}_supplied_usd`]) ?? 0) >= 1000);
                    return (
                      <tr key={t.mint}>
                        <td className="font-medium" title={t.name ?? ""}>
                          <StockName id={t.rwa_id}>{t.symbol ?? t.mint.slice(0, 6)}</StockName>
                        </td>
                        <td className="max-w-[9rem] truncate text-ink-2">{t.issuer ?? "n/a"}</td>
                        <td className="num">{fmtUsd(t.supplied_usd)}</td>
                        <td className="num">{fmtUsd(t.borrowed_against_usd)}</td>
                        <ApyCell v={t.min_borrow_apy} />
                        <td className="num">{num(t.max_ltv) === null ? <span className="text-ink-3">n/a</span> : fmtPct(t.max_ltv)}</td>
                        <td className="num">{fmtShare(t.supplied_share_of_mcap)}</td>
                        <td className="whitespace-nowrap text-ink-2">{where.map((k) => PROTOCOL_NAMES[k]).join(", ") || "n/a"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableWrap>
          </Figure>
        </div>
      </Section>

      <Section
        id="rates"
        toc="Rates"
        title="What borrowers pay and lenders earn"
        lead={
          <>
            {cheapest && dearest && (
              <>
                Borrowing against stocks costs from {apy(cheapest.borrow_apy)} ({cheapest.protocol_name}, {cheapest.venue}, in {cheapest.debt_asset}) to{" "}
                {apy(dearest.borrow_apy)} ({dearest.protocol_name}, {dearest.venue}).{" "}
              </>
            )}
            Lenders of the stablecoins earn the supply side of that, {apy(s.lend_apy)} on average. Depositing the stock itself earns almost nothing (
            {apy(s.supply_apy)}): few people borrow stock tokens, and only Kamino lets them.
          </>
        }
      >
        <Figure
          title="Every market and vault that lends against stocks"
          sub="Borrow APY: what borrowers pay on debt backed by stocks. Lend APY: what lenders of that debt asset earn (Kamino: the debt reserve's supply APY in the same market; Jupiter Lend: its Earn rate with rewards; Loopscale: the loan rate, before Loopscale's fee). Used: borrowed against ÷ deposited."
          source={SOURCE_ALL}
          asOf={as}
          csv={D.csv_markets}
          coingecko={false}
        >
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Protocol</th>
                  <th>Market or vault</th>
                  <th>Collateral</th>
                  <th>Borrow in</th>
                  <th className="num">Deposited</th>
                  <th className="num">Borrowed against</th>
                  <th className="num">Used</th>
                  <th className="num">Borrow APY</th>
                  <th className="num">Lend APY</th>
                  <th className="num">Max LTV</th>
                </tr>
              </thead>
              <tbody>
                {markets.map((m) => (
                  <tr key={`${m.protocol}:${m.address}`}>
                    <td className="whitespace-nowrap">{m.protocol_name ?? PROTOCOL_NAMES[m.protocol]}</td>
                    <td className="whitespace-nowrap font-medium">{m.venue}</td>
                    <td className="max-w-[14rem] truncate text-ink-2" title={m.collateral ?? ""}>
                      {m.collateral}
                    </td>
                    <td className="text-ink-2">{m.debt_asset}</td>
                    <td className="num">{fmtUsd(m.supplied_usd)}</td>
                    <td className="num">{fmtUsd(m.borrowed_against_usd)}</td>
                    <td className="num">{fmtPct((num(m.borrowed_against_usd) ?? 0) / (num(m.supplied_usd) || NaN))}</td>
                    <ApyCell v={m.borrow_apy} />
                    <ApyCell v={m.lend_apy} />
                    <td className="num">{num(m.max_ltv) === null ? <span className="text-ink-3">per loan</span> : fmtPct(m.max_ltv)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Figure>
        {shorts.length > 0 && (
          <Figure
            className="mt-12"
            title="Borrowing the stock itself"
            sub="Kamino's stock reserves can be borrowed, for example to short the stock; Jupiter Lend and Loopscale take stocks as collateral only."
            source={SOURCE_KAMINO}
            asOf={as}
            csv={D.csv_positions}
            coingecko={false}
          >
            <StatRow>
              {shorts.slice(0, 6).map((r) => (
                <Stat key={`${r.venue}:${r.mint}`} label={`${r.symbol} borrowed, ${r.venue}`} value={fmtUsd(r.stock_borrowed_usd)} sub={`at ${apy(r.stock_borrow_apy)} a year`} />
              ))}
            </StatRow>
          </Figure>
        )}
      </Section>

      {hasHist && (
        <Section
          id="history"
          toc="Growth"
          title="Deposits, debt and rates since launch"
          lead={
            <>
              Daily, from each protocol&apos;s own history: Kamino from {fmtDate(s.kamino_history_from)}, Loopscale from {fmtDate(s.loopscale_history_from)}. Jupiter Lend
              publishes no history, so its line starts on {fmtDate(s.jupiter_history_from)}, when Atlas began reading it.
            </>
          }
        >
          <div className="grid gap-12 lg:grid-cols-2">
            <Figure title="Stocks deposited" source={SOURCE_ALL} asOf={as} csv={D.csv_history} coingecko={false}>
              <TimeSeries
                data={hist}
                xKey="d"
                fmt="usd"
                series={[
                  { key: "kamino_supplied_usd", name: "Kamino" },
                  { key: "jupiter_supplied_usd", name: "Jupiter Lend" },
                  { key: "loopscale_supplied_usd", name: "Loopscale" },
                ]}
              />
            </Figure>
            <Figure title="Borrowed against stocks" source={SOURCE_ALL} asOf={as} csv={D.csv_history} coingecko={false}>
              <TimeSeries
                data={hist}
                xKey="d"
                fmt="usd"
                series={[
                  { key: "kamino_borrowed_against_usd", name: "Kamino" },
                  { key: "jupiter_borrowed_against_usd", name: "Jupiter Lend" },
                  { key: "loopscale_borrowed_against_usd", name: "Loopscale" },
                ]}
              />
            </Figure>
            <Figure title="Borrow APY against stocks" sub="Debt-weighted across each protocol's stock markets, 7-day average, from when $50k or more was borrowed." source={SOURCE_ALL} asOf={as} csv={D.csv_history} coingecko={false}>
              <TimeSeries
                data={hist}
                xKey="d"
                fmt="pct"
                series={[
                  { key: "kamino_borrow_apy", name: "Kamino" },
                  { key: "jupiter_borrow_apy", name: "Jupiter Lend" },
                  { key: "loopscale_borrow_apy", name: "Loopscale" },
                ]}
              />
            </Figure>
            <Figure title="Kamino: what lenders earn, and stocks borrowed" sub="Stablecoin supply APY in Kamino's stock markets (7-day average), and the value of stock tokens borrowed." source={SOURCE_KAMINO} asOf={as} csv={D.csv_history} coingecko={false}>
              <TimeSeries data={hist} xKey="d" fmt="pct" series={[{ key: "kamino_lend_apy", name: "Stablecoin lend APY" }]} height={150} />
              <div className="mt-6">
                <TimeSeries data={hist} xKey="d" fmt="usd" series={[{ key: "kamino_stock_borrowed_usd", name: "Stock tokens borrowed" }]} height={150} tone="context" />
              </div>
            </Figure>
          </div>
        </Section>
      )}

      <Section id="method" toc="Method" title="How this is measured">
        <ul className="prose-col list-disc space-y-2 pl-5 text-[0.9rem] leading-relaxed text-ink-2">
          <li>
            Every six hours Atlas reads each protocol&apos;s public API and keeps the markets, vaults and collateral that hold a Solana tokenized-stock mint (matched against
            the mints CoinGecko lists for each tokenized stock, so new listings appear on their own).
          </li>
          <li>
            <strong className="font-medium text-ink">Deposited</strong> is the value of stock tokens in the protocol. On Kamino a stock reserve can also be borrowed, so it
            is the reserve&apos;s total supply; on Jupiter Lend and Loopscale stocks are collateral only. Jupiter Lend vaults are valued at the vault&apos;s own oracle.
          </li>
          <li>
            <strong className="font-medium text-ink">Borrowed against</strong> is the debt backed by stocks. Jupiter Lend (one stock per vault) and Loopscale (per collateral)
            report it directly. Kamino reports borrowing per market, so each market&apos;s stablecoin debt is split across its collateral by deposits × max LTV; in these
            markets almost all collateral is stocks, so market totals are close to exact and per-token figures are estimates.
          </li>
          <li>
            Rates are annual yields (APY) at the time of the snapshot, weighted by the debt they apply to. Incentive rewards are included for Jupiter Lend Earn; Kamino rates are
            interest only.
          </li>
        </ul>
      </Section>
    </div>
  );
}
