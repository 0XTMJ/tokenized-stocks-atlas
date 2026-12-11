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

export default async function Embed({ params }: Props) {
  const { id } = await params;
  const card = getCard(id);
  if (!card) notFound();
  const pending = card.status === "pending" || !card.sentence;
  const as = asOf();
  return (
    <div className="min-h-screen bg-card p-4 text-foreground">
      <div className="eyebrow">{card.title}</div>
      {pending ? (
        <p className="mt-3 text-[13px] text-muted-foreground">{card.detail || "Pending: data is still being collected."}</p>
      ) : (
        <>
          <p className="mt-2 text-[15px] font-medium leading-snug">{card.sentence}</p>
          <div className="mt-3">
            <CardChart chart={card.chart as CardChartSpec | null} />
          </div>
        </>
      )}
      <div className="mt-3 flex flex-wrap gap-x-3 border-t pt-2 text-[11px] text-muted-foreground">
        <a className="link" href={`/card/${card.id}`} target="_blank" rel="noopener">
          Data: CoinGecko API · Tokenized Stocks Atlas
        </a>
        {as && <span>as of {as}</span>}
      </div>
    </div>
  );
}
