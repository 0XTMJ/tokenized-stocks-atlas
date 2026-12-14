"""Build the site's data: metrics, forecasts, story cards and the weekly note -> JSON + CSV in OUT_DIR.

Run: python -m analytics.build            (DATABASE_URL, OUT_DIR default web/data)
"""
from __future__ import annotations

import datetime as dt
import json
import logging
import math
import os
import pathlib
import shutil
import tempfile

import numpy as np
import pandas as pd

from . import defi as DEFI
from . import flows as FL
from . import forecast as F
from . import metrics as M
from . import sectors as SEC
from .reference import DEX_NAMES
from .cards import build_cards
from .load import load, manual_token_ids, merged_pre_ipo_tokens
from .note import build_note

log = logging.getLogger("analytics.build")
ROOT = pathlib.Path(__file__).resolve().parents[1]

ATTRIBUTION = {"text": "Data: CoinGecko API", "url": "https://www.coingecko.com/en/api"}


def clean(v):
    """JSON-safe: NaN/inf -> None, numpy -> python, frames -> records."""
    if isinstance(v, pd.DataFrame):
        return [clean(r) for r in v.to_dict("records")]
    if isinstance(v, pd.Series):
        return clean(v.to_list())
    if isinstance(v, dict):
        return {str(k): clean(x) for k, x in v.items()}
    if isinstance(v, (list, tuple, set)):
        return [clean(x) for x in v]
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (np.floating, float)):
        f = float(v)
        return None if math.isnan(f) or math.isinf(f) else round(f, 6)
    if isinstance(v, (np.bool_,)):
        return bool(v)
    if isinstance(v, (pd.Timestamp, dt.datetime)):
        return None if pd.isna(v) else v.isoformat()
    if isinstance(v, dt.date):
        return v.isoformat()
    if v is pd.NaT or v is pd.NA:
        return None
    return v


class Writer:
    def __init__(self, out: pathlib.Path):
        self.out = out
        (out / "csv").mkdir(parents=True, exist_ok=True)
        (out / "stock").mkdir(parents=True, exist_ok=True)
        (out / "notes").mkdir(parents=True, exist_ok=True)

    def json(self, name: str, obj) -> None:
        p = self.out / f"{name}.json"
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(clean(obj), separators=(",", ":")))

    def csv(self, name: str, df: pd.DataFrame | list) -> str:
        df = pd.DataFrame(df) if not isinstance(df, pd.DataFrame) else df
        df = df.copy()
        for c in df.columns:
            if df[c].map(lambda x: isinstance(x, (list, dict))).any():
                df[c] = df[c].map(lambda x: json.dumps(x) if isinstance(x, (list, dict)) else x)
        (self.out / "csv" / f"{name}.csv").write_text(df.to_csv(index=False))
        return f"csv/{name}.csv"


def _series(df: pd.DataFrame, x: str, cols: list[str]) -> list[dict]:
    return [{x: (r[x].date().isoformat() if hasattr(r[x], "date") else r[x]), **{c: r[c] for c in cols}}
            for r in df.to_dict("records")]


LIQ_BUCKETS = [(-1, 0, "No pool"), (0, 1e3, "Under $1k"), (1e3, 1e4, "$1k to $10k"), (1e4, 1e5, "$10k to $100k"),
               (1e5, 1e6, "$100k to $1M"), (1e6, float("inf"), "$1M and over")]


