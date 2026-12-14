"use client";

import Link from "next/link";
import { useState } from "react";
import { Seg } from "@/components/VenueShare";
import type { LeaderScope } from "@/lib/leaders";

/**
 * Top tokenized equities by volume, liquidity and holders, side by side, with a switch between every
 * chain and Solana alone. Solana bars are purple, all-chain bars grey (the site's context tone).
 */
export default function Leaders({ scopes, initial = "all" }: { scopes: LeaderScope[]; initial?: "all" | "solana" }) {
  const [key, setKey] = useState<"all" | "solana">(initial);
  const scope = scopes.find((s) => s.key === key) ?? scopes[0];
  if (!scope) return null;
  const sol = scope.key === "solana";
  return (
    <div>
      <div className="mb-6">
        <Seg label="Scope" value={scope.key} options={scopes.map((s) => ({ key: s.key, label: s.label }))} onChange={setKey} />
      </div>
      <div className="grid gap-10 md:grid-cols-3 md:gap-8">
        {scope.metrics.map((m) => {
          const max = Math.max(0, ...m.rows.map((r) => r.value));
          return (
            <div key={m.key} className="min-w-0">
              <h3 className="display text-[1.2rem] leading-snug text-ink">{m.title}</h3>
              <p className="mt-1 min-h-[2.5em] text-[0.8125rem] leading-snug text-ink-2">{m.sub}</p>
              {m.rows.length ? (
                <ol className="mt-4 space-y-3">
                  {m.rows.map((r, i) => (
                    <li key={r.id} className="text-[0.875rem]">
                      <div className="flex items-baseline gap-2">
                        <span className="figure w-4 shrink-0 text-[0.75rem] text-ink-3">{i + 1}</span>
                        <span className="min-w-0 flex-1 truncate text-ink" title={r.label}>
                          {r.href ? (
                            <Link href={r.href} prefetch={false} className="hover:text-solana hover:underline">
                              {r.label}
                            </Link>
                          ) : (
                            r.label
                          )}
                        </span>
                        <span className="figure shrink-0 text-[0.8125rem] text-ink">{r.display}</span>
                      </div>
                      <div className="ml-6 mt-1 h-2">
                        <span
                          className="block h-full"
                          style={{ width: `${max > 0 ? Math.max(0.5, (r.value / max) * 100) : 0}%`, background: sol ? "var(--solana)" : "var(--grey)" }}
                        />
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-4 text-[0.875rem] text-ink-3">No data yet.</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
