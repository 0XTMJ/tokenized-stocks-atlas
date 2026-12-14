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
  solHoldersN: number | null;
  solVol: number | null;
  solLiq: number | null;
  holdersAll: number | null;
  sector: string | null;
  fundType: string | null;
  listing: string | null;
};

type Key = "name" | "sector" | "solTokens" | "solHoldersN" | "solHolders" | "solVol" | "solLiq" | "holdersAll" | "mcap" | "issuers" | "chains" | "perpX";

// Solana columns first; all-chain columns after the rule are context.
const COLS: { key: Key; label: string; num: boolean; ctx?: boolean }[] = [
  { key: "name", label: "Stock", num: false },
  { key: "sector", label: "Sector / holds", num: false },
  { key: "solTokens", label: "Solana tokens", num: true },
  { key: "solHoldersN", label: "Solana holders", num: true },
  { key: "solHolders", label: "Share of all holders", num: true },
  { key: "solVol", label: "Solana DEX vol 24 h", num: true },
  { key: "solLiq", label: "Solana DEX liquidity", num: true },
  { key: "holdersAll", label: "Holders, all chains", num: true, ctx: true },
  { key: "mcap", label: "Market cap, all chains", num: true, ctx: true },
  { key: "issuers", label: "Issuers", num: true, ctx: true },
  { key: "chains", label: "Chains", num: true, ctx: true },
  { key: "perpX", label: "Perps ÷ spot", num: true, ctx: true },
];

const PAGE = 10;

