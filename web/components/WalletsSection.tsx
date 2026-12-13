import { HBarChart, TimeSeries } from "@/components/charts";
import { Figure, LeadFigure, Section, Stat, StatRow, TableWrap } from "@/components/ui";
import type { Wallets } from "@/lib/data";
import { fmtCount, fmtInt, fmtNum, fmtPct, fmtUsd, num } from "@/lib/format";
import { na } from "@/components/word";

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
  const dust = num(n) !== null && num(lv["1"]) !== null ? (num(n) as number) - (num(lv["1"]) as number) : null;
  const crossRows: [string, string][] = [
    ["0", "Every wallet"],
    ["500", "Worth $500+"],
    ["1000", "Worth $1,000+"],
    ["10000", "Worth $10,000+"],
  ];
  return (
    <Section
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

      <div className="grid gap-12 lg:grid-cols-2">
        <Figure title="Wallets by number of different stocks held" sub="Two issuers' tokens for the same stock count as one stock." source={source} asOf={date} csv={w.csv}>
          <HBarChart
            data={(w.by_stocks ?? []).map((b) => ({ name: b.lo === 1 && b.hi === 1 ? "1 stock" : `${b.label} stocks`, wallets: b.wallets }))}
            x="name"
            y="wallets"
            fmt="int"
          />
        </Figure>
        <Figure title="Wallets by value held" sub="Each wallet's priced Solana stock tokens, summed." source={source} asOf={date} csv={w.csv}>
          <HBarChart data={(w.value_bands ?? []).map((b) => ({ name: b.label, wallets: b.wallets }))} x="name" y="wallets" fmt="int" />
          {dust !== null && (
            <p className="caption mt-3">
              {fmtCount(dust)} wallets ({share(dust, n)}) hold less than $1 in stock tokens: mostly airdrops and leftovers.
            </p>
          )}
        </Figure>
      </div>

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
                    <td className="num">{na(fmtInt(b.wallets))}</td>
                    <td className="num">{na(share(b.wallets, n))}</td>
                    <td className="num">{na(share(b.value, totalValue))}</td>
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
                      <td className="num">{na(fmtInt(total))}</td>
                      <td className="num">{na(share(c?.["2"], total))}</td>
                      <td className="num">{na(share(c?.["5"], total))}</td>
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
                      <div className="caption">{why}</div>
                    </td>
                    <td className="num">{na(fmtInt(w.excluded?.[key]?.owners))}</td>
                    <td className="num">{na(fmtUsd(w.excluded?.[key]?.value))}</td>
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
