"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CAT, OTHER, OTHER_KEY, SOLANA, colorMap, isSolana } from "@/lib/colors";
import { fmtCount, fmtNum, fmtPct, fmtUsd, fmtX, num } from "@/lib/format";

export type Fmt = "usd" | "pct" | "x" | "int" | "num";

export function fmtBy(f: Fmt | undefined, v: unknown): string {
  switch (f) {
    case "usd":
      return fmtUsd(v);
    case "pct":
      return fmtPct(v);
    case "x":
      return fmtX(v);
    case "int":
      return fmtCount(v);
    default:
      return fmtNum(v, 2);
  }
}

export function inferFmt(key: string | undefined): Fmt {
  const k = (key || "").toLowerCase();
  if (/share|pct|frac|rank_pct/.test(k)) return "pct";
  if (/ratio|_x_|multiple/.test(k)) return "x";
  if (/volume|mcap|market_cap|liquidity|usd|reserve|value|price/.test(k)) return "usd";
  if (/^n_|count|pools|mints|tokens|holders|issuers|chains|deploy/.test(k)) return "int";
  return "num";
}

const axisProps = {
  stroke: "var(--grid)",
  tickLine: false,
  axisLine: false,
  tick: { fontSize: 11, fill: "var(--axis)" },
} as const;

