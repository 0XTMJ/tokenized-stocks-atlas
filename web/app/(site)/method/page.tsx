import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { PageHeader, Panel, TableWrap } from "@/components/ui";
import { dataUrl, getMeta } from "@/lib/data";
import { fmtDateTime, fmtInt } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Method", description: "Sources, definitions, caveats and live data coverage." };

function readMethod(): string {
  const dirs = [process.env.CONTENT_DIR, path.join(process.cwd(), "content")].filter(Boolean) as string[];
  for (const d of dirs) {
    try {
      return fs.readFileSync(path.join(d, "method.md"), "utf8");
    } catch {}
  }
  return "# Method\n\nThe method write-up is not available in this build.";
}

const SKIP = new Set(["attribution", "collector_last_ok", "counts", "generated_at", "markets_snapshot", "key_tier"]);

export default function MethodPage() {
  const md = readMethod();
  const meta = getMeta();
  const counts: [string, unknown][] = [
    ...Object.entries(meta.counts ?? {}),
    ...Object.entries(meta).filter(([k, v]) => !SKIP.has(k) && (typeof v === "number" || v === null || typeof v === "string")),
  ];
  const runs = Object.entries(meta.collector_last_ok ?? {});
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
      <div className="prose-method min-w-0">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{md}</ReactMarkdown>
      </div>
      <aside className="min-w-0 space-y-4">
        <PageHeader eyebrow="Live" title="Coverage" />
        <Panel title="Snapshot" source="meta.json" csv="meta.json">
          <table className="data-table">
            <tbody>
              <tr>
                <td className="text-muted-foreground">Generated</td>
                <td className="num">{fmtDateTime(meta.generated_at)}</td>
              </tr>
              <tr>
                <td className="text-muted-foreground">Markets snapshot</td>
                <td className="num">{meta.markets_snapshot ?? "n/a"}</td>
              </tr>
              <tr>
                <td className="text-muted-foreground">CoinGecko key tier</td>
                <td className="num">{meta.key_tier ?? "n/a"}</td>
              </tr>
            </tbody>
          </table>
        </Panel>
        <Panel title="Counts and sources">
          <TableWrap>
            <table className="data-table">
              <tbody>
                {counts.map(([k, v]) => (
                  <tr key={k}>
                    <td className="text-muted-foreground">{k.replace(/_/g, " ")}</td>
                    <td className="num">{typeof v === "number" ? fmtInt(v) : v == null ? <span className="text-muted-foreground">pending</span> : String(v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Panel>
        <Panel title="Last successful collector runs">
          {runs.length ? (
            <table className="data-table">
              <tbody>
                {runs.map(([k, v]) => (
                  <tr key={k}>
                    <td className="text-muted-foreground">{k}</td>
                    <td className="num">{fmtDateTime(v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-[13px] text-muted-foreground">No collector runs recorded.</p>
          )}
        </Panel>
        <p className="text-[11px] text-muted-foreground">
          {meta.attribution?.text || "Data: CoinGecko API"} ·{" "}
          <a className="link" href={meta.attribution?.url || "https://www.coingecko.com/en/api"} target="_blank" rel="noopener noreferrer">
            coingecko.com/en/api
          </a>{" "}
          · raw files under <a className="link" href={dataUrl("meta.json") ?? "#"}>/data/</a>
        </p>
      </aside>
    </div>
  );
}