export default function StocksTable({ rows }: { rows: SlimStock[] }) {
  const [q, setQ] = useState("");
  const [type, setType] = useState<"all" | "stock" | "etf" | "preipo">("all");
  const [solOnly, setSolOnly] = useState(true);
  const [sector, setSector] = useState("");
  const sectors = useMemo(() => [...new Set(rows.map((r) => r.sector).filter((x): x is string => !!x))].sort(), [rows]);
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: "solHoldersN", dir: -1 });
  const [limit, setLimit] = useState(PAGE);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const out = rows.filter((r) => {
      if (type === "stock" && r.type !== "stock") return false;
      if (type === "etf" && r.type !== "etf") return false;
      if (type === "preipo" && !r.preIpo) return false;
      if (solOnly && !(r.solTokens && r.solTokens > 0)) return false;
      if (sector && r.sector !== sector) return false;
      if (s && !r.name.toLowerCase().includes(s) && !r.symbol.toLowerCase().includes(s)) return false;
      return true;
    });
    const { key, dir } = sort;
    out.sort((a, b) => {
      const av = a[key];
      const bv = b[key];
      if (key === "name" || key === "sector") return dir * String(av ?? "~").localeCompare(String(bv ?? "~"));
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      return dir * ((av as number) - (bv as number));
    });
    return out;
  }, [rows, q, type, solOnly, sector, sort]);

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
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === "name" || key === "sector" ? 1 : -1 }));
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end gap-x-8 gap-y-4 border-b border-rule pb-4">
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setLimit(PAGE);
          }}
          placeholder="Search name or symbol"
          aria-label="Search stocks"
          className="h-9 w-full border-0 border-b border-ink-3 bg-transparent px-0 text-[0.9375rem] outline-none placeholder:text-ink-3 focus:border-solana sm:w-64"
        />
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-[0.875rem]" role="group" aria-label="Filters">
          <button
            type="button"
            onClick={() => {
              setSolOnly((v) => !v);
              setLimit(PAGE);
            }}
            aria-pressed={solOnly}
            className={`border-b-2 pb-1 ${solOnly ? "border-solana text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
          >
            {solOnly ? "With a Solana token" : "All chains"}
          </button>
          {(
            [
              ["all", "All types"],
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
              className={`border-b-2 pb-1 ${type === v ? "border-ink text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
            >
              {l} <span className="figure text-[0.75rem] text-ink-3">{counts[v]}</span>
            </button>
          ))}
        </div>
        <select
          value={sector}
          onChange={(e) => {
            setSector(e.target.value);
            setLimit(PAGE);
          }}
          aria-label="Sector"
          className="h-8 border-0 border-b border-ink-3 bg-transparent pr-6 text-[0.875rem] text-ink outline-none focus:border-solana"
        >
          <option value="">Every sector</option>
          {sectors.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </select>
        <span className="figure ml-auto text-[0.8125rem] text-ink-3">{filtered.length} rows</span>
      </div>
      <div className="pin-first overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              {COLS.map((c) => (
                <th
                  key={c.key}
                  className={`${c.num ? "num" : ""} ${c.key === "holdersAll" ? "border-l border-rule pl-3" : ""} ${c.ctx ? "!text-ink-3" : "!text-ink-2"}`}
                  aria-sort={sort.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
                >
                  <button type="button" onClick={() => clickSort(c.key)} className="whitespace-nowrap hover:text-ink">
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
                <td className="max-w-[300px]">
                  <div className="flex items-baseline gap-3">
                    <span className="figure min-w-16 shrink-0 text-[0.8125rem] text-ink-3">{r.symbol}</span>
                    {r.detail ? (
                      <Link href={`/stocks/${r.id}`} prefetch={false} className="truncate text-ink hover:text-solana hover:underline" title={r.name}>
                        {r.name}
                      </Link>
                    ) : (
                      <span className="truncate" title={r.name}>
                        {r.name}
                      </span>
                    )}
                    {r.preIpo && <span className="text-[0.75rem] text-ink-3">pre-IPO</span>}
                    {r.type === "etf" && <span className="text-[0.75rem] text-ink-3">ETF</span>}
                  </div>
                </td>
                <td className="whitespace-nowrap text-[0.8125rem]">
                  <span className="text-ink">{r.sector ?? <span className="text-ink-3">n/a</span>}</span>
                  {(r.fundType || r.listing) && (
                    <div className="text-[0.6875rem] leading-tight text-ink-3">
                      {[r.fundType && r.fundType !== "Single stock" ? r.fundType : null, r.listing].filter(Boolean).join(" · ")}
                    </div>
                  )}
                </td>
                <td className="num">{r.solTokens ? fmtCount(r.solTokens) : <span className="text-ink-3">0</span>}</td>
                <td className="num">{fmtCount(r.solHoldersN)}</td>
                <td className="num text-ink-2">{fmtPct(r.solHolders)}</td>
                <td className="num">{fmtUsd(r.solVol)}</td>
                <td className="num">{fmtUsd(r.solLiq)}</td>
                <td className="num border-l border-rule pl-3 text-ink-2">{fmtCount(r.holdersAll)}</td>
                <td className="num text-ink-2">
                  {fmtUsd(r.mcap)}
                  {r.chg != null && (
                    <span className={`ml-1.5 text-[0.6875rem] ${r.chg > 0 ? "text-positive" : r.chg < 0 ? "text-negative" : "text-ink-3"}`}>{fmtChange(r.chg)}</span>
                  )}
                </td>
                <td className="num text-ink-2">{fmtCount(r.issuers)}</td>
                <td className="num text-ink-2">{fmtCount(r.chains)}</td>
                <td className="num text-ink-2">{fmtX(r.perpX)}</td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={COLS.length} className="py-8 text-center text-ink-3">
                  No matches.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {(filtered.length > limit || limit > PAGE) && (
        <div className="mt-3 flex flex-wrap gap-x-5 text-[0.875rem]">
          {filtered.length > limit && (
            <button type="button" onClick={() => setLimit((l) => (l < 50 ? 50 : l + 200))} className="text-ink underline decoration-rule-strong underline-offset-4 hover:text-solana">
              Show {Math.min(filtered.length - limit, limit < 50 ? 50 - limit : 200)} more
            </button>
          )}
          {filtered.length > limit && (
            <button type="button" onClick={() => setLimit(filtered.length)} className="text-ink-2 underline decoration-rule-strong underline-offset-4 hover:text-solana">
              Show all {filtered.length}
            </button>
          )}
          {limit > PAGE && (
            <button type="button" onClick={() => setLimit(PAGE)} className="text-ink-2 underline decoration-rule-strong underline-offset-4 hover:text-solana">
              Top {PAGE} only
            </button>
          )}
        </div>
      )}
    </div>
  );
}
