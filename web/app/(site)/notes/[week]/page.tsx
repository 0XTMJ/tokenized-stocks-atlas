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

/** Where a claim's link points, in words. */
function linkLabel(href: string): string {
  const path = href.split("#")[0] || "/";
  if (path === "/") return "See the finding";
  const name = path.replace(/^\/+/, "").split("/")[0].replace(/-/g, " ");
  return `See ${name}`;
}

export default async function NotePage({ params }: Props) {
  const { week } = await params;
  const n = getNote(week);
  if (!n) notFound();
  const dropped = Array.isArray(n.dropped) ? n.dropped : [];
  const thread = Array.isArray(n.thread) ? n.thread.filter((t) => typeof t === "string") : [];
  const polished = typeof n.polished === "string" ? n.polished : null;
  // Forecasts were retired; older notes still carry their "Outlook" section, which is no longer shown.
  const sections = (n.sections ?? []).filter((s) => s.heading !== "Outlook");
  const claims = sections.reduce((a, s) => a + (s.sentences?.length ?? 0), 0);
  return (
    <article className="max-w-[46rem]">
      <Link href="/notes" prefetch={false} className="text-[0.8125rem] text-ink-2 hover:text-solana">
        ← All notes
      </Link>

      <header className="mt-6 pb-10">
        <div className="kicker mb-4">
          Newsletter <span className="mx-2 text-rule-strong">·</span>
          <span className="figure num">{n.week}</span>
        </div>
        <h1 className="display text-[2.5rem] text-ink [text-wrap:balance] sm:text-[3.25rem]">{n.title || n.week}</h1>
        {n.summary && <p className="standfirst prose-col mt-5">{n.summary}</p>}
        <p className="caption mt-5">
          Generated <span className="figure">{fmtDateTime(n.generated_at)}</span> from the weekly snapshot
          <span className="mx-1.5">·</span>
          {claims} claim{claims === 1 ? "" : "s"} checked, {dropped.length} dropped
        </p>
      </header>

      {sections.map((sec, i) => (
        <section key={i} className="rule-top pb-6 pt-6 sm:pt-8">
          <h2 className="display text-[1.5rem] text-ink sm:text-[1.75rem]">{sec.heading}</h2>
          <div className="prose-col mt-4 space-y-5">
            {(sec.sentences ?? []).map((s, j) => (
              <div key={j}>
                <p className="text-[1rem] leading-[1.65] text-ink">{s.text}</p>
                {(s.source || s.link) && (
                  <p className="caption mt-1">
                    {s.source && (
                      <>
                        Source: <span className="figure">{s.source}</span>
                      </>
                    )}
                    {s.source && s.link && <span className="mx-1.5">·</span>}
                    {s.link && (
                      <Link href={s.link} prefetch={false} className="underline decoration-rule-strong underline-offset-2 hover:text-solana">
                        {linkLabel(s.link)} →
                      </Link>
                    )}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}

      {polished && (
        <section className="rule-top pb-6 pt-6 sm:pt-8">
          <h2 className="display text-[1.5rem] text-ink sm:text-[1.75rem]">Edited version</h2>
          <p className="prose-col mt-4 whitespace-pre-line text-[1rem] leading-[1.65] text-ink">{polished}</p>
        </section>
      )}

      {thread.length > 0 && (
        <section className="rule-top pb-6 pt-6 sm:pt-8">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="kicker">Thread draft for X</h2>
            <CopyButton label="Copy thread" text={thread.join("\n\n")} className="text-[0.8125rem] text-ink-2" />
          </div>
          <ol className="prose-col mt-3">
            {thread.map((t, i) => (
              <li key={i} className="grid grid-cols-[2.25rem_minmax(0,1fr)] border-b border-rule py-2.5 text-[0.875rem] leading-relaxed text-ink-2 last:border-b-0">
                <span className="figure text-[0.8125rem] text-ink-3">{i + 1}/</span>
                <span className="min-w-0 break-words">{t}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="rule-top pt-5">
        <details className="group">
          <summary className="cursor-pointer list-none text-[0.8125rem] text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
            <span className="kicker mr-2">Verification</span>
            {dropped.length === 0 ? `All ${claims} claims passed their checks.` : `${dropped.length} claim${dropped.length === 1 ? "" : "s"} dropped by verification.`}
            <span className="ml-2 text-ink-3 group-open:hidden">Show</span>
            <span className="ml-2 hidden text-ink-3 group-open:inline">Hide</span>
          </summary>
          {dropped.length > 0 ? (
            <ul className="prose-col mt-3 list-disc space-y-1 pl-5 text-[0.8125rem] leading-relaxed text-ink-2">
              {dropped.map((d, i) => (
                <li key={i}>{describe(d)}</li>
              ))}
            </ul>
          ) : (
            <p className="prose-col mt-2 text-[0.8125rem] leading-relaxed text-ink-2">
              Every templated claim passed its check this week. A claim that fails is removed from the note and listed here.
            </p>
          )}
        </details>
      </section>
      <SourceFooter source={n.attribution && n.attribution !== "Data: CoinGecko API" ? n.attribution : "Computed from the weekly snapshot"} asOf={n.generated_at ? fmtDateTime(n.generated_at) : null} csv={`notes/${week}.json`} />
    </article>
  );
}