def solana_block(w, d, rwas, stocks, issuers, sol, sol_dep, all_dep, hold_ser, venues, offh, kpis) -> dict:
    """Everything the Solana-first pages need, from data already collected (no extra API calls)."""
    pools = sol.get("pools", pd.DataFrame())
    tok = d.tokens[d.tokens.solana_mint.notna() & d.tokens.rwa_id.isin(rwas.rwa_id)]
    mints = set(tok.solana_mint)
    out: dict = {}
    # pools that trade a stock token against something else (stock is the base) vs pools quoted in a stock
    if len(pools):
        pools = pools.copy()
        pools["kind"] = np.where(pools.base_mint.isin(mints), "stock pair",
                                 np.where(pools.quote_mint.isin(mints), "stock-quoted", "other"))
        pools["dex_name"] = pools.dex.map(DEX_NAMES).fillna(pools.dex)
        sp = pools[pools.kind == "stock pair"]
        by = (sp.groupby(["dex", "dex_name"]).agg(pools=("pool_address", "nunique"), liquidity=("reserve_usd", "sum"),
                                                  volume_h24=("volume_h24", "sum"), mints=("mint", "nunique")).reset_index())
        by["volume_share"] = by.volume_h24 / by.volume_h24.sum() if by.volume_h24.sum() else np.nan
        by["liquidity_share"] = by.liquidity / by.liquidity.sum() if by.liquidity.sum() else np.nan
        by = by.sort_values("volume_h24", ascending=False)
        out["by_dex_stock_pairs"] = by
        out["csv_by_dex_stock_pairs"] = w.csv("solana_by_dex_stock_pairs", by)
        kinds = pools.groupby("kind").agg(pools=("pool_address", "nunique"), liquidity=("reserve_usd", "sum"),
                                          volume_h24=("volume_h24", "sum")).reset_index()
        out["pool_kinds"] = kinds
        out["n_pools"] = int(pools.pool_address.nunique())
        out["n_pools_10k"] = int((sp.reserve_usd >= 1e4).sum())
        out["n_stock_pair_pools"] = int(len(sp))
        # venue shares over longer windows: daily pool OHLCV (top pools by volume), complete UTC days only
        vd = M.venue_daily(d, sp, M.ohlcv_outliers(d))
        if len(vd):
            vd = vd[vd.d < pd.Timestamp(dt.date.today())]
            last = vd.d.max() if len(vd) else None
            win = {}
            for key, n in (("48h", 2), ("7d", 7), ("30d", 30)):
                if last is None:
                    break
                lo = last - pd.Timedelta(days=n - 1)
                g = vd[vd.d >= lo].groupby("dex").v_usd.sum()
                g = g[g > 0].sort_values(ascending=False)
                if not g.sum():
                    continue
                win[key] = {"from": lo.date().isoformat(), "to": last.date().isoformat(), "days": n,
                            "rows": [{"dex": k, "dex_name": DEX_NAMES.get(k, k), "volume": float(v),
                                      "volume_share": float(v / g.sum())} for k, v in g.items()]}
            out["venue_windows"] = win
        wk_all = FL.venue_week(d, sp, dt.datetime.now(dt.timezone.utc))
        if wk_all:
            out.setdefault("venue_windows", {})["week_all"] = wk_all
    # per-mint depth: best stock-pair pool liquidity, bucketed
    best = pools[pools.kind == "stock pair"].groupby("mint").reserve_usd.max() if len(pools) else pd.Series(dtype=float)
    m = pd.DataFrame({"mint": sorted(mints)})
    m["issuer"] = m.mint.map(dict(zip(tok.solana_mint, tok.issuer_name)))
    m["best"] = m.mint.map(best)
    m["bucket"] = "No pool"
    for lo, hi, lab in LIQ_BUCKETS[1:]:
        m.loc[(m.best >= lo) & (m.best < hi) if lo > 0 else (m.best.notna()) & (m.best < hi), "bucket"] = lab
    order = [b[2] for b in LIQ_BUCKETS]
    depth = m.groupby("bucket").size().reindex(order, fill_value=0).reset_index(name="mints")
    depth["share"] = depth.mints / depth.mints.sum() if depth.mints.sum() else np.nan
    out["depth"] = depth
    out["csv_depth"] = w.csv("solana_mint_depth", depth)
    dbi = m.groupby(["issuer", "bucket"]).size().unstack(fill_value=0).reindex(columns=order, fill_value=0)
    out["depth_by_issuer"] = [{"issuer": k, **{c: int(v) for c, v in r.items()}} for k, r in dbi.iterrows()]
    out["n_mints_10k"] = int((m.best >= 1e4).sum())
    out["n_mints_any_pool"] = int(m.best.notna().sum())
    out["n_mints"] = int(len(m))
    # issuers on Solana
    cov = sol.get("coverage", pd.DataFrame())
    iss = issuers[issuers.n_solana.fillna(0) > 0][["issuer_id", "issuer_name", "n_solana", "holders_solana",
                                                    "dex_volume_solana", "dex_liquidity_solana"]].copy()
    if len(cov):
        iss = iss.merge(cov.rename(columns={"issuer": "issuer_name"}), on="issuer_name", how="left")
    for c in ("holders_solana", "dex_volume_solana", "dex_liquidity_solana"):
        tot = iss[c].sum()
        iss[c.replace("_solana", "_share")] = iss[c] / tot if tot else np.nan
    iss = iss.sort_values("holders_solana", ascending=False)
    out["issuers"] = iss
    out["csv_issuers"] = w.csv("solana_issuers", iss)
    # holders on Solana
    sd = sol_dep.copy()
    if len(sd):
        sym = dict(zip(rwas.rwa_id, rwas.symbol))
        sd["symbol"] = sd.rwa_id.map(sym)
        sd["token_symbol"] = sd.token_id.map(dict(zip(tok.token_id, tok.token_symbol)))
        top = sd.sort_values("holders", ascending=False).head(40)
        out["top_tokens"] = top[["token_id", "rwa_id", "symbol", "token_symbol", "issuer_name", "address", "holders",
                                 "top10_pct", "volume_h24", "reserve_usd"]]
        out["csv_top_tokens"] = w.csv("solana_top_tokens_by_holders", top)
        hs = sd.holders.dropna().sort_values(ascending=False)
        out["holders_top10_tokens_share"] = float(hs.head(10).sum() / hs.sum()) if hs.sum() else None
        out["tokens_with_holders"] = int((hs > 0).sum())
        out["tokens_over_1k_holders"] = int((hs >= 1000).sum())
    if len(hold_ser):
        hser = hold_ser[hold_ser.network == "solana"].groupby("d").holders.sum().sort_index()
        hser = hser[hser.index >= pd.Timestamp("2025-07-01")]
        out["holder_series"] = [{"d": i.date().isoformat(), "holders": float(v)} for i, v in hser.items()]
        if len(hser) > 31 and hser.iloc[-31]:
            out["holders_30d_change"] = float(hser.iloc[-1] / hser.iloc[-31] - 1)
        if len(hser) > 91 and hser.iloc[-91]:
            out["holders_90d_change"] = float(hser.iloc[-1] / hser.iloc[-91] - 1)
        # Solana's share of holder positions over time
        tot = hold_ser.groupby("d").holders.sum().reindex(hser.index)
        out["holder_share_series"] = [{"d": i.date().isoformat(), "share": float(v / t) if t else None}
                                      for (i, v), t in zip(hser.items(), tot)]
    if len(venues):
        dv = venues.groupby("d").v_usd.sum().sort_index()
        dv = dv[dv.index >= pd.Timestamp("2025-07-01")]
        wk = dv.resample("W-SUN").sum()
        wk = wk[wk.index < pd.Timestamp(dt.date.today())]
        out["weekly_volume"] = [{"d": i.date().isoformat(), "volume": float(v)} for i, v in wk.items()]
    out["kpis"] = {
        "holder_positions": float(sol_dep.holders.sum()) if len(sol_dep) else None,
        "holder_share": kpis.get("solana_holder_share"),
        "dex_volume_share": kpis.get("solana_dex_volume_share"),
        "dex_liquidity_share": kpis.get("solana_dex_liquidity_share"),
        "dex_volume_24h": float(sol_dep.volume_h24.sum()) if len(sol_dep) else None,
        "dex_liquidity": float(sol_dep.reserve_usd.sum()) if len(sol_dep) else None,
        "stocks_with_token": kpis.get("stocks_on_solana"),
        "n_stocks": kpis.get("n_stocks"),
        "n_mints": out.get("n_mints"),
        "n_issuers": int(tok.issuer_id.nunique()),
        "pools_10k": out.get("n_pools_10k"),
        "mints_10k": out.get("n_mints_10k"),
        "offhours_share": offh.get("closed_share"), "offhours_hours_share": offh.get("closed_hours_share"),
        "weekend_share": offh.get("weekend_share"), "weekend_hours_share": offh.get("weekend_hours_share"),
        "holders_30d_change": out.get("holders_30d_change"),
        "n_quote_pools": int(len(sol.get("quote_pools", []))),
    }
    # Solana's rank among chains on each measure, so prose like "more than any other chain" follows the data.
    if len(all_dep):
        g = all_dep.groupby("network")[["holders", "volume_h24", "reserve_usd"]].sum()
        for col, key in (("holders", "holders_rank"), ("volume_h24", "volume_rank"), ("reserve_usd", "liquidity_rank")):
            r = g[col].rank(ascending=False, method="min")
            out["kpis"][key] = int(r.get("solana")) if "solana" in r.index and g.loc["solana", col] > 0 else None
    return out



