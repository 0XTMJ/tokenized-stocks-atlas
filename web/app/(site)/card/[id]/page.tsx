import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import CardView from "@/components/CardView";
import { asOf, getCard, getCards } from "@/lib/data";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const card = getCard(id);
  if (!card) return { title: "Card not found" };
  const title = card.title || "Tokenized stocks on Solana";
  const description = `${card.sentence || card.detail || ""} Data: CoinGecko API.`.trim();
  return {
    title,
    description,
    openGraph: { title, description, type: "article", url: `/card/${id}` },
    twitter: { card: "summary_large_image", title, description },
    alternates: { canonical: `/card/${id}` },
  };
}

export default async function CardPage({ params }: Props) {
  const { id } = await params;
  const card = getCard(id);
  if (!card) notFound();
  const others = getCards().filter((c) => c.id !== id && c.status !== "pending" && c.sentence);
  // Solana findings first, then the cross-chain context, as on the home page.
  const ordered = [...others.filter((c) => c.scope !== "context"), ...others.filter((c) => c.scope === "context")];
  return (
    <div>
      <Link href="/" prefetch={false} className="text-[0.8125rem] text-ink-2 hover:text-solana">
        ← All findings
      </Link>
      <div className="mt-6 max-w-[52rem] border-t border-ink pt-6">
        <CardView card={card} asOf={asOf()} standalone />
      </div>
      {ordered.length > 0 && (
        <section className="mt-16">
          <h2 className="kicker mb-2">More findings</h2>
          <ul className="border-b border-rule">
            {ordered.map((c) => (
              <li key={c.id} className="rule-top grid gap-1 py-4 sm:grid-cols-[14rem_1fr] sm:gap-6">
                <Link href={`/card/${c.id}`} prefetch={false} className="text-[0.875rem] font-medium text-ink hover:text-solana">
                  {c.title}
                  {c.scope === "context" && <span className="ml-1.5 font-normal text-ink-3">· context</span>} →
                </Link>
                <p className="display text-[1.125rem] leading-snug text-ink-2">{c.sentence}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
