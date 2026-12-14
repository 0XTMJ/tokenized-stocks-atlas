import type { Metadata } from "next";
import Leaders from "@/components/Leaders";
import StockSpotlight from "@/components/StockSpotlight";
import StocksTable, { type SlimStock } from "@/components/StocksTable";
import { Figure, PageHeader, Section, SourceFooter } from "@/components/ui";
import { getStocks } from "@/lib/data";
import { leaderScopes } from "@/lib/leaders";
import { num } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Stocks", description: "Every tokenized stock with a Solana token: Solana holders, DEX volume and liquidity, with all-chain figures as context." };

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
    solHoldersN: num(r.holders_solana),
    solVol: num(r.dex_volume_solana),
    solLiq: num(r.dex_liquidity_solana),
  }));
  const onSol = slim.filter((s) => (s.solTokens ?? 0) > 0).length;
  return (
    <div>
      <PageHeader
        kicker="Stocks"
        title="Every stock with a Solana token"
        lead={
          <>
            {onSol.toLocaleString()} of {slim.length.toLocaleString()} tokenized stocks and ETFs have a Solana token.
          </>
        }
      />
      <Section
        id="leaders"
        title="The top five by volume, liquidity and holders"
        toc="Top five"
        lead="Tokenized stocks and ETFs ranked on every chain or on Solana alone. Commodity and bond funds are left out."
      >
        <Figure source="CoinGecko /rwas/markets and /rwas/{id}, onchain token info and pools per deployment" asOf={as_of ?? null} csv={csv}>
          <Leaders scopes={leaderScopes(rows)} />
        </Figure>
      </Section>
      <Section id="anthropic" title="Anthropic across issuers and chains" toc="Anthropic">
        <StockSpotlight rows={rows} listed="anthropic" preIpo="anthropic-pre-ipo" />
      </Section>
      <Section id="all" title="Every stock" toc="Every stock">
        <StocksTable rows={slim} />
        <SourceFooter source="CoinGecko /rwas/markets and /rwas/{id}" asOf={as_of ?? null} csv={csv} />
      </Section>
    </div>
  );
}
