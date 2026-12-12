"use client";

import { useState } from "react";
import { BacktestChart, ForecastChart, fmtBy, type Fmt, type ForecastPoint } from "./charts";
import { fmtDate, fmtNum, fmtPct } from "@/lib/format";

type Pt = { d: string; y?: number | null };
type Model = {
  fitted?: Pt[] | null;
  forecast?: { d: string; p10?: number | null; p50?: number | null; p90?: number | null }[] | null;
  params?: (number | null)[] | null;
  param_names?: string[] | null;
  saturation?: number | null;
  share_of_saturation_now?: number | null;
  peak_adoption_week?: string | null;
  weekly_growth?: number | null;
  in_sample_mape?: number | null;
  backtest?: {
    fit_end?: string | null;
    weeks?: number | null;
    mape?: number | null;
    coverage_80?: number | null;
    bias?: number | null;
    points?: { d: string; actual?: number | null; p10?: number | null; p50?: number | null; p90?: number | null }[] | null;
  } | null;
  calibration?: { factor?: number | null; method?: string | null } | null;
  error?: string | null;
};
export type SeriesProps = {
  scope?: string | null;
  note?: string | null;
  name: string;
  unit: string;
  status: string;
  n_weeks: number | null;
  history: Pt[];
  preferred: string | null;
  models: Record<string, Model>;
};

const LABEL: Record<string, string> = { bass: "Bass diffusion", loglinear: "Log-linear trend" };

function unitFmt(u: string): Fmt {
  if (u === "usd") return "usd";
  if (u === "count" || u === "int" || u === "holders") return "int";
  if (u === "pct" || u === "share") return "pct";
  return "num";
}

