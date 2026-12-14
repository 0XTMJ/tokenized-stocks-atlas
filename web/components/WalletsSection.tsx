import { TimeSeries } from "@/components/charts";
import WalletDistribution, { type WalletDistData } from "@/components/WalletDistribution";
import { Figure, LeadFigure, Section, Stat, StatRow, TableWrap } from "@/components/ui";
import type { Wallets } from "@/lib/data";
import { fmtCount, fmtInt, fmtNum, fmtPct, fmtUsd, num } from "@/lib/format";

/** A share with enough digits that small ones don't read as 0%. */
function pctFine(x: number | null): string {
  if (x === null) return "n/a";
  return x > 0 && x < 0.001 ? fmtPct(x, 2) : x > 0 && x < 0.01 ? fmtPct(x, 1) : fmtPct(x);
}

function share(n: unknown, d: unknown): string {
  const a = num(n),
    b = num(d);
  return a !== null && b ? pctFine(a / b) : "n/a";
}

function distData(w: Wallets): WalletDistData {
  const nn = (x: unknown) => num(x);
  const band = (b: NonNullable<Wallets["value_bands"]>[number]) => ({
    label: String(b.label ?? ""),
    lo: Number(b.lo ?? 0),
    hi: b.hi == null ? null : Number(b.hi),
    wallets: Number(num(b.wallets) ?? 0),
    value: nn(b.value),
  });
  const ex = w.excluded;
  const exValue = ex ? (["program", "issuer", "custodian"] as const).reduce((s, k) => s + (num(ex[k]?.value) ?? 0), 0) : null;
  return {
    n: Number(num(w.wallets) ?? 0),
    cdfValue: (w.cdf_value ?? []).map((e) => ({ usd: e.usd, below: Number(num(e.below) ?? 0) })),
    cdfStocks: (w.cdf_stocks ?? []).map((e) => ({ stocks: e.stocks, below: Number(num(e.below) ?? 0) })),
    valueBands: (w.value_bands ?? []).map(band),
    stockBands: (w.by_stocks ?? []).map(band),
    atLeast1: nn(w.at_least_value?.["1"]),
    median: nn(w.value?.median),
    meanStocks: nn(w.mean_stocks),
    top1pct: nn(w.value?.top1pct),
    totalValue: nn(w.value?.total),
    excluded: { program: nn(ex?.program?.owners), issuer: nn(ex?.issuer?.owners), custodian: nn(ex?.custodian?.owners), value: exValue },
  };
}

const EXCLUDED: [keyof NonNullable<Wallets["excluded"]>, string, string][] = [
  ["program", "Pools and programs", "owner is a program-derived address, not a wallet"],
  ["issuer", "Issuer keys", "mint, freeze, delegate and multiplier authorities"],
  ["custodian", "Custodians and labelled pools", "the holder-exclusion list used on this page"],
];

