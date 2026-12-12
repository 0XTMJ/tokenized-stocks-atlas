"""Adoption forecasts: Bass diffusion and a log-linear baseline, with bootstrap intervals and an open backtest.

Rules (mirrored on /method):
  * weekly series (last daily value of each ISO week), fitted in weeks since the first observation;
  * Bass: N(t) = m * F(t + tau), F(x) = (1 - e^{-(p+q)x}) / (1 + (q/p) e^{-(p+q)x}); tau lets the series start mid-adoption;
  * log-linear: log N = a + b t (constant growth rate);
  * intervals: moving-block residual bootstrap (4-week blocks; refit on resampled residuals), 10/50/90 percentiles = low / base / high scenarios;
  * backtest: fit on everything up to 8 weeks before the end, forecast those 8 weeks, report MAPE and interval coverage.
No single-number targets are published.
"""
from __future__ import annotations

import warnings

import numpy as np
import pandas as pd
from scipy.optimize import curve_fit

HOLDOUT = 8
HORIZON = 26
BOOT = 200
RNG = np.random.default_rng(7)


def weekly(s: pd.Series) -> pd.Series:
    s = s.dropna()
    s = s[s > 0]
    return s.resample("W-SUN").last().dropna()


def bass_F(x, p, q):
    e = np.exp(-(p + q) * x)
    return (1 - e) / (1 + (q / p) * e)


def bass_N(t, m, p, q, tau):
    return m * bass_F(np.maximum(t + tau, 0), p, q)


def fit_bass(t: np.ndarray, y: np.ndarray, start=None):
    """Multi-start least squares; with `start` (bootstrap refits) a single warm start."""
    ymax = float(y.max())
    best = None
    starts = [list(start)] if start is not None else [[ymax * m0, 0.005, q0, 5.0] for m0 in (1.5, 3, 6, 12)
                                                      for q0 in (0.05, 0.15, 0.4)]
    for p0 in starts:
        p0 = [max(p0[0], ymax * 0.91), min(max(p0[1], 1.1e-5), 0.19), min(max(p0[2], 1.1e-4), 1.9), min(max(p0[3], 0.0), 399.0)]
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                par, _ = curve_fit(bass_N, t, y, p0=p0, maxfev=20000,
                                   bounds=([ymax * 0.9, 1e-5, 1e-4, 0.0], [ymax * 200, 0.2, 2.0, 400.0]))
        except (RuntimeError, ValueError):
            continue
        sse = float(((bass_N(t, *par) - y) ** 2).sum())
        if best is None or sse < best[1]:
            best = (par, sse)
    return None if best is None else best[0]


def fit_loglin(t: np.ndarray, y: np.ndarray, start=None):
    b, a = np.polyfit(t, np.log(y), 1)
    return np.array([a, b])


def loglin_N(t, a, b):
    return np.exp(a + b * t)


BLOCK = 4