export default function ForecastView({ s }: { s: SeriesProps }) {
  const names = Object.keys(s.models).filter((k) => !s.models[k]?.error);
  const [m, setM] = useState<string>(s.preferred && names.includes(s.preferred) ? s.preferred : names[0] ?? "");
  const f = unitFmt(s.unit);
  const tone = s.scope === "context" ? "context" : "solana";
  const model = s.models[m];

  if (!names.length || !model) {
    return (
      <div>
        {s.history.length > 1 && <ForecastChart points={s.history.map((h) => ({ d: h.d, y: h.y ?? null }))} fmt={f} />}
        <p className="caption mt-2">{s.status && s.status !== "ok" ? `Not fitted: ${s.status}.` : "No model could be fitted to this series yet."}</p>
      </div>
    );
  }

  const byDate = new Map<string, ForecastPoint>();
  const get = (d: string) => byDate.get(d) ?? (byDate.set(d, { d }), byDate.get(d)!);
  for (const h of s.history) get(h.d).y = h.y ?? null;
  for (const p of model.fitted ?? []) get(p.d).fitted = p.y ?? null;
  const last = s.history[s.history.length - 1];
  if (last && model.forecast?.length) {
    const lp = get(last.d);
    lp.p10 = lp.p50 = lp.p90 = last.y ?? null; // connect band to the last actual
  }
  for (const p of model.forecast ?? []) Object.assign(get(p.d), { p10: p.p10 ?? null, p50: p.p50 ?? null, p90: p.p90 ?? null });
  const points = [...byDate.values()].sort((a, b) => a.d.localeCompare(b.d));
  const bt = model.backtest;
  const end = model.forecast?.[model.forecast.length - 1];

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-baseline gap-x-6 gap-y-2 text-[0.875rem]" role="group" aria-label="Model">
        <span className="kicker">Model</span>
        {names.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setM(n)}
            aria-pressed={m === n}
            className={`border-b-2 pb-1 ${m === n ? "border-solana text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
          >
            {LABEL[n] ?? n}
            {s.preferred === n && names.length > 1 && <span className="ml-1.5 text-[0.75rem] text-ink-3">(better backtest)</span>}
          </button>
        ))}
      </div>
      <ForecastChart points={points} fmt={f} tone={tone} />
      {end && (
        <p className="display mt-5 max-w-[46ch] text-[1.25rem] leading-snug text-ink">
          By {fmtDate(end.d)}, between <span className="figure text-[1.1rem]">{fmtBy(f, end.p10)}</span> and <span className="figure text-[1.1rem]">{fmtBy(f, end.p90)}</span> in four cases out of five; the median path ends at{" "}
          <span className="figure text-[1.1rem]">{fmtBy(f, end.p50)}</span>.
        </p>
      )}
      <p className="caption mt-2 max-w-[80ch]">
        No single-number targets. The range is the 10th to 90th percentile of a block bootstrap
        {model.calibration?.factor != null && Number(model.calibration.factor) > 1 ? (
          <>, widened {fmtNum(model.calibration.factor, 2)}× so that 80% of the backtest weeks fall inside (calibrated on those same weeks, so not an independent test)</>
        ) : null}
        .
      </p>

      <div className="mt-10 grid gap-12 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <h4 className="display mb-3 text-[1.15rem] text-ink">Backtest: the last {bt?.weeks ?? 8} weeks, held out</h4>
          {bt?.points?.length ? (
            <>
              <BacktestChart points={bt.points} fmt={f} tone={tone} />
              <p className="mt-3 text-[0.875rem] leading-relaxed text-ink-2">
                Fitted on data up to {fmtDate(bt.fit_end)}, then forecast the next {bt.weeks ?? bt.points.length} weeks without seeing them. The median path was off by{" "}
                <span className="figure text-ink">{fmtPct(bt.mape, 1)}</span> on average (MAPE){bt.bias != null && <>, biased {Number(bt.bias) >= 0 ? "high" : "low"} by {fmtPct(Math.abs(Number(bt.bias)), 1)}</>}. The 80%
                band contained <span className="figure text-ink">{fmtPct(bt.coverage_80)}</span> of the actual weeks
                {bt.coverage_80 != null && (Number(bt.coverage_80) < 0.6 ? " (too narrow: treat the band as optimistic)" : Number(bt.coverage_80) > 0.95 ? " (wide: honest but loose)" : "")}.
              </p>
            </>
          ) : (
            <p className="text-[0.875rem] text-ink-3">Backtest not available for this model.</p>
          )}
        </div>
        <div>
          <h4 className="display mb-3 text-[1.15rem] text-ink">Parameters</h4>
          <table className="data-table">
            <tbody>
              {(model.param_names ?? []).map((pn, i) => (
                <tr key={pn}>
                  <td className="text-ink-2">{pn}</td>
                  <td className="num">{pn.startsWith("m ") ? fmtBy(f, model.params?.[i]) : fmtNum(model.params?.[i], 4)}</td>
                </tr>
              ))}
              {model.saturation != null && (
                <tr>
                  <td className="text-ink-2">Saturation level</td>
                  <td className="num">{fmtBy(f, model.saturation)}</td>
                </tr>
              )}
              {model.share_of_saturation_now != null && (
                <tr>
                  <td className="text-ink-2">Share of saturation reached</td>
                  <td className="num">{fmtPct(model.share_of_saturation_now)}</td>
                </tr>
              )}
              {model.peak_adoption_week && (
                <tr>
                  <td className="text-ink-2">Peak adoption week</td>
                  <td className="num">{model.peak_adoption_week}</td>
                </tr>
              )}
              {model.weekly_growth != null && (
                <tr>
                  <td className="text-ink-2">Weekly growth</td>
                  <td className="num">{fmtPct(model.weekly_growth, 1)}</td>
                </tr>
              )}
              <tr>
                <td className="text-ink-2">In-sample MAPE</td>
                <td className="num">{fmtPct(model.in_sample_mape, 1)}</td>
              </tr>
              <tr>
                <td className="text-ink-2">Weeks of history</td>
                <td className="num">{s.n_weeks ?? s.history.length}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