def wallet_concentration(w, d, cg_positions=None) -> dict | None:
    """Latest wallet-concentration scan (collector task 'wallets': aggregates only) plus its daily history."""
    wc = d.wallet_conc
    if not len(wc):
        return None
    latest = dict(wc.payload.iloc[0])
    hist = []
    for ts, p in zip(wc.ts, wc.payload):
        ls, lv = p.get("at_least_stocks") or {}, p.get("at_least_value") or {}
        hist.append({"d": (p.get("as_of") or str(ts))[:10], "wallets": p.get("wallets"), "stocks_2plus": ls.get("2"),
                     "stocks_5plus": ls.get("5"), "usd_500": lv.get("500"), "usd_1k": lv.get("1000"),
                     "usd_10k": lv.get("10000")})
    # one row per day (latest scan of the day), oldest first
    latest["history"] = sorted({h["d"]: h for h in reversed(hist)}.values(), key=lambda h: h["d"])
    latest["cg_positions"] = cg_positions
    rows = [{"measure": "wallets holding any Solana stock token", "value": latest.get("wallets")},
            {"measure": "positions (wallet x token) in this scan", "value": latest.get("positions")},
            {"measure": "CoinGecko holder positions, same mints", "value": cg_positions}]
    rows += [{"measure": f"wallets holding {k}+ different stocks", "value": v} for k, v in (latest.get("at_least_stocks") or {}).items()]
    rows += [{"measure": f"wallets worth >= ${int(float(k)):,}", "value": v} for k, v in (latest.get("at_least_value") or {}).items()]
    rows += [{"measure": f"wallets worth {b['label']}", "value": b["wallets"]} for b in latest.get("value_bands") or []]
    rows += [{"measure": f"excluded {k} owners", "value": v.get("owners")} for k, v in (latest.get("excluded") or {}).items()]
    latest["csv"] = w.csv("solana_wallet_concentration", pd.DataFrame(rows))
    if latest["history"]:
        latest["csv_history"] = w.csv("solana_wallets_daily", pd.DataFrame(latest["history"]))
    w.json("wallets", latest)
    return latest


def sectors_block(w, secb: dict, wc: dict | None) -> dict:
    """sectors.json: holdings by sector, fund type and listing, plus wallet-level counts from the daily scan."""
    tabs = {k: secb[k] for k in ("sectors", "fund_types", "etf_types", "listing", "stock_listing", "countries", "exposure", "kinds")}
    out = {k: v for k, v in tabs.items()}
    out.update({f"csv_{k}": w.csv(f"sectors_{k}", v) for k, v in tabs.items()})
    out["csv_classification"] = w.csv("sector_classification", secb["classified"])
    out["tech"] = secb["tech"]
    out["top_by_sector"] = secb["top_by_sector"]
    out["top_by_fund_type"] = secb["top_by_fund_type"]
    out["top_by_listing"] = secb["top_by_listing"]
    out["top_by_country"] = secb["top_by_country"]
    out["coverage"] = secb["coverage"]
    cl = secb["classified"]
    out["most_held"] = cl[cl.holders_all > 0].head(40)[["rwa_id", "symbol", "name", "asset_type", "sector", "fund_type",
                                                         "listing_group", "country", "holders_all", "holders_solana",
                                                         "market_cap", "volume"]]
    g = (wc or {}).get("groups")
    if g:
        out["wallets"] = {"as_of": wc.get("as_of"), **g}
    w.json("sectors", out)
    return out


def defi_inputs(d, rwas: pd.DataFrame) -> tuple:
    """(latest DeFi payload, Kamino reserve histories merged per reserve, Jupiter totals per scan, Solana mint info)."""
    payload = d.defi_latest.payload.iloc[0] if len(d.defi_latest) else None
    hist: dict[str, dict] = {}
    for r in d.kamino_hist.itertuples():   # ordered by ts: later payloads overwrite overlapping days
        h = hist.setdefault(r.key, {**{k: r.payload[k] for k in ("market", "reserve", "mint")}, "points": {}})
        h["points"].update({p["t"]: p for p in r.payload.get("points") or []})
    kh = [{**h, "points": [h["points"][t] for t in sorted(h["points"])]} for h in hist.values()]
    tok = d.tokens[d.tokens.solana_mint.notna()].merge(d.token_mkt[["token_id", "market_cap"]], on="token_id", how="left")
    tok = tok.merge(rwas[["rwa_id", "name", "asset_type"]], on="rwa_id", how="left")
    info = {r.solana_mint: {"rwa_id": r.rwa_id, "token_symbol": r.token_symbol, "name": r.name, "issuer": r.issuer_name,
                            "asset_type": r.asset_type, "market_cap": r.market_cap} for r in tok.itertuples()}
    return payload, kh, d.defi_jup_hist, info


