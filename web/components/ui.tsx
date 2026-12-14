import Link from "next/link";

export const COINGECKO_API = "https://www.coingecko.com/en/api";

// ------------------------------------------------------------------ page and section headers

export function PageHeader({
  title,
  lead,
  eyebrow,
  kicker,
  children,
}: {
  title: React.ReactNode;
  lead?: React.ReactNode;
  eyebrow?: string;
  kicker?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const k = kicker ?? eyebrow;
  return (
    <header className="mb-10 sm:mb-14">
      {k && <div className="kicker mb-4">{k}</div>}
      <h1 className="display max-w-[22ch] text-[2.5rem] text-ink sm:text-[3.25rem]">{title}</h1>
      {lead && <p className="standfirst prose-col mt-4">{lead}</p>}
      {children}
    </header>
  );
}

/** A numbered chapter: hairline, "01 · Kicker", the finding as a display headline, then the proof. */
export function Chapter({
  n,
  kicker,
  headline,
  lead,
  children,
  id,
  more,
  toc,
}: {
  n?: string;
  kicker: string;
  headline?: React.ReactNode;
  lead?: React.ReactNode;
  children?: React.ReactNode;
  id?: string;
  more?: { href: string; label: string };
  /** Short label for the page's table of contents (defaults to the kicker). */
  toc?: string;
}) {
  return (
    <section id={id} data-toc={toc ?? kicker} className="rule-top scroll-mt-6 pb-4 pt-6 sm:pt-8">
      <div className="kicker mb-4 flex items-baseline justify-between gap-4">
        <span>
          {n && <span className="num figure">{n}</span>}
          {n && <span className="mx-2 text-rule-strong">·</span>}
          {kicker}
        </span>
        {more && (
          <Link href={more.href} prefetch={false} className="shrink-0 normal-case tracking-normal text-[13px] text-ink-2 hover:text-solana">
            {more.label} →
          </Link>
        )}
      </div>
      {headline && <h2 className="display max-w-[30ch] text-[1.75rem] text-ink sm:text-[2.125rem]">{headline}</h2>}
      {lead && <div className="prose-col mt-3 text-[1rem] leading-relaxed text-ink-2">{lead}</div>}
      {children && <div className="mt-8">{children}</div>}
    </section>
  );
}

/** Sub-section inside a page. */
export function Section({
  title,
  lead,
  children,
  id,
  kicker,
  toc,
}: {
  title: React.ReactNode;
  lead?: React.ReactNode;
  children: React.ReactNode;
  id?: string;
  kicker?: string;
  /** Short label for the page's table of contents (defaults to the title's text). */
  toc?: string;
}) {
  return (
    <section id={id} data-toc={toc ?? (typeof title === "string" ? title : undefined)} className="rule-top mb-12 scroll-mt-6 pt-6">
      {kicker && <div className="kicker mb-3">{kicker}</div>}
      <h2 className="display text-[1.5rem] text-ink sm:text-[1.75rem]">{title}</h2>
      {lead && <div className="prose-col mt-2 text-[0.95rem] leading-relaxed text-ink-2">{lead}</div>}
      <div className="mt-6">{children}</div>
    </section>
  );
}

// ------------------------------------------------------------------ numbers

/** The lead number of a section: display-size figure with its label underneath. */
export function LeadFigure({ value, label, solana = true }: { value: React.ReactNode; label: React.ReactNode; solana?: boolean }) {
  return (
    <div>
      <div className={`display text-[3.25rem] leading-none sm:text-[4rem] ${solana ? "text-solana" : "text-ink"}`}>{value}</div>
      <div className="mt-2 max-w-[28ch] text-[0.875rem] leading-snug text-ink-2">{label}</div>
    </div>
  );
}

export function Stat({ label, value, sub, solana }: { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode; solana?: boolean }) {
  return (
    <div className="min-w-0 border-t border-rule pt-3">
      <div className="text-[0.75rem] leading-tight text-ink-3">{label}</div>
      <div className={`figure mt-1.5 text-[1.375rem] leading-none ${solana ? "text-solana" : "text-ink"}`}>{value}</div>
      {sub && <div className="mt-1.5 text-[0.75rem] leading-snug text-ink-3">{sub}</div>}
    </div>
  );
}

/** A quiet row of supporting numbers (not a tile grid). */
export function StatRow({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] ${className}`}>{children}</div>;
}

/**
 * A page's headline block: the lead figure in a column sized to its caption, the supporting numbers filling
 * the rest in an even grid (no empty gutter between them). cols: how many stats per row on wide screens.
 */
export function HeroBlock({ lead, children, cols = 3 }: { lead: React.ReactNode; children: React.ReactNode; cols?: 3 | 4 }) {
  return (
    <div className="mb-14 grid gap-x-12 gap-y-10 border-t border-ink pt-8 md:grid-cols-[minmax(15rem,20rem)_1fr] lg:gap-x-16">
      <div className="min-w-0">{lead}</div>
      <div className={`grid grid-cols-2 content-start gap-x-6 gap-y-7 ${cols === 4 ? "xl:grid-cols-4" : "sm:grid-cols-3"}`}>{children}</div>
    </div>
  );
}

// legacy names
export const Kpi = Stat;
export function KpiGrid({ children }: { children: React.ReactNode }) {
  return <StatRow className="mb-10">{children}</StatRow>;
}

// ------------------------------------------------------------------ figures

export function Pending({ children, title = "Not available" }: { children: React.ReactNode; title?: string }) {
  return (
    <div className="border-l-2 border-rule-strong py-1 pl-4 text-[0.875rem] text-ink-2">
      <span className="kicker mr-2">{title}</span>
      {children}
    </div>
  );
}

/**
 * Source line under a chart or table. On the site it is one quiet word, "Source", with the full source,
 * as-of date and CoinGecko attribution in the Source tooltip (the site header and footer carry the attribution).
 * full: the spelled-out line, for cards and embeds that travel off the site.
 * No CSV links: the site offers no data downloads (csv is accepted and ignored so callers need not change).
 * coingecko={false} drops the CoinGecko credit, for the few figures built only from other sources (Solana RPC, Archer).
 */
export function SourceFooter({
  source,
  asOf,
  extra,
  full = false,
  coingecko = true,
}: {
  source?: string | null;
  asOf?: string | null;
  csv?: string | null;
  extra?: React.ReactNode;
  full?: boolean;
  coingecko?: boolean;
}) {
  if (!full) {
    const tip = [source ? `Source: ${source}.` : null, coingecko ? "Data: CoinGecko API." : null, asOf ? `As of ${asOf}.` : null].filter(Boolean).join(" ");
    return (
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2 text-[11px] leading-snug text-ink-3">
        <span tabIndex={0} title={tip} aria-label={tip} className="cursor-help underline decoration-dotted decoration-rule-strong underline-offset-2 hover:text-ink-2">
          Source
        </span>
        {extra && <span className="flex gap-2">· {extra}</span>}
      </div>
    );
  }
  return (
    <div className="caption mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
      {source && <span className="min-w-0 break-words">Source: {source}.</span>}
      {coingecko && (
        <a className="underline decoration-rule-strong underline-offset-2 hover:text-ink" href={COINGECKO_API} target="_blank" rel="noopener noreferrer">
          Data: CoinGecko API
        </a>
      )}
      {asOf && <span>· {asOf}</span>}
      {extra && <span className="flex gap-2">· {extra}</span>}
    </div>
  );
}

/** A figure: Newsreader title, optional dek, the chart or table, then the source line. No box. */
export function Figure({
  title,
  sub,
  children,
  source,
  asOf,
  csv,
  className = "",
  extra,
  coingecko = true,
}: {
  title?: React.ReactNode;
  sub?: React.ReactNode;
  children: React.ReactNode;
  source?: string | null;
  asOf?: string | null;
  csv?: string | null;
  className?: string;
  extra?: React.ReactNode;
  coingecko?: boolean;
}) {
  return (
    <figure className={`min-w-0 ${className}`}>
      {title && <h3 className="display text-[1.2rem] leading-snug text-ink">{title}</h3>}
      {sub && <p className="mt-1 text-[0.8125rem] leading-relaxed text-ink-2">{sub}</p>}
      <div className={title || sub ? "mt-4" : ""}>{children}</div>
      <SourceFooter source={source} asOf={asOf} csv={csv} extra={extra} coingecko={coingecko} />
    </figure>
  );
}
export const Panel = Figure;

export function TableWrap({ children, maxHeight }: { children: React.ReactNode; maxHeight?: number }) {
  return (
    <div className="pin-first overflow-x-auto" style={maxHeight ? { maxHeight, overflowY: "auto" } : undefined}>
      {children}
    </div>
  );
}

// ------------------------------------------------------------------ labels and links

export function SolanaDot() {
  return <span className="mr-1.5 inline-block h-[7px] w-[7px] rounded-full bg-solana align-[1px]" aria-label="Solana" />;
}

export function ChainLabel({ network, name }: { network?: string | null; name?: string | null }) {
  const sol = (network || "").toLowerCase() === "solana";
  return (
    <span className={sol ? "font-medium text-solana" : ""}>
      {name || network || "n/a"}
    </span>
  );
}

export function StockLink({ id, hasDetail, children }: { id: string; hasDetail?: boolean | null; children: React.ReactNode }) {
  if (!hasDetail) return <>{children}</>;
  return (
    <Link className="hover:text-solana hover:underline" href={`/stocks/${id}`} prefetch={false}>
      {children}
    </Link>
  );
}

export function ExtLink({ href, children, className = "" }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <a className={`link ${className}`} href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

export function Solscan({ mint, label }: { mint?: string | null; label?: React.ReactNode }) {
  if (!mint) return <span className="text-ink-3">n/a</span>;
  return (
    <a className="figure text-[0.8125rem] underline decoration-rule-strong underline-offset-2 hover:text-solana" href={`https://solscan.io/token/${mint}`} target="_blank" rel="noopener noreferrer" title={mint}>
      {label ?? `${mint.slice(0, 4)}…${mint.slice(-4)}`}
    </a>
  );
}

