"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { FONT_MONO, FONT_SANS, GREEN, INK, INK_3, RULE, SOLANA } from "@/lib/colors";
import { fmtCount, fmtNum, fmtPct, fmtUsd, num } from "@/lib/format";

/**
 * Interactive distribution of Solana stock-token wallets, by value held or by number of different stocks held.
 * Everything is regrouped in the browser from the wallet scan's CDFs (value: every 10^0.1 step from 1¢;
 * stocks: every count from 1 to 60) and its bands (which also carry the value each band holds).
 * The scan already leaves out program-owned accounts (pools, launchpad curves), issuer keys and custodians.
 */

export type DistBand = { label: string; lo: number; hi: number | null; wallets: number; value: number | null };
export type WalletDistData = {
  n: number;
  cdfValue: { usd: number; below: number }[];
  cdfStocks: { stocks: number; below: number }[];
  valueBands: DistBand[];
  stockBands: DistBand[];
  atLeast1: number | null;
  median: number | null;
  meanStocks: number | null;
  top1pct: number | null;
  totalValue: number | null;
  excluded: { program: number | null; issuer: number | null; custodian: number | null; value: number | null };
};

type Measure = "value" | "stocks";
type Grouping = "bands" | "coarse" | "fine";
type Show = "wallets" | "share" | "vsvalue";
type Bucket = { label: string; tick: string; wallets: number; value: number | null; cumBelow: number };

// ------------------------------------------------------------------ helpers

function edgeUsd(usd: number): string {
  if (usd < 1) return `${Math.round(usd * 100)}¢`;
  if (usd < 1000) return `$${Math.round(usd)}`;
  return fmtUsd(usd, { digits: usd < 1e4 || (usd >= 1e6 && usd < 1e7) ? 1 : 0 });
}

function belowAt<T extends { below: number }>(cdf: T[], pick: (e: T) => number, x: number): number | null {
  const hit = cdf.find((e) => Math.abs(pick(e) - x) <= Math.abs(x) * 1e-3);
  return hit ? hit.below : null;
}

