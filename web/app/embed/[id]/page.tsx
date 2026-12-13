import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CardChart, type CardChartSpec } from "@/components/charts";
import { asOf, getCard } from "@/lib/data";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const card = getCard(id);
  return { title: card?.title || "Embed", robots: { index: false } };
}

/** Iframe embed of one finding: no site chrome, compact, always carries the lockup and the CoinGecko attribution. */
export default async function Embed({ params }: Props) {
  const { id } = await params;
  const card = getCard(id);
  if (!card) notFound();
  const pending = card.status === "pending" || !card.sentence;
  const tone = card.scope === "context" ? "context" : "solana";
  const as = asOf();
  return (
    <div className="min-h-screen bg-paper px-4 py-4 text-ink sm:px-5">
      <div className="flex items-baseline justify-between gap-3 border-b border-ink pb-2">
        <a href={`/card/${card.id}`} target="_blank" rel="noopener" className="caption min-w-0 truncate text-ink-2 hover:text-solana">
          <span data-wordmark>
            <span className="font-semibold tracking-[-0.03em] text-ink">BasisPoint</span> <span className="display text-[14px] text-ink">Atlas</span>
          </span>
          <span className="mx-1.5 text-rule-strong">·</span>Tokenized stocks on Solana
        </a>
        {tone === "context" && <span className="caption shrink-0">context</span>}
      </div>
      <div className="kicker mt-3">{card.title}</div>
      {pending ? (
        <p className="ui mt-2 text-ink-2">{card.detail || "Pending: data is still being collected."}</p>
      ) : (
        <>
          <p className="lead mt-1.5 text-ink">{card.sentence}</p>
          <div className="mt-4">
            <CardChart chart={card.chart as CardChartSpec | null} tone={tone} />
          </div>
        </>
      )}
      <div className="caption mt-3 flex flex-wrap gap-x-2 gap-y-1 border-t border-rule pt-2">
        <a className="underline decoration-rule-strong underline-offset-2 hover:text-ink" href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">
          Data: CoinGecko API
        </a>
        {as && <span>· {as}</span>}
        <span>·</span>
        <a className="underline decoration-rule-strong underline-offset-2 hover:text-ink" href={`/card/${card.id}`} target="_blank" rel="noopener">
          Source and method
        </a>
      </div>
    </div>
  );
}