// ------------------------------------------------------------------ small HTML charts

/** Ordinal distribution bar (top10 / 11-20 / 21-40 / rest) in one hue, darkest = most concentrated. */
export function DistributionBar({ parts, solana = true }: { parts: { label: string; value: number | null | undefined }[]; solana?: boolean }) {
  const vals = parts.map((p) => (typeof p.value === "number" && Number.isFinite(p.value) ? Math.max(0, p.value) : 0));
  const total = vals.reduce((a, b) => a + b, 0);
  if (!total) return <span className="text-ink-3">n/a</span>;
  const scale = total > 1.5 ? 100 : 1;
  const ops = [1, 0.6, 0.35, 0.15];
  return (
    <div className="flex h-2 w-full min-w-[120px] overflow-hidden bg-wash" role="img" aria-label={parts.map((p, i) => `${p.label} ${((vals[i] / scale) * 100).toFixed(0)}%`).join(", ")}>
      {vals.map((v, i) => (
        <div
          key={parts[i].label}
          title={`${parts[i].label}: ${((v / scale) * 100).toFixed(1)}%`}
          style={{ width: `${(v / total) * 100}%`, background: solana ? "var(--solana)" : "var(--ink-2)", opacity: ops[i] ?? 0.12 }}
          className="h-full border-r border-paper last:border-r-0"
        />
      ))}
    </div>
  );
}

