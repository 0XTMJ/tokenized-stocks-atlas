"use client";

import { useState } from "react";
import { VENUE_TYPES, dexName, venueType } from "@/lib/dex";
import { fmtPct, fmtUsd } from "@/lib/format";

/**
 * Share of Solana stock-token volume by venue, with a period switch (24 h, 48 h, 7 days, 30 days) and a
 * switch between single venues and venue types (AMM, prop AMM, onchain order book).
 * 24 h is the rolling snapshot over every stock-pair pool; longer periods sum complete UTC days of
 * daily pool OHLCV for the top pools by volume.
 */

export type VenueRow = { dex: string; name?: string | null; volume: number };
export type VenuePeriod = { key: string; label: string; rows: VenueRow[]; note?: string };

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { key: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex overflow-hidden rounded-[3px] border border-rule-strong text-[12px]">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <button
            key={o.key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.key)}
            className={`cursor-pointer border-l border-rule-strong px-2.5 py-1 first:border-l-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solana ${
              on ? "bg-ink text-paper" : "bg-transparent text-ink-2 hover:bg-wash hover:text-ink"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** compare: an optional second bar per row (for example each venue's share of liquidity now), by dex id. */
export default function VenueShare({
  periods,
  max = 7,
  compare,
}: {
  periods: VenuePeriod[];
  max?: number;
  compare?: { label: string; shares: Record<string, number> };
}) {
  const avail = periods.filter((p) => p.rows.some((r) => r.volume > 0));
  const [pk, setPk] = useState(avail[0]?.key ?? "");
  const [by, setBy] = useState<"venue" | "type">("venue");
  const period = avail.find((p) => p.key === pk) ?? avail[0];
  if (!period) return <p className="text-[0.875rem] text-ink-3">No venue volume yet.</p>;

  const total = period.rows.reduce((s, r) => s + r.volume, 0);
  const cmp = (ids: string[]) => (compare ? ids.reduce((s, id) => s + (compare.shares[id] ?? 0), 0) : undefined);
  let rows: { label: string; share: number; volume: number; sub?: string; cmp?: number }[];
  if (by === "venue") {
    const sorted = [...period.rows].filter((r) => r.volume > 0).sort((a, b) => b.volume - a.volume);
    rows = sorted.slice(0, max).map((r) => ({ label: r.name || dexName(r.dex), share: total ? r.volume / total : 0, volume: r.volume, sub: venueType(r.dex), cmp: cmp([r.dex]) }));
    const rest = sorted.slice(max);
    const rv = rest.reduce((s, r) => s + r.volume, 0);
    if (rest.length) rows.push({ label: `${rest.length} other venue${rest.length > 1 ? "s" : ""}`, share: total ? rv / total : 0, volume: rv, cmp: cmp(rest.map((r) => r.dex)) });
  } else {
    rows = VENUE_TYPES.map((t) => {
      const members = period.rows.filter((r) => venueType(r.dex) === t && r.volume > 0).sort((a, b) => b.volume - a.volume);
      const v = members.reduce((s, r) => s + r.volume, 0);
      const ids = compare ? Object.keys(compare.shares).filter((id) => venueType(id) === t) : [];
      return { label: t, share: total ? v / total : 0, volume: v, sub: members.length ? members.map((m) => m.name || dexName(m.dex)).join(", ") : "none traded", cmp: cmp(ids) };
    });
  }
  const top = Math.max(0, ...rows.map((r) => Math.max(r.share, r.cmp ?? 0)));
  const bar = (v: number) => `${top > 0 && v > 0 ? Math.max(0.5, (v / top) * 100) : 0}%`;

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Seg label="Period" value={period.key} options={avail.map((p) => ({ key: p.key, label: p.label }))} onChange={setPk} />
        <Seg
          label="Group by"
          value={by}
          options={[
            { key: "venue", label: "By venue" },
            { key: "type", label: "By venue type" },
          ]}
          onChange={setBy}
        />
      </div>
      {compare && (
        <div className="mb-3 flex flex-wrap gap-4 text-[12px] text-ink-2">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-3" style={{ background: "var(--solana)" }} />
            Share of volume, {period.label}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-3" style={{ background: "var(--green)" }} />
            {compare.label}
          </span>
        </div>
      )}
      <ul className={compare ? "space-y-3.5" : "space-y-2.5"}>
        {rows.map((r) => (
          <li
            key={r.label}
            className="grid grid-cols-[minmax(0,10rem)_1fr_3.5rem] items-center gap-3 text-[0.875rem]"
            title={`${r.label}: ${fmtUsd(r.volume)}${r.cmp != null ? ` · ${compare?.label.toLowerCase()} ${fmtPct(r.cmp)}` : ""}`}
          >
            <span className="min-w-0">
              <span className="block truncate text-ink">{r.label}</span>
              {r.sub && <span className="block truncate text-[0.6875rem] leading-tight text-ink-3">{r.sub}</span>}
            </span>
            {r.cmp != null ? (
              <>
                <span className="grid gap-[3px]">
                  <span className="block h-2" style={{ width: bar(r.share), background: "var(--solana)" }} />
                  <span className="block h-2" style={{ width: bar(r.cmp), background: "var(--green)" }} />
                </span>
                <span className="figure grid gap-[1px] text-right text-[0.75rem] leading-[11px] text-ink">
                  <span>{fmtPct(r.share)}</span>
                  <span className="text-ink-2">{fmtPct(r.cmp)}</span>
                </span>
              </>
            ) : (
              <>
                <span className="h-2">
                  <span className="block h-full" style={{ width: bar(r.share), background: "var(--solana)" }} />
                </span>
                <span className="figure text-right text-[0.8125rem] text-ink">{fmtPct(r.share)}</span>
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="caption mt-3">
        {fmtUsd(total)} of volume{period.note ? `, ${period.note}` : ""}.
      </p>
    </div>
  );
}