def build(out_dir: pathlib.Path) -> dict:
    d = load()
    now = dt.datetime.now(dt.timezone.utc)
    tmp = pathlib.Path(tempfile.mkdtemp(prefix="atlas-build-"))
    w = Writer(tmp)

    dep = M.deployments(d)
    rwas = M.rwa_table(d, dep)
    secb = SEC.build(rwas)
    rwas = rwas.merge(secb["frame"][["rwa_id", "sector", "fund_type", "listing", "listing_group", "exchange", "country", "adr"]],
                      on="rwa_id", how="left")
    stocks = rwas[rwas.asset_type == "stock"]
    issuers = M.issuer_table(d, dep, rwas)
    chains, chain_mix = M.chain_table(dep, rwas)
    tail = M.tail_stats(rwas)
    perps = M.perps_vs_spot(stocks)
    sol = M.solana_pools(d, rwas)
    mints = set(d.tokens[d.tokens.rwa_id.isin(rwas.rwa_id)].solana_mint.dropna())
    liq_hist = M.liquidity_history(d, mints)
    top_pools = sol["pools"].sort_values("volume_h24", ascending=False).head(150) if len(sol.get("pools", [])) else pd.DataFrame()
    outl = M.ohlcv_outliers(d)
    venues = M.venue_daily(d, sol.get("pools"), outl)
    offh = M.off_hours(d, sol.get("pools"), outliers=outl)
    tk = M.tickers(d)
    vs = M.venue_summary(tk, rwas)
    if vs:
        per = vs["per_asset"].set_index("rwa_id")
        for c in ("n_venues", "dex_share", "venue_hhi"):
            rwas[c] = rwas.rwa_id.map(per[c])
    growth = M.growth_series(d, rwas)
    hold_ser = M.holder_series(d, dep, rwas)
    sp = M.share_prices(d, now, set(rwas[rwas.pre_ipo.astype(bool)].rwa_id) if "pre_ipo" in rwas else set())
    gap = M.issuer_gap(d, sp, rwas)
    ctl = M.issuer_controls(d, dep, rwas)
    tc = M.trade_costs(d, dep, rwas, sol.get("pools"))
    gt0 = gap["tokens"]
    sol_spot = (gt0[gt0.counted & gt0.solana_mint.notna()].groupby("rwa_id").px.median()
                if len(gt0) and "counted" in gt0 else None)
    pf = M.perp_funding(d, rwas, sol_spot)
    ps = M.premium_sessions(d, rwas)
    gold = M.gold_context(d, dep, rwas)

    # ---------------------------------------------------------------- coverage / meta
    runs = d.runs.set_index("task") if len(d.runs) else pd.DataFrame()
    coverage = {
        "generated_at": now.isoformat(),
        "markets_snapshot": str(d.markets.snap_date.max()) if len(d.markets) else None,
        "rwas_total": int(len(d.markets)), "rwas_stock_etf": int(len(rwas)),
        "rwas_with_detail": int(rwas.has_detail.sum()),
        "issuer_tokens": int(d.tokens.token_id.nunique()) if len(d.tokens) else 0,
        "deployments": int(len(dep)), "deployments_with_holders": int(dep.holders.notna().sum()) if len(dep) else 0,
        "solana_mints": len(mints), "solana_pools": int(len(sol.get("pools", []))),
        "pools_with_ohlcv": int(d.ohlcv.pool_address.nunique()) if len(d.ohlcv) else 0,
        "growth_source": growth.source.iloc[0] if len(growth) else None,
        "holder_history_source": hold_ser.source.iloc[0] if len(hold_ser) else None,
        "key_tier": "pro" if len(d.rwa_history) or len(d.holder_history) else "keyless",
        "collector_last_ok": {k: clean(v) for k, v in (runs.last_ok.to_dict().items() if len(runs) else [])},
        **M.share_price_summary(sp),
        "attribution": ATTRIBUTION,
        "api_usage": ({k: d.usage.detail.iloc[0].get(k) for k in ("plan", "monthly_call_credit", "current_total_monthly_calls",
                                                                 "current_remaining_monthly_calls")} | {"ts": d.usage.ts.iloc[0]})
                     if len(d.usage) else None,
    }

    # ---------------------------------------------------------------- overview KPIs
    def tsum(df, c):
        return float(df[c].fillna(0).sum())

    sol_dep = dep[(dep.network == "solana") & dep.rwa_id.isin(rwas.rwa_id)] if len(dep) else pd.DataFrame()
    all_dep = dep[dep.rwa_id.isin(rwas.rwa_id)] if len(dep) else pd.DataFrame()
    kpis = {
        "stock_mcap": tsum(stocks, "market_cap"), "etf_mcap": tsum(rwas[rwas.asset_type == "etf"], "market_cap"),
        "stock_volume": tsum(stocks, "volume"), "etf_volume": tsum(rwas[rwas.asset_type == "etf"], "volume"),
        "n_stocks": int(len(stocks)), "n_etfs": int((rwas.asset_type == "etf").sum()),
        "n_issuer_tokens": int(d.tokens[d.tokens.rwa_id.isin(rwas.rwa_id)].token_id.nunique()),
        "n_issuers": int(issuers.issuer_id.nunique()), "n_chains": int(all_dep.network.nunique()) if len(all_dep) else 0,
        "perp_volume": perps.get("perp_volume"), "perp_spot_ratio": perps.get("ratio"),
        "holder_positions": float(all_dep.holders.sum()) if len(all_dep) else None,
        "solana_holder_share": float(sol_dep.holders.sum() / all_dep.holders.sum()) if len(all_dep) and all_dep.holders.sum() else None,
        "solana_dex_volume_share": float(sol_dep.volume_h24.sum() / all_dep.volume_h24.sum()) if len(all_dep) and all_dep.volume_h24.sum() else None,
        "solana_dex_liquidity_share": float(sol_dep.reserve_usd.sum() / all_dep.reserve_usd.sum()) if len(all_dep) and all_dep.reserve_usd.sum() else None,
        "stocks_on_solana": int((stocks.n_solana_tokens.fillna(0) > 0).sum()),
        "max_issuers_one_stock": int(stocks.n_tokens.max()) if stocks.n_tokens.notna().any() else None,
        "offhours_share": offh.get("closed_share"), "offhours_hours_share": offh.get("closed_hours_share"),
        "tail_bottom60_median": tail.get("bottom60_median"), "tail_top10_share": tail.get("top10_share"),
    }
    if len(growth) > 30:
        g = growth.set_index("d").market_cap
        kpis["mcap_30d_change"] = float(g.iloc[-1] / g.iloc[-31] - 1) if g.iloc[-31] else None

    # ---------------------------------------------------------------- stocks table + drilldowns
    # market cap of each stock's issuer tokens that have a Solana mint (CoinGecko's token figure, all chains)
    smc = (d.tokens[d.tokens.solana_mint.notna()].drop_duplicates("token_id")
           .merge(d.token_mkt[["token_id", "market_cap"]].drop_duplicates("token_id"), on="token_id", how="left")
           .groupby("rwa_id").market_cap.sum(min_count=1))
    rwas["mcap_solana"] = rwas.rwa_id.map(smc)
    cols = ["rwa_id", "symbol", "name", "asset_type", "image", "market_cap", "volume", "mcap_chg_24h", "perp_volume",
            "perp_oi", "perp_x_spot", "turnover", "n_tokens", "n_issuers", "n_chains", "n_solana_tokens", "issuer_hhi",
            "top_issuer", "top_issuer_share", "holders_all", "holders_solana", "solana_holders_share", "dex_volume_all",
            "dex_volume_solana", "solana_dex_volume_share", "dex_liquidity_all", "dex_liquidity_solana",
            "solana_dex_liquidity_share", "mcap_solana", "chain_hhi_holders", "n_venues", "dex_share", "venue_hhi", "pre_ipo", "has_detail",
            "sector", "fund_type", "listing_group", "exchange", "country"]
    cols = [c for c in cols if c in rwas.columns]
    w.json("stocks", {"rows": rwas[cols], "csv": w.csv("stocks", rwas[cols]), "as_of": coverage["markets_snapshot"]})

    tok = d.tokens.merge(d.token_mkt[["token_id", "name", "price", "market_cap", "volume"]], on="token_id", how="left")
    # Solana tokens: show the price per share; keep CoinGecko's own figure when it quotes per raw token
    if len(sp):
        tok = tok.merge(sp[["token_id", "basis", "multiplier", "price_cg_share", "cg_age_h", "cg_stale", "cg_outlier"]].rename(
            columns={"basis": "price_basis", "multiplier": "price_multiplier", "cg_age_h": "price_age_h",
                     "cg_stale": "price_stale", "cg_outlier": "price_outlier"}), on="token_id", how="left")
        tok["price_quoted"] = tok.price.where(tok.price_basis == "token")
        tok["price"] = tok.price_cg_share.where(tok.price_cg_share.notna(), tok.price)
    else:
        tok[["price_basis", "price_multiplier", "price_quoted", "price_age_h", "price_stale", "price_outlier"]] = None
    # each token's price against its stock's median issuer price (metrics.issuer_gap)
    gt = gap["tokens"]
    if len(gt):
        tok = tok.merge(gt[["token_id", "dev", "counted"]].rename(columns={"dev": "price_vs_median", "counted": "price_counted"}),
                        on="token_id", how="left")
    else:
        tok[["price_vs_median", "price_counted"]] = None
    ga = gap["assets"].set_index("rwa_id") if len(gap["assets"]) else pd.DataFrame()
    # issuer control powers per Solana mint (metrics.issuer_controls)
    cm = ctl["mints"].set_index("address") if len(ctl["mints"]) else pd.DataFrame()

    def powers(mint):
        if not len(cm) or mint not in cm.index:
            return None
        c = cm.loc[mint]
        out = [p for p, _ in M.CONTROL_POWERS if p not in ("transfer_hook",) and bool(c.get(p))]
        return {"powers": out, "fee_bps": float(c.transfer_fee_bps) if bool(c.transfer_fee) else None,
                "paused": bool(c.paused), "hook_reserved": bool(c.transfer_hook and not c.hook_program_set),
                "kinds": {p: c.get(f"{p}_kind") for p in ("mint", "freeze", "permanent_delegate", "pause")
                          if isinstance(c.get(f"{p}_kind"), str)}}
    tok["controls"] = tok.solana_mint.map(lambda m: powers(m) if isinstance(m, str) else None)
    # round-trip cost at $100 / $1k / $10k per Solana mint (metrics.trade_costs); NaN = not sampled or no route
    tcm = tc["mints"].set_index("mint") if len(tc["mints"]) else pd.DataFrame()
    for usd in M.TRADE_SIZES:
        col = f"cost_{usd}"
        tok[f"trade_{col}"] = tok.solana_mint.map(tcm[col]) if len(tcm) and col in tcm.columns else None
    tok["trade_quoted"] = tok.solana_mint.isin(set(tcm.index)) if len(tcm) else False
    tok["coingecko_listed"] = ~tok.token_id.isin(manual_token_ids(d))  # False: mapped by hand (reference/extra_tokens.csv)
    tok["pre_ipo"] = tok.token_id.isin(merged_pre_ipo_tokens(d))  # folded in from a pre-IPO asset (reference/rwa_merges.csv)
    pools = sol.get("pools", pd.DataFrame())
    hist_tok = d.token_history
    for r in rwas[rwas.has_detail].itertuples():
        t = tok[tok.rwa_id == r.rwa_id].sort_values("market_cap", ascending=False)
        dd = dep[dep.rwa_id == r.rwa_id] if len(dep) else pd.DataFrame()
        pp = pools[pools.mint.isin(set(t.solana_mint.dropna()))] if len(pools) else pd.DataFrame()
        hist = d.rwa_history[d.rwa_history.rwa_id == r.rwa_id] if len(d.rwa_history) else pd.DataFrame()
        hsrc = "rwa_market_chart"
        if hist.empty and len(hist_tok):
            hist = (hist_tok[hist_tok.token_id.isin(set(t.token_id))].groupby("d")
                    .agg(market_cap=("market_cap", "sum"), volume=("volume", "sum")).reset_index())
            hsrc = "coin_market_chart_sum"
        rec = rwas[rwas.rwa_id == r.rwa_id][cols].iloc[0].to_dict()
        w.json(f"stock/{r.rwa_id}", {
            "stock": rec,
            "tokens": t[["token_id", "name", "token_symbol", "issuer_id", "issuer_name", "price", "price_quoted",
                         "price_basis", "price_multiplier", "price_vs_median", "price_counted", "price_age_h",
                         "price_stale", "price_outlier", "market_cap", "volume",
                         "solana_mint", "perp_volume", "perp_oi", "controls", "trade_cost_100", "trade_cost_1000",
                         "trade_cost_10000", "trade_quoted", "coingecko_listed", "pre_ipo"]],
            "perps": (pf["tickers"][pf["tickers"].rwa_id == r.rwa_id]
                      .sort_values("oi", ascending=False)[["venue", "symbol", "last", "index", "premium", "funding",
                                                            "funding_apr", "oi", "volume", "onchain", "solana"]].head(25)
                      if len(pf["tickers"]) else []),
            "perp_summary": (pf["stocks"].set_index("rwa_id").loc[r.rwa_id][["venues", "tickers", "oi", "volume", "premium",
                             "perp_price", "solana_spot", "spot_vs_perp", "hl_funding_apr", "onchain_oi_share"]].to_dict()
                             if len(pf["stocks"]) and r.rwa_id in set(pf["stocks"].rwa_id) else None),
            "price_gap": (ga.loc[r.rwa_id][["n", "gap", "n_solana", "gap_solana", "cheapest", "dearest"]].to_dict()
                          if len(ga) and r.rwa_id in ga.index else None),
            "deployments": dd[["token_id", "issuer_name", "network", "network_name", "address", "holders", "top10_pct",
                               "volume_h24", "reserve_usd"]] if len(dd) else [],
            "pools": pp[["pool_address", "name", "dex", "issuer", "reserve_usd", "volume_h24", "tx_h24"]]
                     .sort_values("volume_h24", ascending=False).head(40) if len(pp) else [],
            "history": _series(hist.sort_values("d"), "d", ["market_cap", "volume"]) if len(hist) else [],
            "history_source": hsrc if len(hist) else None,
            "venues": (tk[(tk.rwa_id == r.rwa_id) & ~tk.anomaly & ~tk.stale]
                       .groupby(["venue", "kind"]).agg(volume_usd=("volume_usd", "sum"), tickers=("venue", "count"),
                                                       depth_up_usd=("depth_up_usd", "sum"), depth_down_usd=("depth_down_usd", "sum"),
                                                       spread_pct=("spread_pct", "median"))
                       .reset_index().sort_values("volume_usd", ascending=False).head(40)) if len(tk) else [],
        })

    # ---------------------------------------------------------------- issuers / chains / holders
    w.json("issuers", {"rows": issuers, "csv": w.csv("issuers", issuers),
                       "hhi_mcap": M.hhi(issuers.market_cap)})
    if len(gap["assets"]):
        w.json("issuer_gap", {"summary": gap["summary"], "issuers": gap["issuers"], "history": gap["history"],
                              "assets": gap["assets"].head(60), "csv": w.csv("issuer_gap", gap["assets"]),
                              "csv_issuers": w.csv("issuer_gap_by_issuer", gap["issuers"]),
                              "csv_history": w.csv("issuer_gap_history", gap["history"]) if gap["history"] else None})
    if len(ps["sessions"]):
        iss5 = ps["issuers"][ps["issuers"].tokens >= 5]
        w.json("premium_sessions", {"summary": ps["summary"], "sessions": ps["sessions"], "issuers": iss5,
                                    "series": ps["series"][-24 * 45:],
                                    "latest": ps["latest"].sort_values("premium", ascending=False),
                                    "csv": w.csv("premium_by_session", ps["sessions"]),
                                    "csv_issuers": w.csv("premium_by_session_issuer", ps["issuers"]),
                                    "csv_series": w.csv("premium_hourly", ps["series"]),
                                    "csv_latest": w.csv("premium_latest_by_stock", ps["latest"])})
    def _top_and_onchain(v, n):
        """The n venues with most open interest, plus every onchain venue (Solana's sit far down the list)."""
        v = v.reset_index(drop=True)
        return v[(v.index < n) | v.onchain.fillna(False).astype(bool)] if "onchain" in v else v.head(n)

    if len(pf["stocks"]):
        w.json("perp_funding", {"summary": pf["summary"], "stocks": pf["stocks"].head(60), "venues": _top_and_onchain(pf["venues"], 40),
                                "history": pf["history"],
                                "csv": w.csv("perp_funding_by_stock", pf["stocks"]),
                                "csv_venues": w.csv("perp_venues", pf["venues"]),
                                "csv_tickers": w.csv("perp_tickers", pf["tickers"].drop(columns=["ts"], errors="ignore")),
                                "csv_history": w.csv("perp_history", pf["history"]) if pf["history"] else None})

    # ---------------------------------------------------------------- DeFi lending (Kamino, Jupiter Lend, Loopscale)
    try:
        dsum = DEFI.write(w, DEFI.build(*defi_inputs(d, rwas)))
    except Exception:  # noqa: BLE001  (a new source must not take the site down)
        log.exception("defi build failed")
        dsum = None
    if dsum:
        kpis.update({"defi_supplied_usd": dsum["supplied_usd"], "defi_borrowed_against_usd": dsum["borrowed_against_usd"],
                     "defi_borrow_apy": dsum["borrow_apy"], "defi_tokens": dsum["tokens"]})
    if len(tc["mints"]):
        tv = tc["venues"]
        w.json("trade_costs", {"summary": tc["summary"], "issuers": tc["issuers"],
                               "mints": tc["mints"].head(80),
                               "venues": tv[tv.usd == 1_000].head(15) if len(tv) else [],
                               "csv": w.csv("trade_costs_solana", tc["mints"]),
                               "csv_long": w.csv("trade_costs_solana_by_size", tc["long"]),
                               "csv_issuers": w.csv("trade_costs_by_issuer", tc["issuers"]),
                               "csv_venues": w.csv("trade_costs_venues", tv) if len(tv) else None})
    if len(ctl["mints"]):
        w.json("issuer_controls", {"summary": ctl["summary"], "issuers": ctl["issuers"],
                                   "powers": [{"key": k, "label": v} for k, v in M.CONTROL_POWERS],
                                   "csv": w.csv("issuer_controls", ctl["issuers"]),
                                   "csv_mints": w.csv("mint_controls_solana", ctl["mints"])})
    hold_top = all_dep.sort_values("holders", ascending=False).head(60) if len(all_dep) else pd.DataFrame()
    w.json("chains", {"rows": chains, "mix": chain_mix, "csv": w.csv("chains", chains), "csv_mix": w.csv("chain_issuer_mix", chain_mix)})
    hs = hold_ser.pivot_table(index="d", columns="network", values="holders").reset_index() if len(hold_ser) else pd.DataFrame()
    hx = M.holder_exclusions(d, d.tokens[d.tokens.rwa_id.isin(rwas.rwa_id)])
    dist = all_dep[all_dep.holders.fillna(0) >= 100] if len(all_dep) else pd.DataFrame()
    w.json("holders", {
        "top": hold_top[["token_id", "rwa_id", "issuer_name", "network", "network_name", "holders", "top10_pct", "p11_20_pct",
                         "p21_40_pct", "rest_pct"]] if len(hold_top) else [],
        "csv_top": w.csv("holders_top", hold_top) if len(hold_top) else None,
        "series": [{"d": r["d"].date().isoformat(), **{k: v for k, v in r.items() if k != "d"}} for r in hs.to_dict("records")],
        "series_source": coverage["holder_history_source"],
        "csv_series": w.csv("holders_series", hs) if len(hs) else None,
        "exclusions": {k: v for k, v in hx.items() if k not in ("per_mint", "exclusions")} if hx else None,
        "per_mint_ex": hx["per_mint"].sort_values("top10_pct", ascending=False) if hx else [],
        "exclusion_list": hx["exclusions"].head(200) if hx else [],
        "csv_exclusions": w.csv("holder_exclusions", hx["exclusions"]) if hx else None,
        "csv_per_mint_ex": w.csv("holder_concentration_solana", hx["per_mint"]) if hx else None,
        "concentration": {
            "median_top10_pct": float(dist.top10_pct.median()) if len(dist) else None,
            "by_network": {k: float(v) for k, v in dist.groupby("network").top10_pct.median().items()} if len(dist) else {},
            "n": int(len(dist)),
        },
    })

    # ---------------------------------------------------------------- wallet lookup ("where do I sit")
    top40 = {}
    for key, payload in (d.raw_top_holders.itertuples(index=False) if len(d.raw_top_holders) else []):
        _, _, addr = key.partition(":")
        hl = (((payload or {}).get("data") or {}).get("attributes") or {}).get("holders") or []
        top40[addr] = sorted([float(h.get("amount") or 0) for h in hl], reverse=True)
    sd = all_dep[all_dep.network == "solana"] if len(all_dep) else pd.DataFrame()
    # price per share (see metrics.share_prices): CoinGecko's issuer-token price, divided by the Token-2022 multiplier
    # where CoinGecko quotes per raw token; Jupiter's per-share price only when CoinGecko has none (or an implausible
    # one) and it is within 2x of the underlying, because thin pools quote nonsense
    spx = sp.set_index("mint") if len(sp) else pd.DataFrame()
    # group labels for the wallet scan's per-group bitmasks (sector, fund type, listing; aggregates only)
    wgroups = {r.rwa_id: SEC.wallet_groups(r) for r in secb["frame"].itertuples()}
    wallet = []
    for r in sd.itertuples():
        rw = rwas[rwas.rwa_id == r.rwa_id]
        wallet.append({"mint": r.address, "token_id": r.token_id, "rwa_id": r.rwa_id,
                       "symbol": rw.symbol.iloc[0] if len(rw) else None, "name": rw.name.iloc[0] if len(rw) else None,
                       "issuer": r.issuer_name, "holders": r.holders, "top10_pct": r.top10_pct, "p11_20_pct": r.p11_20_pct,
                       "p21_40_pct": r.p21_40_pct, "rest_pct": r.rest_pct,
                       "price": spx.price.get(r.address) if len(spx) else None,
                       "price_basis": spx.basis.get(r.address) if len(spx) else None,
                       "price_source": spx.price_source.get(r.address) if len(spx) else None,
                       "multiplier": spx.multiplier.get(r.address) if len(spx) else None,
                       "top40_amounts": top40.get(r.address), "groups": wgroups.get(r.rwa_id, [])})
    w.json("wallet_mints", {"mints": wallet, "note": "Holder counts are wallets holding > 0 (CoinGecko onchain token info)."})

    # ---------------------------------------------------------------- venues
    if vs:
        w.json("venues", {**{k: v for k, v in vs.items() if k not in ("venues", "per_asset")},
                          "venues": vs["venues"].head(60), "csv": w.csv("venues", vs["venues"]),
                          "csv_per_asset": w.csv("venues_per_asset", vs["per_asset"])})
        kpis["dex_share_of_volume"] = vs["dex_share"]
        kpis["n_venues"] = vs["n_venues"]

    # ---------------------------------------------------------------- perps / tail
    pr = perps.get("rows", pd.DataFrame())
    w.json("perps", {**{k: v for k, v in perps.items() if k != "rows"}, "rows": pr,
                     "csv": w.csv("perps_vs_spot", pr) if len(pr) else None})
    w.json("tail", {**{k: v for k, v in tail.items() if k != "lorenz"}, "lorenz": tail.get("lorenz", []),
                    "csv": w.csv("tail_lorenz", tail.get("lorenz", []))})

    # ---------------------------------------------------------------- Solana liquidity
    vd = venues.pivot_table(index="d", columns="dex", values="v_usd", fill_value=0).reset_index() if len(venues) else pd.DataFrame()
    lh = liq_hist.pivot_table(index="t", columns="dex", values="liquidity", fill_value=0).reset_index() if len(liq_hist) else pd.DataFrame()
    w.json("liquidity", {
        "by_dex": sol.get("by_dex"), "csv_by_dex": w.csv("solana_by_dex", sol["by_dex"]) if len(sol.get("by_dex", [])) else None,
        "coverage": sol.get("coverage"), "csv_coverage": w.csv("solana_amm_coverage", sol["coverage"]) if len(sol.get("coverage", [])) else None,
        "quote_pools": sol.get("quote_pools", pd.DataFrame()).head(30),
        "top_pools": top_pools[["pool_address", "name", "dex", "issuer", "reserve_usd", "volume_h24", "tx_h24"]].head(50) if len(top_pools) else [],
        "venue_daily": [{"d": r["d"].date().isoformat(), **{k: v for k, v in r.items() if k != "d"}} for r in vd.to_dict("records")],
        "csv_venue_daily": w.csv("solana_venue_daily", vd) if len(vd) else None,
        "liquidity_history": [{"t": r["t"].isoformat(), **{k: v for k, v in r.items() if k != "t"}} for r in lh.to_dict("records")],
        "csv_liquidity_history": w.csv("solana_liquidity_history", lh) if len(lh) else None,
        "offhours": {k: v for k, v in offh.items() if k not in ("profile", "by_dex")},
        "offhours_profile": offh.get("profile", pd.DataFrame()),
        "csv_offhours": w.csv("offhours_profile", offh["profile"]) if len(offh.get("profile", [])) else None,
        "n_mints": sol.get("n_mints"),
        "ohlcv_outliers": {"rule": f"pool-days above {M.OUTLIER_X}x the pool's median daily volume (and > $1M) are excluded",
                           "n": int(len(outl)), "excluded_volume": float(outl.v_usd.sum()) if len(outl) else 0.0,
                           "csv": w.csv("ohlcv_outliers", outl.merge(sol["pools"][["pool_address", "name", "dex"]],
                                                                       on="pool_address", how="left")
                                        if len(outl) and len(sol.get("pools", [])) else outl)},
    })

    # ---------------------------------------------------------------- Solana block (the site leads with this)
    sblock = solana_block(w, d, rwas, stocks, issuers, sol, sol_dep, all_dep, hold_ser, venues, offh, kpis)
    # trading CoinGecko's pools miss: Jupiter's own volume, Ondo's RFQ fills, Archer's order book (analytics/flows.py)
    rtok = d.tokens[d.tokens.rwa_id.isin(rwas.rwa_id)]
    jf = FL.jupiter(d, rtok, sol_dep)
    of = FL.ondo(d, rtok, now)
    af = FL.archer(d, rtok)
    sk = sblock.setdefault("kpis", {})
    if jf["summary"]:
        sblock["jupiter"] = {"summary": jf["summary"], "issuers": jf["issuers"],
                             "csv": w.csv("solana_volume_jupiter_vs_coingecko", jf["mints"]),
                             "csv_issuers": w.csv("solana_volume_jupiter_by_issuer", jf["issuers"])}
        sk["jup_volume_24h"] = jf["summary"]["jup_volume"]
        sk["jup_volume_ratio"] = jf["summary"]["ratio"]
    if of["summary"]:
        sblock["ondo_flow"] = {"summary": of["summary"], "daily": of["daily"], "tokens": of["tokens"].head(25),
                               "routers": of["routers"],
                               "csv_routers": w.csv("ondo_rfq_by_router", of["routers"]) if len(of["routers"]) else None,
                               "csv": w.csv("ondo_rfq_daily", of["daily"]) if len(of["daily"]) else None,
                               "csv_tokens": w.csv("ondo_rfq_tokens_7d", of["tokens"]) if len(of["tokens"]) else None}
        sk["ondo_rfq_24h"] = of["summary"].get("usd_24h")
        sk["ondo_rfq_weekday_avg"] = of["summary"].get("usd_weekday_avg")
    if af["summary"]:
        sblock["archer"] = {"summary": af["summary"], "issuers": af["issuers"],
                            "markets": af["markets"].drop(columns=["quote_mint"], errors="ignore"),
                            "csv": w.csv("archer_stock_markets", af["markets"]) if len(af["markets"]) else None}
    si = sblock.get("issuers")
    if si is not None and len(si):
        ji = jf["issuers"].set_index("issuer") if len(jf["issuers"]) else pd.DataFrame()
        si["jup_volume_solana"] = si.issuer_name.map(ji.jup_volume) if len(ji) else np.nan
        si["jup_volume_share"] = si.jup_volume_solana / si.jup_volume_solana.sum() if si.jup_volume_solana.sum() else np.nan
        si["rfq_volume_24h"] = np.where(si.issuer_name.str.startswith("Ondo"), of["summary"].get("usd_24h") if of["summary"] else np.nan, np.nan)
        si["rfq_volume_weekday_avg"] = np.where(si.issuer_name.str.startswith("Ondo"),
                                                of["summary"].get("usd_weekday_avg") if of["summary"] else np.nan, np.nan)
        # all Solana trading per issuer: CoinGecko's pools miss prop AMMs, order books and Ondo's RFQ fills. Jupiter's
        # count may already include RFQ fills (Jupiter Z), so take the larger of Jupiter and pools + RFQ, never the sum.
        pools = si.dex_volume_solana.fillna(0.0)
        tot = pd.concat([pools, si.jup_volume_solana.fillna(0.0), pools + si.rfq_volume_24h.fillna(0.0)], axis=1).max(axis=1)
        known = si[["dex_volume_solana", "jup_volume_solana", "rfq_volume_24h"]].notna().any(axis=1)
        si["volume_solana"] = tot.where(known)
        si["volume_share"] = si.volume_solana / si.volume_solana.sum() if si.volume_solana.sum() else np.nan
        ai = af["issuers"].set_index("issuer") if len(af["issuers"]) else pd.DataFrame()
        si["archer_markets"] = si.issuer_name.map(ai.markets).fillna(0).astype(int) if len(ai) else 0
        sblock["issuers"] = si
        sblock["csv_issuers"] = w.csv("solana_issuers", si)
    wc = wallet_concentration(w, d, (sblock.get("kpis") or {}).get("holder_positions"))
    if wc:
        sk = sblock.setdefault("kpis", {})
        sk["wallets"] = wc["wallets"]
        sk["wallets_2plus"] = wc["at_least_stocks"].get("2")
        sk["wallets_5plus"] = wc["at_least_stocks"].get("5")
        sk["wallets_1k"] = wc["at_least_value"].get("1000")
        sk["wallets_as_of"] = wc["as_of"]
    w.json("solana", sblock)
    sectors_block(w, secb, wc)
    coverage["rwas_classified"] = secb["coverage"]["rwas"] - secb["coverage"]["unclassified"]
    coverage["rwas_unclassified"] = secb["coverage"]["unclassified"]

    # ---------------------------------------------------------------- forecasts
    fc = {"series": []}
    if len(growth):
        g = growth.set_index("d")
        fc["series"].append(F.forecast(g.market_cap, "Tokenized stock + ETF market cap", "usd"))
        # constant-price adoption: supply_t * last price, per RWA (needs per-asset price history)
        src = d.rwa_history if len(d.rwa_history) else None
        if src is not None:
            h = src[src.rwa_id.isin(rwas.rwa_id)].dropna(subset=["price", "market_cap"])
            h = h[h.price > 0]
            last_px = h.sort_values("d").groupby("rwa_id").price.last()
            cp = (h.market_cap / h.price * h.rwa_id.map(last_px)).groupby(h.d).sum()
            fc["series"].append(F.forecast(cp[cp.index < pd.Timestamp(dt.date.today())],
                                           "Tokenized supply at today's prices (adoption, price-neutral)", "usd"))
    sol_fc = []
    if len(hold_ser) and coverage["holder_history_source"] == "holders_chart":
        solh = hold_ser[hold_ser.network == "solana"].groupby("d").holders.sum()
        sol_fc.append(F.forecast(solh, "Holder positions, Solana", "count"))
    if len(venues):
        dv = venues.groupby("d").v_usd.sum().sort_index()
        dv = dv.reindex(pd.date_range(dv.index.min(), dv.index.max(), freq="D"), fill_value=0.0)
        wk = dv.rolling(7).sum().dropna()
        wk = wk[wk.index < pd.Timestamp(dt.date.today())]
        # start three weeks after the first day above $1M (skips the launch spike and the near-empty months before)
        big = wk[wk > 1e6]
        if len(big):
            wk = wk[wk.index >= big.index[0] + pd.Timedelta(weeks=3)]
        sol_fc.append(F.forecast(wk, "Weekly Solana DEX volume (top 150 pools)", "usd", models=("loglinear",),
                                 note="Trailing 7-day volume of the 150 pools with the most 24 h volume today, outlier "
                                      "pool-days excluded, starting three weeks after the first $1M week "
                                      "(skips the launch spike). Picking today's busiest pools flatters past growth "
                                      "(pools that died are missing), so treat the trend as an upper bound."))
    for x in sol_fc:
        x["scope"] = "solana"
    fc["series"] = sol_fc + [dict(x, scope="context") for x in fc["series"]]
    if len(hold_ser) and coverage["holder_history_source"] == "holders_chart":
        hsum = hold_ser.groupby("d").holders.sum()
        fc["series"].append(dict(F.forecast(hsum, "Holder positions, all chains", "count"), scope="context"))
    fc["growth_source"] = coverage["growth_source"]
    w.json("forecasts", fc)
    for i, s in enumerate(fc["series"]):
        w.csv(f"forecast_{i}", s.get("history", []))

    # ---------------------------------------------------------------- cards, note, overview
    ctx = dict(d=d, rwas=rwas, stocks=stocks, issuers=issuers, chains=chains, chain_mix=chain_mix, tail=tail, perps=perps,
               sol=sol, offh=offh, growth=growth, hold_ser=hold_ser, kpis=kpis, fc=fc, dep=dep, solana_block=sblock,
               sectors=secb, wallets=wc)
    ctx["gap"] = gap
    ctx["controls"] = ctl
    ctx["trade"] = tc
    ctx["perp_funding"] = pf
    ctx["premium"] = ps
    ctx["gold"] = gold
    cards = build_cards(ctx, w)
    w.json("cards", {"cards": cards})
    note = build_note(ctx, now)
    w.json(f"notes/{note['week']}", note)
    notes_index = sorted({p.stem for p in (out_dir / "notes").glob("*.json")} | {note["week"]}, reverse=True) \
        if (out_dir / "notes").exists() else [note["week"]]
    # keep previously published notes
    if (out_dir / "notes").exists():
        for p in (out_dir / "notes").glob("*.json"):
            if p.stem != note["week"] and p.stem != "index":
                shutil.copy(p, tmp / "notes" / p.name)
    w.json("notes/index", {"weeks": [x for x in notes_index if x != "index"]})
    gs = growth[["d", "market_cap", "volume", "n"]] if len(growth) else pd.DataFrame()
    w.json("overview", {"kpis": kpis, "coverage": coverage,
                        "growth": _series(gs, "d", ["market_cap", "volume", "n"]) if len(gs) else [],
                        "csv_growth": w.csv("growth", gs) if len(gs) else None,
                        "top_stocks": rwas[cols].head(25)})
    w.json("meta", coverage)

    # atomic-ish swap
    out_dir.mkdir(parents=True, exist_ok=True)
    for p in tmp.iterdir():
        dst = out_dir / p.name
        if dst.is_dir():
            shutil.rmtree(dst)
        elif dst.exists():
            dst.unlink()
        shutil.move(str(p), dst)
    shutil.rmtree(tmp, ignore_errors=True)
    return coverage


if __name__ == "__main__":
    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(name)s %(message)s")
    out = pathlib.Path(os.getenv("OUT_DIR", ROOT / "web" / "data"))
    cov = build(out)
    print(json.dumps(clean(cov), indent=1))
