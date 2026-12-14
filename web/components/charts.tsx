"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Scatter,
  ScatterChart,
  ZAxis,
} from "recharts";
import {
  FONT_MONO,
  FONT_SANS,
  GREEN,
  GREY,
  INK,
  INK_2,
  INK_3,
  OTHER,
  OTHER_KEY,
  RULE,
  SOLANA,
  TONE_1,
  TONE_2,
  colorMap,
  isSolana,
  type Tone,
} from "@/lib/colors";
import { fmtCount, fmtNum, fmtPct, fmtShare, fmtUsd, fmtX, num } from "@/lib/format";

/** pct2: a percentage with two decimals (small gaps such as 0.04%). */
export type Fmt = "usd" | "pct" | "pct2" | "share" | "x" | "int" | "num";

export function fmtBy(f: Fmt | undefined, v: unknown): string {
  switch (f) {
    case "usd":
      return fmtUsd(v);
    case "pct":
      return fmtPct(v);
    case "pct2":
      return fmtPct(v, 2);
    case "share":
      return fmtShare(v);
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

// ------------------------------------------------------------------ theme pieces

const tick = { fontSize: 11, fill: INK_3, fontFamily: FONT_SANS } as const;
const axisProps = { stroke: RULE, tickLine: false, axisLine: false, tick } as const;
const grid = { stroke: RULE, strokeWidth: 1 } as const;
const cursorFill = { fill: "rgba(22,24,29,0.04)" };

function TipBox({ title, items }: { title?: string; items: { name: string; value: string; color?: string }[] }) {
  return (
    <div className="border border-rule bg-surface px-3 py-2 text-[12px] leading-snug" style={{ fontFamily: FONT_SANS }}>
      {title && <div className="mb-1 font-medium text-ink">{title}</div>}
      {items.map((it) => (
        <div key={it.name} className="flex items-center gap-2">
          {it.color && <span className="inline-block h-[3px] w-3" style={{ background: it.color }} />}
          <span className="text-ink-2">{it.name}</span>
          <span className="ml-auto pl-4 text-ink" style={{ fontFamily: FONT_MONO, fontVariantNumeric: "tabular-nums" }}>
            {it.value}
          </span>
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
            const v = Array.isArray(p.value) ? `${fmtBy(f, p.value[0])} to ${fmtBy(f, p.value[1])}` : fmtBy(f, p.value);
            return { name: String(p.name ?? p.dataKey ?? ""), value: v, color: p.color };
          })}
      />
    );
  };
}

/** Direct key above a chart (replaces Recharts' default legend). */
export function Key({ items }: { items: { label: string; color: string; dash?: boolean; area?: boolean }[] }) {
  return (
    <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-ink-2">
      {items.map((it) => (
        <span key={it.label} className="flex items-center gap-1.5">
          {it.area ? (
            <span className="inline-block h-2.5 w-4" style={{ background: it.color, opacity: 0.18 }} />
          ) : (
            <span
              className="inline-block w-4"
              style={{ borderTop: `${it.dash ? "2px dashed" : "3px solid"} ${it.color}` }}
            />
          )}
          {it.label}
        </span>
      ))}
    </div>
  );
}

function Empty({ msg = "No data yet." }: { msg?: string }) {
  return <div className="flex h-32 items-center border-y border-rule text-[0.8125rem] text-ink-3">{msg}</div>;
}

function catTick(maxLen = 16) {
  return function CatTick({ x, y, payload }: { x?: number | string; y?: number | string; payload?: { value?: unknown } }) {
    const raw = String(payload?.value ?? "");
    const sol = isSolana(raw);
    const s = raw.length > maxLen ? raw.slice(0, maxLen - 1) + "…" : raw;
    return (
      <text x={Number(x)} y={Number(y)} dy={4} textAnchor="end" fontSize={12} fontFamily={FONT_SANS} fill={sol ? SOLANA : INK_2} fontWeight={sol ? 600 : 400}>
        {s}
      </text>
    );
  };
}

function valueLabel(f: Fmt) {
  return function ValueLabel(props: { x?: number | string; y?: number | string; width?: number | string; height?: number | string; value?: unknown }) {
    const x = Number(props.x ?? 0) + Number(props.width ?? 0) + 6;
    const y = Number(props.y ?? 0) + Number(props.height ?? 0) / 2;
    return (
      <text x={x} y={y} dy={4} fontSize={11} fontFamily={FONT_MONO} fill={INK} style={{ fontVariantNumeric: "tabular-nums" }}>
        {fmtBy(f, props.value)}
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
  tone = "solana",
  log,
  colorKey,
}: {
  data: Record<string, unknown>[];
  x: string;
  y: string;
  fmt?: Fmt;
  label?: string;
  highlightKey?: string;
  maxLabel?: number;
  tone?: Tone;
  log?: boolean;
  /** a row field holding each bar's colour (issuer or chain colours); overrides tone and highlightKey */
  colorKey?: string;
}) {
  const rows = data.filter((r) => num(r[y]) !== null).map((r) => ({ ...r, [y]: num(r[y]) }));
  if (!rows.length) return <Empty />;
  const f = fmt ?? inferFmt(y);
  const h = Math.max(110, rows.length * 26 + 16);
  const across = rows.some((r) => isSolana(r[highlightKey || x]));
  const color = (r: Record<string, unknown>) =>
    colorKey && typeof r[colorKey] === "string" ? (r[colorKey] as string) : across ? (isSolana(r[highlightKey || x]) ? SOLANA : GREY) : TONE_1[tone];
  return (
    <div style={{ height: h }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 64, bottom: 0, left: 4 }} barCategoryGap={6}>
          <XAxis type="number" hide scale={log ? "log" : "auto"} domain={log ? ["auto", "auto"] : [0, "auto"]} allowDataOverflow={!!log} />
          <YAxis type="category" dataKey={x} {...axisProps} width={Math.min(7.3 * maxLabel + 8, 200)} interval={0} tick={catTick(maxLabel)} />
          <Tooltip cursor={cursorFill} content={makeTip(f)} />
          <Bar dataKey={y} name={label || y} maxBarSize={14} isAnimationActive={false}>
            {rows.map((r, i) => (
              <Cell key={i} fill={color(r)} />
            ))}
            <LabelList dataKey={y} content={valueLabel(f)} />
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
  tone = "solana",
  colors: colorsIn,
  maxLabel = 16,
}: {
  data: Record<string, unknown>[];
  x: string;
  series: [string, string][];
  log?: boolean;
  fmt?: Fmt;
  tone?: Tone;
  /** one colour per series, in order (defaults to the tone's pair) */
  colors?: string[];
  maxLabel?: number;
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
  const h = Math.max(130, rows.length * 38 + 20);
  const colors = colorsIn ?? [TONE_1[tone], TONE_2[tone]];
  return (
    <div className="w-full">
      <Key items={series.map(([, name], i) => ({ label: name, color: colors[i] ?? OTHER }))} />
      <div style={{ height: h }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 56, bottom: 0, left: 4 }} barCategoryGap={8} barGap={2}>
            <XAxis type="number" hide scale={log ? "log" : "auto"} domain={log ? [lo, "dataMax"] : [0, "auto"]} allowDataOverflow={!!log} />
            <YAxis type="category" dataKey={x} {...axisProps} width={Math.min(7.5 * maxLabel, 150)} interval={0} tick={catTick(maxLabel)} />
            <Tooltip cursor={cursorFill} content={makeTip(f)} />
            {series.map(([k, name], i) => (
              <Bar key={k} dataKey={k} name={name} fill={colors[i] ?? OTHER} maxBarSize={11} isAnimationActive={false}>
                <LabelList dataKey={k} content={valueLabel(f)} />
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      {log && <div className="caption -mt-1 text-right">log scale</div>}
    </div>
  );
}

// ------------------------------------------------------------------ stacked shares

export function StackedShare({
  rows,
  groupKey,
  stackKey,
  valueKey,
  groupLabel,
  fmtValue = "pct",
  normalize = true,
  neutral = false,
  palette,
  maxCats = 7,
}: {
  neutral?: boolean;
  /** colour per stack key (issuer colours); with it, up to maxCats categories keep their own colour */
  palette?: Record<string, string>;
  maxCats?: number;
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
  let colors: Record<string, string>;
  let kept: string[];
  if (palette) {
    kept = order.slice(0, maxCats);
    const greys = ["#8A8F98", "#B8B4AC", "#A39F97", "#CFCBC3"];
    colors = Object.fromEntries(kept.map((k, i) => [k, palette[k] ?? greys[i % greys.length]]));
    colors[OTHER_KEY] = OTHER;
  } else {
    ({ colors, kept } = colorMap(order, neutral));
  }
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
  const h = Math.max(120, data.length * 30 + 30);
  return (
    <div className="w-full">
      <Key items={stacks.map((s) => ({ label: s, color: colors[s] ?? OTHER }))} />
      <div style={{ height: h }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 12, bottom: 0, left: 4 }} barCategoryGap={7}>
            <CartesianGrid horizontal={false} {...grid} />
            <XAxis type="number" {...axisProps} domain={normalize ? [0, 1] : [0, "auto"]} tickFormatter={(v) => fmtBy(f, v)} />
            <YAxis type="category" dataKey="group" {...axisProps} width={110} interval={0} tick={catTick(14)} />
            <Tooltip cursor={cursorFill} content={makeTip(f)} />
            {stacks.map((s) => (
              <Bar key={s} dataKey={s} name={s} stackId="a" fill={colors[s] ?? OTHER} stroke="#FAF8F4" strokeWidth={1} maxBarSize={16} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ lorenz

export function Lorenz({ data, x, y, tone = "context" }: { data: Record<string, unknown>[]; x: string; y: string; tone?: Tone }) {
  const rows = data.map((r) => ({ x: num(r[x]), y: num(r[y]) })).filter((r) => r.x !== null && r.y !== null) as { x: number; y: number }[];
  if (!rows.length) return <Empty />;
  const pts = [{ x: 0, y: 0, eq: 0 }, ...rows.map((r) => ({ ...r, eq: r.x }))];
  const c = TONE_1[tone];
  return (
    <div className="w-full">
      <Key items={[{ label: "Cumulative share of volume", color: c }, { label: "Equal split", color: GREY, dash: true }]} />
      <div className="h-[240px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={pts} margin={{ top: 6, right: 12, bottom: 18, left: 4 }}>
            <CartesianGrid {...grid} vertical={false} />
            <XAxis
              type="number"
              dataKey="x"
              domain={[0, 1]}
              {...axisProps}
              tickFormatter={(v) => fmtPct(v)}
              label={{ value: "Share of tokens, most traded first", position: "insideBottom", offset: -12, fontSize: 11, fill: INK_3, fontFamily: FONT_SANS }}
            />
            <YAxis type="number" domain={[0, 1]} {...axisProps} width={40} tickFormatter={(v) => fmtPct(v)} />
            <Tooltip
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as { x: number; y: number } | undefined;
                if (!active || !p) return null;
                return <TipBox title={`Top ${fmtPct(p.x, 1)} of tokens`} items={[{ name: "Share of volume", value: fmtPct(p.y, 1), color: c }]} />;
              }}
            />
            <Line dataKey="eq" stroke={GREY} strokeDasharray="4 4" dot={false} strokeWidth={1} isAnimationActive={false} name="Equal split" />
            <Line dataKey="y" stroke={c} dot={false} strokeWidth={2} isAnimationActive={false} name="Cumulative volume share" />
          </LineChart>
        </ResponsiveContainer>
      </div>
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
  /** value format; inferred from the y key when absent */
  fmt?: Fmt | null;
};

export function CardChart({ chart, tone = "solana" }: { chart: CardChartSpec | null | undefined; tone?: Tone }) {
  const data = Array.isArray(chart?.data) ? chart!.data! : [];
  if (!chart || !chart.type || !data.length) return <Empty msg="Chart data pending." />;
  switch (chart.type) {
    case "bar":
      return <HBarChart data={data} x={chart.x || "x"} y={chart.y || "y"} label={chart.ylabel || undefined} fmt={chart.fmt || undefined} tone={tone} />;
    case "bar_pair":
      return <HBarPair data={data} x={chart.x || "x"} series={Array.isArray(chart.series) ? chart.series : []} log={!!chart.log} tone={tone} />;
    case "stacked_share":
      return <StackedShare rows={data} groupKey={chart.x || "network"} stackKey={chart.stack || "issuer_name"} valueKey={chart.y || "share"} />;
    case "lorenz":
      return <Lorenz data={data} x={chart.x || "rank_pct"} y={chart.y || "cum_volume_share"} tone={tone} />;
    case "line":
      return (
        <TimeSeries
          data={data}
          xKey={chart.x || "d"}
          series={[{ key: chart.y || "y", name: chart.ylabel || chart.y || "value" }]}
          fmt={inferFmt(chart.y)}
          height={220}
          tone={tone}
        />
      );
    default:
      return <Empty msg={`Unsupported chart type: ${chart.type}`} />;
  }
}

// ------------------------------------------------------------------ time series

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function dateTick(v: unknown) {
  const s = String(v ?? "");
  if (s.length < 10) return s;
  const m = Number(s.slice(5, 7));
  const d = Number(s.slice(8, 10));
  return `${d} ${MONTHS[m - 1] ?? ""}`;
}
function monthTick(v: unknown) {
  const s = String(v ?? "");
  if (s.length < 7) return s;
  const m = Number(s.slice(5, 7));
  return `${MONTHS[m - 1] ?? ""} ${s.slice(2, 4)}`;
}
function dateLabel(l: unknown) {
  const s = String(l ?? "");
  if (s.length < 10) return s;
  return `${dateTick(s)} ${s.slice(0, 4)}${s.length > 11 ? " " + s.slice(11, 16) + " UTC" : ""}`;
}

export function TimeSeries({
  data,
  xKey = "d",
  series,
  fmt = "usd",
  stacked,
  height = 240,
  tone = "solana",
  months,
  zero = true,
}: {
  data: Record<string, unknown>[];
  xKey?: string;
  series: { key: string; name: string }[];
  fmt?: Fmt;
  stacked?: boolean;
  height?: number;
  tone?: Tone;
  months?: boolean;
  /** false: fit the y-axis to the data instead of starting at zero (short windows of a growing series). */
  zero?: boolean;
}) {
  if (!data.length || !series.length) return <Empty />;
  let colors: Record<string, string>;
  let kept: string[];
  if (series.length === 1) {
    colors = { [series[0].key]: TONE_1[tone] };
    kept = [series[0].key];
  } else {
    ({ colors, kept } = colorMap(series.map((s) => s.key)));
  }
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
  const span = rows.length;
  const tf = months || span > 120 ? monthTick : dateTick;
  return (
    <div className="w-full">
      {shown.length > 1 && <Key items={shown.map((s) => ({ label: s.name, color: colors[s.key] ?? OTHER }))} />}
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <Chart data={rows} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} {...grid} />
            <XAxis dataKey={xKey} {...axisProps} tickFormatter={tf} minTickGap={36} />
            <YAxis {...axisProps} width={52} tickFormatter={(v) => fmtBy(fmt, v)} domain={zero || stacked ? [0, "auto"] : ["auto", "auto"]} />
            <Tooltip content={makeTip(fmt, dateLabel)} />
            {shown.map((s) =>
              stacked ? (
                <Area
                  key={s.key}
                  dataKey={s.key}
                  name={s.name}
                  stackId="a"
                  type="linear"
                  stroke={colors[s.key] ?? OTHER}
                  fill={colors[s.key] ?? OTHER}
                  fillOpacity={0.85}
                  strokeWidth={0}
                  isAnimationActive={false}
                  dot={single}
                />
              ) : (
                <Line
                  key={s.key}
                  dataKey={s.key}
                  name={s.name}
                  type="linear"
                  stroke={colors[s.key] ?? OTHER}
                  strokeWidth={isSolana(s.key) || series.length === 1 ? 2 : 1.5}
                  dot={single ? { r: 3 } : false}
                  isAnimationActive={false}
                  connectNulls
                />
              ),
            )}
          </Chart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ forecast

export type ForecastPoint = { d: string; y?: number | null; fitted?: number | null; p10?: number | null; p50?: number | null; p90?: number | null };

export function ForecastChart({ points, fmt = "usd", log, tone = "solana" }: { points: ForecastPoint[]; fmt?: Fmt; log?: boolean; tone?: Tone }) {
  if (!points.length) return <Empty />;
  const c = TONE_1[tone];
  const rows = points.map((p) => ({
    d: p.d,
    actual: p.y ?? null,
    fitted: p.fitted ?? null,
    p50: p.p50 ?? null,
    band: p.p10 != null && p.p90 != null ? [p.p10, p.p90] : null,
  }));
  return (
    <div className="w-full">
      <Key
        items={[
          { label: "Actual", color: INK },
          { label: "Model fit", color: tone === "solana" ? GREEN : GREY, dash: true },
          { label: "Forecast median", color: c, dash: true },
          { label: "80% range", color: c, area: true },
        ]}
      />
      <div className="h-[300px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} {...grid} />
            <XAxis dataKey="d" {...axisProps} tickFormatter={monthTick} minTickGap={36} />
            <YAxis {...axisProps} width={56} scale={log ? "log" : "auto"} domain={log ? ["auto", "auto"] : [0, "auto"]} tickFormatter={(v) => fmtBy(fmt, v)} />
            <Tooltip content={makeTip(fmt, dateLabel)} />
            <Area dataKey="band" name="80% range" stroke="none" fill={c} fillOpacity={0.14} isAnimationActive={false} connectNulls />
            <Line dataKey="actual" name="Actual" stroke={INK} strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line dataKey="fitted" name="Model fit" stroke={tone === "solana" ? GREEN : GREY} strokeWidth={1.25} strokeDasharray="3 3" dot={false} isAnimationActive={false} />
            <Line dataKey="p50" name="Forecast median" stroke={c} strokeWidth={2} strokeDasharray="6 3" dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function BacktestChart({
  points,
  fmt = "usd",
  tone = "solana",
}: {
  points: { d: string; actual?: number | null; p10?: number | null; p50?: number | null; p90?: number | null }[];
  fmt?: Fmt;
  tone?: Tone;
}) {
  if (!points.length) return <Empty msg="No backtest yet." />;
  const c = TONE_1[tone];
  const rows = points.map((p) => ({ d: p.d, actual: p.actual ?? null, p50: p.p50 ?? null, band: p.p10 != null && p.p90 != null ? [p.p10, p.p90] : null }));
  return (
    <div className="w-full">
      <Key
        items={[
          { label: "Actual (held out)", color: INK },
          { label: "Forecast median", color: c, dash: true },
          { label: "80% range", color: c, area: true },
        ]}
      />
      <div className="h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} {...grid} />
            <XAxis dataKey="d" {...axisProps} tickFormatter={dateTick} />
            <YAxis {...axisProps} width={56} domain={["auto", "auto"]} tickFormatter={(v) => fmtBy(fmt, v)} />
            <Tooltip content={makeTip(fmt, dateLabel)} />
            <Area dataKey="band" name="80% range" stroke="none" fill={c} fillOpacity={0.14} isAnimationActive={false} />
            <Line dataKey="p50" name="Forecast median" stroke={c} strokeWidth={2} strokeDasharray="6 3" dot={{ r: 2.5, fill: c }} isAnimationActive={false} />
            <Line dataKey="actual" name="Actual (held out)" stroke={INK} strokeWidth={2} dot={{ r: 2.5, fill: INK }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}


// ------------------------------------------------------------------ scatter (log-log)

export type ScatterPoint = { label: string; x: number; y: number; color?: string; href?: string; sub?: string; tag?: string };

/** Points on log axes (holders against volume and the like), each with its own colour; a key names the groups. */
export function LogScatter({
  points,
  xLabel,
  yLabel,
  xFmt = "int",
  yFmt = "usd",
  groups,
  height = 340,
}: {
  points: ScatterPoint[];
  xLabel: string;
  yLabel: string;
  xFmt?: Fmt;
  yFmt?: Fmt;
  groups?: { label: string; color: string }[];
  height?: number;
}) {
  const pts = points.filter((p) => p.x > 0 && p.y > 0);
  if (!pts.length) return <Empty />;
  const lo = (v: number[]) => Math.pow(10, Math.floor(Math.log10(Math.min(...v))));
  const hi = (v: number[]) => Math.pow(10, Math.ceil(Math.log10(Math.max(...v))));
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const decades = (v: number[]) => {
    const out: number[] = [];
    for (let t = lo(v); t <= hi(v) * 1.0001; t *= 10) out.push(t);
    return out;
  };
  return (
    <div className="w-full">
      {groups && groups.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-ink-2">
          {groups.map((g) => (
            <span key={g.label} className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: g.color }} />
              {g.label}
            </span>
          ))}
        </div>
      )}
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 8, right: 16, bottom: 26, left: 4 }}>
            <CartesianGrid {...grid} />
            <XAxis
              type="number"
              dataKey="x"
              scale="log"
              domain={[lo(xs), hi(xs)]}
              ticks={decades(xs)}
              {...axisProps}
              tickFormatter={(v) => fmtBy(xFmt, v)}
              label={{ value: xLabel, position: "insideBottom", offset: -16, fontSize: 11, fill: INK_3, fontFamily: FONT_SANS }}
            />
            <YAxis type="number" dataKey="y" scale="log" domain={[lo(ys), hi(ys)]} ticks={decades(ys)} {...axisProps} width={56} tickFormatter={(v) => fmtBy(yFmt, v)} />
            <ZAxis range={[46, 46]} />
            <Tooltip
              cursor={{ strokeDasharray: "3 3", stroke: RULE }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as ScatterPoint | undefined;
                if (!active || !p) return null;
                return (
                  <TipBox
                    title={p.label}
                    items={[
                      { name: xLabel, value: fmtBy(xFmt, p.x), color: p.color },
                      { name: yLabel, value: fmtBy(yFmt, p.y) },
                      ...(p.sub ? [{ name: p.sub, value: "" }] : []),
                    ]}
                  />
                );
              }}
            />
            <Scatter data={pts} isAnimationActive={false}>
              {pts.map((p, i) => (
                <Cell key={i} fill={p.color ?? SOLANA} fillOpacity={0.75} stroke="#FAF8F4" strokeWidth={1} />
              ))}
              {pts.some((p) => p.tag) && <LabelList dataKey="tag" position="right" offset={6} style={{ fontSize: 10.5, fill: INK_2, fontFamily: FONT_SANS }} />}
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <div className="caption -mt-1 text-right">{yLabel} (vertical) · log scales</div>
    </div>
  );
}