def block_resample(resid: np.ndarray, block: int = BLOCK) -> np.ndarray:
    """Moving-block bootstrap: weekly residuals are autocorrelated, so resample runs of `block` weeks, not single weeks."""
    n = len(resid)
    starts = RNG.integers(0, max(1, n - block + 1), size=n // block + 1)
    return np.concatenate([resid[s:s + block] for s in starts])[:n]


MODELS = {
    "bass": (fit_bass, bass_N, "additive"),
    "loglinear": (fit_loglin, loglin_N, "log"),
}


def _boot(name: str, t: np.ndarray, y: np.ndarray, tf: np.ndarray, n: int = BOOT):
    fit, fn, kind = MODELS[name]
    par = fit(t, y)
    if par is None:
        return None
    yhat = fn(t, *par)
    resid = (np.log(y) - np.log(yhat)) if kind == "log" else (y - yhat)
    paths = []
    for _ in range(n):
        r = block_resample(resid)
        yb = yhat * np.exp(r) if kind == "log" else np.maximum(yhat + r, 1e-9)
        pb = fit(t, yb, start=par)
        if pb is None:
            continue
        f = fn(tf, *pb)
        # add one draw of observation noise so the band is a prediction interval, not just parameter uncertainty
        noise = np.resize(block_resample(resid), len(tf))
        paths.append(f * np.exp(noise) if kind == "log" else np.maximum(f + noise, 0))
    if not paths:
        return None
    paths = np.vstack(paths)
    return {"params": par, "fitted": yhat, "point": fn(tf, *par),
            "p10": np.percentile(paths, 10, axis=0), "p50": np.percentile(paths, 50, axis=0),
            "p90": np.percentile(paths, 90, axis=0)}


START = pd.Timestamp("2025-07-01")  # CoinGecko RWA history starts here; earlier holder data is a handful of tokens


def calibration_factor(bt: dict, target: float = 0.8, cap: float = 10.0) -> float:
    """Smallest widening k (>= 1) of the backtest band around its median so that `target` of held-out actuals fall
    inside. Calibrated on the same eight weeks it is checked on, so it is a correction, not an independent test."""
    for k in np.arange(1.0, cap + 0.01, 0.05):
        lo = bt["p50"] - k * (bt["p50"] - bt["p10"])
        hi = bt["p50"] + k * (bt["p90"] - bt["p50"])
        if np.mean((bt["actual"] >= lo) & (bt["actual"] <= hi)) >= target:
            return float(round(k, 2))
    return cap


def forecast(s: pd.Series, name: str, unit: str = "usd", models: tuple[str, ...] | None = None, note: str | None = None) -> dict:
    """Fit the models (default: both) on a daily series; return history, forecasts with bands, backtest and parameters.
    For a flow (e.g. weekly volume) pass a trailing 7-day sum and models=("loglinear",): Bass describes a stock of adopters."""
    w = weekly(s[s.index >= START])
    out: dict = {"name": name, "unit": unit, "n_weeks": int(len(w))}
    if note:
        out["note"] = note
    if len(w) < HOLDOUT + 8:
        out["status"] = f"not enough history ({len(w)} weeks; need {HOLDOUT + 8})"
        out["history"] = [{"d": str(i.date()), "y": float(v)} for i, v in w.items()]
        return out
    t = np.arange(len(w), dtype=float)
    y = w.to_numpy(float)
    tf = np.arange(len(w), len(w) + HORIZON, dtype=float)
    dates_f = pd.date_range(w.index[-1] + pd.Timedelta(weeks=1), periods=HORIZON, freq="W-SUN")
    out["history"] = [{"d": str(i.date()), "y": float(v)} for i, v in w.items()]
    out["models"] = {}
    for mname in (models or tuple(MODELS)):
        full = _boot(mname, t, y, tf)
        # backtest: fit without the last HOLDOUT weeks, forecast them
        tr, te = t[:-HOLDOUT], t[-HOLDOUT:]
        bt = _boot(mname, tr, y[:-HOLDOUT], te, n=120)
        res: dict = {}
        k = 1.0
        if bt is not None:
            bt["actual"] = y[-HOLDOUT:]
            k = calibration_factor(bt)
        if full is not None:
            res["fitted"] = [{"d": str(i.date()), "y": float(v)} for i, v in zip(w.index, full["fitted"])]
            # p10/p90 = calibrated band (nominal band widened by k); p10_nominal/p90_nominal = the raw bootstrap band
            res["forecast"] = [{"d": str(dd.date()), "p10": float(max(0.0, b - k * (b - a))), "p50": float(b),
                                "p90": float(b + k * (c - b)), "p10_nominal": float(a), "p90_nominal": float(c)}
                               for dd, a, b, c in zip(dates_f, full["p10"], full["p50"], full["p90"])]
            res["calibration"] = {"factor": k, "method": "band widened around the median until 80% of the 8 held-out "
                                  "weeks fall inside; calibrated on the backtest weeks themselves (not an independent test)"}
            res["params"] = [float(x) for x in full["params"]]
            if mname == "bass":
                m, p, q, tau = full["params"]
                res["param_names"] = ["m (saturation level)", "p (innovation)", "q (imitation)", "tau (weeks before data)"]
                res["saturation"] = float(m)
                res["share_of_saturation_now"] = float(y[-1] / m)
                res["peak_adoption_week"] = str((w.index[0] + pd.Timedelta(weeks=float(np.log(q / p) / (p + q) - tau))).date())
            else:
                res["param_names"] = ["a (log level)", "b (weekly log growth)"]
                res["weekly_growth"] = float(np.exp(full["params"][1]) - 1)
            res["in_sample_mape"] = float(np.mean(np.abs(full["fitted"] / y - 1)))
        if bt is not None:
            actual = y[-HOLDOUT:]
            mape = float(np.mean(np.abs(bt["p50"] / actual - 1)))
            cover = float(np.mean((actual >= bt["p10"]) & (actual <= bt["p90"])))
            res["backtest"] = {
                "fit_end": str(w.index[-HOLDOUT - 1].date()), "weeks": HOLDOUT, "mape": mape, "coverage_80": cover,
                "bias": float(np.mean(bt["p50"] / actual - 1)),
                "points": [{"d": str(dd.date()), "actual": float(a), "p10": float(l), "p50": float(m_), "p90": float(h)}
                           for dd, a, l, m_, h in zip(w.index[-HOLDOUT:], actual, bt["p10"], bt["p50"], bt["p90"])],
            }
        out["models"][mname] = res
    # which model to lead with: the lower backtest error
    scored = {k: v["backtest"]["mape"] for k, v in out["models"].items() if "backtest" in v}
    out["preferred"] = min(scored, key=scored.get) if scored else None
    out["status"] = "ok"
    return out