function Seg<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { key: T; label: string; disabled?: boolean; title?: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[12px] text-ink-3">{label}</span>
      <div role="group" aria-label={label} className="inline-flex overflow-hidden rounded-[3px] border border-rule-strong text-[12px]">
        {options.map((o) => {
          const on = o.key === value;
          return (
            <button
              key={o.key}
              type="button"
              aria-pressed={on}
              disabled={o.disabled}
              title={o.title}
              onClick={() => onChange(o.key)}
              className={`border-l border-rule-strong px-2.5 py-1 first:border-l-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solana ${
                o.disabled
                  ? "cursor-not-allowed text-ink-3/60"
                  : on
                    ? "cursor-pointer bg-ink text-paper"
                    : "cursor-pointer bg-transparent text-ink-2 hover:bg-wash hover:text-ink"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Check({ checked, onChange, label, disabled, title }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; title?: string }) {
  return (
    <label className={`flex items-center gap-1.5 text-[12px] ${disabled ? "cursor-not-allowed text-ink-3/60" : "cursor-pointer text-ink-2 hover:text-ink"}`} title={title}>
      <input type="checkbox" className="accent-[var(--solana)]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

// ------------------------------------------------------------------ bucket builders

function valueBuckets(d: WalletDistData, grouping: Grouping, noDust: boolean): Bucket[] {
  const { n } = d;
  if (grouping === "bands") {
    let cum = 0;
    return d.valueBands.map((b, i) => {
      let w = b.wallets;
      let label = b.label;
      if (i === 0 && noDust && d.atLeast1 != null) {
        w = d.atLeast1 - d.valueBands.slice(1).reduce((s, x) => s + x.wallets, 0);
        label = b.hi ? `$1–${edgeUsd(b.hi).replace("$", "")}` : label;
      }
      const out = { label, tick: label, wallets: w, value: b.value, cumBelow: cum };
      cum += w;
      return out;
    });
  }
  const step = grouping === "coarse" ? 10 : 5; // indexes into the 10^0.1 grid
  const start = noDust ? 20 : 0; // index 0 = 1¢, 20 = $1
  const grid = d.cdfValue;
  // first edge below which every wallet sits: buckets past it would be empty
  const top = Math.max(start + step, grid.findIndex((e) => e.below >= 1));
  const base = grid[start].below;
  const out: Bucket[] = [];
  if (!noDust) out.push({ label: "Under 1¢", tick: "<1¢", wallets: Math.round(grid[0].below * n), value: null, cumBelow: 0 });
  for (let i = start; i < grid.length; i += step) {
    const lo = grid[i];
    const cumBelow = Math.round((noDust ? lo.below - base : lo.below) * n);
    const j = i + step;
    if (j > top || j >= grid.length) {
      out.push({ label: `${edgeUsd(lo.usd)} or more`, tick: `${edgeUsd(lo.usd)}+`, wallets: Math.round((1 - lo.below) * n), value: null, cumBelow });
      break;
    }
    const hi = grid[j];
    out.push({
      label: `${edgeUsd(lo.usd)} to ${edgeUsd(hi.usd)}`,
      tick: grouping === "fine" ? edgeUsd(lo.usd) : `${edgeUsd(lo.usd)}–${lo.usd >= 1 ? edgeUsd(hi.usd).replace("$", "") : edgeUsd(hi.usd)}`,
      wallets: Math.round((hi.below - lo.below) * n),
      value: null,
      cumBelow,
    });
  }
  return out;
}

function stockBuckets(d: WalletDistData, grouping: Grouping): Bucket[] {
  const { n } = d;
  if (grouping === "bands") {
    let cum = 0;
    return d.stockBands.map((b) => {
      const label = b.lo === 1 && b.hi === 1 ? "1 stock" : `${b.label} stocks`;
      const out = { label, tick: label, wallets: b.wallets, value: b.value, cumBelow: cum };
      cum += b.wallets;
      return out;
    });
  }
  const at = (k: number) => belowAt(d.cdfStocks, (e) => e.stocks, k) ?? 1;
  const ranges: [number, number | null][] =
    grouping === "coarse"
      ? [
          [1, 1],
          [2, 2],
          [3, 3],
          [4, 4],
          [5, 9],
          [10, 14],
          [15, 24],
          [25, 49],
          [50, null],
        ]
      : [...Array.from({ length: 20 }, (_, k) => [k + 1, k + 1] as [number, number]), [21, null]];
  return ranges.map(([lo, hi]) => {
    const b = at(lo);
    const e = hi === null ? 1 : at(hi + 1);
    const label = hi === null ? `${lo} or more stocks` : lo === hi ? `${lo} ${lo === 1 ? "stock" : "stocks"}` : `${lo}–${hi} stocks`;
    const tick = hi === null ? `${lo}+` : lo === hi ? String(lo) : `${lo}–${hi}`;
    return { label, tick, wallets: Math.round((e - b) * n), value: null, cumBelow: Math.round(b * n) };
  });
}

// ------------------------------------------------------------------ component

export default function WalletDistribution({ d }: { d: WalletDistData }) {
  const [measure, setMeasure] = useState<Measure>("value");
  const [grouping, setGrouping] = useState<Grouping>("coarse");
  const [show, setShow] = useState<Show>("wallets");
  const [log, setLog] = useState(false);
  const [noDust, setNoDust] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const dustable = measure === "value";
  const dust = dustable && noDust;
  const buckets = useMemo(() => (measure === "value" ? valueBuckets(d, grouping, dust) : stockBuckets(d, grouping)), [d, measure, grouping, dust]);
  const total = buckets.reduce((s, b) => s + b.wallets, 0);
  const valueTotal = buckets.every((b) => b.value != null) ? buckets.reduce((s, b) => s + (b.value ?? 0), 0) : null;
  const vsValueOk = grouping === "bands" && valueTotal != null && valueTotal > 0;
  const mode: Show = show === "vsvalue" && !vsValueOk ? "wallets" : show;

  const rows = buckets.map((b) => ({
    ...b,
    count: log && b.wallets <= 0 ? null : b.wallets,
    share: total ? b.wallets / total : null,
    vshare: valueTotal ? (b.value ?? 0) / valueTotal : null,
    shareLog: log && b.wallets <= 0 ? null : total ? b.wallets / total : null,
  }));

  const yKey = mode === "wallets" ? "count" : "shareLog";
  const yFmt = (v: unknown) => (mode === "wallets" ? fmtCount(v) : fmtPct(v, Number(v) > 0 && Number(v) < 0.01 ? 2 : 0));
  const perBar = (width - 52) / Math.max(1, rows.length);
  const labelled = perBar >= 52;
  const allTicks = perBar >= 64;

  const groupOpts: { key: Grouping; label: string }[] =
    measure === "value"
      ? [
          { key: "bands", label: "5 bands" },
          { key: "coarse", label: "Every 10×" },
          { key: "fine", label: "Detailed" },
        ]
      : [
          { key: "bands", label: "4 bands" },
          { key: "coarse", label: "Grouped" },
          { key: "fine", label: "Each count" },
        ];

  function Tip({ active, payload }: { active?: boolean; payload?: readonly { payload?: (typeof rows)[number] }[] }) {
    const r = active && payload && payload[0]?.payload;
    if (!r) return null;
    const below = total ? r.cumBelow / total : null;
    const atOrAbove = total ? (total - r.cumBelow) / total : null;
    const line = (k: string, v: string, color?: string) => (
      <div className="flex items-center gap-2" key={k}>
        {color && <span className="inline-block h-[3px] w-3" style={{ background: color }} />}
        <span className="text-ink-2">{k}</span>
        <span className="ml-auto pl-4 text-ink" style={{ fontFamily: FONT_MONO, fontVariantNumeric: "tabular-nums" }}>
          {v}
        </span>
      </div>
    );
    return (
      <div className="border border-rule bg-surface px-3 py-2 text-[12px] leading-snug" style={{ fontFamily: FONT_SANS }}>
        <div className="mb-1 font-medium text-ink">{r.label}</div>
        {line("Wallets", r.wallets.toLocaleString("en-US"), SOLANA)}
        {line("Share of wallets", pctTiny(r.share))}
        {r.vshare !== null && line("Share of value", fmtPct(r.vshare, 1), mode === "vsvalue" ? GREEN : undefined)}
        {r.value !== null && line("Value held", fmtUsd(r.value))}
        <div className="mt-1 border-t border-rule pt-1 text-ink-3">
          {pctTiny(below)} of wallets hold less; {pctTiny(atOrAbove)} hold this or more.
        </div>
      </div>
    );
  }

  const n = d.n;
  const summary =
    measure === "value" ? (
      <>
        The median wallet holds {d.median != null ? (d.median < 1 ? `${fmtNum(d.median * 100, 0)}¢` : fmtUsd(d.median)) : "n/a"}.{" "}
        {d.atLeast1 != null && <>{fmtPct((n - d.atLeast1) / n)} of wallets hold under $1, mostly airdrops and leftovers. </>}
        {d.top1pct != null && <>The largest 1% of wallets hold {fmtPct(d.top1pct)} of the value{d.totalValue != null ? ` (${fmtUsd(d.totalValue)} in all)` : ""}.</>}
      </>
    ) : (
      <>
        {fmtPct(belowAt(d.cdfStocks, (e) => e.stocks, 2))} of wallets hold a single stock; the mean is {fmtNum(d.meanStocks, 1)} stocks.{" "}
        {fmtPct(1 - (belowAt(d.cdfStocks, (e) => e.stocks, 10) ?? 1), 1)} hold ten or more. Two issuers&apos; tokens for the same stock count once.
      </>
    );

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-2.5">
        <Seg
          label="Wallets by"
          value={measure}
          onChange={(m) => {
            setMeasure(m);
          }}
          options={[
            { key: "value", label: "Value held" },
            { key: "stocks", label: "Stocks held" },
          ]}
        />
        <Seg label="Groups" value={grouping} onChange={setGrouping} options={groupOpts} />
        <Seg
          label="Show"
          value={mode}
          onChange={setShow}
          options={[
            { key: "wallets", label: "Wallets" },
            { key: "share", label: "% of wallets" },
            { key: "vsvalue", label: "vs share of value", disabled: !vsValueOk, title: vsValueOk ? undefined : "Value held is known per band: pick the bands grouping" },
          ]}
        />
        <Check label="Log scale" checked={log} onChange={setLog} disabled={mode === "vsvalue"} title="Makes the few large wallets visible next to the many small ones" />
        <Check label="Leave out wallets under $1" checked={dust} onChange={setNoDust} disabled={!dustable} title={dustable ? undefined : "Applies to the value view"} />
      </div>

      {mode === "vsvalue" && (
        <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-ink-2">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-3" style={{ background: SOLANA }} />
            Share of wallets
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-3" style={{ background: GREEN }} />
            Share of value held
          </span>
        </div>
      )}

      <div ref={box} className="h-[300px] w-full" role="img" aria-label={`Wallets by ${measure === "value" ? "value held" : "number of stocks held"}: ${rows.map((r) => `${r.label} ${fmtCount(r.wallets)}`).join(", ")}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: labelled ? 20 : 8, right: 4, bottom: 0, left: 0 }} barCategoryGap={rows.length > 12 ? 3 : 10} barGap={2}>
            <CartesianGrid stroke={RULE} strokeWidth={1} vertical={false} />
            <XAxis dataKey="tick" stroke={RULE} tickLine={false} axisLine={{ stroke: RULE }} tick={{ fontSize: 11, fill: INK_3, fontFamily: FONT_SANS }} minTickGap={2} interval={allTicks ? 0 : "preserveStartEnd"} />
            {mode === "vsvalue" ? (
              <YAxis stroke={RULE} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: INK_3, fontFamily: FONT_SANS }} width={44} tickFormatter={(v) => fmtPct(v)} domain={[0, 1]} />
            ) : (
              <YAxis
                stroke={RULE}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11, fill: INK_3, fontFamily: FONT_SANS }}
                width={48}
                scale={log ? "log" : "auto"}
                domain={log ? (mode === "wallets" ? [1, "auto"] : [1 / Math.max(1, total), 1]) : [0, "auto"]}
                allowDataOverflow={log}
                tickFormatter={yFmt}
              />
            )}
            <Tooltip cursor={{ fill: "rgba(22,24,29,0.05)" }} content={<Tip />} isAnimationActive={false} />
            {mode === "vsvalue" ? (
              <>
                <Bar dataKey="share" name="Share of wallets" fill={SOLANA} radius={[3, 3, 0, 0]} maxBarSize={44} isAnimationActive={false}>
                  <LabelList dataKey="share" position="top" fontSize={11} fontFamily={FONT_MONO} fill={INK} formatter={(v: unknown) => pctTiny(num(v), 0)} />
                </Bar>
                <Bar dataKey="vshare" name="Share of value" fill={GREEN} radius={[3, 3, 0, 0]} maxBarSize={44} isAnimationActive={false}>
                  <LabelList dataKey="vshare" position="top" fontSize={11} fontFamily={FONT_MONO} fill={INK} formatter={(v: unknown) => pctTiny(num(v), 0)} />
                </Bar>
              </>
            ) : (
              <Bar dataKey={yKey} name={mode === "wallets" ? "Wallets" : "Share of wallets"} fill={SOLANA} radius={[3, 3, 0, 0]} maxBarSize={56} isAnimationActive={false}>
                {labelled && <LabelList dataKey={yKey} position="top" fontSize={11} fontFamily={FONT_MONO} fill={INK} formatter={yFmt} />}
              </Bar>
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>

      <p className="mt-4 max-w-[80ch] text-[0.875rem] leading-relaxed text-ink-2">{summary}</p>
      <p className="caption mt-2 max-w-[80ch]">
        Wallets only. Left out before counting: {fmtCount(d.excluded.program)} program-owned accounts (pools, launchpad bonding curves), {fmtInt0(d.excluded.issuer)} issuer
        keys and {fmtCount(d.excluded.custodian)} custodians and labelled pools{d.excluded.value != null ? `, which hold ${fmtUsd(d.excluded.value)} between them` : ""}.
        {dust ? " Shares are of wallets worth $1 or more." : ""}
        {mode === "vsvalue" && dust ? " Value shares include the under-$1 wallets, which hold well under 1% of the value." : ""}
      </p>
    </div>
  );
}

/** A share that stays readable when tiny (one wallet in 855k). */
function pctTiny(x: number | null, digits = 1): string {
  if (x === null) return "n/a";
  if (x > 0 && x < 0.0001) return "<0.01%";
  return fmtPct(x, x > 0 && x < 0.01 ? 2 : digits);
}

function fmtInt0(v: number | null): string {
  return v == null ? "n/a" : v.toLocaleString("en-US");
}
