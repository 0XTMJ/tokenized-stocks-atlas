import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Pending } from "@/components/ui";
import { getNote, getNoteWeeks } from "@/lib/data";
import { fmtDate } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Weekly notes", description: "Weekly, machine-verified notes on tokenized stocks." };

export default function NotesPage() {
  const weeks = getNoteWeeks();
  return (
    <div className="max-w-3xl">
      <PageHeader
        eyebrow="Weekly"
        title="Notes"
        lead="Each week the ETL writes a short note from templates filled with computed metrics. Every sentence is re-checked against the data before publishing; claims that fail are dropped and listed."
      />
      {weeks.length === 0 ? (
        <Pending>No notes yet.</Pending>
      ) : (
        <ul className="space-y-3">
          {weeks.map((w) => {
            const n = getNote(w);
            return (
              <li key={w} className="surface p-4">
                <div className="eyebrow">
                  {w} · {fmtDate(n?.generated_at)}
                </div>
                <Link href={`/notes/${w}`} className="mt-1 block text-[15px] font-semibold hover:underline">
                  {n?.title || w}
                </Link>
                {n?.summary && <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{n.summary}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
