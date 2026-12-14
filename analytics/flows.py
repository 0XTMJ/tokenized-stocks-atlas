"""Solana trading that CoinGecko's pools miss: Jupiter's own volume, Ondo's request-for-quote fills, Archer's order
book, and venue shares averaged over every pool for a week (collector/flows.py collects the first three)."""
from __future__ import annotations

import datetime as dt

import numpy as np
import pandas as pd

from .reference import DEX_NAMES


def _num(v) -> float:
    try:
        x = float(v)
        return x if np.isfinite(x) else 0.0
    except (TypeError, ValueError):
        return 0.0


def jupiter(d, tok: pd.DataFrame, sol_dep: pd.DataFrame) -> dict:
    """Per mint and per issuer: CoinGecko's 24 h pool volume against Jupiter's own 24 h volume for the same token."""
    if d.jup_stats.empty:
        return {"mints": pd.DataFrame(), "issuers": pd.DataFrame(), "summary": {}}
    ts, payload = d.jup_stats.iloc[0].ts, d.jup_stats.iloc[0].payload or {}
    t = tok[tok.solana_mint.notna()].drop_duplicates("solana_mint")
    m = pd.DataFrame({"mint": t.solana_mint, "token_id": t.token_id, "rwa_id": t.rwa_id, "issuer": t.issuer_name,
                      "symbol": t.token_symbol})
    js = payload.get("tokens") or {}
    m["jup_volume"] = m.mint.map(lambda x: _num((js.get(x) or {}).get("buy")) + _num((js.get(x) or {}).get("sell")))
    m["jup_trades"] = m.mint.map(lambda x: _num((js.get(x) or {}).get("n_buys")) + _num((js.get(x) or {}).get("n_sells")))
    gv = sol_dep.drop_duplicates("address").set_index("address").volume_h24 if len(sol_dep) else pd.Series(dtype=float)
    m["cg_volume"] = m.mint.map(gv).fillna(0.0)
    m["extra"] = (m.jup_volume - m.cg_volume).clip(lower=0)
    # compare only mints the last Jupiter run covered: a mint added since then would count CoinGecko volume only
    m = m[m.mint.isin(set(js))] if js else m
    iss = (m.groupby("issuer").agg(mints=("mint", "count"), cg_volume=("cg_volume", "sum"), jup_volume=("jup_volume", "sum"),
                                   jup_trades=("jup_trades", "sum"),
                                   traded=("jup_volume", lambda s: int((s > 0).sum()))).reset_index())
    iss["ratio"] = iss.jup_volume / iss.cg_volume.replace(0, np.nan)
    tot_j, tot_g = float(m.jup_volume.sum()), float(m.cg_volume.sum())
    iss["jup_share"] = iss.jup_volume / tot_j if tot_j else np.nan
    summary = {"as_of": pd.Timestamp(ts).isoformat(), "jup_volume": tot_j, "cg_volume": tot_g,
               "ratio": tot_j / tot_g if tot_g else None, "mints": int(len(m)), "traded": int((m.jup_volume > 0).sum())}
    return {"mints": m.sort_values("jup_volume", ascending=False), "issuers": iss.sort_values("jup_volume", ascending=False),
            "summary": summary}


def ondo(d, tok: pd.DataFrame, now: dt.datetime) -> dict:
    """Ondo's RFQ fills on Solana (mint = buy, redeem = sell), from hourly totals: last 24 h, by UTC day, by token."""
    empty = {"daily": pd.DataFrame(), "tokens": pd.DataFrame(), "summary": {}, "routers": pd.DataFrame()}
    if d.ondo_flow.empty:
        return empty
    rows, starts = [], []
    for p in d.ondo_flow.payload:
        p = p or {}
        if p.get("from"):
            starts.append(p["from"])
        rows += p.get("hours") or []
    if not rows:
        return {**empty, "summary": {"from": min(starts) if starts else None, "fills": 0}}
    h = pd.DataFrame(rows)
    h["h"] = pd.to_datetime(h.h, utc=True)
    # fills collected before routers were tagged have none
    h["router"] = h["router"].fillna("") if "router" in h else ""
    h = h.groupby(["h", "mint", "kind", "router"], as_index=False)[["n", "usd", "tokens"]].sum()
    sym = dict(zip(tok.solana_mint, tok.token_symbol))
    rid = dict(zip(tok.solana_mint, tok.rwa_id))
    now = pd.Timestamp(now)
    last = h[h.h >= now - pd.Timedelta(hours=24)]
    h["d"] = h.h.dt.tz_convert(None).dt.normalize()
    start = pd.Timestamp(min(starts)) if starts else h.h.min()
    daily = (h.pivot_table(index="d", columns="kind", values="usd", aggfunc="sum", fill_value=0.0)
             .reindex(columns=["buy", "sell"], fill_value=0.0))
    daily["fills"] = h.groupby("d").n.sum()
    daily["usd"] = daily.buy + daily.sell
    daily = daily.reset_index()
    # whole UTC days only, from the first whole day the collector covered
    first_whole = (start.tz_convert(None) if start.tzinfo else start).normalize() + pd.Timedelta(days=1)
    whole = daily[(daily.d >= first_whole) & (daily.d < now.tz_convert(None).normalize())]
    wk = whole[whole.d >= now.tz_convert(None).normalize() - pd.Timedelta(days=7)]
    weekdays = wk[wk.d.dt.weekday < 5]
    w7 = h[h.h >= now - pd.Timedelta(days=7)]
    toks = (w7.groupby("mint").agg(fills=("n", "sum"), usd=("usd", "sum")).reset_index()
            .assign(symbol=lambda x: x.mint.map(sym), rwa_id=lambda x: x.mint.map(rid))
            .sort_values("usd", ascending=False))
    summary = {
        "from": start.isoformat(), "as_of": pd.Timestamp(d.ondo_flow.ts.max()).isoformat(),
        "usd_24h": float(last.usd.sum()), "fills_24h": int(last.n.sum()),
        "buy_24h": float(last[last.kind == "buy"].usd.sum()), "sell_24h": float(last[last.kind == "sell"].usd.sum()),
        "days_7d": int(len(wk)), "usd_7d": float(wk.usd.sum()), "usd_7d_daily": float(wk.usd.mean()) if len(wk) else None,
        "usd_weekday_avg": float(weekdays.usd.mean()) if len(weekdays) else None, "weekdays": int(len(weekdays)),
        "tokens_7d": int((toks.fills > 0).sum()), "fills_7d": int(w7.n.sum()),
        "median_fill_7d": float((w7.usd.sum() / w7.n.sum())) if w7.n.sum() else None,
    }
    # by router, over the hours that carry a router tag (all fills from the first tagged run on)
    tagged = h[h.router != ""]
    routers = pd.DataFrame()
    if len(tagged):
        t_from = tagged.h.min()
        span = h[h.h >= t_from]
        routers = (span.assign(router=span.router.replace("", "Not tagged"))
                   .groupby("router").agg(fills=("n", "sum"), usd=("usd", "sum"), tokens=("mint", "nunique")).reset_index()
                   .sort_values("fills", ascending=False))
        routers["fill_share"] = routers.fills / routers.fills.sum()
        routers["usd_share"] = routers.usd / routers.usd.sum() if routers.usd.sum() else np.nan
        summary["routers_from"] = t_from.isoformat()
        summary["routers_hours"] = float((now - t_from) / pd.Timedelta(hours=1))
    daily["d"] = daily.d.dt.date.astype(str)
    return {"daily": daily, "tokens": toks, "summary": summary, "routers": routers}


