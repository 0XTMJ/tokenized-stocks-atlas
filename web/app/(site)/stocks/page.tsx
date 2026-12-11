import type { Metadata } from "next";
import StocksTable, { type SlimStock } from "@/components/StocksTable";
import { PageHeader, SourceFooter } from "@/components/ui";
import { getStocks } from "@/lib/data";
import { num } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Stocks", description: "Every tokenized stock and ETF tracked by CoinGecko, with fragmentation and Solana share." };

export default function StocksPage() {
  const { rows, csv, as_of } = getStocks();
  const slim: SlimStock[] = rows.map((r) => ({
    id: r.rwa_id,
    symbol: r.symbol || "",
    name: r.name || r.rwa_id,
    type: r.asset_type === "stock" ? "stock" : r.asset_type === "etf" ? "etf" : "other",
    preIpo: !!r.pre_ipo,
    detail: !!r.has_detail,
    mcap: num(r.market_cap),
    vol: num(r.volume),
    chg: num(r.mcap_chg_24h),
    perpX: num(r.perp_x_spot),
    issuers: num(r.n_issuers),
    chains: num(r.n_chains),
    solHolders: num(r.solana_holders_share),
    topIssuerShare: num(r.top_issuer_share),
    topIssuer: r.top_issuer ?? null,
    solTokens: num(r.n_solana_tokens),
  }));
  const withDetail = slim.filter((s) => s.detail).length;
  return (
    <div>
      <PageHeader
        eyebrow="Universe"
        title="Tokenized stocks and ETFs"
        lead={
          <>
            {slim.length.toLocaleString()} tokenized equities tracked by CoinGecko. Market cap and volume are summed across every
            issuer&apos;s token. Names with a link ({withDetail}) have a full fragmentation profile; the rest show market data only (detail
            pending).
          </>
        }
      />
      <StocksTable rows={slim} />
      <SourceFooter source="CoinGecko /rwas/markets and /rwas/{id}" asOf={as_of ?? null} csv={csv} />
    </div>
  );
}
