import Link from "next/link";
import type { Card } from "@/lib/data";
import { CardChart, type CardChartSpec } from "./charts";
import CopyButton from "./CopyButton";
import { SourceFooter } from "./ui";

/**
 * A story card as an editorial figure: kicker, the finding in Newsreader, the chart that proves it,
 * caveat and source. No box. `compact` drops the chart (for lists of context findings).
 */
export default function CardView({
  card,
  asOf,
  standalone = false,
  compact = false,
  showKicker = true,
}: {
  card: Card;
  asOf?: string | null;
  standalone?: boolean;
  compact?: boolean;
  showKicker?: boolean;
}) {
  const pending = card.status === "pending" || !card.sentence;
  const tone = card.scope === "context" ? "context" : "solana";
  const Title = standalone ? "h1" : "h3";
  return (
    <article id={card.id} className="flex min-w-0 scroll-mt-6 flex-col">
      {showKicker && (
        <Title className="kicker">
          {standalone ? card.title : <Link href={`/card/${card.id}`} prefetch={false} className="hover:text-solana">{card.title}</Link>}
          {tone === "context" && <span className="ml-2 text-ink-3 normal-case tracking-normal">· context</span>}
        </Title>
      )}
      {pending ? (
        <p className="mt-3 text-[0.9375rem] text-ink-2">{card.detail || "This finding needs data the collector is still gathering."}</p>
      ) : (
        <>
          <p className={`display mt-3 text-ink ${standalone ? "text-[1.75rem] leading-[1.2] sm:text-[2rem] [text-wrap:balance]" : compact ? "text-[1.125rem] leading-snug" : "text-[1.1875rem] leading-[1.35] sm:text-[1.25rem]"}`}>
            {card.sentence}
          </p>
          {!compact && (
            <div className="mt-6 flex-1">
              <CardChart chart={card.chart as CardChartSpec | null} tone={tone} />
            </div>
          )}
          {card.caveat && !compact && <p className="caption mt-3 max-w-[72ch]">Caveat: {card.caveat}</p>}
        </>
      )}
      <SourceFooter
        full
        source={card.source}
        asOf={asOf}
        csv={card.csv}
        extra={
          <>
            <CopyButton label="Embed" iframe={{ path: `/embed/${card.id}`, title: card.title ?? undefined }} />
            <CopyButton label="Share" path={`/card/${card.id}`} />
          </>
        }
      />
    </article>
  );
}
