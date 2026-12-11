import Link from "next/link";
import type { Card } from "@/lib/data";
import { CardChart, type CardChartSpec } from "./charts";
import CopyButton from "./CopyButton";
import { SourceFooter } from "./ui";

export default function CardView({ card, asOf, standalone = false }: { card: Card; asOf?: string | null; standalone?: boolean }) {
  const pending = card.status === "pending" || !card.sentence;
  const Title = standalone ? "h1" : "h3";
  return (
    <article id={card.id} className="surface flex min-w-0 scroll-mt-20 flex-col p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <Title className="eyebrow !text-[11px]">
          {standalone ? card.title : <Link href={`/card/${card.id}`} className="hover:text-foreground">{card.title}</Link>}
        </Title>
        {pending && <span className="shrink-0 rounded-sm border px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">pending</span>}
      </div>
      {pending ? (
        <div className="mt-3 flex flex-1 flex-col justify-center rounded-md border border-dashed px-4 py-8 text-[13px] text-muted-foreground">
          <span>{card.detail || "This finding needs data the collector is still gathering."}</span>
        </div>
      ) : (
        <>
          <p className={`mt-2 font-medium leading-snug ${standalone ? "text-lg sm:text-xl" : "text-[15px] sm:text-base"}`}>{card.sentence}</p>
          <div className="mt-4 flex-1">
            <CardChart chart={card.chart as CardChartSpec | null} />
          </div>
          {card.caveat && <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">Caveat: {card.caveat}</p>}
        </>
      )}
      <SourceFooter
        source={card.source}
        asOf={asOf}
        csv={card.csv}
        extra={
          <span className="flex gap-3">
            <CopyButton label="Embed" iframe={{ path: `/embed/${card.id}`, title: card.title ?? undefined }} />
            <CopyButton label="Share" path={`/card/${card.id}`} />
          </span>
        }
      />
    </article>
  );
}
