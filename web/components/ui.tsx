import Link from "next/link";
import { dataUrl } from "@/lib/data";

export const COINGECKO_API = "https://www.coingecko.com/en/api";

export function PageHeader({ title, lead, eyebrow }: { title: string; lead?: React.ReactNode; eyebrow?: string }) {
  return (
    <div className="mb-6 sm:mb-8">
      {eyebrow && <div className="eyebrow mb-2">{eyebrow}</div>}
      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
      {lead && <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">{lead}</p>}
    </div>
  );
}

export function Section({ title, lead, children, id }: { title: string; lead?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="mb-10 scroll-mt-20">
      <h2 className="mb-1 text-base font-semibold">{title}</h2>
      {lead && <p className="mb-4 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">{lead}</p>}
      {!lead && <div className="mb-3" />}
      {children}
    </section>
  );
}

export function Kpi({ label, value, sub, solana }: { label: string; value: React.ReactNode; sub?: React.ReactNode; solana?: boolean }) {
  return (
    <div className="surface min-w-0 px-3 py-3">
      <div className="eyebrow flex items-center gap-1.5 truncate">
        {solana && <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-solana" aria-hidden />}
        {label}
      </div>
      <div className="mt-1 truncate text-lg font-semibold tabular-nums sm:text-xl">{value}</div>
      {sub && <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

export function KpiGrid({ children }: { children: React.ReactNode }) {
  return <div className="mb-8 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">{children}</div>;
}

export function Pending({ children, title = "Pending" }: { children: React.ReactNode; title?: string }) {
  return (
    <div className="flex min-h-[120px] flex-col items-start justify-center gap-1 rounded-md border border-dashed px-4 py-6 text-[13px] text-muted-foreground">
      <span className="eyebrow">{title}</span>
      <span>{children}</span>
    </div>
  );
}

/** Footer used under every chart and table: source, CoinGecko attribution, as-of, CSV. */
export function SourceFooter({ source, asOf, csv, extra }: { source?: string | null; asOf?: string | null; csv?: string | null; extra?: React.ReactNode }) {
  const href = dataUrl(csv);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-2 text-[11px] text-muted-foreground">
      {source && <span className="min-w-0 break-words">Source: {source}</span>}
      <a className="link" href={COINGECKO_API} target="_blank" rel="noopener noreferrer">
        Data: CoinGecko API
      </a>
      {asOf && <span>as of {asOf}</span>}
      {href && (
        <a className="link" href={href} download>
          CSV
        </a>
      )}
      {extra}
    </div>
  );
}

export function Panel({
  title,
  sub,
  children,
  source,
  asOf,
  csv,
  className = "",
  extra,
}: {
  title?: React.ReactNode;
  sub?: React.ReactNode;
  children: React.ReactNode;
  source?: string | null;
  asOf?: string | null;
  csv?: string | null;
  className?: string;
  extra?: React.ReactNode;
}) {
  return (
    <div className={`surface min-w-0 p-4 ${className}`}>
      {title && <h3 className="text-sm font-semibold">{title}</h3>}
      {sub && <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">{sub}</p>}
      <div className={title || sub ? "mt-3" : ""}>{children}</div>
      <SourceFooter source={source} asOf={asOf} csv={csv} extra={extra} />
    </div>
  );
}

export function TableWrap({ children, maxHeight }: { children: React.ReactNode; maxHeight?: number }) {
  return (
    <div className="-mx-1 overflow-x-auto px-1" style={maxHeight ? { maxHeight, overflowY: "auto" } : undefined}>
      {children}
    </div>
  );
}

export function SolanaDot() {
  return <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-solana align-middle" aria-label="Solana" />;
}

export function ChainLabel({ network, name }: { network?: string | null; name?: string | null }) {
  const sol = (network || "").toLowerCase() === "solana";
  return (
    <span className={sol ? "font-semibold" : ""}>
      {sol && <SolanaDot />}
      {name || network || "n/a"}
    </span>
  );
}

export function StockLink({ id, hasDetail, children }: { id: string; hasDetail?: boolean | null; children: React.ReactNode }) {
  if (!hasDetail) return <>{children}</>;
  return (
    <Link className="hover:underline" href={`/stocks/${id}`}>
      {children}
    </Link>
  );
}

export function ExtLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a className="link" href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

/** Ordinal distribution bar (top10 / 11-20 / 21-40 / rest) in one hue, darkest = most concentrated. */
export function DistributionBar({ parts }: { parts: { label: string; value: number | null | undefined }[] }) {
  const vals = parts.map((p) => (typeof p.value === "number" && Number.isFinite(p.value) ? Math.max(0, p.value) : 0));
  const total = vals.reduce((a, b) => a + b, 0);
  if (!total) return <span className="text-muted-foreground">n/a</span>;
  const scale = total > 1.5 ? 100 : 1; // accept 0-1 or 0-100
  const ops = [1, 0.7, 0.45, 0.22];
  return (
    <div className="flex h-3 w-full min-w-[120px] overflow-hidden rounded-sm bg-muted" role="img" aria-label={parts.map((p, i) => `${p.label} ${((vals[i] / scale) * 100).toFixed(0)}%`).join(", ")}>
      {vals.map((v, i) => (
        <div
          key={parts[i].label}
          title={`${parts[i].label}: ${((v / scale) * 100).toFixed(1)}%`}
          style={{ width: `${(v / total) * 100}%`, background: "var(--cat-1)", opacity: ops[i] ?? 0.2 }}
          className="h-full border-r-2 border-card last:border-r-0"
        />
      ))}
    </div>
  );
}

export function DistributionLegend() {
  const ops = [1, 0.7, 0.45, 0.22];
  const labels = ["top 10", "11-20", "21-40", "rest"];
  return (
    <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
      {labels.map((l, i) => (
        <span key={l} className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: "var(--cat-1)", opacity: ops[i] }} />
          {l}
        </span>
      ))}
    </div>
  );
}

/** Simple horizontal share bar list (HTML, no JS). */
export function ShareBars({ rows }: { rows: { label: string; value: number | null | undefined; display: string; solana?: boolean; href?: string }[] }) {
  const max = Math.max(0, ...rows.map((r) => (typeof r.value === "number" ? r.value : 0)));
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-2 text-[12px]">
          <span className={`truncate ${r.solana ? "font-semibold" : ""}`} title={r.label}>
            {r.solana && <SolanaDot />}
            {r.href ? (
              <Link href={r.href} className="hover:underline">
                {r.label}
              </Link>
            ) : (
              r.label
            )}
          </span>
          <span className="h-2.5 rounded-sm bg-muted">
            <span
              className="block h-full rounded-sm"
              style={{
                width: `${max > 0 && typeof r.value === "number" ? Math.max(1, (r.value / max) * 100) : 0}%`,
                background: r.solana ? "var(--solana)" : "var(--cat-1)",
              }}
            />
          </span>
          <span className="w-16 text-right tabular-nums text-muted-foreground">{r.display}</span>
        </li>
      ))}
    </ul>
  );
}
