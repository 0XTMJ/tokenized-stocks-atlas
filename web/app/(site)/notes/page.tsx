import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Pending, SourceFooter } from "@/components/ui";
import { getNote, getNoteWeeks } from "@/lib/data";
import { fmtDate } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Newsletter", description: "A short weekly newsletter on tokenized stocks, Solana first, with every claim checked against the data." };

export default function NotesPage() {
  const weeks = getNoteWeeks();
  return (
    <div>
      <PageHeader
        kicker="Newsletter"
        title="The week in tokenized stocks"
        lead="Each week the pipeline writes a short note from templates filled with computed metrics. Every sentence is re-checked against the data before it is published; claims that fail are dropped and listed."
      />
      {weeks.length === 0 ? (
        <Pending>No notes yet. The first weekly note is generated after the next ETL run.</Pending>
      ) : (
        <ol className="border-t border-ink">
          {weeks.map((w, i) => {
            const n = getNote(w);
            return (
              <li key={w} className="border-b border-rule py-6 sm:py-8">
                <div className="grid gap-2 md:grid-cols-[11rem_minmax(0,1fr)] md:gap-10">
                  <div className="kicker pt-1">
                    <span className="figure num">{w}</span>
                    <span className="mx-2 text-rule-strong">·</span>
                    <span className="figure">{fmtDate(n?.generated_at)}</span>
                  </div>
                  <div className="min-w-0">
                    <h2 className={`display text-ink ${i === 0 ? "text-[1.75rem] sm:text-[2.125rem]" : "text-[1.375rem] sm:text-[1.5rem]"}`}>
                      <Link href={`/notes/${w}`} prefetch={false} className="hover:text-solana">
                        {n?.title || w}
                      </Link>
                    </h2>
                    {n?.summary && <p className="prose-col mt-3 text-[1rem] leading-relaxed text-ink-2">{n.summary}</p>}
                    <Link href={`/notes/${w}`} prefetch={false} className="mt-3 inline-block text-[0.875rem] text-ink underline decoration-rule-strong underline-offset-4 hover:text-solana">
                      Read the note →
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <SourceFooter source="Computed from each weekly snapshot" />
    </div>
  );
}
