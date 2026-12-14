"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Seg } from "@/components/VenueShare";
import { issuerColor } from "@/lib/colors";
import { fmtCount, fmtPct, fmtUsd } from "@/lib/format";
import type { StockTokens, TokenLine } from "@/lib/stockTokens";

/**
 * Pick a stock, see it across every issuer: holders, volume and liquidity per issuer token (NVDAx, NVDAon,
 * Backpack's NVDA...), the split by issuer, and the most-held token. Solana by default, every chain on a switch.
 */

export type StockOption = { id: string; symbol: string; name: string; holders: number | null; sol: number | null };

type Scope = "solana" | "all";
type Metric = { key: "holders" | "volume" | "liquidity"; title: string; usd: boolean };
const METRICS: Metric[] = [
  { key: "holders", title: "Holders", usd: false },
  { key: "volume", title: "Volume, 24 h", usd: true },
  { key: "liquidity", title: "Pool liquidity", usd: true },
];

function value(l: TokenLine, m: Metric["key"], scope: Scope): number | null {
  if (scope === "solana") return m === "holders" ? l.solHolders : m === "volume" ? l.solVolume : l.solLiquidity;
  return m === "holders" ? l.holders : m === "volume" ? l.volume : l.liquidity;
}

function norm(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Best matches for what was typed: exact symbol, symbol prefix, then name; issuer suffixes (x, on) are stripped. */
function search(options: StockOption[], q: string, n = 8): StockOption[] {
  const raw = norm(q);
  if (!raw) return [];
  const variants = [raw, raw.replace(/(on|x)$/, ""), raw.replace(/^b/, "")].filter((v, i, a) => v && a.indexOf(v) === i);
  const score = (o: StockOption) => {
    const sym = norm(o.symbol);
    const name = norm(o.name);
    let best = 0;
    for (const v of variants) {
      if (sym === v) best = Math.max(best, 100);
      else if (sym.startsWith(v)) best = Math.max(best, 60);
      else if (name.startsWith(v)) best = Math.max(best, 50);
      else if (name.includes(v)) best = Math.max(best, 20);
    }
    return best;
  };
  return options
    .map((o) => ({ o, s: score(o) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || (b.o.holders ?? 0) - (a.o.holders ?? 0))
    .slice(0, n)
    .map((x) => x.o);
}

export default function StockExplorer({ options, initial, quick }: { options: StockOption[]; initial: StockTokens | null; quick: StockOption[] }) {
  const [data, setData] = useState<StockTokens | null>(initial);
  const [id, setId] = useState(initial?.id ?? "");
  const [scope, setScope] = useState<Scope>("solana");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const matches = useMemo(() => search(options, q), [options, q]);

  useEffect(() => {
    if (!id || id === data?.id) return;
    let cancelled = false;
    setLoading(true);
    setErr(null);
    fetch(`/api/stock/${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: StockTokens) => !cancelled && setData(d))
      .catch(() => !cancelled && setErr("Could not load that stock."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [id, data?.id]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);

  const pick = (o: StockOption) => {
    setId(o.id);
    setQ("");
    setOpen(false);
    setHi(0);
  };

  const lines = useMemo(() => (data?.lines ?? []).filter((l) => (scope === "solana" ? !!l.mint : true)), [data, scope]);
  const issuers = useMemo(() => {
    const seen: string[] = [];
    for (const l of data?.lines ?? []) if (!seen.includes(l.issuerFull)) seen.push(l.issuerFull);
    return seen;
  }, [data]);
  const color = (l: TokenLine) => issuerColor(l.issuerFull, issuers.indexOf(l.issuerFull));
  const total = (m: Metric["key"]) => lines.reduce((s, l) => s + (value(l, m, scope) ?? 0), 0);
  const mostHeld = [...lines].sort((a, b) => (value(b, "holders", scope) ?? 0) - (value(a, "holders", scope) ?? 0))[0];
  const held = total("holders");

  return (
    <div>
      {/* picker */}
      <div className="flex flex-wrap items-end gap-x-8 gap-y-4 border-b border-rule pb-5">
        <div ref={box} className="relative w-full sm:w-80">
          <label htmlFor="stock-q" className="kicker mb-1 block">
            Enter a stock
          </label>
          <input
            id="stock-q"
            type="search"
            autoComplete="off"
            role="combobox"
            aria-expanded={open && matches.length > 0}
            aria-controls="stock-q-list"
            value={q}
            placeholder="NVDA, Tesla, SPY…"
            onChange={(e) => {
              setQ(e.target.value);
              setOpen(true);
              setHi(0);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setHi((h) => Math.min(h + 1, matches.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setHi((h) => Math.max(h - 1, 0));
              } else if (e.key === "Enter" && matches[hi]) {
                e.preventDefault();
                pick(matches[hi]);
              } else if (e.key === "Escape") setOpen(false);
            }}
            className="h-10 w-full border-0 border-b-2 border-ink bg-transparent px-0 text-[1.0625rem] outline-none placeholder:text-ink-3 focus:border-solana"
          />
          {open && matches.length > 0 && (
            <ul id="stock-q-list" role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto border border-rule-strong bg-paper shadow-sm">
              {matches.map((o, i) => (
                <li key={o.id} role="option" aria-selected={i === hi}>
                  <button
                    type="button"
                    onMouseEnter={() => setHi(i)}
                    onClick={() => pick(o)}
                    className={`flex w-full items-baseline gap-3 px-3 py-2 text-left text-[0.9375rem] ${i === hi ? "bg-wash" : ""}`}
                  >
                    <span className="figure w-16 shrink-0 text-[0.8125rem] text-ink-3">{o.symbol}</span>
                    <span className="min-w-0 flex-1 truncate text-ink">{o.name}</span>
                    <span className="figure shrink-0 text-[0.75rem] text-ink-3">{fmtCount(o.holders)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-wrap gap-2 text-[0.8125rem]" aria-label="Popular stocks">
          {quick.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => pick(o)}
              aria-pressed={o.id === id}
              className={`border px-2.5 py-1 ${o.id === id ? "border-solana text-solana" : "border-rule-strong text-ink-2 hover:border-ink hover:text-ink"}`}
            >
              {o.symbol}
            </button>
          ))}
        </div>
        <div className="ml-auto">
          <Seg
            label="Scope"
            value={scope}
            options={[
              { key: "solana", label: "Solana" },
              { key: "all", label: "All chains" },
            ]}
            onChange={setScope}
          />
        </div>
      </div>

      {err && <p className="mt-4 text-[0.875rem] text-ink-2">{err}</p>}
      {data && (
        <div className={`mt-6 transition-opacity ${loading ? "opacity-50" : ""}`} aria-busy={loading}>
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h3 className="display text-[1.6rem] leading-snug text-ink">
              {data.name} <span className="text-ink-3">{data.symbol}</span>
            </h3>
            <Link href={`/stocks/${data.id}`} prefetch={false} className="text-[0.875rem] text-ink-2 hover:text-solana">
              Full page →
            </Link>
          </div>
          <p className="mt-1 text-[0.875rem] text-ink-2">
            {data.sector ? `${data.sector} · ` : ""}
            {lines.length} {lines.length === 1 ? "token" : "tokens"} from {new Set(lines.map((l) => l.issuerFull)).size} issuers
            {scope === "solana" ? " on Solana" : ` on ${fmtCount(data.chains)} chains`}
          </p>

          {lines.length === 0 ? (
            <p className="mt-6 text-[0.9375rem] text-ink-2">
              No {scope === "solana" ? "Solana " : ""}token with market data yet.{scope === "solana" ? " Switch to All chains." : ""}
            </p>
          ) : (
            <>
              <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4">
                <Big label="Holder positions" value={fmtCount(held)} />
                <Big label={scope === "solana" ? "Solana DEX volume, 24 h" : "Volume, 24 h, every venue"} value={fmtUsd(total("volume"))} />
                <Big label="Pool liquidity" value={fmtUsd(total("liquidity"))} />
                <Big
                  label="Most held"
                  value={mostHeld ? mostHeld.symbol : "n/a"}
                  sub={mostHeld && held ? `${mostHeld.issuer} · ${fmtPct((value(mostHeld, "holders", scope) ?? 0) / held)} of holders` : undefined}
                />
              </div>

              {/* the split by issuer */}
              <div className="mt-10">
                <div className="kicker mb-3">Split by issuer</div>
                <div className="space-y-3">
                  {METRICS.map((m) => {
                    const t = total(m.key);
                    const byIssuer = new Map<string, { v: number; c: string; name: string }>();
                    for (const l of lines) {
                      const v = value(l, m.key, scope) ?? 0;
                      const o = byIssuer.get(l.issuerFull) ?? { v: 0, c: color(l), name: l.issuer };
                      o.v += v;
                      byIssuer.set(l.issuerFull, o);
                    }
                    const parts = [...byIssuer.values()].filter((p) => p.v > 0).sort((a, b) => b.v - a.v);
                    return (
                      <div key={m.key} className="grid grid-cols-[7.5rem_1fr] items-center gap-3 text-[0.8125rem]">
                        <span className="text-ink-2">{m.title}</span>
                        {t > 0 ? (
                          <div className="flex h-5 w-full overflow-hidden bg-wash" role="img" aria-label={parts.map((p) => `${p.name} ${fmtPct(p.v / t)}`).join(", ")}>
                            {parts.map((p) => (
                              <div
                                key={p.name}
                                title={`${p.name}: ${m.usd ? fmtUsd(p.v) : fmtCount(p.v)} (${fmtPct(p.v / t)})`}
                                style={{ width: `${(p.v / t) * 100}%`, background: p.c }}
                                className="flex h-full items-center overflow-hidden border-r border-paper px-1.5 text-[0.6875rem] text-white last:border-r-0"
                              >
                                {p.v / t > 0.12 ? `${p.name} ${fmtPct(p.v / t)}` : ""}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-ink-3">none</span>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.75rem] text-ink-2">
                  {[...new Map(lines.map((l) => [l.issuerFull, l])).values()].map((l) => (
                    <span key={l.issuerFull} className="flex items-center gap-1.5">
                      <span className="inline-block h-2.5 w-2.5" style={{ background: color(l) }} />
                      {l.issuer}
                    </span>
                  ))}
                </div>
              </div>

              {/* per token */}
              <div className="mt-10 grid gap-10 md:grid-cols-3 md:gap-8">
                {METRICS.map((m) => {
                  const rows = lines
                    .map((l) => ({ l, v: value(l, m.key, scope) }))
                    .filter((r) => (r.v ?? 0) > 0)
                    .sort((a, b) => (b.v ?? 0) - (a.v ?? 0))
                    .slice(0, 8);
                  const max = Math.max(0, ...rows.map((r) => r.v ?? 0));
                  return (
                    <div key={m.key} className="min-w-0">
                      <h4 className="display text-[1.125rem] text-ink">{m.title}, by token</h4>
                      {rows.length ? (
                        <ol className="mt-3 space-y-2.5">
                          {rows.map(({ l, v }) => (
                            <li key={l.key} className="text-[0.8125rem]">
                              <div className="flex items-baseline gap-2">
                                <span className="min-w-0 flex-1 truncate text-ink" title={`${l.symbol} · ${l.issuerFull}`}>
                                  {l.symbol} <span className="text-ink-3">· {l.issuer}</span>
                                </span>
                                <span className="figure shrink-0 text-ink">{m.usd ? fmtUsd(v) : fmtCount(v)}</span>
                              </div>
                              <div className="mt-1 h-2">
                                <span className="block h-full" style={{ width: `${max > 0 ? Math.max(0.5, ((v ?? 0) / max) * 100) : 0}%`, background: color(l) }} />
                              </div>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="mt-3 text-[0.8125rem] text-ink-3">None.</p>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="pin-first mt-10 overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Token</th>
                      <th>Issuer</th>
                      <th className="num">Chains</th>
                      <th className="num">Holders, all chains</th>
                      <th className="num">On Solana</th>
                      <th className="num">Volume 24 h</th>
                      <th className="num">Solana DEX vol.</th>
                      <th className="num">Liquidity</th>
                      <th className="num">Solana liquidity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => (
                      <tr key={l.key}>
                        <td className="whitespace-nowrap">
                          <span className="mr-2 inline-block h-2.5 w-2.5 align-[1px]" style={{ background: color(l) }} />
                          {l.mint ? (
                            <a className="hover:text-solana hover:underline" href={`https://solscan.io/token/${l.mint}`} target="_blank" rel="noopener noreferrer" title={l.mint}>
                              {l.symbol}
                            </a>
                          ) : (
                            l.symbol
                          )}
                          {l.handMapped && <span className="text-ink-3">*</span>}
                          {l.preIpo && <span className="ml-2 text-[0.75rem] text-ink-3">pre-IPO</span>}
                        </td>
                        <td className="whitespace-nowrap">{l.issuer}</td>
                        <td className="num">{l.chains}</td>
                        <td className="num">{l.holders === null ? "n/a" : fmtCount(l.holders)}</td>
                        <td className={`num ${l.solHolders ? "text-solana" : "text-ink-3"}`}>{l.solHolders === null ? "–" : fmtCount(l.solHolders)}</td>
                        <td className="num">{fmtUsd(l.volume)}</td>
                        <td className="num">{l.solVolume === null ? <span className="text-ink-3">–</span> : fmtUsd(l.solVolume)}</td>
                        <td className="num">{l.liquidity === null ? "n/a" : fmtUsd(l.liquidity)}</td>
                        <td className="num">{l.solLiquidity === null ? <span className="text-ink-3">–</span> : fmtUsd(l.solLiquidity)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {lines.some((l) => l.handMapped) && (
                <p className="caption mt-3">* Not in CoinGecko&apos;s tokenized-stock listing; mapped to {data.name} by hand after checking the mint&apos;s issuer keys and metadata.</p>
              )}
              {data.noData.length > 0 && <p className="caption mt-2">{data.noData.join(", ")} also list a {data.name} token, with no market data yet.</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Big({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0 border-t border-rule pt-3">
      <div className="text-[0.75rem] leading-tight text-ink-3">{label}</div>
      <div className="figure mt-1.5 truncate text-[1.5rem] leading-none text-solana">{value}</div>
      {sub && <div className="mt-1.5 text-[0.75rem] leading-snug text-ink-3">{sub}</div>}
    </div>
  );
}