function TipBox({ title, items }: { title?: string; items: { name: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-md border bg-card px-3 py-2 text-[12px] shadow-none">
      {title && <div className="mb-1 font-semibold">{title}</div>}
      {items.map((it) => (
        <div key={it.name} className="flex items-center gap-2">
          {it.color && <span className="inline-block h-2 w-2 rounded-sm" style={{ background: it.color }} />}
          <span className="text-muted-foreground">{it.name}</span>
          <span className="ml-auto pl-3 tabular-nums">{it.value}</span>
        </div>
      ))}
    </div>
  );
}

type TipPayload = readonly { name?: string | number; value?: unknown; color?: string; dataKey?: unknown; payload?: Record<string, unknown> }[];

function makeTip(fmt: Fmt | ((key: string) => Fmt), labelFmt?: (l: unknown) => string) {
  return function Tip({ active, payload, label }: { active?: boolean; payload?: TipPayload; label?: unknown }) {
    if (!active || !payload || !payload.length) return null;
    return (
      <TipBox
        title={labelFmt ? labelFmt(label) : String(label ?? "")}
        items={payload
          .filter((p) => p.value !== null && p.value !== undefined)
          .map((p) => {
            const f = typeof fmt === "function" ? fmt(String(p.dataKey ?? "")) : fmt;
            const v = Array.isArray(p.value) ? `${fmtBy(f, p.value[0])} – ${fmtBy(f, p.value[1])}` : fmtBy(f, p.value);
            return { name: String(p.name ?? p.dataKey ?? ""), value: v, color: p.color };
          })}
      />
    );
  };
}

function Empty({ msg = "No data yet." }: { msg?: string }) {
  return <div className="flex h-40 items-center justify-center rounded-md border border-dashed text-[12px] text-muted-foreground">{msg}</div>;
}

function catTick(maxLen = 14) {
  return function CatTick({ x, y, payload }: { x?: number | string; y?: number | string; payload?: { value?: unknown } }) {
    const raw = String(payload?.value ?? "");
    const sol = isSolana(raw);
    const s = raw.length > maxLen ? raw.slice(0, maxLen - 1) + "…" : raw;
    return (
      <text x={Number(x)} y={Number(y)} dy={4} textAnchor="end" fontSize={11} fill="var(--axis)" fontWeight={sol ? 700 : 400}>
        {sol ? "● " : ""}
        {s}
      </text>
    );
  };
}

// ------------------------------------------------------------------ horizontal bars

export function HBarChart({
  data,
  x,
  y,
  fmt,
  label,
  highlightKey,
  maxLabel = 18,
}: {
  data: Record<string, unknown>[];
  x: string; // category key
  y: string; // value key
  fmt?: Fmt;
  label?: string;
  highlightKey?: string; // row key checked for "solana"
  maxLabel?: number;
}) {
  const rows = data.filter((r) => num(r[y]) !== null).map((r) => ({ ...r, [y]: num(r[y]) }));
  if (!rows.length) return <Empty />;
  const f = fmt ?? inferFmt(y);
  const h = Math.max(120, rows.length * 24 + 30);
  return (
    <div style={{ height: h }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 4 }} barCategoryGap={4}>
          <CartesianGrid horizontal={false} />
          <XAxis type="number" {...axisProps} tickFormatter={(v) => fmtBy(f, v)} />
          <YAxis type="category" dataKey={x} {...axisProps} width={Math.min(7 * maxLabel, 126)} interval={0} tick={catTick(maxLabel)} />
          <Tooltip cursor={{ fill: "hsl(var(--muted) / 0.4)" }} content={makeTip(f)} />
          <Bar dataKey={y} name={label || y} radius={[0, 4, 4, 0]} maxBarSize={16} isAnimationActive={false}>
            {rows.map((r, i) => (
              <Cell key={i} fill={isSolana(r[highlightKey || x]) ? SOLANA : CAT[0]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function HBarPair({
  data,
  x,
  series,
  log,
  fmt,
}: {
  data: Record<string, unknown>[];
  x: string;
  series: [string, string][];
  log?: boolean;
  fmt?: Fmt;
}) {
  if (!data.length || !series.length) return <Empty />;
  const keys = series.map((s) => s[0]);
  const rows = data.map((r) => {
    const o: Record<string, unknown> = { [x]: r[x] };
    for (const k of keys) {
      const v = num(r[k]);
      o[k] = log ? (v && v > 0 ? v : null) : v;
    }
    return o;
  });
  const f = fmt ?? inferFmt(keys[0]);
  const positives = rows.flatMap((r) => keys.map((k) => num(r[k]))).filter((v): v is number => v !== null && v > 0);
  const lo = positives.length ? Math.pow(10, Math.floor(Math.log10(Math.min(...positives)))) : 1;
  const h = Math.max(140, rows.length * 34 + 50);
  const colors = [CAT[0], CAT[1]];
  return (
    <div style={{ height: h }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 4 }} barCategoryGap={6} barGap={2}>
          <CartesianGrid horizontal={false} />
          <XAxis
            type="number"
            {...axisProps}
            scale={log ? "log" : "auto"}
            domain={log ? [lo, "dataMax"] : [0, "auto"]}
            allowDataOverflow={!!log}
            tickFormatter={(v) => fmtBy(f, v)}
          />
          <YAxis type="category" dataKey={x} {...axisProps} width={110} interval={0} tick={catTick(13)} />
          <Tooltip cursor={{ fill: "hsl(var(--muted) / 0.4)" }} content={makeTip(f)} />
          <Legend verticalAlign="top" height={24} iconType="square" iconSize={8} />
          {series.map(([k, name], i) => (
            <Bar key={k} dataKey={k} name={name} fill={colors[i] ?? OTHER} radius={[0, 3, 3, 0]} maxBarSize={10} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
      {log && <div className="-mt-1 text-right text-[10px] text-muted-foreground">log scale</div>}
    </div>
  );
}

// ------------------------------------------------------------------ stacked shares

/**
 * rows: long format {group, stack, value}. Renders one 100% stacked horizontal bar per group.
 * Stacks beyond the top four (by total) fold into "Other".
 */
export function StackedShare({
  rows,
  groupKey,
  stackKey,
  valueKey,
  groupLabel,
  fmtValue = "pct",
  normalize = true,
}: {
  rows: Record<string, unknown>[];
  groupKey: string;
  stackKey: string;
  valueKey: string;
  groupLabel?: Record<string, string>;
  fmtValue?: Fmt;
  normalize?: boolean;
}) {
  const valid = rows.filter((r) => (num(r[valueKey]) ?? 0) > 0);
  if (!valid.length) return <Empty msg="No values yet for this breakdown." />;
  const totals = new Map<string, number>();
  for (const r of valid) totals.set(String(r[stackKey]), (totals.get(String(r[stackKey])) ?? 0) + (num(r[valueKey]) ?? 0));
  const order = [...totals.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
  const { colors, kept } = colorMap(order);
  const keptSet = new Set(kept);
  const groups = new Map<string, Record<string, number>>();
  for (const r of valid) {
    const g = String(r[groupKey]);
    const s = keptSet.has(String(r[stackKey])) ? String(r[stackKey]) : OTHER_KEY;
    const o = groups.get(g) ?? {};
    o[s] = (o[s] ?? 0) + (num(r[valueKey]) ?? 0);
    groups.set(g, o);
  }
  const stacks = [...kept, ...(order.length > kept.length ? [OTHER_KEY] : [])];
  const data = [...groups.entries()]
    .map(([g, o]) => {
      const tot = Object.values(o).reduce((a, b) => a + b, 0);
      const row: Record<string, unknown> = { group: groupLabel?.[g] ?? g, _raw: g, _tot: tot };
      for (const s of stacks) row[s] = normalize ? (tot ? (o[s] ?? 0) / tot : 0) : o[s] ?? 0;
      return row;
    })
    .sort((a, b) => (isSolana(b._raw) ? 1 : 0) - (isSolana(a._raw) ? 1 : 0) || (b._tot as number) - (a._tot as number));
  const f: Fmt = normalize ? "pct" : fmtValue;
  const h = Math.max(140, data.length * 26 + 60);
  return (
    <div style={{ height: h }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 4 }} barCategoryGap={5}>
          <CartesianGrid horizontal={false} />
          <XAxis type="number" {...axisProps} domain={normalize ? [0, 1] : [0, "auto"]} tickFormatter={(v) => fmtBy(f, v)} />
          <YAxis type="category" dataKey="group" {...axisProps} width={100} interval={0} tick={catTick(12)} />
          <Tooltip cursor={{ fill: "hsl(var(--muted) / 0.4)" }} content={makeTip(f)} />
          <Legend verticalAlign="top" height={36} iconType="square" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
          {stacks.map((s) => (
            <Bar key={s} dataKey={s} name={s} stackId="a" fill={colors[s] ?? OTHER} stroke="hsl(var(--card))" strokeWidth={1} maxBarSize={16} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ------------------------------------------------------------------ lorenz

export function Lorenz({ data, x, y }: { data: Record<string, unknown>[]; x: string; y: string }) {
  const rows = data.map((r) => ({ x: num(r[x]), y: num(r[y]) })).filter((r) => r.x !== null && r.y !== null) as { x: number; y: number }[];
  if (!rows.length) return <Empty />;
  const pts = [{ x: 0, y: 0, eq: 0 }, ...rows.map((r) => ({ ...r, eq: r.x }))];
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={pts} margin={{ top: 8, right: 16, bottom: 18, left: 4 }}>
          <CartesianGrid />
          <XAxis
            type="number"
            dataKey="x"
            domain={[0, 1]}
            {...axisProps}
            tickFormatter={(v) => fmtPct(v)}
            label={{ value: "share of tokens, most traded first", position: "insideBottom", offset: -10, fontSize: 10, fill: "var(--axis)" }}
          />
          <YAxis type="number" domain={[0, 1]} {...axisProps} width={40} tickFormatter={(v) => fmtPct(v)} />
          <Tooltip
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as { x: number; y: number } | undefined;
              if (!active || !p) return null;
              return <TipBox title={`Top ${fmtPct(p.x, 1)} of tokens`} items={[{ name: "share of volume", value: fmtPct(p.y, 1), color: CAT[0] }]} />;
            }}
          />
          <Line dataKey="eq" stroke="var(--cat-other)" strokeDasharray="4 4" dot={false} strokeWidth={1} isAnimationActive={false} name="equal split" />
          <Line dataKey="y" stroke={CAT[0]} dot={false} strokeWidth={2} isAnimationActive={false} name="cumulative volume share" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// ------------------------------------------------------------------ generic card chart

export type CardChartSpec = {
  type?: string;
  x?: string;
  y?: string;
  series?: [string, string][] | null;
  stack?: string;
  data?: Record<string, unknown>[] | null;
  log?: boolean | null;
  ylabel?: string | null;
};

export function CardChart({ chart }: { chart: CardChartSpec | null | undefined }) {
  const data = Array.isArray(chart?.data) ? chart!.data! : [];
  if (!chart || !chart.type || !data.length) return <Empty msg="Chart data pending." />;
  switch (chart.type) {
    case "bar":
      return <HBarChart data={data} x={chart.x || "x"} y={chart.y || "y"} label={chart.ylabel || undefined} />;
    case "bar_pair":
      return <HBarPair data={data} x={chart.x || "x"} series={Array.isArray(chart.series) ? chart.series : []} log={!!chart.log} />;
    case "stacked_share":
      return <StackedShare rows={data} groupKey={chart.x || "network"} stackKey={chart.stack || "issuer_name"} valueKey={chart.y || "share"} />;
    case "lorenz":
      return <Lorenz data={data} x={chart.x || "rank_pct"} y={chart.y || "cum_volume_share"} />;
    default:
      return <Empty msg={`Unsupported chart type: ${chart.type}`} />;
  }
}

// ------------------------------------------------------------------ time series

function dateTick(v: unknown) {
  const s = String(v ?? "");
  return s.length >= 10 ? s.slice(5, 10) : s;
}

export function TimeSeries({
  data,
  xKey = "d",
  series,
  fmt = "usd",
  stacked,
  height = 240,
}: {
  data: Record<string, unknown>[];
  xKey?: string;
  series: { key: string; name: string }[];
  fmt?: Fmt;
  stacked?: boolean;
  height?: number;
}) {
  if (!data.length || !series.length) return <Empty />;
  // series ordered by importance -> colours (Solana violet, then 4 hues, rest folded into Other)
  const { colors, kept } = colorMap(series.map((s) => s.key));
  const keptSet = new Set(kept);
  const folded = series.filter((s) => !keptSet.has(s.key));
  const rows = data.map((r) => {
    const o: Record<string, unknown> = { [xKey]: r[xKey] };
    for (const s of series) if (keptSet.has(s.key)) o[s.key] = num(r[s.key]);
    if (folded.length) o[OTHER_KEY] = folded.reduce((a, s) => a + (num(r[s.key]) ?? 0), 0);
    return o;
  });
  const shown = [...series.filter((s) => keptSet.has(s.key)), ...(folded.length ? [{ key: OTHER_KEY, name: OTHER_KEY }] : [])];
  const single = rows.length === 1;
  const Chart = stacked ? AreaChart : LineChart;
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <Chart data={rows} margin={{ top: 4, right: 16, bottom: 4, left: 4 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey={xKey} {...axisProps} tickFormatter={dateTick} minTickGap={24} />
          <YAxis {...axisProps} width={56} tickFormatter={(v) => fmtBy(fmt, v)} />
          <Tooltip content={makeTip(fmt, (l) => String(l ?? "").replace("T", " ").slice(0, 16))} />
          {shown.length > 1 && <Legend verticalAlign="top" height={28} iconType="square" iconSize={8} />}
          {shown.map((s) =>
            stacked ? (
              <Area
                key={s.key}
                dataKey={s.key}
                name={s.name}
                stackId="a"
                type="monotone"
                stroke={colors[s.key] ?? OTHER}
                fill={colors[s.key] ?? OTHER}
                fillOpacity={0.55}
                strokeWidth={1}
                isAnimationActive={false}
                dot={single}
              />
            ) : (
              <Line
                key={s.key}
                dataKey={s.key}
                name={s.name}
                type="monotone"
                stroke={colors[s.key] ?? OTHER}
                strokeWidth={2}
                dot={single ? { r: 4 } : false}
                isAnimationActive={false}
                connectNulls
              />
            ),
          )}
        </Chart>
      </ResponsiveContainer>
    </div>
  );
}

// ------------------------------------------------------------------ forecast

export type ForecastPoint = { d: string; y?: number | null; fitted?: number | null; p10?: number | null; p50?: number | null; p90?: number | null };

export function ForecastChart({ points, fmt = "usd", log }: { points: ForecastPoint[]; fmt?: Fmt; log?: boolean }) {
  if (!points.length) return <Empty />;
  const rows = points.map((p) => ({
    d: p.d,
    actual: p.y ?? null,
    fitted: p.fitted ?? null,
    p50: p.p50 ?? null,
    band: p.p10 != null && p.p90 != null ? [p.p10, p.p90] : null,
  }));
  return (
    <div className="h-[300px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 4, right: 16, bottom: 4, left: 4 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="d" {...axisProps} tickFormatter={dateTick} minTickGap={24} />
          <YAxis {...axisProps} width={60} scale={log ? "log" : "auto"} domain={log ? ["auto", "auto"] : [0, "auto"]} tickFormatter={(v) => fmtBy(fmt, v)} />
          <Tooltip content={makeTip(fmt)} />
          <Legend verticalAlign="top" height={28} iconType="square" iconSize={8} />
          <Area dataKey="band" name="p10–p90 band" stroke="none" fill={CAT[0]} fillOpacity={0.18} isAnimationActive={false} connectNulls />
          <Line dataKey="actual" name="Actual" stroke="hsl(var(--foreground))" strokeWidth={2} dot={false} isAnimationActive={false} />
          <Line dataKey="fitted" name="Fitted" stroke={CAT[1]} strokeWidth={1.5} strokeDasharray="3 3" dot={false} isAnimationActive={false} />
          <Line dataKey="p50" name="Median (p50)" stroke={CAT[0]} strokeWidth={2} strokeDasharray="6 3" dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function BacktestChart({ points, fmt = "usd" }: { points: { d: string; actual?: number | null; p10?: number | null; p50?: number | null; p90?: number | null }[]; fmt?: Fmt }) {
  if (!points.length) return <Empty msg="No backtest yet." />;
  const rows = points.map((p) => ({ d: p.d, actual: p.actual ?? null, p50: p.p50 ?? null, band: p.p10 != null && p.p90 != null ? [p.p10, p.p90] : null }));
  return (
    <div className="h-[220px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 4, right: 16, bottom: 4, left: 4 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="d" {...axisProps} tickFormatter={dateTick} />
          <YAxis {...axisProps} width={60} domain={["auto", "auto"]} tickFormatter={(v) => fmtBy(fmt, v)} />
          <Tooltip content={makeTip(fmt)} />
          <Legend verticalAlign="top" height={28} iconType="square" iconSize={8} />
          <Area dataKey="band" name="Forecast p10–p90" stroke="none" fill={CAT[0]} fillOpacity={0.18} isAnimationActive={false} />
          <Line dataKey="p50" name="Forecast p50" stroke={CAT[0]} strokeWidth={2} strokeDasharray="6 3" dot={{ r: 3 }} isAnimationActive={false} />
          <Line dataKey="actual" name="Actual (held out)" stroke="hsl(var(--foreground))" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

