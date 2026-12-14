import { fmtPct, fmtUsd, num } from "@/lib/format";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * Seven steps of one purple, pale to deep. Cells are binned by rank (each step holds about a seventh of the
 * hours that traded), so the busy and quiet parts of the week separate even when a few hours dwarf the rest.
 */
const RAMP = ["#f1eafe", "#dccbfd", "#c2a5fb", "#a67df6", "#8a55ec", "#6a33cf", "#43188f"];

/** Hour-of-week heatmap (ET). Cells outlined = regular NYSE session (by hour midpoint). */
export default function Heatmap({ cells }: { cells: { dow?: unknown; hour?: unknown; v_usd?: unknown; share?: unknown }[] }) {
  const grid = new Map<string, { v: number; s: number | null }>();
  for (const c of cells) {
    const d = num(c.dow);
    const h = num(c.hour);
    if (d === null || h === null) continue;
    grid.set(`${d}-${h}`, { v: num(c.v_usd) ?? 0, s: num(c.share) });
  }
  const vals = [...grid.values()].map((c) => c.v).filter((v) => v > 0).sort((a, b) => a - b);
  // upper edge of each step (quantiles of the hours with volume)
  const edges = RAMP.map((_, i) => vals[Math.min(vals.length - 1, Math.floor(((i + 1) / RAMP.length) * vals.length) - 1)] ?? 0);
  const step = (v: number) => {
    if (v <= 0 || !vals.length) return -1;
    const i = edges.findIndex((e) => v <= e);
    return i < 0 ? RAMP.length - 1 : i;
  };
  const open = (d: number, h: number) => d < 5 && h + 0.5 >= 9.5 && h + 0.5 < 16;
  const hourly = (v: number) => fmtUsd(v);
  return (
    <div className="overflow-x-auto">
      <div className="grid w-full min-w-[560px] gap-[3px]" style={{ gridTemplateColumns: "36px repeat(24, minmax(18px, 1fr))" }}>
        <div />
        {Array.from({ length: 24 }, (_, h) => (
          <div key={h} className="text-center text-[11px] text-ink-3">
            {h % 3 === 0 ? h : ""}
          </div>
        ))}
        {DAYS.map((day, d) => (
          <div key={day} className="contents">
            <div className="pr-1 text-right text-[11px] leading-[22px] text-ink-3">{day}</div>
            {Array.from({ length: 24 }, (_, h) => {
              const c = grid.get(`${d}-${h}`);
              const i = step(c?.v ?? 0);
              const isOpen = open(d, h);
              return (
                <div
                  key={h}
                  title={`${day} ${String(h).padStart(2, "0")}:00 ET · ${fmtUsd(c?.v ?? 0)} · ${fmtPct(c?.s ?? 0, 1)} of volume${
                    i >= 0 ? ` · busier than ${Math.round((i / RAMP.length) * 100)}% of hours` : ""
                  }${isOpen ? " · NYSE open" : ""}`}
                  className="h-[22px] rounded-[2px]"
                  style={{
                    background: i >= 0 ? RAMP[i] : "var(--wash)",
                    outline: isOpen ? "1.5px solid var(--ink)" : undefined,
                    outlineOffset: 0.5,
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-ink-3">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-[2px]" style={{ outline: "1.5px solid var(--ink)", outlineOffset: 0.5, background: RAMP[2] }} /> NYSE regular session
        </span>
        <span className="flex items-center gap-1">
          quietest
          {RAMP.map((c, i) => (
            <span
              key={c}
              className="inline-block h-3 w-4 rounded-[2px]"
              style={{ background: c }}
              title={`${i === 0 ? "up to" : `${hourly(edges[i - 1])} to`} ${hourly(edges[i])}`}
            />
          ))}
          busiest
        </span>
        <span>Each shade is a seventh of the week&rsquo;s hours, ranked by volume. US Eastern time.</span>
      </div>
    </div>
  );
}
