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
  const title = card.title || "Tokenized Stocks Atlas";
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
  const others = getCards().filter((c) => c.id !== id && c.status !== "pending");
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/" className="link text-[12px]">
        ← All findings
      </Link>
      <div className="mt-3">
        <CardView card={card} asOf={asOf()} standalone />
      </div>
      {others.length > 0 && (
        <div className="mt-8">
          <div className="eyebrow mb-2">More findings</div>
          <ul className="space-y-1 text-[13px]">
            {others.map((c) => (
              <li key={c.id}>
                <Link className="link" href={`/card/${c.id}`}>
                  {c.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
