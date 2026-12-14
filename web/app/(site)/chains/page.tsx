import type { Metadata } from "next";
import CardView from "@/components/CardView";
import { HBarChart, StackedShare, TimeSeries } from "@/components/charts";
import Link from "next/link";
import { ChainLabel, Figure, PageHeader, Pending, Section, Stat, StatRow, TableWrap } from "@/components/ui";
import { asOf, getCards, getChains, getPerpFunding, type Row } from "@/lib/data";
import { fmtInt, fmtPct, fmtUsd, fmtX, num } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Solana vs other chains",
  description: "How Solana compares with the other chains that carry tokenized stocks: holders, DEX volume, liquidity and deployments, plus the perps market for scale.",
};

type Key = "holders" | "dex_volume" | "dex_liquidity" | "deployments";

/** +0.12% / −0.04% */
function fmtSigned(v: unknown, digits = 2): string {
  const n = num(v);
  if (n === null) return "n/a";
  const p = n * 100;
  if (Math.abs(p) < 0.5 * 10 ** -digits) return `0.${"0".repeat(digits)}%`;
  return `${p > 0 ? "+" : "−"}${Math.abs(p).toFixed(digits)}%`;
}

export default function ChainsPage() {
  const { rows, mix, csv, csv_mix } = getChains();
  const as = asOf();
  const cards = getCards();
  const sol = rows.find((r) => r.network === "solana");
  const names = Object.fromEntries(rows.map((r) => [r.network, r.network_name || r.network]));
  // Rank among the chains that report the measure at all (holders are only known on some chains), ties share a rank.
  const withData = (key: Key) => rows.filter((r) => (num(r[key]) ?? 0) > 0);
  const rank = (key: Key) => {
    const v = num(sol?.[key]) ?? 0;
    return v > 0 ? 1 + withData(key).filter((r) => (num(r[key]) ?? 0) > v).length : null;
  };
  const ord = (n: number | null) => {
    if (n == null) return "n/a";
    const t = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
    return `${n}${t}`;
  };
  const measures: { key: Key; share: unknown; title: string; of: string; fmt: "int" | "usd"; source: string }[] = [
    { key: "holders", share: sol?.holders_share, title: "Holder positions", of: "of holder positions", fmt: "int", source: "CoinGecko onchain token info (holders)" },
    { key: "dex_volume", share: sol?.dex_volume_share, title: "DEX volume, 24 h", of: "of onchain DEX volume", fmt: "usd", source: "CoinGecko onchain tokens/multi (volume)" },
    { key: "dex_liquidity", share: sol?.dex_liquidity_share, title: "DEX liquidity", of: "of DEX liquidity", fmt: "usd", source: "CoinGecko onchain tokens/multi (reserves)" },
    { key: "deployments", share: sol?.deployments_share, title: "Token deployments", of: "of token deployments", fmt: "int", source: "CoinGecko /rwas/{id}?tokens=true (platforms)" },
  ];
  const mixMetric = rows.some((r) => (num(r.holders) ?? 0) > 0) ? "holders" : "deployments";
  const topNets = new Set([...rows].sort((a, b) => (num(b.holders) ?? 0) - (num(a.holders) ?? 0)).slice(0, 8).map((r) => r.network));
  const sorted = [...rows].sort((a, b) => (a.network === "solana" ? -1 : b.network === "solana" ? 1 : (num(b.holders) ?? 0) - (num(a.holders) ?? 0)));
  const ctxIds = ["perps-eat-spot", "fragmentation", "long-tail", "crypto-overbuys", "pre-ipo", "gold-on-solana"];
  const ctx = ctxIds.map((id) => cards.find((c) => c.id === id)).filter((c) => c && c.sentence);
  const hv = cards.find((c) => c.id === "holders-vs-volume");
  const P = getPerpFunding();
  const ps = P.summary;
  const perpCard = cards.find((c) => c.id === "perp-basis");
  const perpVen = (P.venues ?? []).slice(0, 14).map((v) => ({ ...v, label: v.venue ?? v.ex })) as Row[];
  const perpHist = P.history ?? [];

  return (
    <div>
      <PageHeader
        kicker="07 · Solana in context"
        title="Solana vs other chains"
        lead={`Tokenized stocks live on ${fmtInt(rows.length)} chains. Measured by who holds them, Solana ${rank("holders") === 1 ? "leads" : `ranks ${ord(rank("holders"))}`}; measured by where they trade onchain, ${rank("dex_volume") === 1 ? "it leads too" : rank("holders") === 1 ? "it does not" : `it ranks ${ord(rank("dex_volume"))}`}.`}
      />

      <div className="mb-14 grid grid-cols-2 gap-x-6 gap-y-10 border-t border-ink pt-8 md:grid-cols-4">
        {measures.map((m) => (
          <div key={m.key}>
            <div className="display text-[3rem] leading-none text-solana sm:text-[3.5rem]">{fmtPct(m.share)}</div>
            <div className="mt-2 text-[0.875rem] text-ink-2">{m.of}</div>
            <div className="caption mt-1">
              {ord(rank(m.key))} of {fmtInt(withData(m.key).length)} chains{withData(m.key).length < rows.length ? " with data" : ""}
            </div>
          </div>
        ))}
      </div>

      {hv && (
        <Section title={hv.title}>
          <CardView card={hv} asOf={as} showKicker={false} />
        </Section>
      )}

      <Section title="Four ways to measure a chain" lead="Solana in purple, every other chain in grey.">
        <div className="grid gap-x-12 gap-y-14 lg:grid-cols-2">
          {measures.map((m) => (
            <Figure key={m.key} title={m.title} source={m.source} asOf={as} csv={csv}>
              {rows.some((r) => (num(r[m.key]) ?? 0) > 0) ? (
                <HBarChart
                  data={[...rows].filter((r) => (num(r[m.key]) ?? 0) > 0).sort((a, b) => (num(b[m.key]) ?? 0) - (num(a[m.key]) ?? 0)).slice(0, 10) as unknown as Record<string, unknown>[]}
                  x="network_name"
                  y={m.key}
                  fmt={m.fmt}
                  highlightKey="network"
                />
              ) : (
                <Pending>Not collected for this measure.</Pending>
              )}
            </Figure>
          ))}
        </div>
      </Section>

      <Section title="One issuer per chain" lead={`Which issuers each chain's holder positions come from (top eight chains by ${mixMetric}).`}>
        <Figure source="CoinGecko /rwas/{id}?tokens=true and onchain token info" asOf={as} csv={csv_mix}>
          {mix.length ? (
            <StackedShare
              rows={mix.filter((m) => topNets.has(m.network ?? "")) as Record<string, unknown>[]}
              groupKey="network"
              stackKey="issuer_name"
              valueKey={mixMetric}
              groupLabel={names as Record<string, string>}
              neutral
            />
          ) : (
            <Pending>No issuer mix yet.</Pending>
          )}
        </Figure>
      </Section>

      <Section title="Every chain">
        <Figure source="CoinGecko /rwas tokens, onchain token info and tokens/multi" asOf={as} csv={csv}>
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Chain</th>
                  <th className="num">Holder positions</th>
                  <th className="num">Share</th>
                  <th className="num">DEX volume 24 h</th>
                  <th className="num">Share</th>
                  <th className="num">DEX liquidity</th>
                  <th className="num">Share</th>
                  <th className="num">Deployments</th>
                  <th className="num">Stocks</th>
                  <th className="num">Issuers</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.network} className={r.network === "solana" ? "solana-row" : ""}>
                    <td>
                      <ChainLabel network={r.network} name={r.network_name} />
                    </td>
                    <td className="num">{fmtInt(r.holders)}</td>
                    <td className="num text-ink-2">{fmtPct(r.holders_share)}</td>
                    <td className="num">{fmtUsd(r.dex_volume)}</td>
                    <td className="num text-ink-2">{fmtPct(r.dex_volume_share)}</td>
                    <td className="num">{fmtUsd(r.dex_liquidity)}</td>
                    <td className="num text-ink-2">{fmtPct(r.dex_liquidity_share)}</td>
                    <td className="num">{fmtInt(r.deployments)}</td>
                    <td className="num">{fmtInt(r.rwas)}</td>
                    <td className="num">{fmtInt(r.issuers)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Figure>
      </Section>


      {ps && (
        <Section id="perps" kicker="Context" title="Perps on the same stocks: open interest, basis and funding" lead={perpCard?.sentence ?? undefined}>
          <StatRow className="mb-10">
            <Stat label="Open interest on stock and ETF perps" value={fmtUsd(ps.oi)} sub={`${fmtX(ps.oi_over_tokenized_mcap)} the tokenized market cap of the same stocks`} />
            <Stat label="On onchain venues" value={fmtPct(ps.onchain_oi_share)} sub={`${fmtInt(ps.onchain_venues)} onchain venues of ${fmtInt(ps.venues)}`} />
            {(ps.solana_venues ?? []).length > 0 && (
              <Stat solana label="Open interest on Solana perp venues" value={fmtUsd(ps.solana_oi)} sub={(ps.solana_venues ?? []).join(", ")} />
            )}
            <Stat solana label="Solana spot vs perp, typical gap" value={fmtPct(ps.spot_vs_perp_abs_median, 2)} sub={`median over ${fmtInt(ps.spot_vs_perp_n)} stocks`} />
            <Stat label="Open interest paying funding now" value={fmtPct(ps.funding_live_share)} sub={ps.nyse_open ? "NYSE open at this snapshot" : "NYSE closed at this snapshot"} />
          </StatRow>
          <div className="grid gap-12 lg:grid-cols-[1fr_1.6fr]">
            <Figure title="Open interest by venue" source="CoinGecko /derivatives/exchanges/{id}" asOf={as} csv={P.csv_venues}>
              <HBarChart data={perpVen} x="label" y="oi" fmt="usd" maxLabel={16} tone="context" />
            </Figure>
            <Figure
              title="The stocks with the most perp open interest"
              sub="Hyperliquid funding is annualised from its hourly rate."
              source="CoinGecko /derivatives/exchanges/{id}; Solana prices from /coins/markets"
              asOf={as}
              csv={P.csv}
            >
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Stock</th>
                      <th className="num">Venues</th>
                      <th className="num">Open interest</th>
                      <th className="num">Perp vs index</th>
                      <th className="num">Solana spot vs perp</th>
                      <th className="num">Hyperliquid funding, a year</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(P.stocks ?? []).slice(0, 20).map((r) => (
                      <tr key={r.rwa_id}>
                        <td className="max-w-[12rem] truncate font-medium" title={r.name ?? ""}>
                          <Link className="link" href={`/stocks/${r.rwa_id}`} prefetch={false}>
                            {r.symbol ?? r.rwa_id}
                          </Link>
                        </td>
                        <td className="num">{fmtInt(r.venues)}</td>
                        <td className="num">{fmtUsd(r.oi)}</td>
                        <td className="num">{fmtSigned(r.premium)}</td>
                        <td className={`num ${num(r.spot_vs_perp) === null ? "text-ink-3" : ""}`}>{num(r.spot_vs_perp) === null ? "no Solana price" : fmtSigned(r.spot_vs_perp)}</td>
                        <td className="num text-ink-2">{num(r.hl_funding_apr) === null ? "n/a" : fmtSigned(r.hl_funding_apr, 1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Figure>
          </div>
          {perpHist.length >= 4 && (
            <Figure className="mt-12" title="Basis and funding over time" source="CoinGecko /derivatives/exchanges/{id}" asOf={as} csv={P.csv_history}>
              <TimeSeries
                data={perpHist as Row[]}
                xKey="t"
                fmt="pct2"
                series={[
                  { key: "premium", name: "Perp premium over index" },
                  { key: "funding_live_share", name: "Share of OI paying funding" },
                ]}
              />
            </Figure>
          )}
        </Section>
      )}

      {ctx.length > 0 && (
        <Section kicker="Context" title="Beyond Solana" lead="Findings across every chain, for scale.">
          <div className="grid gap-x-12 gap-y-16 lg:grid-cols-2">
            {ctx.map((c) => (
              <CardView key={c!.id} card={c!} asOf={as} />
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}
