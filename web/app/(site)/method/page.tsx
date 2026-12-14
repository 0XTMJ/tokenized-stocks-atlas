import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { COINGECKO_API, PageHeader, TableWrap } from "@/components/ui";
import { asOf, dataUrl, getMeta } from "@/lib/data";
import { fmtDateTime, fmtInt } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Method", description: "Sources, definitions, caveats and live data coverage." };

function readMethod(): string {
  // the image copies docs/method.md into CONTENT_DIR; in dev it is read from the repo's docs/
  const dirs = [process.env.CONTENT_DIR, path.join(process.cwd(), "..", "docs")].filter(Boolean) as string[];
  for (const d of dirs) {
    try {
      return fs.readFileSync(path.join(d, "method.md"), "utf8");
    } catch {}
  }
  return "# Method\n\nThe method write-up is not available in this build.";
}

/** Heading anchor: "Sectors, fund types and listings" -> "sectors-fund-types-and-listings". */
function slug(children: React.ReactNode): string {
  const text = (Array.isArray(children) ? children : [children]).map((c) => (typeof c === "string" ? c : "")).join("");
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** The markdown's leading "# Title" becomes the page title; the rest is the body. */
function splitTitle(md: string): { title: string; body: string } {
  const m = md.match(/^\s*#\s+(.+?)\s*\n/);
  if (!m) return { title: "Method", body: md };
  return { title: m[1], body: md.slice(m[0].length) };
}

const SKIP = new Set(["attribution", "collector_last_ok", "counts", "generated_at", "markets_snapshot", "key_tier"]);

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rule-top pt-4">
      <h3 className="display text-[1.2rem] leading-snug text-ink">{title}</h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export default function MethodPage() {
  const { title, body } = splitTitle(readMethod());
  const meta = getMeta();
  const counts: [string, unknown][] = [
    ...Object.entries(meta.counts ?? {}),
    ...Object.entries(meta).filter(([k, v]) => !SKIP.has(k) && (typeof v === "number" || v === null || typeof v === "string")),
  ];
  const runs = Object.entries(meta.collector_last_ok ?? {});
  const as = asOf();
  return (
    <div>
      <PageHeader kicker={`Method · Snapshot ${as ?? "n/a"}`} title={title} lead="Sources, definitions and caveats for every number on the site, with the live data coverage alongside." />
      <div className="grid gap-14 border-t border-ink pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)] lg:gap-16">
        <div className="prose-method min-w-0 [&_code]:[overflow-wrap:anywhere] [&>h2:first-child]:mt-0 [&>h2:first-child]:border-t-0 [&>h2:first-child]:pt-0">
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ h2: ({ children }) => <h2 id={slug(children)}>{children}</h2> }}>
            {body}
          </ReactMarkdown>
        </div>
        <aside className="min-w-0 space-y-10 lg:sticky lg:top-6 lg:self-start">
          <div className="kicker">Live coverage</div>
          <Block title="Snapshot">
            <table className="data-table">
              <tbody>
                <tr>
                  <td className="text-ink-2">Generated</td>
                  <td className="num">{fmtDateTime(meta.generated_at)}</td>
                </tr>
                <tr>
                  <td className="text-ink-2">Markets snapshot</td>
                  <td className="num">{meta.markets_snapshot ?? "n/a"}</td>
                </tr>
                <tr>
                  <td className="text-ink-2">CoinGecko key tier</td>
                  <td className="num">{meta.key_tier ?? "n/a"}</td>
                </tr>
              </tbody>
            </table>
          </Block>
          <Block title="Counts and sources">
            <TableWrap>
              <table className="data-table">
                <tbody>
                  {counts.map(([k, v]) => (
                    <tr key={k}>
                      <td className="text-ink-2">{k.replace(/_/g, " ")}</td>
                      <td className="num">{typeof v === "number" ? fmtInt(v) : v == null ? <span className="font-sans text-ink-3">pending</span> : String(v)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          </Block>
          <Block title="Last successful collector runs">
            {runs.length ? (
              <TableWrap>
                <table className="data-table">
                  <tbody>
                    {runs.map(([k, v]) => (
                      <tr key={k}>
                        <td className="text-ink-2">{k.replace(/_/g, " ")}</td>
                        <td className="num">{fmtDateTime(v)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            ) : (
              <p className="text-[0.875rem] text-ink-2">No collector runs recorded.</p>
            )}
          </Block>
          <p className="caption">
            <a className="underline decoration-rule-strong underline-offset-2 hover:text-ink" href={meta.attribution?.url || COINGECKO_API} target="_blank" rel="noopener noreferrer">
              {meta.attribution?.text || "Data: CoinGecko API"}
            </a>
            <span className="mx-1.5">·</span>
            Raw files under{" "}
            <a className="underline decoration-rule-strong underline-offset-2 hover:text-ink" href={dataUrl("meta.json") ?? "#"}>
              /data/
            </a>
          </p>
        </aside>
      </div>
    </div>
  );
}
