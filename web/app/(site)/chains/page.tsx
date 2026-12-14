import type { Metadata } from "next";
import CardView from "@/components/CardView";
import { CardChart, HBarChart, StackedShare, type CardChartSpec } from "@/components/charts";
import { ChainLabel, Figure, PageHeader, Pending, Section, TableWrap } from "@/components/ui";
import { asOf, getCards, getChains, getSolana } from "@/lib/data";
import { chainColor, issuerColor } from "@/lib/colors";
import { fmtInt, fmtPct, fmtUsd, num } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Solana vs.",
  description: "How Solana compares with the other chains that carry tokenized stocks: holders, DEX volume, liquidity, deployments and issuers.",
};

type Key = "holders" | "dex_volume" | "dex_liquidity" | "deployments";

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
  const ctxIds = ["fragmentation", "long-tail", "crypto-overbuys", "pre-ipo", "gold-on-solana"];
  const ctx = ctxIds.map((id) => cards.find((c) => c.id === id)).filter((c) => c && c.sentence);
  const hv = cards.find((c) => c.id === "holders-vs-volume");
  // issuer colours, and the Solana split stated as on the Issuers page (same rows, same numbers)
  const issuerOrder = [...new Set([...mix].sort((a, b) => (num(b[mixMetric]) ?? 0) - (num(a[mixMetric]) ?? 0)).map((m) => m.issuer_name ?? ""))];
  const palette = Object.fromEntries(issuerOrder.map((n, i) => [n, issuerColor(n, i)]));
  const solIss = (getSolana().issuers ?? []).filter((r) => (num(r.holders_share) ?? 0) >= 0.05);
  const colored = (key: Key) =>
    [...rows]
      .filter((r) => (num(r[key]) ?? 0) > 0)
      .sort((a, b) => (num(b[key]) ?? 0) - (num(a[key]) ?? 0))
      .slice(0, 10)
      .map((r) => ({ ...r, color: chainColor(r.network) })) as unknown as Record<string, unknown>[];

  return (
    <div>
      <PageHeader
        kicker="07 · Solana vs."
        title="Solana vs. other chains"
        lead={`Tokenized stocks live on ${fmtInt(rows.length)} chains. Measured by who holds them, Solana ${rank("holders") === 1 ? "leads" : `ranks ${ord(rank("holders"))}`}; measured by where they trade onchain, ${rank("dex_volume") === 1 ? "it leads too" : rank("holders") === 1 ? "it does not" : `it ranks ${ord(rank("dex_volume"))}`}.`}
      />

      <div className="mb-14 grid grid-cols-2 gap-x-6 gap-y-10 border-t border-ink pt-8 md:grid-cols-4">
        {measures.map((m) => (
          <div key={m.key}>
            <div className="figure text-[2.25rem] leading-none text-solana sm:text-[2.5rem]">{fmtPct(m.share)}</div>
            <div className="mt-2 text-[0.875rem] text-ink-2">{m.of}</div>
            <div className="caption mt-1">
              {ord(rank(m.key))} of {fmtInt(withData(m.key).length)} chains{withData(m.key).length < rows.length ? " with data" : ""}
            </div>
          </div>
        ))}
      </div>

      {hv && (
        <Section toc="Holders vs volume" title={hv.title ?? "Holders against volume"} lead={hv.sentence ?? undefined}>
          <Figure source={hv.source} asOf={as} csv={hv.csv}>
            <CardChart chart={hv.chart as CardChartSpec | null} />
          </Figure>
        </Section>
      )}

      <Section toc="Four measures" title="Four ways to measure a chain" lead="Solana in purple; each other chain keeps its colour across the page.">
        <div className="grid gap-x-12 gap-y-14 lg:grid-cols-2">
          {measures.map((m) => (
            <Figure key={m.key} title={m.title} source={m.source} asOf={as} csv={csv}>
              {rows.some((r) => (num(r[m.key]) ?? 0) > 0) ? (
                <HBarChart data={colored(m.key)} x="network_name" y={m.key} fmt={m.fmt} colorKey="color" />
              ) : (
                <Pending>Not collected for this measure.</Pending>
              )}
            </Figure>
          ))}
        </div>
      </Section>

      <Section
        toc="Issuers by chain"
        title="One issuer per chain"
        lead={
          <>
            Most chains carry one issuer&apos;s tokens; Solana is split
            {solIss.length ? <>: {solIss.map((r) => `${(r.issuer_name ?? "").replace(" Securities", "")} ${fmtPct(r.holders_share)}`).join(", ")} of holder positions, as on the Issuers page</> : null}.
          </>
        }
      >
        <Figure source="CoinGecko /rwas/{id}?tokens=true and onchain token info" asOf={as} csv={csv_mix}>
          {mix.length ? (
            <StackedShare
              rows={mix.filter((m) => topNets.has(m.network ?? "")) as Record<string, unknown>[]}
              groupKey="network"
              stackKey="issuer_name"
              valueKey={mixMetric}
              groupLabel={names as Record<string, string>}
              palette={palette}
              maxCats={8}
            />
          ) : (
            <Pending>No issuer mix yet.</Pending>
          )}
        </Figure>
      </Section>

      <Section toc="Every chain" title="Every chain">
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
                    <td className="whitespace-nowrap">
                      <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-[1px]" style={{ background: chainColor(r.network) }} />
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


      {ctx.length > 0 && (
        <Section kicker="Context" toc="Beyond Solana" title="Beyond Solana" lead="Findings across every chain, for scale.">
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