def archer(d, tok: pd.DataFrame) -> dict:
    """Archer's stock-token markets (from the chain), by issuer, with its protocol volume over every market."""
    if d.archer.empty:
        return {"markets": pd.DataFrame(), "issuers": pd.DataFrame(), "summary": {}}
    ts, p = d.archer.iloc[0].ts, d.archer.iloc[0].payload or {}
    mk = pd.DataFrame(p.get("stock_markets") or [])
    t = tok[tok.solana_mint.notna()].drop_duplicates("solana_mint")
    if len(mk):
        mk["issuer"] = mk.base_mint.map(dict(zip(t.solana_mint, t.issuer_name)))
        mk["symbol"] = mk.base_mint.map(dict(zip(t.solana_mint, t.token_symbol)))
        mk["rwa_id"] = mk.base_mint.map(dict(zip(t.solana_mint, t.rwa_id)))
        for c in ("volume_24h", "liquidity"):
            if c not in mk:
                mk[c] = np.nan
        iss = (mk.groupby("issuer").agg(markets=("market", "count"), tokens=("base_mint", "nunique"),
                                        volume_24h=("volume_24h", lambda s: s.sum(min_count=1))).reset_index()
               .sort_values("markets", ascending=False))
    else:
        iss = pd.DataFrame()
    tot = p.get("totals") or {}
    summary = {"as_of": pd.Timestamp(ts).isoformat(), "markets_total": p.get("markets_total"),
               "stock_markets": int(len(mk)), "stock_tokens": int(mk.base_mint.nunique()) if len(mk) else 0,
               "volume_24h_all": (tot.get("24h") or {}).get("volume_usd"), "volume_7d_all": (tot.get("7d") or {}).get("volume_usd"),
               "trades_24h_all": (tot.get("24h") or {}).get("transactions"),
               "per_market_volume": bool(p.get("per_market_volume")),
               "stock_volume_24h": float(mk.volume_24h.sum()) if len(mk) and mk.volume_24h.notna().any() else None}
    return {"markets": mk, "issuers": iss, "summary": summary}


def venue_week(d, sp: pd.DataFrame, now: dt.datetime) -> dict | None:
    """Average daily volume per venue over the last 7 days, over every stock-pair pool (not just the busiest):
    each pool's highest 24 h snapshot volume per UTC day, averaged over the days it was snapshotted."""
    pd_ = d.pool_days
    if pd_.empty or sp is None or sp.empty:
        return None
    lo = pd.Timestamp(now).tz_convert(None).normalize() - pd.Timedelta(days=7)
    x = pd_[pd_.pool_address.isin(set(sp.pool_address))].copy()
    x["d"] = pd.to_datetime(x.d)
    x = x[x.d >= lo]
    if x.empty:
        return None
    x["dex"] = x.pool_address.map(dict(zip(sp.pool_address, sp.dex)))
    days = x.groupby("d").size().index
    per = x.groupby(["dex", "pool_address"]).volume_h24.mean().groupby("dex").sum()
    per = per[per > 0].sort_values(ascending=False)
    if not per.sum():
        return None
    return {"from": days.min().date().isoformat(), "to": days.max().date().isoformat(), "days": int(len(days)),
            "rows": [{"dex": k, "dex_name": DEX_NAMES.get(k, k), "volume": float(v), "volume_share": float(v / per.sum())}
                     for k, v in per.items()]}