/** Wallet concentration on Solana: unique wallets, how many stocks each holds, and how much. */
export default function WalletsSection({ w, showLead = true }: { w: Wallets; showLead?: boolean }) {
  const n = w.wallets;
  const ls = w.at_least_stocks ?? {};
  const lv = w.at_least_value ?? {};
  const cross = w.cross ?? {};
  const v = w.value ?? {};
  const date = (w.as_of ?? "").slice(0, 10);
  const totalValue = num(v.total);
  const source = "Every token account of every Solana stock mint (Helius getProgramAccountsV2), grouped by owner; prices from CoinGecko";
  const perWallet = num(w.cg_positions) && num(n) ? (num(w.cg_positions) as number) / (num(n) as number) : null;
  const hist = (w.history ?? []).filter((h) => num(h.wallets) !== null);
  const ps = w.program_sample;
  const maybeShare = ps ? (num(ps.groups.maybe_wallet) ?? 0) + (num(ps.groups.smart_wallet) ?? 0) : 0;
  const maybe = maybeShare && num(w.excluded?.program?.owners) ? Math.round(maybeShare * (num(w.excluded?.program?.owners) as number)) : 0;
  const crossRows: [string, string][] = [
    ["0", "Every wallet"],
    ["500", "Worth $500+"],
    ["1000", "Worth $1,000+"],
    ["10000", "Worth $10,000+"],
  ];
  return (
    <Section
      id="wallets"
      toc="Wallets and holdings"
      kicker="Wallets, not positions"
      title="How many wallets, and how much each holds"
      lead="We read every token account of every Solana stock mint from the chain and group them by the wallet that owns them, so a wallet holding five stocks counts once. Pools, programs, issuer keys and known custodians are left out. Only totals are kept, never wallet addresses."
    >
      <div className={`mb-12 grid gap-10 md:gap-16 ${showLead ? "md:grid-cols-[1fr_1.4fr]" : ""}`}>
        {showLead && (
        <LeadFigure
          value={fmtCount(n)}
          label={
            perWallet
              ? `unique wallets hold Solana stock tokens. CoinGecko counts ${fmtCount(w.cg_positions)} holder positions on the same tokens, about ${fmtNum(perWallet, 1)} per wallet.`
              : "unique wallets hold Solana stock tokens."
          }
        />
        )}
        <StatRow className={showLead ? "content-start" : "content-start lg:!grid-cols-6"}>
          <Stat label="Hold 2 or more stocks" value={fmtCount(ls["2"])} sub={`${share(ls["2"], n)} of wallets`} solana />
          <Stat label="Hold 5 or more stocks" value={fmtCount(ls["5"])} sub={`${share(ls["5"], n)} of wallets`} />
          <Stat label="Worth $500 or more" value={fmtCount(lv["500"])} sub={`${share(lv["500"], n)} of wallets`} />
          <Stat label="Worth $1,000 or more" value={fmtCount(lv["1000"])} sub={`${share(lv["1000"], n)} of wallets`} />
          <Stat label="Worth $10,000 or more" value={fmtCount(lv["10000"])} sub={`${share(lv["10000"], n)} of wallets`} />
          <Stat label="Median wallet" value={fmtUsd(v.median)} sub={`mean ${fmtUsd(v.mean)}`} />
        </StatRow>
      </div>

      <Figure
        title="How wallets are distributed"
        sub="Group wallets by the value of their Solana stock tokens or by how many different stocks they hold, then regroup, rescale or set wallet counts against the value each group holds. Hover a bar for the numbers."
        source={source}
        asOf={date}
        csv={w.csv}
      >
        <WalletDistribution d={distData(w)} />
      </Figure>

      <div className="mt-12 grid gap-12 lg:grid-cols-2">
        <Figure title="Few wallets hold most of the value" source={source} asOf={date} csv={w.csv}>
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Wallet value</th>
                  <th className="num">Wallets</th>
                  <th className="num">Share of wallets</th>
                  <th className="num">Share of value</th>
                </tr>
              </thead>
              <tbody>
                {(w.value_bands ?? []).map((b) => (
                  <tr key={b.label}>
                    <td>{b.label}</td>
                    <td className="num">{fmtInt(b.wallets)}</td>
                    <td className="num">{share(b.wallets, n)}</td>
                    <td className="num">{share(b.value, totalValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
          <p className="caption mt-3">
            The 10 largest wallets hold {fmtPct(v.top10_wallets)} of the value in wallets, the 100 largest {fmtPct(v.top100_wallets)}, the top 1% {fmtPct(v.top1pct)}. Value in wallets: {fmtUsd(v.total)}.
          </p>
        </Figure>
        <Figure title="Bigger wallets hold more stocks" source={source} asOf={date} csv={w.csv}>
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Wallets</th>
                  <th className="num">Count</th>
                  <th className="num">2+ stocks</th>
                  <th className="num">5+ stocks</th>
                </tr>
              </thead>
              <tbody>
                {crossRows.map(([k, label]) => {
                  const c = cross[k];
                  const total = c?.n ?? (k === "0" ? n : lv[k]);
                  return (
                    <tr key={k}>
                      <td>{label}</td>
                      <td className="num">{fmtInt(total)}</td>
                      <td className="num">{share(c?.["2"], total)}</td>
                      <td className="num">{share(c?.["5"], total)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        </Figure>
      </div>

      <div className="mt-12 grid gap-12 lg:grid-cols-2">
        <Figure title="Left out of the wallet counts" source={source} asOf={date}>
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Owner type</th>
                  <th className="num">Owners</th>
                  <th className="num">Value</th>
                </tr>
              </thead>
              <tbody>
                {EXCLUDED.map(([key, label, why]) => (
                  <tr key={key}>
                    <td>
                      {label}
                      <div className="text-[0.75rem] text-ink-3">{why}</div>
                    </td>
                    <td className="num">{fmtInt(w.excluded?.[key]?.owners)}</td>
                    <td className="num">{fmtUsd(w.excluded?.[key]?.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
          {ps && num(ps.n) ? (
            <p className="caption mt-3">
              Who the program owners are, from a sample of {fmtInt(ps.n)} looked up on this scan: {fmtPct((num(ps.groups.launchpad) ?? 0) + (num(ps.groups.pool) ?? 0))} launchpad bonding curves and
              pools, {fmtPct((num(ps.groups.maybe_wallet) ?? 0) + (num(ps.groups.smart_wallet) ?? 0))} system-owned or bare addresses that may be smart-contract wallets, {fmtPct(ps.groups.other_program)} other
              programs. Smart wallets belong to people, so the wallet count is a floor
              {maybe ? `: if all of those were wallets, there would be up to about ${fmtCount((num(n) ?? 0) + maybe)}` : ""}.
            </p>
          ) : null}
        </Figure>
        <Figure title="Wallets over time" sub="One scan a day; the series starts with the first scan." source={source} asOf={date} csv={w.csv_history}>
          {hist.length > 1 ? (
            <TimeSeries
              data={hist as unknown as Record<string, unknown>[]}
              series={[
                { key: "wallets", name: "Wallets" },
                { key: "stocks_2plus", name: "Hold 2+ stocks" },
              ]}
              fmt="int"
            />
          ) : (
            <p className="caption border-t border-rule pt-3">
              First scan on {date}. The daily series will build from here.
            </p>
          )}
        </Figure>
      </div>

      <p className="caption mt-8 max-w-[72ch]">
        A wallet is not a person: one exchange wallet can hold for many people, and one person can use several wallets. Values use CoinGecko token prices
        ({fmtInt(w.mints_priced)} of {fmtInt(w.mints_total)} mints have one); {pctFine(num(w.unpriced_position_share))} of positions are in unpriced tokens, which count toward stocks held but add no value.
        Scanned {fmtInt(w.mints_scanned)} mints and {fmtCount(w.token_accounts)} non-empty token accounts
        {num(w.mints_failed) ? `; ${fmtInt(w.mints_failed)} mints could not be read this run` : ""}. Snapshot {date}, refreshed daily.
      </p>
    </Section>
  );
}
