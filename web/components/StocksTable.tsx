"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { fmtChange, fmtCount, fmtPct, fmtUsd, fmtX } from "@/lib/format";

export type SlimStock = {
  id: string;
  symbol: string;
  name: string;
  type: "stock" | "etf" | "other";
  preIpo: boolean;
  detail: boolean;
  mcap: number | null;
  vol: number | null;
  chg: number | null;
  perpX: number | null;
  issuers: number | null;
  chains: number | null;
  solHolders: number | null;
  topIssuerShare: number | null;
  topIssuer: string | null;
  solTokens: number | null;
};

type Key = "name" | "mcap" | "vol" | "perpX" | "issuers" | "chains" | "solHolders" | "topIssuerShare";

const COLS: { key: Key; label: string; num: boolean; fmt?: (v: number | null) => string }[] = [
  { key: "name", label: "Name", num: false },
  { key: "mcap", label: "Mcap", num: true, fmt: fmtUsd },
  { key: "vol", label: "24h vol", num: true, fmt: fmtUsd },
  { key: "perpX", label: "Perps÷spot", num: true, fmt: fmtX },
  { key: "issuers", label: "Issuers", num: true, fmt: fmtCount },
  { key: "chains", label: "Chains", num: true, fmt: fmtCount },
  { key: "solHolders", label: "Solana holders", num: true, fmt: (v) => fmtPct(v) },
  { key: "topIssuerShare", label: "Top issuer", num: true, fmt: (v) => fmtPct(v) },
];

const PAGE = 100;

export default function StocksTable({ rows }: { rows: SlimStock[] }) {
  const [q, setQ] = useState("");
  const [type, setType] = useState<"all" | "stock" | "etf" | "preipo">("all");
  const [solOnly, setSolOnly] = useState(false);
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: "mcap", dir: -1 });
  const [limit, setLimit] = useState(PAGE);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const out = rows.filter((r) => {
      if (type === "stock" && r.type !== "stock") return false;
      if (type === "etf" && r.type !== "etf") return false;
      if (type === "preipo" && !r.preIpo) return false;
      if (solOnly && !(r.solTokens && r.solTokens > 0)) return false;
      if (s && !r.name.toLowerCase().includes(s) && !r.symbol.toLowerCase().includes(s)) return false;
      return true;
    });
    const { key, dir } = sort;
    out.sort((a, b) => {
      const av = a[key];
      const bv = b[key];
      if (key === "name") return dir * String(av).localeCompare(String(bv));
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      return dir * ((av as number) - (bv as number));
    });
    return out;
  }, [rows, q, type, solOnly, sort]);

  const counts = useMemo(
    () => ({
      all: rows.length,
      stock: rows.filter((r) => r.type === "stock").length,
      etf: rows.filter((r) => r.type === "etf").length,
      preipo: rows.filter((r) => r.preIpo).length,
    }),
    [rows],
  );

  function clickSort(key: Key) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === "name" ? 1 : -1 }));
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setLimit(PAGE);
          }}
          placeholder="Search name or symbol"
          aria-label="Search stocks"
          className="h-9 w-full rounded-md border bg-card px-3 text-[13px] outline-none focus:border-primary sm:w-64"
        />
        <div className="flex flex-wrap gap-1" role="group" aria-label="Type filter">
          {(
            [
              ["all", "All"],
              ["stock", "Stocks"],
              ["etf", "ETFs"],
              ["preipo", "Pre-IPO"],
            ] as const
          ).map(([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => {
                setType(v);
                setLimit(PAGE);
              }}
              aria-pressed={type === v}
              className={`h-9 rounded-md border px-3 text-[12px] ${type === v ? "border-primary text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {l} <span className="text-muted-foreground">{counts[v]}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSolOnly((s) => !s)}
            aria-pressed={solOnly}
            className={`h-9 rounded-md border px-3 text-[12px] ${solOnly ? "border-solana text-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-solana" />
            On Solana
          </button>
        </div>
        <span className="ml-auto text-[12px] text-muted-foreground">{filtered.length} rows</span>
      </div>
      <div className="surface overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              {COLS.map((c) => (
                <th key={c.key} className={c.num ? "num" : ""} aria-sort={sort.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
                  <button type="button" onClick={() => clickSort(c.key)} className="uppercase tracking-[0.06em] hover:text-foreground">
                    {c.label}
                    {sort.key === c.key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, limit).map((r) => (
              <tr key={r.id}>
                <td className="max-w-[280px]">
                  <div className="flex items-center gap-2">
                    <span className="w-14 shrink-0 text-muted-foreground">{r.symbol}</span>
                    {r.detail ? (
                      <Link href={`/stocks/${r.id}`} className="truncate text-foreground hover:underline" title={r.name}>
                        {r.name}
                      </Link>
                    ) : (
                      <span className="truncate" title={r.name}>
                        {r.name}
                      </span>
                    )}
                    {r.preIpo && <span className="rounded-sm border px-1 text-[10px] text-muted-foreground">pre-IPO</span>}
                    {r.type === "etf" && <span className="rounded-sm border px-1 text-[10px] text-muted-foreground">ETF</span>}
                  </div>
                </td>
                <td className="num">
                  {fmtUsd(r.mcap)}
                  {r.chg != null && (
                    <span className={`ml-1.5 text-[11px] ${r.chg > 0 ? "text-positive" : r.chg < 0 ? "text-negative" : "text-muted-foreground"}`}>
                      {fmtChange(r.chg)}
                    </span>
                  )}
                </td>
                <td className="num">{fmtUsd(r.vol)}</td>
                <td className="num">{fmtX(r.perpX)}</td>
                <td className="num">{fmtCount(r.issuers)}</td>
                <td className="num">{fmtCount(r.chains)}</td>
                <td className="num">{fmtPct(r.solHolders)}</td>
                <td className="num" title={r.topIssuer ?? undefined}>
                  {r.topIssuerShare != null ? fmtPct(r.topIssuerShare) : r.topIssuer ? <span className="text-muted-foreground">{r.topIssuer}</span> : "n/a"}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={COLS.length} className="py-8 text-center text-muted-foreground">
                  No matches.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {filtered.length > limit && (
        <button type="button" onClick={() => setLimit((l) => l + 200)} className="mt-3 h-9 rounded-md border px-4 text-[12px] text-muted-foreground hover:text-foreground">
          Show more ({filtered.length - limit} left)
        </button>
      )}
    </div>
  );
}
