import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import CopyButton from "@/components/CopyButton";
import { SourceFooter } from "@/components/ui";
import { getNote } from "@/lib/data";
import { fmtDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ week: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { week } = await params;
  const n = getNote(week);
  return { title: n?.title || week, description: n?.summary || undefined };
}

function describe(d: unknown): string {
  if (typeof d === "string") return d;
  if (d && typeof d === "object") {
    const o = d as Record<string, unknown>;
    const text = o.text ?? o.template ?? o.claim ?? o.sentence;
    const why = o.reason ?? o.why ?? o.check;
    if (text) return `${String(text)}${why ? ` (${String(why)})` : ""}`;
    return JSON.stringify(d);
  }
  return String(d);
}

export default async function NotePage({ params }: Props) {
  const { week } = await params;
  const n = getNote(week);
  if (!n) notFound();
  const dropped = Array.isArray(n.dropped) ? n.dropped : [];
  const thread = Array.isArray(n.thread) ? n.thread.filter((t) => typeof t === "string") : [];
  const polished = typeof n.polished === "string" ? n.polished : null;
  return (
    <article className="max-w-3xl">
      <Link href="/notes" className="link text-[12px]">
        ← All notes
      </Link>
      <div className="eyebrow mb-1 mt-3">
        {n.week} · generated {fmtDateTime(n.generated_at)}
      </div>
      <h1 className="text-xl font-semibold sm:text-2xl">{n.title || n.week}</h1>
      {n.summary && <p className="mt-3 text-[15px] leading-relaxed">{n.summary}</p>}

      {(n.sections ?? []).map((sec, i) => (
        <section key={i} className="mt-6">
          <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wider text-muted-foreground">{sec.heading}</h2>
          <ul className="space-y-2">
            {(sec.sentences ?? []).map((s, j) => (
              <li key={j} className="text-[14px] leading-relaxed">
                {s.link ? (
                  <Link href={s.link} className="hover:underline">
                    {s.text}
                  </Link>
                ) : (
                  s.text
                )}
                {s.source && <span className="ml-2 text-[11px] text-muted-foreground">[{s.source}]</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}

      {polished && (
        <section className="mt-8">
          <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wider text-muted-foreground">Edited version</h2>
          <p className="whitespace-pre-line text-[14px] leading-relaxed">{polished}</p>
        </section>
      )}

      {thread.length > 0 && (
        <section className="mt-8">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted-foreground">X thread draft</h2>
            <CopyButton label="Copy thread" text={thread.join("\n\n")} className="text-[12px]" />
          </div>
          <pre className="surface overflow-x-auto whitespace-pre-wrap p-4 text-[13px] leading-relaxed">
            {thread.map((t, i) => `${i + 1}/ ${t}`).join("\n\n")}
          </pre>
        </section>
      )}

      <section className="mt-8">
        <details className="surface p-4">
          <summary className="cursor-pointer text-[13px]">Claims dropped by verification: {dropped.length}</summary>
          {dropped.length > 0 ? (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-[13px] text-muted-foreground">
              {dropped.map((d, i) => (
                <li key={i}>{describe(d)}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[13px] text-muted-foreground">Every templated claim passed its check this week.</p>
          )}
        </details>
      </section>
      <SourceFooter source={n.attribution || "Computed from the weekly snapshot"} asOf={n.generated_at ? fmtDateTime(n.generated_at) : null} csv={`notes/${week}.json`} />
    </article>
  );
}