export function DistributionLegend() {
  const ops = [1, 0.6, 0.35, 0.15];
  const labels = ["top 10", "11 to 20", "21 to 40", "rest"];
  return (
    <div className="caption flex flex-wrap gap-4">
      {labels.map((l, i) => (
        <span key={l} className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-3" style={{ background: "var(--solana)", opacity: ops[i] }} />
          {l}
        </span>
      ))}
    </div>
  );
}

/** Horizontal share bars in HTML. Solana rows purple, everything else grey. */
export function ShareBars({
  rows,
  allSolana = false,
}: {
  rows: { label: string; value: number | null | undefined; display: string; solana?: boolean; href?: string; sub?: string }[];
  allSolana?: boolean;
}) {
  const max = Math.max(0, ...rows.map((r) => (typeof r.value === "number" ? r.value : 0)));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => {
        const sol = allSolana || r.solana;
        return (
          <li key={r.label} className="grid grid-cols-[minmax(0,10rem)_1fr_4.5rem] items-center gap-3 text-[0.875rem]">
            <span className={`truncate ${r.solana ? "font-medium text-solana" : "text-ink"}`} title={r.label}>
              {r.href ? (
                <Link href={r.href} prefetch={false} className="hover:underline">
                  {r.label}
                </Link>
              ) : (
                r.label
              )}
            </span>
            <span className="h-2 bg-transparent">
              <span
                className="block h-full"
                style={{
                  width: `${max > 0 && typeof r.value === "number" ? Math.max(0.5, (r.value / max) * 100) : 0}%`,
                  background: sol ? "var(--solana)" : "var(--grey)",
                }}
              />
            </span>
            <span className="figure text-right text-[0.8125rem] text-ink">{r.display}</span>
          </li>
        );
      })}
    </ul>
  );
}
