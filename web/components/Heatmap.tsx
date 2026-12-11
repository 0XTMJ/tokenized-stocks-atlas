import { fmtPct, fmtUsd, num } from "@/lib/format";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Hour-of-week heatmap (ET). Cells outlined = regular NYSE session (by hour midpoint). */
export default function Heatmap({ cells }: { cells: { dow?: unknown; hour?: unknown; v_usd?: unknown; share?: unknown }[] }) {
  const grid = new Map<string, { v: number; s: number | null }>();
  let max = 0;
  for (const c of cells) {
    const d = num(c.dow);
    const h = num(c.hour);
    if (d === null || h === null) continue;
    const v = num(c.v_usd) ?? 0;
    grid.set(`${d}-${h}`, { v, s: num(c.share) });
    max = Math.max(max, v);
  }
  const open = (d: number, h: number) => d < 5 && h + 0.5 >= 9.5 && h + 0.5 < 16;
  return (
    <div className="overflow-x-auto">
      <div className="inline-grid min-w-[560px] gap-[2px]" style={{ gridTemplateColumns: "36px repeat(24, minmax(18px, 1fr))" }}>
        <div />
        {Array.from({ length: 24 }, (_, h) => (
          <div key={h} className="text-center text-[10px] text-muted-foreground">
            {h % 3 === 0 ? h : ""}
          </div>
        ))}
        {DAYS.map((day, d) => (
          <div key={day} className="contents">
            <div className="pr-1 text-right text-[10px] leading-[18px] text-muted-foreground">{day}</div>
            {Array.from({ length: 24 }, (_, h) => {
              const c = grid.get(`${d}-${h}`);
              const t = max && c ? Math.sqrt(c.v / max) : 0;
              return (
                <div
                  key={h}
                  title={`${day} ${String(h).padStart(2, "0")}:00 ET · ${fmtUsd(c?.v ?? 0)} · ${fmtPct(c?.s ?? 0, 1)} of volume${open(d, h) ? " · NYSE open" : ""}`}
                  className="h-[18px] rounded-[3px]"
                  style={{
                    background: t > 0 ? `color-mix(in srgb, var(--cat-1) ${Math.round(8 + t * 92)}%, transparent)` : "hsl(var(--muted) / 0.5)",
                    outline: open(d, h) ? "1px solid hsl(var(--foreground) / 0.5)" : undefined,
                    outlineOffset: -1,
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded-[3px]" style={{ outline: "1px solid hsl(var(--foreground) / 0.5)", outlineOffset: -1 }} /> NYSE regular session
        </span>
        <span className="flex items-center gap-1">
          less
          {[0.1, 0.35, 0.6, 1].map((t) => (
            <span key={t} className="inline-block h-3 w-3 rounded-[3px]" style={{ background: `color-mix(in srgb, var(--cat-1) ${Math.round(8 + t * 92)}%, transparent)` }} />
          ))}
          more volume
        </span>
        <span>Hours in US Eastern time.</span>
      </div>
    </div>
  );
}
