"""Metrics layer: fragmentation, chains, holders, perps vs spot, long tail, Solana liquidity and venues.

Every function takes the loaded frames and returns plain frames/dicts. Definitions are spelled out in
docstrings and mirrored on the /method page; nothing here calls an API.
"""
from __future__ import annotations

import datetime as dt
import math

import numpy as np
import pandas as pd

from .load import manual_token_ids, merged_pre_ipo_tokens
from .reference import NYSE_HOLIDAYS, NYSE_EARLY_CLOSE, PRE_IPO, STABLE_OR_MAJOR_SOLANA

TYPES = ("stock", "etf")


def hhi(values) -> float | None:
    """Herfindahl-Hirschman index on 0-10,000 (10,000 = one holder of the whole market)."""
    v = np.asarray([x for x in values if x is not None and not (isinstance(x, float) and math.isnan(x)) and x > 0], float)
    if v.sum() <= 0:
        return None
    s = v / v.sum()
    return float((s ** 2).sum() * 10_000)


def per_group(df: pd.DataFrame, key: str, fn) -> dict:
    """{group key: fn(sub-frame)}; avoids groupby.apply's shape guessing."""
    return {k: fn(sub) for k, sub in df.groupby(key)}


def akey(addr: str) -> str:
    """Join key for an address: EVM hex is case-insensitive, base58 (Solana) is not."""
    a = str(addr or "")
    return a.lower() if a.startswith("0x") else a


def is_pre_ipo(rwa_id: str, name: str) -> bool:
    """CoinGecko labels private-company exposure "(Pre-IPO)"; we follow its label only."""
    s = f"{rwa_id} {name}".lower()
    return any(k in s for k in PRE_IPO)


# ------------------------------------------------------------------------------------------------- deployments
def deployments(d) -> pd.DataFrame:
    """One row per (issuer token, chain deployment) with the chain's holders, DEX volume and DEX liquidity."""
    nm = dict(zip(d.network_map.platform_id, d.network_map.network_id)) if len(d.network_map) else {}
    nname = dict(zip(d.network_map.network_id, d.network_map.name)) if len(d.network_map) else {}
    rows = []
    for t in d.tokens.itertuples():
        for plat, addr in (t.platforms or {}).items():
            if not addr:
                continue
            rows.append({"token_id": t.token_id, "rwa_id": t.rwa_id, "issuer_id": t.issuer_id,
                         "issuer_name": t.issuer_name, "platform": plat, "network": nm.get(plat, plat),
                         "address": addr, "k": akey(addr)})
    dep = pd.DataFrame(rows)
    if dep.empty:
        return dep
    dep["network_name"] = dep.network.map(lambda n: nname.get(n, n))
    if len(d.chain):
        ch = d.chain.assign(k=d.chain.address.map(akey))[["network", "k", "volume_h24", "reserve_usd", "supply", "price"]]
        dep = dep.merge(ch, on=["network", "k"], how="left")
    else:
        dep[["volume_h24", "reserve_usd", "supply", "price"]] = np.nan
    if len(d.holders):
        ho = d.holders.assign(k=d.holders.address.map(akey))[["network", "k", "holders", "top10_pct", "p11_20_pct",
                                                              "p21_40_pct", "rest_pct", "source_ts"]]
        dep = dep.merge(ho, on=["network", "k"], how="left")
    else:
        for c in ("holders", "top10_pct", "p11_20_pct", "p21_40_pct", "rest_pct", "source_ts"):
            dep[c] = np.nan
    return dep


# ------------------------------------------------------------------------------------------------- per-RWA table
def rwa_table(d, dep: pd.DataFrame) -> pd.DataFrame:
    m = d.markets[d.markets.asset_type.isin(TYPES)].copy()
    m["symbol"] = m.symbol.str.upper()
    det = d.detail.set_index("rwa_id") if len(d.detail) else pd.DataFrame()
    for c in ("perp_volume", "perp_oi", "image"):
        m[c] = m.rwa_id.map(det[c]) if len(det) else np.nan
    m["has_detail"] = m.rwa_id.isin(det.index) if len(det) else False
    tok = d.tokens.merge(d.token_mkt[["token_id", "market_cap", "volume"]].rename(
        columns={"market_cap": "tok_mcap", "volume": "tok_vol"}), on="token_id", how="left")
    g = tok.groupby("rwa_id")
    # CoinGecko's per-RWA market cap and volume leave out tokens it does not list (reference/extra_tokens.csv): add them
    ex = tok[tok.token_id.isin(manual_token_ids(d))].groupby("rwa_id")
    for col, src in (("market_cap", "tok_mcap"), ("volume", "tok_vol")):
        add = m.rwa_id.map(ex[src].sum(min_count=1)) if len(ex) else pd.Series(np.nan, index=m.index)
        m[col] = pd.to_numeric(m[col], errors="coerce").add(add, fill_value=0).where(m[col].notna() | add.notna())
    m["n_tokens"] = m.rwa_id.map(g.token_id.nunique())
    m["n_issuers"] = m.rwa_id.map(g.issuer_id.nunique())
    m["n_solana_tokens"] = m.rwa_id.map(g.solana_mint.count())
    m["issuer_hhi"] = m.rwa_id.map(per_group(tok, "rwa_id", lambda x: hhi(x.groupby("issuer_id").tok_mcap.sum())))
    top = tok.groupby(["rwa_id", "issuer_name"]).tok_mcap.sum().reset_index().sort_values("tok_mcap", ascending=False)
    top = top.drop_duplicates("rwa_id").set_index("rwa_id")
    tot = tok.groupby("rwa_id").tok_mcap.sum()
    m["top_issuer"] = m.rwa_id.map(top.issuer_name)
    m["top_issuer_share"] = m.rwa_id.map(top.tok_mcap / tot.replace(0, np.nan))
    if len(dep):
        gd = dep.groupby("rwa_id")
        m["n_chains"] = m.rwa_id.map(gd.network.nunique())
        sol = dep[dep.network == "solana"].groupby("rwa_id")
        for col, src in (("holders", "holders"), ("dex_volume", "volume_h24"), ("dex_liquidity", "reserve_usd")):
            m[f"{col}_all"] = m.rwa_id.map(gd[src].sum(min_count=1))
            m[f"{col}_solana"] = m.rwa_id.map(sol[src].sum(min_count=1))
            m[f"solana_{col}_share"] = m[f"{col}_solana"].fillna(0) / m[f"{col}_all"].replace(0, np.nan)
        m["chain_hhi_holders"] = m.rwa_id.map(per_group(dep, "rwa_id", lambda x: hhi(x.groupby("network").holders.sum())))
    m["perp_x_spot"] = m.perp_volume / m.volume.replace(0, np.nan)
    m["turnover"] = m.volume / m.market_cap.replace(0, np.nan)
    m["pre_ipo"] = [t == "stock" and is_pre_ipo(r, n) for r, n, t in zip(m.rwa_id, m.name, m.asset_type)]
    m["mcap_chg_24h"] = pd.to_numeric(m.mcap_chg_24h, errors="coerce")  # percent, as CoinGecko reports it
    for c in ("n_tokens", "n_issuers", "n_solana_tokens", "n_chains"):
        if c in m:
            m[c] = m[c].astype("Int64")
    return m.sort_values("market_cap", ascending=False, na_position="last").reset_index(drop=True)


# ------------------------------------------------------------------------------------------------- issuers / chains
def issuer_table(d, dep: pd.DataFrame, rwas: pd.DataFrame) -> pd.DataFrame:
    tok = d.tokens[d.tokens.rwa_id.isin(rwas.rwa_id)].merge(
        d.token_mkt[["token_id", "market_cap", "volume"]], on="token_id", how="left")
    g = tok.groupby(["issuer_id", "issuer_name"])
    out = g.agg(n_tokens=("token_id", "nunique"), n_rwas=("rwa_id", "nunique"), market_cap=("market_cap", "sum"),
                volume=("volume", "sum"), n_solana=("solana_mint", "count")).reset_index()
    if len(dep):
        dd = dep[dep.rwa_id.isin(rwas.rwa_id)]
        gd = dd.groupby("issuer_id")
        out["n_chains"] = out.issuer_id.map(gd.network.nunique())
        out["chains"] = out.issuer_id.map(gd.network.apply(lambda s: sorted(set(s))))
        out["holders"] = out.issuer_id.map(gd.holders.sum(min_count=1))
        sol = dd[dd.network == "solana"].groupby("issuer_id")
        out["holders_solana"] = out.issuer_id.map(sol.holders.sum(min_count=1))
        out["dex_volume_solana"] = out.issuer_id.map(sol.volume_h24.sum(min_count=1))
        out["dex_liquidity_solana"] = out.issuer_id.map(sol.reserve_usd.sum(min_count=1))
    tot = out.market_cap.sum()
    out["mcap_share"] = out.market_cap / tot if tot else np.nan
    return out.sort_values("market_cap", ascending=False).reset_index(drop=True)


def chain_table(dep: pd.DataFrame, rwas: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Per chain: deployments, issuers, holder positions, DEX volume and liquidity (clean per-chain measures).

    Deployed supply is deliberately not used: issuers mint inventory ahead of sales (e.g. 15M Anthropic xStock
    minted on Solana against ~0.2M circulating), and some bridges report max-uint supply.
    """
    dd = dep[dep.rwa_id.isin(rwas.rwa_id)]
    if dd.empty:
        return pd.DataFrame(), pd.DataFrame()
    g = dd.groupby(["network", "network_name"])
    ch = g.agg(deployments=("token_id", "nunique"), rwas=("rwa_id", "nunique"), issuers=("issuer_id", "nunique"),
               holders=("holders", "sum"), dex_volume=("volume_h24", "sum"), dex_liquidity=("reserve_usd", "sum")).reset_index()
    for c in ("holders", "dex_volume", "dex_liquidity", "deployments"):
        s = ch[c].sum()
        ch[f"{c}_share"] = ch[c] / s if s else np.nan
    ch = ch.sort_values("holders", ascending=False).reset_index(drop=True)
    mix = dd.groupby(["network", "issuer_name"]).agg(holders=("holders", "sum"), dex_volume=("volume_h24", "sum"),
                                                     dex_liquidity=("reserve_usd", "sum"),
                                                     deployments=("token_id", "nunique")).reset_index()
    return ch, mix


# ------------------------------------------------------------------------------------------------- long tail / perps
def tail_stats(rwas: pd.DataFrame) -> dict:
    v = rwas[rwas.has_detail | rwas.volume.notna()].volume.fillna(0).sort_values(ascending=False).to_numpy()
    n = len(v)
    if n == 0:
        return {}
    cum = np.cumsum(v) / v.sum() if v.sum() else np.zeros(n)
    bottom = v[-max(1, int(n * 0.6)):]
    lorenz = [{"rank_pct": round((i + 1) / n, 4), "cum_volume_share": round(float(cum[i]), 5)}
              for i in sorted(set(np.linspace(0, n - 1, 120).astype(int)))]
    return {
        "n": n, "total_volume": float(v.sum()),
        "top10_share": float(v[:10].sum() / v.sum()) if v.sum() else None,
        "top50_share": float(v[:50].sum() / v.sum()) if v.sum() else None,
        "bottom60_n": len(bottom), "bottom60_median": float(np.median(bottom)),
        "bottom60_share": float(bottom.sum() / v.sum()) if v.sum() else None,
        "under_1k": int((v < 1_000).sum()), "under_10k": int((v < 10_000).sum()), "zero": int((v <= 0).sum()),
        "median": float(np.median(v)), "lorenz": lorenz,
    }


def perps_vs_spot(rwas: pd.DataFrame) -> dict:
    p = rwas[(rwas.perp_volume.fillna(0) > 0)].copy()
    if p.empty:
        return {"rows": []}
    agg = {"n": len(p), "perp_volume": float(p.perp_volume.sum()), "perp_oi": float(p.perp_oi.sum()),
           "spot_volume": float(p.volume.fillna(0).sum()), "tokenized_mcap": float(p.market_cap.fillna(0).sum())}
    agg["ratio"] = agg["perp_volume"] / agg["spot_volume"] if agg["spot_volume"] else None
    agg["oi_over_mcap"] = agg["perp_oi"] / agg["tokenized_mcap"] if agg["tokenized_mcap"] else None
    agg["median_ratio"] = float(p.perp_x_spot.replace([np.inf], np.nan).median())
    agg["share_perps_bigger"] = float((p.perp_volume > p.volume.fillna(0)).mean())
    rows = p.sort_values("perp_volume", ascending=False)[["rwa_id", "symbol", "name", "perp_volume", "perp_oi", "volume",
                                                         "market_cap", "perp_x_spot"]]
    return {**agg, "rows": rows}


# ------------------------------------------------------------------------------------------------- Solana liquidity
def solana_pools(d, rwas: pd.DataFrame) -> dict:
    """Latest Solana pools per tokenized-stock mint: venue (DEX) share, issuers' AMM coverage, stock-quoted pools."""
    tok = d.tokens[d.tokens.solana_mint.notna() & d.tokens.rwa_id.isin(rwas.rwa_id)]
    mints = set(tok.solana_mint)
    p = d.pools[d.pools.mint.isin(mints)].copy() if len(d.pools) else pd.DataFrame()
    issuer_of = dict(zip(tok.solana_mint, tok.issuer_name))
    out: dict = {"n_mints": len(mints)}
    if p.empty:
        out.update(by_dex=pd.DataFrame(), coverage=pd.DataFrame(), quote_pools=pd.DataFrame(), pools=pd.DataFrame())
        return out
    pools = p.drop_duplicates("pool_address").copy()
    pools["dex"] = pools.dex.fillna("unknown")
    by_dex = pools.groupby("dex").agg(pools=("pool_address", "nunique"), liquidity=("reserve_usd", "sum"),
                                      volume_h24=("volume_h24", "sum")).reset_index()
    by_dex["volume_share"] = by_dex.volume_h24 / by_dex.volume_h24.sum() if by_dex.volume_h24.sum() else np.nan
    by_dex["liquidity_share"] = by_dex.liquidity / by_dex.liquidity.sum() if by_dex.liquidity.sum() else np.nan
    by_dex["turnover"] = by_dex.volume_h24 / by_dex.liquidity.replace(0, np.nan)
    # coverage: per issuer, how many Solana mints have an AMM pool with >= $10k liquidity
    best = p.groupby("mint").reserve_usd.max()
    cov = pd.DataFrame({"mint": sorted(mints)})
    cov["issuer"] = cov.mint.map(issuer_of)
    cov["best_pool_liq"] = cov.mint.map(best).fillna(0)
    cov["any_pool"] = cov.mint.isin(set(p.mint))
    coverage = cov.groupby("issuer").agg(mints=("mint", "count"), with_any_pool=("any_pool", "sum"),
                                         with_10k_pool=("best_pool_liq", lambda s: int((s >= 10_000).sum())),
                                         liquidity=("best_pool_liq", "sum")).reset_index().sort_values("mints", ascending=False)
    # stock-quoted pools: base token is neither a tokenized stock nor a stable/major
    sid = lambda tid: str(tid or "").split("_", 1)[-1]  # noqa: E731
    pools["base_mint"] = pools.base_token.map(sid)
    pools["quote_mint"] = pools.quote_token.map(sid)
    q = pools[pools.quote_mint.isin(mints) & ~pools.base_mint.isin(mints) & ~pools.base_mint.isin(STABLE_OR_MAJOR_SOLANA)]
    out.update(by_dex=by_dex.sort_values("volume_h24", ascending=False), coverage=coverage,
               quote_pools=q[["pool_address", "name", "dex", "reserve_usd", "volume_h24", "quote_mint"]]
               .assign(quote=lambda x: x.quote_mint.map(dict(zip(tok.solana_mint, tok.token_symbol))))
               .sort_values("volume_h24", ascending=False),
               pools=pools.assign(issuer=pools.mint.map(issuer_of)))
    return out


def liquidity_history(d, mints: set[str]) -> pd.DataFrame:
    """Total Solana pool reserves and 24 h volume per snapshot, by DEX (our snapshots only: no CoinGecko history)."""
    ps = d.pool_series
    if ps.empty:
        return ps
    pool_mint = d.pools.set_index("pool_address").mint if len(d.pools) else pd.Series(dtype=str)
    ps = ps[ps.pool_address.map(pool_mint).isin(mints)]
    ps = ps.assign(t=pd.to_datetime(ps.t, utc=True).dt.floor("6h"))
    return ps.groupby(["t", "dex"]).agg(liquidity=("reserve_usd", "sum"), volume_h24=("volume_h24", "sum")).reset_index()


# ------------------------------------------------------------------------------------------------- venues over time / weekend
OUTLIER_X = 100  # a pool-day above this multiple of the pool's median daily volume is excluded (and listed)


def ohlcv_outliers(d) -> pd.DataFrame:
    """Pool-days whose volume exceeds OUTLIER_X times that pool's median daily volume (data glitches or one-off events
    we cannot verify). Excluded from venue and off-hours figures and published as a CSV."""
    o = d.ohlcv
    if o.empty:
        return pd.DataFrame(columns=["pool_address", "day", "v_usd", "pool_median", "multiple"])
    day = o[o.tf == "day"].copy()
    day["day"] = pd.to_datetime(day.t, utc=True).dt.date
    med = day.groupby("pool_address").v_usd.median()
    day["pool_median"] = day.pool_address.map(med)
    day["multiple"] = day.v_usd / day.pool_median.replace(0, np.nan)
    return day[(day.multiple > OUTLIER_X) & (day.v_usd > 1e6)][["pool_address", "day", "v_usd", "pool_median", "multiple"]]


def _drop_outliers(o: pd.DataFrame, out: pd.DataFrame) -> pd.DataFrame:
    if out is None or out.empty or o.empty:
        return o
    key = set(zip(out.pool_address, out.day))
    days = pd.to_datetime(o.t, utc=True).dt.date
    return o[[(a, b) not in key for a, b in zip(o.pool_address, days)]]


def venue_daily(d, pools: pd.DataFrame, outliers: pd.DataFrame | None = None) -> pd.DataFrame:
    """Daily Solana DEX volume by venue from pool OHLCV (top pools by volume), outlier pool-days excluded."""
    o = d.ohlcv
    if o.empty or pools is None or len(pools) == 0:
        return pd.DataFrame()
    o = _drop_outliers(o[(o.tf == "day") & o.pool_address.isin(pools.pool_address)], outliers)
    o = o.merge(pools[["pool_address", "dex"]], on="pool_address", how="left")
    o["d"] = pd.to_datetime(o.t, utc=True).dt.tz_convert(None).dt.normalize()
    return o.groupby(["d", "dex"]).v_usd.sum().reset_index()


def nyse_open(ts_utc: pd.Series) -> pd.Series:
    """True when the NYSE regular session (9:30-16:00 ET, 13:00 on early-close days) covers this hour bucket."""
    et = ts_utc.dt.tz_convert("America/New_York")
    day = et.dt.strftime("%Y-%m-%d")
    mins = et.dt.hour * 60 + et.dt.minute
    close = np.where(day.isin(NYSE_EARLY_CLOSE), 13 * 60, 16 * 60)
    # an hour bucket [h, h+1) counts as open if its midpoint is inside the session
    mid = mins + 30
    return (et.dt.weekday < 5) & ~day.isin(NYSE_HOLIDAYS) & (mid >= 9 * 60 + 30) & (mid < close)


def off_hours(d, pools: pd.DataFrame, weeks: int = 4, outliers: pd.DataFrame | None = None) -> dict:
    """Share of Solana tokenized-stock DEX volume traded while the NYSE is closed (hourly pool OHLCV)."""
    o = d.ohlcv
    if o.empty or pools is None or len(pools) == 0:
        return {}
    o = _drop_outliers(o[(o.tf == "hour") & o.pool_address.isin(pools.pool_address)], outliers).copy()
    if o.empty:
        return {}
    o["t"] = pd.to_datetime(o.t, utc=True)
    end = o.t.max().floor("D")
    o = o[(o.t >= end - pd.Timedelta(weeks=weeks)) & (o.t < end)]
    o["open"] = nyse_open(o.t)
    et = o.t.dt.tz_convert("America/New_York")
    o["bucket"] = np.where(o.open, "NYSE open", np.where(et.dt.weekday >= 5, "Weekend",
                           np.where(et.dt.strftime("%Y-%m-%d").isin(NYSE_HOLIDAYS), "Holiday", "Weekday overnight")))
    tot = o.v_usd.sum()
    hours = pd.date_range(end - pd.Timedelta(weeks=weeks), end, freq="h", inclusive="left", tz="UTC").to_series()
    open_h = nyse_open(hours)
    by = o.groupby("bucket").v_usd.sum()
    # hour-of-week profile (ET) for the heatmap
    prof = o.assign(dow=et.dt.weekday, hour=et.dt.hour).groupby(["dow", "hour"]).v_usd.sum().reset_index()
    prof["share"] = prof.v_usd / tot if tot else np.nan
    by_dex = o.merge(pools[["pool_address", "dex"]], on="pool_address").groupby(["dex", "open"]).v_usd.sum().unstack(fill_value=0)
    return {
        "window_start": str((end - pd.Timedelta(weeks=weeks)).date()), "window_end": str(end.date()),
        "pools": int(o.pool_address.nunique()), "total_volume": float(tot),
        "closed_share": float(o.loc[~o.open, "v_usd"].sum() / tot) if tot else None,
        "closed_hours_share": float(1 - open_h.mean()),
        "weekend_share": float(by.get("Weekend", 0) / tot) if tot else None,
        "weekend_hours_share": float((hours.dt.weekday >= 5).mean()),
        "by_bucket": {k: float(v) for k, v in by.items()},
        "profile": prof,
        "by_dex": by_dex.reset_index().rename(columns={True: "open", False: "closed"}) if len(by_dex) else pd.DataFrame(),
    }


# ------------------------------------------------------------------------------------------------- growth series
def growth_series(d, rwas: pd.DataFrame) -> pd.DataFrame:
    """Daily aggregate tokenized market cap and volume for stocks + ETFs.

    Preferred source: /rwas/{id}/market_chart (CoinGecko's aggregated onchain market, from 1 Jul 2025, key needed).
    Fallback: the sum of /coins/{id}/market_chart over issuer tokens (365 d keyless), reported with its coverage.
    """
    ids = set(rwas.rwa_id)
    if len(d.rwa_history):
        h = d.rwa_history[d.rwa_history.rwa_id.isin(ids)]
        src = "rwa_market_chart"
        key = "rwa_id"
    elif len(d.token_history):
        tk = d.tokens[d.tokens.rwa_id.isin(ids)].token_id
        h = d.token_history[d.token_history.token_id.isin(set(tk))]
        src = "coin_market_chart_sum"
        key = "token_id"
    else:
        return pd.DataFrame()
    h = h[h.d < pd.Timestamp(dt.date.today())]  # drop the partial current day
    g = h.groupby("d").agg(market_cap=("market_cap", "sum"), volume=("volume", "sum"), n=(key, "nunique")).reset_index()
    g["source"] = src
    return g


def holder_series(d, dep: pd.DataFrame, rwas: pd.DataFrame) -> pd.DataFrame:
    """Daily holder positions by network: CoinGecko holders_chart history (key) where present, else our daily snapshots."""
    dd = dep[dep.rwa_id.isin(rwas.rwa_id)][["network", "k", "issuer_name"]].drop_duplicates(["network", "k"])
    if len(d.holder_history):
        h = d.holder_history.assign(k=d.holder_history.address.map(akey))
        src = "holders_chart"
    elif len(d.holders_snaps):
        h = d.holders_snaps.assign(k=d.holders_snaps.address.map(akey))
        src = "snapshots"
    else:
        return pd.DataFrame()
    h = h.merge(dd, on=["network", "k"], how="inner")
    # Panel: one column per deployment, daily, forward-filled (charts mix weekly and daily points), zero before a
    # deployment's first observation (it did not exist or had no holders yet). Summing raw rows instead would create
    # jumps whenever a deployment's history starts or skips a day.
    h = h.assign(col=h.network + ":" + h.k)
    wide = h.pivot_table(index="d", columns="col", values="holders", aggfunc="max").sort_index()
    wide = wide.reindex(pd.date_range(wide.index.min(), wide.index.max(), freq="D")).ffill().fillna(0)
    net_of = h.drop_duplicates("col").set_index("col").network
    out = (wide.T.groupby(net_of).sum().T.stack().rename("holders").reset_index()
           .rename(columns={"level_0": "d", "col": "network"}))
    out.columns = ["d", "network", "holders"]
    out["tokens"] = out.network.map(net_of.value_counts())
    out["source"] = src
    return out


# ------------------------------------------------------------------------------------------------- venues (tickers)
def _addr_like(x: str) -> bool:
    x = str(x or "")
    return x.startswith(("0x", "0X")) or (len(x) >= 32 and x.isalnum())


def tickers(d) -> pd.DataFrame:
    """One row per ticker from /rwas/{id}/tickers?depth=true (latest sweep). DEX = base is a contract address."""
    rows = []
    for key, _, payload in (d.raw_tickers.itertuples(index=False) if len(d.raw_tickers) else []):
        rwa_id = key.rsplit(":", 1)[0]
        for t in (payload or {}).get("tickers") or []:
            mk = t.get("market") or {}
            cv = (t.get("converted_volume") or {}).get("usd")
            rows.append({"rwa_id": rwa_id, "venue": mk.get("name"), "venue_id": mk.get("identifier"),
                         "kind": "DEX" if _addr_like(t.get("base")) else "CEX", "coin_id": t.get("coin_id"),
                         "target": t.get("target_coin_id") or t.get("target"), "volume_usd": cv,
                         "depth_up_usd": t.get("cost_to_move_up_usd"), "depth_down_usd": t.get("cost_to_move_down_usd"),
                         "spread_pct": t.get("bid_ask_spread_percentage"), "anomaly": bool(t.get("is_anomaly")),
                         "stale": bool(t.get("is_stale")), "last_traded_at": t.get("last_traded_at")})
    return pd.DataFrame(rows)


def venue_summary(tk: pd.DataFrame, rwas: pd.DataFrame) -> dict:
    """CEX vs DEX share and top venues, excluding tickers CoinGecko flags as anomalous or stale."""
    if tk.empty:
        return {}
    t = tk[tk.rwa_id.isin(rwas.rwa_id)]
    ok_ = t[~t.anomaly & ~t.stale]
    vol = ok_.volume_usd.fillna(0)
    by_kind = ok_.assign(v=vol).groupby("kind").v.sum()
    venues = (ok_.assign(v=vol).groupby(["venue", "kind"]).agg(volume=("v", "sum"), tickers=("rwa_id", "count"),
                                                               assets=("rwa_id", "nunique")).reset_index()
              .sort_values("volume", ascending=False))
    venues["share"] = venues.volume / venues.volume.sum() if venues.volume.sum() else np.nan
    per = ok_.assign(v=vol).groupby("rwa_id").agg(n_venues=("venue", "nunique"), n_tickers=("venue", "count"),
                                                    dex_volume=("v", lambda s: s[ok_.loc[s.index, "kind"] == "DEX"].sum()),
                                                    total=("v", "sum")).reset_index()
    per["dex_share"] = per.dex_volume / per.total.replace(0, np.nan)
    per["venue_hhi"] = per.rwa_id.map(per_group(ok_.assign(v=vol), "rwa_id", lambda x: hhi(x.groupby("venue").v.sum())))
    return {"n_tickers": int(len(t)), "n_excluded": int(len(t) - len(ok_)),
            "excluded_volume": float(t[t.anomaly | t.stale].volume_usd.fillna(0).sum()),
            "cex_volume": float(by_kind.get("CEX", 0)), "dex_volume": float(by_kind.get("DEX", 0)),
            "dex_share": float(by_kind.get("DEX", 0) / by_kind.sum()) if by_kind.sum() else None,
            "n_venues": int(venues.venue.nunique()), "venues": venues, "per_asset": per}


# ------------------------------------------------------------------------------------------------- holder exclusions
MULTI_TOKEN_MIN = 5


def holder_exclusions(d, tokens: pd.DataFrame) -> dict:
    """Top-40 holders per Solana mint (CoinGecko top_holders) with non-owner accounts excluded:
    (1) addresses CoinGecko labels (e.g. "LP"), (2) pool addresses we know from pool snapshots,
    (3) addresses in the top 40 of >= MULTI_TOKEN_MIN different tokens (custodians, exchanges, protocols).
    Returns per-mint concentration before/after and the published exclusion list."""
    if d.raw_top_holders.empty:
        return {}
    pools = set(d.pools.pool_address) if len(d.pools) else set()
    sym = dict(zip(tokens.solana_mint, tokens.token_symbol))
    iss = dict(zip(tokens.solana_mint, tokens.issuer_name))
    rows = []
    for key, payload in d.raw_top_holders.itertuples(index=False):
        mint = key.partition(":")[2]
        for h in (((payload or {}).get("data") or {}).get("attributes") or {}).get("holders") or []:
            rows.append({"mint": mint, "rank": h.get("rank"), "address": h.get("address"), "label": h.get("label"),
                         "pct": float(h.get("percentage") or 0), "value_usd": float(h.get("value") or 0)})
    th = pd.DataFrame(rows)
    if th.empty:
        return {}
    spread = th.groupby("address").mint.nunique()
    th["n_tokens"] = th.address.map(spread)
    th["reason"] = np.select([th.label.notna(), th.address.isin(pools), th.n_tokens >= MULTI_TOKEN_MIN],
                             ["CoinGecko label: " + th.label.fillna(""), "pool address", "in top 40 of 5+ tokens"], default="")
    th["excluded"] = th.reason != ""
    per = []
    for mint, g in th.groupby("mint"):
        g = g.sort_values("rank")
        keep = g[~g.excluded]
        per.append({"mint": mint, "symbol": sym.get(mint), "issuer": iss.get(mint),
                    "top10_pct": float(g.head(10).pct.sum()), "excluded_pct": float(g[g.excluded].pct.sum()),
                    "top10_owner_pct": float(keep.head(10).pct.sum()),
                    "top10_owner_share_of_owned": float(keep.head(10).pct.sum() / max(1e-9, 100 - g[g.excluded].pct.sum()))})
    per = pd.DataFrame(per)
    excl = (th[th.excluded].groupby(["address", "reason"]).agg(tokens=("mint", "nunique"), value_usd=("value_usd", "sum"))
            .reset_index().sort_values("value_usd", ascending=False))
    return {"per_mint": per, "exclusions": excl, "n_mints": int(per.mint.nunique()),
            "median_top10": float(per.top10_pct.median()), "median_top10_owner": float(per.top10_owner_pct.median()),
            "median_excluded": float(per.excluded_pct.median())}


# ------------------------------------------------------------------------------------------------- per-share prices
def _pos(v) -> float | None:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if f > 0 and math.isfinite(f) else None


def effective_multiplier(mult, new_mult, new_at, now: dt.datetime) -> float:
    """The Token-2022 scaled-UI multiplier in force now: newMultiplier once its effective time has passed (Jupiter's
    `multiplier` field can lag a split by months), else multiplier; 1 when the token has none."""
    m, nm = _pos(mult), _pos(new_mult)
    if nm is not None and new_at:
        try:
            if dt.datetime.fromisoformat(str(new_at).replace("Z", "+00:00")) <= now:
                return nm
        except ValueError:
            pass
    return m if m is not None else 1.0


PRICE_STALE_H = 3            # CoinGecko price older than this (vs its snapshot) is not used for wallet values
JUP_STALE_H = 6              # Jupiter snapshot this much older than the latest meta run is not used
BAND_STOCK = (0.8, 1.25)     # price / listed stock price
BAND_WIDE = (0.5, 2.0)       # price / other references (pre-IPO marks, issuer medians, Jupiter)


def _in_band(p, ref, band) -> bool:
    return p is not None and ref is not None and band[0] <= p / ref <= band[1]


def share_prices(d, now: dt.datetime | None = None, pre_ipo: set | None = None) -> pd.DataFrame:
    """Per-share USD price of every Solana stock token.

    A Token-2022 scaled-UI token shows raw amount x multiplier as the wallet balance, one UI unit per share. CoinGecko
    quotes some of these tokens per share and others per raw token (a 10:1 split token at ten times the share price).
    To tell which, its price is compared with a per-share reference: the issuer's underlying stock price (Jupiter
    stockData), else Jupiter's own per-share price, else the median price of the stock's other issuer tokens that
    have no multiplier. If the price is nearer reference x multiplier than the reference, it is per token and is
    divided by the multiplier. Multipliers within 1% of 1 are taken as per share.

    `price` (used for wallet values) then takes the first price that passes the guard:
      1. CoinGecko's per-share price, if CoinGecko updated it no more than PRICE_STALE_H hours before its snapshot
         and it is within the band of the reference;
      2. Jupiter's per-share price, if Jupiter's snapshot is current (within JUP_STALE_H of its latest run) and it is
         within the band of an independent reference (the stock price, else the issuer median);
      3. the underlying stock price itself (a listed-stock token is a claim on one share), unless pre-IPO, and only
         for a token with some market price (CoinGecko or Jupiter); a token with none stays unpriced.
    The band is +-20% (0.8-1.25x) against a listed stock's price and 0.5-2x otherwise (pre-IPO marks, issuer medians).
    """
    now = now or dt.datetime.now(dt.timezone.utc)
    cols = ["mint", "token_id", "rwa_id", "multiplier", "price_quoted", "ref", "ref_source", "basis", "price_cg_share",
            "price", "price_source", "cg_age_h", "cg_stale", "cg_outlier"]
    pre_ipo = pre_ipo or set()
    own = merged_pre_ipo_tokens(d)   # folded in from a pre-IPO asset (reference/rwa_merges.csv): own price scale
    if d.tokens.empty:
        return pd.DataFrame(columns=cols)
    tok = d.tokens[d.tokens.solana_mint.notna()][["token_id", "rwa_id", "solana_mint"]]
    cg = d.token_mkt.set_index("token_id").price.to_dict() if len(d.token_mkt) else {}
    cg_age: dict = {}
    if len(d.token_mkt) and "last_updated" in d.token_mkt:
        age = (pd.to_datetime(d.token_mkt.ts, utc=True)
               - pd.to_datetime(d.token_mkt.last_updated, utc=True, errors="coerce")).dt.total_seconds() / 3600
        cg_age = dict(zip(d.token_mkt.token_id, age))
    meta = d.meta.set_index("mint") if len(d.meta) else pd.DataFrame()
    jup_fresh: set = set()
    if len(d.meta) and "ts" in d.meta:
        mts = pd.to_datetime(d.meta.ts, utc=True)
        jup_fresh = set(d.meta.mint[mts >= mts.max() - pd.Timedelta(hours=JUP_STALE_H)])

    def mget(mint, col):
        return meta[col].get(mint) if len(meta) and col in meta.columns else None

    eff = {r.solana_mint: effective_multiplier(mget(r.solana_mint, "multiplier"), mget(r.solana_mint, "new_multiplier"),
                                               mget(r.solana_mint, "new_multiplier_at"), now)
           for r in tok.itertuples()}
    # peers for the issuer-median reference: every issuer token of the asset (any chain) without a multiplier
    allt = d.tokens[["token_id", "rwa_id", "solana_mint"]].copy()
    allt["p"] = allt.token_id.map(cg)
    allt["m"] = allt.solana_mint.map(lambda x: eff.get(x, 1.0) if isinstance(x, str) else 1.0)
    peers = allt[allt.p.map(_pos).notna() & (allt.m.map(lambda m: abs(math.log(m))) < 0.01) & ~allt.token_id.isin(own)]

    rows = []
    for r in tok.itertuples():
        mint, m = r.solana_mint, eff[r.solana_mint]
        p = _pos(cg.get(r.token_id))
        stock, jup = _pos(mget(mint, "stock_price")), _pos(mget(mint, "usd_price"))
        pp = peers[(peers.rwa_id == r.rwa_id) & (peers.token_id != r.token_id)].p
        med = _pos(pp.median()) if len(pp) else None
        ref, src = next(((v, s) for v, s in ((stock, "stock"), (jup, "jupiter"), (med, "issuers")) if v), (None, None))
        basis = None
        if p is not None:
            if abs(math.log(m)) < 0.01:
                basis = "share"
            elif ref is not None:
                basis = "token" if abs(math.log(p / (ref * m))) < abs(math.log(p / ref)) else "share"
            else:
                basis = "unknown"
        cg_share = (p / m if basis == "token" else p) if p is not None else None
        listed = r.rwa_id not in pre_ipo and r.token_id not in own
        band = BAND_STOCK if (src == "stock" and listed) else BAND_WIDE
        a = cg_age.get(r.token_id)
        a = float(a) if a is not None and pd.notna(a) else None
        stale = cg_share is not None and a is not None and a > PRICE_STALE_H
        outlier = cg_share is not None and ref is not None and not _in_band(cg_share, ref, band)
        price, psrc = (cg_share, "coingecko") if cg_share is not None and not stale and not outlier else (None, None)
        if price is None and jup is not None and mint in jup_fresh:
            ind = stock or med   # an independent check: thin pools quote nonsense
            if _in_band(jup, ind, BAND_STOCK if (stock and listed) else BAND_WIDE):
                price, psrc = jup, "jupiter"
        # last resort, only for a token that has a market somewhere (a stale or off-band quote): a token with no
        # price anywhere is mostly issuer or market-maker inventory, and valuing it would inflate wallet values
        if price is None and stock is not None and listed and (p is not None or jup is not None):
            price, psrc = stock, "stock"
        rows.append({"mint": mint, "token_id": r.token_id, "rwa_id": r.rwa_id, "multiplier": m, "price_quoted": p,
                     "ref": ref, "ref_source": src, "basis": basis, "price_cg_share": cg_share, "price": price,
                     "price_source": psrc, "cg_age_h": a, "cg_stale": bool(stale), "cg_outlier": bool(outlier)})
    return pd.DataFrame(rows, columns=cols)


def share_price_summary(sp: pd.DataFrame) -> dict:
    """How many multiplier tokens CoinGecko quotes per raw token rather than per share."""
    if sp.empty:
        return {"multiplier_tokens": 0, "multiplier_tokens_quoted_per_token": 0}
    mt = sp[(sp.multiplier.map(lambda m: abs(math.log(m))) >= 0.01) & sp.basis.isin(["token", "share"])]
    has_cg = sp.price_cg_share.notna()
    return {"multiplier_tokens": int(len(mt)), "multiplier_tokens_quoted_per_token": int((mt.basis == "token").sum()),
            # the wallet price guard: where each Solana token's wallet price came from, and why CoinGecko's was refused
            "wallet_price_source": {k: int(v) for k, v in sp.price_source.fillna("none").value_counts().items()},
            "cg_prices": int(has_cg.sum()), "cg_stale": int((has_cg & sp.cg_stale).sum()),
            "cg_outlier": int((has_cg & sp.cg_outlier).sum()),
            "price_stale_h": PRICE_STALE_H, "band_stock": list(BAND_STOCK), "band_wide": list(BAND_WIDE)}


# ------------------------------------------------------------------------------------------------- issuer price gap
GAP_MIN_VOLUME = 10_000     # a token's 24 h volume (CoinGecko, all venues) before its price counts
GAP_MAX_STALE_H = 3         # a price last updated this many hours before the freshest token of the same stock is dropped


def _share_factor(sp: pd.DataFrame) -> dict:
    """token_id -> factor turning CoinGecko's quote into a price per share (1/multiplier for per-token quotes)."""
    if sp.empty:
        return {}
    t = sp[sp.basis == "token"]
    return dict(zip(t.token_id, 1 / t.multiplier))


def _gap_frame(px: pd.DataFrame, min_volume: float, max_stale_h: float) -> pd.DataFrame:
    """Keep the usable prices of one snapshot: per-share, traded, fresh, within 0.5-2x of the stock's median."""
    q = px[(px.volume.fillna(0) >= min_volume) & (px.px > 0)].copy()
    if q.empty:
        return q
    lu = pd.to_datetime(q.last_updated, utc=True, errors="coerce")
    fresh = lu.groupby(q.rwa_id).transform("max")
    q = q[lu.isna() | (fresh - lu <= pd.Timedelta(hours=max_stale_h))]
    q["med"] = q.groupby("rwa_id").px.transform("median")
    return q[(q.px / q.med).between(0.5, 2)]


def _gap_stats(q: pd.DataFrame) -> pd.DataFrame:
    g = q.groupby("rwa_id").agg(n=("px", "size"), lo=("px", "min"), hi=("px", "max"), median=("px", "median"),
                                volume=("volume", "sum"))
    g = g[g.n >= 2]
    g["gap"] = (g.hi - g.lo) / g["median"]
    return g


def issuer_gap(d, sp: pd.DataFrame, rwas: pd.DataFrame, min_volume: float = GAP_MIN_VOLUME,
               max_stale_h: float = GAP_MAX_STALE_H) -> dict:
    """The same stock from different issuers: how far apart are their prices?

    Each issuer token's CoinGecko price is turned into a price per share (Token-2022 per-token quotes divided by the
    multiplier, see share_prices). A token counts when it traded at least `min_volume` in 24 h, its price is no more
    than `max_stale_h` hours older than the freshest token of the same stock, and it is within 0.5-2x of the stock's
    median (anything further is a unit or data error, not a price). For each stock with two or more such tokens:
    gap = (dearest - cheapest) / median. "Solana" uses only tokens with a Solana mint. Pre-IPO tokens have no common
    underlying price (each issuer's SPV is its own claim), so they are reported apart from the listed stocks.
    """
    empty = {"assets": pd.DataFrame(), "tokens": pd.DataFrame(), "issuers": pd.DataFrame(), "history": [], "summary": {}}
    if d.tokens.empty or d.token_mkt.empty:
        return empty
    fac = _share_factor(sp)
    meta = rwas.set_index("rwa_id")
    tok = d.tokens[["token_id", "rwa_id", "issuer_name", "solana_mint"]].merge(
        d.token_mkt[["token_id", "price", "volume"] + (["last_updated"] if "last_updated" in d.token_mkt.columns else [])],
        on="token_id", how="inner")
    tok = tok[tok.rwa_id.isin(meta.index) & ~tok.token_id.isin(merged_pre_ipo_tokens(d))]   # own price scale
    if "last_updated" not in tok.columns:
        tok["last_updated"] = None
    tok["px"] = tok.price * tok.token_id.map(fac).fillna(1.0)
    tok["solana"] = tok.solana_mint.notna()
    tok["pre_ipo"] = tok.rwa_id.map(meta.pre_ipo).fillna(False).astype(bool)

    q = _gap_frame(tok, min_volume, max_stale_h)
    if q.empty:
        return empty
    g_all = _gap_stats(q)
    g_sol = _gap_stats(_gap_frame(tok[tok.solana], min_volume, max_stale_h))
    a = g_all.join(g_sol[["n", "gap"]].rename(columns={"n": "n_solana", "gap": "gap_solana"}), how="left")
    cheap = q.sort_values("px").groupby("rwa_id").issuer_name.first()
    dear = q.sort_values("px").groupby("rwa_id").issuer_name.last()
    a["cheapest"], a["dearest"] = cheap.reindex(a.index), dear.reindex(a.index)
    for c in ("symbol", "name", "asset_type", "pre_ipo"):
        a[c] = meta[c].reindex(a.index)
    a = a.reset_index().sort_values("volume", ascending=False)

    # per token: deviation from its stock's median of usable prices (every priced token, so stock pages can show all)
    med = q.groupby("rwa_id").px.median()
    tok["median"] = tok.rwa_id.map(med)
    tok["dev"] = tok.px / tok["median"] - 1
    tok["counted"] = tok.token_id.isin(set(q.token_id))

    # per issuer, over listed stocks it is counted in with at least one other issuer
    multi = q[q.rwa_id.isin(set(a[~a.pre_ipo.astype(bool)].rwa_id))].copy()
    multi["dev"] = multi.px / multi.med - 1
    multi["is_cheapest"] = multi.issuer_name == multi.rwa_id.map(cheap)
    multi["is_dearest"] = multi.issuer_name == multi.rwa_id.map(dear)
    iss = (multi.groupby("issuer_name").agg(stocks=("rwa_id", "nunique"), median_dev=("dev", "median"),
                                            mean_abs_dev=("dev", lambda s: s.abs().mean()),
                                            cheapest=("is_cheapest", "sum"), dearest=("is_dearest", "sum"),
                                            solana=("solana", "any"))
           .reset_index().sort_values("stocks", ascending=False))

    listed = a[~a.pre_ipo.astype(bool)]
    sol = listed[listed.n_solana.fillna(0) >= 2]
    pi = a[a.pre_ipo.astype(bool)]
    summary = {
        "min_volume": min_volume, "max_stale_h": max_stale_h,
        "stocks": int(len(listed)), "median_gap": float(listed.gap.median()) if len(listed) else None,
        "share_over_half_pct": float((listed.gap > 0.005).mean()) if len(listed) else None,
        "n_over_1pct": int((listed.gap > 0.01).sum()),
        "solana_stocks": int(len(sol)), "solana_median_gap": float(sol.gap_solana.median()) if len(sol) else None,
        "solana_n_over_1pct": int((sol.gap_solana > 0.01).sum()),
        "widest_liquid": (listed.head(30).sort_values("gap", ascending=False).iloc[0][["rwa_id", "name", "gap", "cheapest",
                          "dearest"]].to_dict() if len(listed) else None),
        "pre_ipo_stocks": int(len(pi)),
        "pre_ipo_max": (pi.sort_values("gap", ascending=False).iloc[0][["rwa_id", "name", "gap", "n"]].to_dict()
                        if len(pi) else None),
    }
    return {"assets": a, "tokens": tok, "issuers": iss, "history": issuer_gap_history(d, fac, rwas, min_volume, max_stale_h),
            "summary": summary}


def issuer_gap_history(d, fac: dict, rwas: pd.DataFrame, min_volume: float = GAP_MIN_VOLUME,
                       max_stale_h: float = GAP_MAX_STALE_H) -> list[dict]:
    """Median issuer gap of listed stocks at every /coins/markets snapshot (all issuers, and Solana tokens only).
    Today's multipliers are applied to past prices; a snapshot is one collector run (rows less than 30 min apart)."""
    h = getattr(d, "token_mkt_hist", None)
    if h is None or h.empty:
        return []
    listed = set(rwas[(~rwas.pre_ipo.astype(bool))].rwa_id)
    h = h.merge(d.tokens[["token_id", "rwa_id", "solana_mint"]], on="token_id", how="inner")
    h = h[h.rwa_id.isin(listed)].copy()
    if h.empty:
        return []
    h["ts"] = pd.to_datetime(h.ts, utc=True)
    starts = h.ts.drop_duplicates().sort_values()
    run = (starts.diff() > pd.Timedelta(minutes=30)).cumsum()
    h["run"] = h.ts.map(dict(zip(starts, run)))
    h["px"] = h.price * h.token_id.map(fac).fillna(1.0)
    out = []
    for _, s in h.groupby("run"):
        s = s.sort_values("ts").drop_duplicates("token_id", keep="last")
        ga = _gap_stats(_gap_frame(s, min_volume, max_stale_h))
        gs = _gap_stats(_gap_frame(s[s.solana_mint.notna()], min_volume, max_stale_h))
        if len(ga) < 10:
            continue
        out.append({"t": s.ts.min().isoformat(), "median_gap": float(ga.gap.median()), "stocks": int(len(ga)),
                    "solana_median_gap": float(gs.gap.median()) if len(gs) >= 5 else None, "solana_stocks": int(len(gs))})
    return out


# ------------------------------------------------------------------------------------------------- issuer control powers
# What each power lets the issuer do to a holder (labels used on the site and in the CSVs).
CONTROL_POWERS = [
    ("permanent_delegate", "Move or burn"),
    ("freeze", "Freeze a wallet"),
    ("pause", "Pause transfers"),
    ("mint", "Mint new tokens"),
    ("multiplier", "Change multiplier"),
    ("transfer_fee", "Transfer fee"),
    ("transfer_hook", "Transfer hook"),
    ("default_frozen", "Allowlist only"),
]


def control_frame(d, dep: pd.DataFrame) -> pd.DataFrame:
    """One row per Solana stock mint from the latest mint_controls payload (collector/controls.py): which powers
    the issuer holds, whether each is a plain key or program-controlled, and the mint's holders and market cap."""
    mc = getattr(d, "mint_controls", None)
    if mc is None or mc.empty or dep is None or dep.empty:
        return pd.DataFrame()
    pay = mc.payload.iloc[0] or {}
    keys = pay.get("keys") or {}
    sd = dep[dep.network == "solana"].drop_duplicates("address")
    cap = d.token_mkt.set_index("token_id").market_cap if len(d.token_mkt) else pd.Series(dtype=float)
    rows = []
    for r in sd.itertuples():
        m = (pay.get("mints") or {}).get(r.address)
        if not m:
            continue
        roles = m.get("roles") or {}
        row = {"address": r.address, "token_id": r.token_id, "rwa_id": r.rwa_id, "issuer": r.issuer_name,
               "holders": r.holders, "market_cap": cap.get(r.token_id), "program": m.get("program"),
               "paused": bool(m.get("paused")), "default_frozen": bool(m.get("default_frozen")),
               "hook_program_set": bool(m.get("hook_program_set")),
               "transfer_fee_bps": m.get("transfer_fee_bps"), "transfer_fee_next_bps": m.get("transfer_fee_next_bps"),
               "confidential": "confidential" in roles and roles["confidential"] is not None}
        for role in ("mint", "freeze", "permanent_delegate", "pause", "multiplier", "transfer_fee", "transfer_hook",
                     "metadata"):
            kid = roles.get(role)
            row[role] = kid is not None
            row[f"{role}_key"] = kid
            row[f"{role}_kind"] = (keys.get(kid) or {}).get("kind") if kid else None
        # a transfer fee only bites when its rate is above zero; a hook only when a program is set
        row["transfer_fee"] = bool(row["transfer_fee"] and ((m.get("transfer_fee_bps") or 0) > 0
                                                            or (m.get("transfer_fee_next_bps") or 0) > 0))
        rows.append(row)
    return pd.DataFrame(rows)


def _kind_label(s: pd.Series) -> str | None:
    k = set(s.dropna())
    return None if not k else ("Plain key" if k == {"key"} else "Program" if k == {"program"} else "Mixed")


def issuer_controls(d, dep: pd.DataFrame, rwas: pd.DataFrame | None = None) -> dict:
    """Issuer control powers on Solana, per issuer and over every stock-token holding.

    A power is "held" when the mint names a key for it (base mint: mint and freeze authority; Token-2022 extensions:
    permanent delegate, pausable, scaled-UI amount, transfer fee, transfer hook). A transfer fee counts only at a rate
    above zero; a transfer-hook authority with no program set is reported as a reserved power ("add a hook later").
    Key kind: a plain key is on the ed25519 curve (one signer, though that signer may itself be an MPC or hardware
    setup the chain cannot see); a program-controlled key is a PDA (a multisig vault or an issuer program).
    Holdings are wallet-token pairs (CoinGecko holder counts per mint, summed); one wallet holding two tokens counts
    twice.
    """
    if rwas is not None and len(dep):
        dep = dep[dep.rwa_id.isin(set(rwas.rwa_id))]
    f = control_frame(d, dep)
    if f.empty:
        return {"mints": pd.DataFrame(), "issuers": pd.DataFrame(), "summary": {}}
    f["holders"] = pd.to_numeric(f.holders, errors="coerce").fillna(0)
    f["market_cap"] = pd.to_numeric(f.market_cap, errors="coerce").fillna(0)
    f["hook_reserved"] = f.transfer_hook & ~f.hook_program_set
    H, C = f.holders.sum(), f.market_cap.sum()
    rows = []
    for iss, g in f.groupby("issuer"):
        h = g.holders.sum()
        row = {"issuer": iss, "mints": int(len(g)), "holders": float(h), "market_cap": float(g.market_cap.sum()),
               "token_2022": float((g.program == "token-2022").mean())}
        for p, _ in CONTROL_POWERS:
            col = "hook_program_set" if p == "transfer_hook" else p
            row[p] = float(g[col].mean())
        row["hook_reserved"] = float(g.hook_reserved.mean())
        row["paused_now"] = int(g.paused.sum())
        for p in ("mint", "freeze", "permanent_delegate", "pause"):
            held = g[g[p]]
            row[f"{p}_kind"] = _kind_label(held[f"{p}_kind"])
            row[f"{p}_keys"] = int(held[f"{p}_key"].nunique())
        fee = g.transfer_fee_bps.where(g.transfer_fee)
        row["fee_bps_min"] = float(fee.min()) if fee.notna().any() else None
        row["fee_bps_max"] = float(fee.max()) if fee.notna().any() else None
        rows.append(row)
    iss = pd.DataFrame(rows).sort_values("holders", ascending=False).reset_index(drop=True)

    def share(mask):
        return {"mints": int(mask.sum()), "holders_pct": float(f.holders[mask].sum() / H) if H else None,
                "mcap_pct": float(f.market_cap[mask].sum() / C) if C else None}

    def issuers_with(col, at=0.5):
        return iss[iss[col] >= at].issuer.tolist()
    # the widest single key (one key holding a power over the most holdings), overall and among plain keys
    def widest(plain_only: bool):
        best = None
        for p in ("permanent_delegate", "freeze", "pause", "mint"):
            g = f[f[p] & (f[f"{p}_kind"].eq("key") if plain_only else True)]
            vc = g.groupby(f"{p}_key").agg(mints=("address", "size"), holders=("holders", "sum"),
                                           issuer=("issuer", "first"), kind=(f"{p}_kind", "first"))
            if len(vc):
                top = vc.sort_values("holders", ascending=False).iloc[0]
                if best is None or top.holders > best["holders"]:
                    best = {"power": p, "mints": int(top.mints), "holders": float(top.holders), "issuer": top.issuer,
                            "kind": top.kind, "holders_pct": float(top.holders / H) if H else None}
        return best
    summary = {
        "as_of": str(d.mint_controls.ts.iloc[0]), "mints": int(len(f)), "holders": float(H), "issuers": int(len(iss)),
        "token_2022_pct": float((f.program == "token-2022").mean()),
        "permanent_delegate": share(f.permanent_delegate), "freeze": share(f.freeze), "pause": share(f.pause),
        "mint": share(f.mint), "multiplier": share(f.multiplier), "transfer_fee": share(f.transfer_fee),
        "default_frozen": share(f.default_frozen), "hook_set": share(f.hook_program_set),
        "hook_reserved": share(f.hook_reserved), "paused_now": int(f.paused.sum()),
        "issuers_delegate": issuers_with("permanent_delegate"),
        "issuers_no_delegate": iss[iss.permanent_delegate < 0.5].issuer.tolist(),
        "issuers_fee": iss[iss.transfer_fee > 0].issuer.tolist(),
        "issuers_default_frozen": issuers_with("default_frozen"),
        "fee_bps_max": float(f.transfer_fee_bps.where(f.transfer_fee).max()) if f.transfer_fee.any() else None,
        "plain_key_any": share(f.mint_kind.eq("key") | f.freeze_kind.eq("key") | f.permanent_delegate_kind.eq("key")
                               | f.pause_kind.eq("key")),
        "widest_key": widest(False), "widest_plain_key": widest(True),
    }
    cols = ["address", "token_id", "rwa_id", "issuer", "holders", "market_cap", "program", "mint", "freeze",
            "permanent_delegate", "pause", "multiplier", "transfer_fee", "transfer_fee_bps", "transfer_fee_next_bps",
            "transfer_hook", "hook_program_set", "default_frozen", "confidential", "metadata", "paused",
            "mint_kind", "freeze_kind", "permanent_delegate_kind", "pause_kind"]
    return {"mints": f[cols].copy(), "issuers": iss, "summary": summary}


# ------------------------------------------------------------------------------------------------- cost to trade
TRADE_SIZES = (100, 1_000, 10_000)


def _wmedian(v: pd.Series, w: pd.Series) -> float | None:
    """Weighted median (the value the middle holder sees); None if there are no positive weights."""
    m = v.notna() & w.notna() & (w > 0)
    if not m.any():
        return None
    o = np.argsort(v[m].to_numpy())
    vv, ww = v[m].to_numpy()[o], w[m].to_numpy()[o]
    return float(vv[np.searchsorted(np.cumsum(ww), ww.sum() / 2)])


def _cost_median(cost: pd.Series, w: pd.Series | None = None) -> float | None:
    """Median round-trip cost where "no route" counts as worse than any cost; None if the median token has no route."""
    c = cost.astype(float).fillna(np.inf)
    v = float(c.median()) if w is None else _wmedian(c, w)
    return None if v is None or not np.isfinite(v) else v


def trade_costs(d, dep: pd.DataFrame, rwas: pd.DataFrame, pools: pd.DataFrame | None = None) -> dict:
    """What a round trip costs on Solana at $100, $1,000 and $10,000 (collector/quotes.py: Jupiter quotes).

    cost = 1 - USDC back / USDC in, buying the token with USDC and selling the same tokens straight back, at the
    route Jupiter quotes (every Solana venue it routes through: AMMs, CLMMs, order books, prop AMMs). It includes
    pool fees and price impact on both legs; not Solana network fees or any front-end fee. A size with no route
    (or skipped because a smaller size already cost more than 25%) counts as "no route" at that size. Holder-
    weighted medians weight each sampled mint by its holder count: the cost the typical holder's token faces. In every
    median "no route" ranks as worse than any cost, so a median that lands on it is reported as None (no route).
    """
    empty = {"mints": pd.DataFrame(), "long": pd.DataFrame(), "issuers": pd.DataFrame(), "venues": pd.DataFrame(),
             "summary": {}}
    qq = getattr(d, "quotes", None)
    if qq is None or qq.empty or dep is None or dep.empty:
        return empty
    pay = qq.payload.iloc[0] or {}
    sizes = pay.get("sizes") or list(TRADE_SIZES)
    sd = dep[(dep.network == "solana") & dep.rwa_id.isin(set(rwas.rwa_id))].drop_duplicates("address")
    meta = sd.set_index("address")
    sym = rwas.set_index("rwa_id").symbol
    best = pools.groupby("mint").reserve_usd.max() if pools is not None and len(pools) else pd.Series(dtype=float)
    long_rows, venue_rows = [], []
    for r in pay.get("mints") or []:
        mint = r.get("mint")
        if mint not in meta.index:
            continue
        m = meta.loc[mint]
        legs = {int(leg["usd"]): leg for leg in r.get("legs") or []}
        for usd in sizes:
            leg = legs.get(int(usd)) or {}
            st = leg.get("status") or ("ok" if leg.get("route") else "no_route" if leg else "skipped")
            if st == "error":
                continue   # unknown, not "no route"
            long_rows.append({"mint": mint, "rwa_id": m.rwa_id, "symbol": sym.get(m.rwa_id), "issuer": m.issuer_name,
                              "token_id": m.token_id, "holders": m.holders, "usd": int(usd),
                              "route": st == "ok", "cost": leg.get("cost") if st == "ok" else None,
                              "buy_venues": ", ".join(leg.get("buy_venues") or []),
                              "hops": leg.get("buy_hops")})
            if st == "ok":
                for v in leg.get("buy_venues") or []:
                    venue_rows.append({"usd": int(usd), "venue": v, "mint": mint, "holders": m.holders})
    lg = pd.DataFrame(long_rows)
    if lg.empty:
        return empty
    lg["holders"] = pd.to_numeric(lg.holders, errors="coerce").fillna(0)
    lg["best_pool"] = lg.mint.map(best)
    # wide: one row per mint, cost at each size
    wide = lg.pivot_table(index="mint", columns="usd", values="cost", aggfunc="first")
    wide.columns = [f"cost_{c}" for c in wide.columns]
    mints = (lg.drop_duplicates("mint")[["mint", "rwa_id", "symbol", "issuer", "token_id", "holders", "best_pool"]]
             .merge(wide.reset_index(), on="mint", how="left").sort_values("holders", ascending=False))
    rows = []
    for (iss, usd), g in lg.groupby(["issuer", "usd"]):
        rows.append({"issuer": iss, "usd": int(usd), "quoted": int(len(g)), "routed": float(g.route.mean()),
                     "median": _cost_median(g.cost), "holder_median": _cost_median(g.cost, g.holders),
                     "under_1pct": float((g.cost <= 0.01).mean())})
    iss = pd.DataFrame(rows)
    # one row per issuer: median cost and route share at each size
    iw = iss.pivot_table(index="issuer", columns="usd", values=["median", "holder_median", "routed", "under_1pct"],
                         aggfunc="first")
    iw.columns = [f"{a}_{b}" for a, b in iw.columns]
    iw = iw.reset_index().merge(lg.groupby("issuer").agg(quoted=("mint", "nunique"), holders=("holders", "sum"))
                                .reset_index(), on="issuer").sort_values("holders", ascending=False)
    ven = pd.DataFrame(venue_rows)
    venues = (ven.groupby(["usd", "venue"]).agg(mints=("mint", "nunique"), holders=("holders", "sum")).reset_index()
              .sort_values(["usd", "mints"], ascending=[True, False])) if len(ven) else pd.DataFrame()
    k1 = lg[lg.usd == 1_000]
    nopool = k1[k1.best_pool.fillna(0) < 10_000]
    by_size = {}
    for usd, g in lg.groupby("usd"):
        by_size[str(int(usd))] = {"quoted": int(len(g)), "routed": float(g.route.mean()),
                                  "median": _cost_median(g.cost), "holder_median": _cost_median(g.cost, g.holders),
                                  "under_1pct": float((g.cost <= 0.01).mean()),
                                  "over_5pct_or_none": float(((g.cost > 0.05) | ~g.route).mean())}
    summary = {
        "as_of": pay.get("as_of"), "sizes": [int(s) for s in sizes], "mints": int(lg.mint.nunique()),
        "holders_covered": float(mints.holders.sum()),
        "holders_pct": float(mints.holders.sum() / pd.to_numeric(sd.holders, errors="coerce").fillna(0).sum())
                       if len(sd) else None,
        "by_size": by_size,
        # mints without a $10k pool that still round-trip $1k for 1% or less: liquidity pool reserves don't show
        "no_10k_pool": int(len(nopool)), "no_10k_pool_under_1pct": int((nopool.cost <= 0.01).sum()),
        "with_10k_pool": int(len(k1) - len(nopool)),
        "cheapest_1k": (k1.dropna(subset=["cost"]).sort_values("cost").iloc[0][["symbol", "issuer", "cost"]].to_dict()
                        if k1.cost.notna().any() else None),
        "top_venue_1k": (venues[venues.usd == 1_000].iloc[0][["venue", "mints"]].to_dict()
                         if len(venues) and (venues.usd == 1_000).any() else None),
        "min_holders": pay.get("min_holders"), "per_issuer": pay.get("per_issuer"),
    }
    return {"mints": mints, "long": lg, "issuers": iw, "venues": venues, "summary": summary}


# ------------------------------------------------------------------------------------------------- perps: funding and basis
# Venues whose perps settle onchain (exchange ids as CoinGecko names them); the rest are centralised exchanges.
PERP_ONCHAIN = {"hyperliquid", "aster", "lighter", "robinhood-chain-lighter-futures", "variational-omni", "edgex",
                "grvt_futures", "phoenix", "pacifica", "gmx-perpetuals-v2-solana", "gmx-perpetuals-v2-arbitrum",
                "gmx-perpetuals-v2-avalanche", "apex-omni", "paradex", "extended", "dydx_chain",
                "orderly_network_derivatives_evm", "aevo", "gtrade-arbitrum", "gtrade-base", "gtrade-polygon",
                "synthetix-perps", "injective_futures", "derive-futures", "drift_protocol"}
PERP_SOLANA = {"phoenix", "pacifica", "gmx-perpetuals-v2-solana", "drift_protocol"}
# Funding interval, hours, only where it is fixed and documented; funding is annualised only for these venues.
PERP_FUNDING_HOURS = {"hyperliquid": 1}
PERP_MAX_PREMIUM = 0.2   # |last / index - 1| above this is a broken ticker (stale index, unit mismatch), not a basis


def perp_frame(d, rwas: pd.DataFrame) -> pd.DataFrame:
    """Latest perp tickers on stock and ETF underlyings (collector/perps.py), one row per venue ticker."""
    pl = getattr(d, "perps_latest", None)
    if pl is None or pl.empty:
        return pd.DataFrame()
    pay = pl.payload.iloc[0] or {}
    t = pd.DataFrame(pay.get("tickers") or [])
    if t.empty:
        return t
    names = {v["ex"]: v.get("name") for v in pay.get("venues") or []}
    t = t[t.rwa_id.isin(set(rwas.rwa_id)) & (t["last"] > 0) & (t["index"] > 0)].copy()
    t["premium"] = t["last"] / t["index"] - 1
    t = t[t.premium.abs() <= PERP_MAX_PREMIUM]
    t["oi"] = t.oi.fillna(0)
    t["volume"] = t.volume.fillna(0)
    t["funding"] = t.funding / 100            # CoinGecko reports percent per funding interval
    t["venue"] = t.ex.map(lambda e: (names.get(e) or e).replace(" (Futures)", "").replace(" Futures", ""))
    t["onchain"] = t.ex.isin(PERP_ONCHAIN)
    t["solana"] = t.ex.isin(PERP_SOLANA)
    t["funding_apr"] = t.apply(lambda r: r.funding * 24 / PERP_FUNDING_HOURS[r.ex] * 365
                               if r.ex in PERP_FUNDING_HOURS and pd.notna(r.funding) else np.nan, axis=1)
    t["ts"] = pl.ts.iloc[0]
    return t


def _oiw(v: pd.Series, w: pd.Series) -> float | None:
    m = v.notna() & (w > 0)
    return float((v[m] * w[m]).sum() / w[m].sum()) if m.any() else None


def perp_funding(d, rwas: pd.DataFrame, spot: pd.DataFrame | None = None) -> dict:
    """Perps on the same stocks: open interest, basis (perp price against its index) and funding, per stock and venue.

    premium = last / index - 1 per venue ticker (positive: the perp trades above the venue's index price, longs pay
    up); stock figures weight venues by open interest. Funding is the venue's reported rate per funding interval;
    venues fund at different intervals (1 to 8 hours), so funding is only annualised where the interval is fixed and
    documented (Hyperliquid, hourly). spot_vs_perp compares the median Solana issuer-token price per share (tokens that
    count in the issuer price gap: traded, fresh) with the OI-weighted perp price; the two come from different CoinGecko
    snapshots up to a few hours apart.
    """
    empty = {"stocks": pd.DataFrame(), "venues": pd.DataFrame(), "tickers": pd.DataFrame(), "history": [], "summary": {}}
    t = perp_frame(d, rwas)
    if t.empty:
        return empty
    meta = rwas.set_index("rwa_id")
    rows = []
    for rid, g in t.groupby("rwa_id"):
        hl = g[g.funding_apr.notna()]
        rows.append({"rwa_id": rid, "symbol": meta.symbol.get(rid), "name": meta.name.get(rid),
                     "venues": int(g.ex.nunique()), "tickers": int(len(g)),   # a venue can list a stock twice
                     "oi": float(g.oi.sum()), "volume": float(g.volume.sum()),
                     "premium": _oiw(g.premium, g.oi), "perp_price": _oiw(g["last"], g.oi) or float(g["last"].median()),
                     "index": float(g["index"].median()),
                     "funding_live_share": float(g.oi[g.funding.fillna(0) != 0].sum() / g.oi.sum()) if g.oi.sum() else None,
                     "hl_funding_apr": _oiw(hl.funding_apr, hl.oi.where(hl.oi > 0, 1)) if len(hl) else None,
                     "onchain_oi_share": float(g.oi[g.onchain].sum() / g.oi.sum()) if g.oi.sum() else None,
                     "solana_venues": int(g.solana.sum()),
                     "tokenized_volume": meta.volume.get(rid), "tokenized_mcap": meta.market_cap.get(rid),
                     "pre_ipo": bool(meta.pre_ipo.get(rid)) if "pre_ipo" in meta else False})
    st = pd.DataFrame(rows)
    if spot is not None and len(spot):
        st["solana_spot"] = st.rwa_id.map(spot)
        st["spot_vs_perp"] = st.solana_spot / st.perp_price - 1
    else:
        st[["solana_spot", "spot_vs_perp"]] = np.nan
    st = st.sort_values("oi", ascending=False).reset_index(drop=True)
    ven = (t.groupby(["ex", "venue", "onchain", "solana"])
           .agg(stocks=("rwa_id", "nunique"), oi=("oi", "sum"), volume=("volume", "sum"),
                funding_live=("funding", lambda s: float((s.fillna(0) != 0).mean())))
           .reset_index().sort_values("oi", ascending=False))
    ven["premium"] = ven.ex.map({e: _oiw(g.premium, g.oi) for e, g in t.groupby("ex")})
    OI = t.oi.sum()
    sv = st.dropna(subset=["spot_vs_perp"])
    sv = sv[~sv.pre_ipo.astype(bool)]
    ts = pd.Timestamp(t.ts.iloc[0])
    summary = {
        "as_of": ts.isoformat(), "nyse_open": bool(nyse_open(pd.Series([ts.tz_convert("UTC") if ts.tzinfo else ts.tz_localize("UTC")])).iloc[0]),
        "stocks": int(st.rwa_id.nunique()), "tickers": int(len(t)), "venues": int(t.ex.nunique()),
        "oi": float(OI), "volume": float(t.volume.sum()),
        "onchain_oi_share": float(t.oi[t.onchain].sum() / OI) if OI else None,
        "onchain_venues": int(t[t.onchain].ex.nunique()),
        "solana_tickers": int(t.solana.sum()), "solana_oi": float(t.oi[t.solana].sum()),
        "solana_venues": sorted(t[t.solana].venue.unique().tolist()),
        "premium_oiw": _oiw(t.premium, t.oi),
        "premium_abs_median": float(st.premium.abs().median()) if st.premium.notna().any() else None,
        "funding_live_share": float(t.oi[t.funding.fillna(0) != 0].sum() / OI) if OI else None,
        "hl_funding_apr": _oiw(t.funding_apr, t.oi.where(t.oi > 0, 1)) if t.funding_apr.notna().any() else None,
        "hl_stocks": int(t[t.funding_apr.notna()].rwa_id.nunique()),
        "spot_vs_perp_n": int(len(sv)),
        "spot_vs_perp_median": float(sv.spot_vs_perp.median()) if len(sv) else None,
        "spot_vs_perp_abs_median": float(sv.spot_vs_perp.abs().median()) if len(sv) else None,
        "top": (st.iloc[0][["rwa_id", "name", "venues", "oi"]].to_dict() if len(st) else None),
        "oi_over_tokenized_mcap": (float(OI / st.tokenized_mcap.fillna(0).sum()) if st.tokenized_mcap.fillna(0).sum() else None),
    }
    return {"stocks": st, "venues": ven, "tickers": t, "history": perp_history(d, rwas), "summary": summary}


def perp_history(d, rwas: pd.DataFrame) -> list[dict]:
    """Per perp sweep: total OI on stock and ETF underlyings, OI-weighted premium, and the share of OI whose venue
    was charging non-zero funding (venues often stop funding while the underlying market is closed)."""
    h = getattr(d, "perps_runs", None)
    if h is None or h.empty:
        return []
    h = h[h.rwa_id.isin(set(rwas.rwa_id))]
    out = []
    for ts, g in h.groupby("ts"):
        oi = g.oi.sum()
        if not oi:
            continue
        t = pd.Timestamp(ts)
        out.append({"t": t.isoformat(), "oi": float(oi), "premium": float(g.oi_premium.sum() / oi),
                    "funding_live_share": float(g.oi_funding_live.fillna(0).sum() / oi),
                    "nyse_open": bool(nyse_open(pd.Series([t.tz_convert("UTC") if t.tzinfo else t.tz_localize("UTC")])).iloc[0])})
    return sorted(out, key=lambda r: r["t"])


# ------------------------------------------------------------------------------------------------- premium by NYSE session
SESSIONS = ["Regular", "Pre-market", "After-hours", "Overnight", "Weekend"]
PREMIUM_MIN_LIQ = 10_000     # Jupiter liquidity, USD: thinner tokens quote noise
PREMIUM_MAX = 0.25           # |premium| above this is a broken price or reference, not a premium


def nyse_session(ts_utc: pd.Series) -> pd.Series:
    """NYSE session for each UTC timestamp (US/Eastern): Regular 9:30-16:00 (13:00 on early-close days), Pre-market
    4:00-9:30, After-hours to 20:00, Overnight from 20:00 to 4:00 between trading days (Sunday 20:00 on), Weekend
    from Friday 20:00 to Sunday 20:00 and on NYSE holidays."""
    et = ts_utc.dt.tz_convert("America/New_York")
    day = et.dt.strftime("%Y-%m-%d")
    wd = et.dt.weekday
    m = et.dt.hour * 60 + et.dt.minute
    close = np.where(day.isin(NYSE_EARLY_CLOSE), 13 * 60, 16 * 60)
    trading = (wd < 5) & ~day.isin(NYSE_HOLIDAYS)
    out = np.full(len(et), "Weekend", dtype=object)
    out[trading & (m >= 4 * 60) & (m < 9 * 60 + 30)] = "Pre-market"
    out[trading & (m >= 9 * 60 + 30) & (m < close)] = "Regular"
    out[trading & (m >= close) & (m < 20 * 60)] = "After-hours"
    # nights: after 20:00 when the next day trades (Mon-Thu, and Sunday), before 4:00 when the day trades (Tue-Fri, Mon)
    nxt = (et + pd.Timedelta(days=1)).dt.strftime("%Y-%m-%d")
    next_trades = ((wd <= 3) | (wd == 6)) & ~nxt.isin(NYSE_HOLIDAYS)
    out[(m >= 20 * 60) & next_trades] = "Overnight"
    out[trading & (m < 4 * 60)] = "Overnight"
    return pd.Series(out, index=ts_utc.index)


def premium_sessions(d, rwas: pd.DataFrame) -> dict:
    """Solana stock tokens' price against the underlying stock price, by NYSE session.

    premium = Jupiter's USD price per share / the underlying stock price Jupiter shows from the issuer (stockData)
    - 1, for every hourly meta snapshot of each mint with Jupiter liquidity >= $10k. The issuer's stock price follows
    pre-market, after-hours and overnight trading and stops moving from Friday night to Sunday night, so weekend
    premiums are measured against Friday's last price. Per session: the median premium and the median absolute premium
    over every token-hour, and the same per issuer.
    """
    empty = {"sessions": pd.DataFrame(), "issuers": pd.DataFrame(), "series": [], "latest": pd.DataFrame(), "summary": {}}
    h = getattr(d, "meta_hist", None)
    if h is None or h.empty:
        return empty
    tok = d.tokens[d.tokens.solana_mint.notna() & d.tokens.rwa_id.isin(rwas.rwa_id)
                   & ~d.tokens.token_id.isin(merged_pre_ipo_tokens(d))][["solana_mint", "rwa_id", "issuer_name"]]
    tok = tok.drop_duplicates("solana_mint")
    pi = set(rwas[rwas.pre_ipo.astype(bool)].rwa_id) if "pre_ipo" in rwas else set()
    f = h.merge(tok, left_on="mint", right_on="solana_mint", how="inner")
    f = f[~f.rwa_id.isin(pi)].copy()           # pre-IPO "stock prices" are issuer marks, not a market
    if f.empty:
        return empty
    f["ts"] = pd.to_datetime(f.ts, utc=True)
    f["premium"] = f.usd_price / f.stock_price - 1
    f = f[f.premium.abs() <= PREMIUM_MAX]
    f["run"] = f.ts.dt.floor("h")
    f = f.sort_values("ts").drop_duplicates(["mint", "run"], keep="last")   # one observation per token-hour
    f["session"] = nyse_session(f.run)

    def stats(g):
        return {"obs": int(len(g)), "hours": int(g.run.nunique()), "tokens": int(g.mint.nunique()),
                "median": float(g.premium.median()), "abs_median": float(g.premium.abs().median()),
                "share_above": float((g.premium > 0).mean()), "p90_abs": float(g.premium.abs().quantile(0.9))}
    ses = pd.DataFrame([{"session": s, **stats(g)} for s, g in f.groupby("session")])
    ses["order"] = ses.session.map({s: i for i, s in enumerate(SESSIONS)})
    ses = ses.sort_values("order").drop(columns="order")
    iss = pd.DataFrame([{"issuer": i, "session": s, **stats(g)} for (i, s), g in f.groupby(["issuer_name", "session"])])
    series = []
    for run, g in f.groupby("run"):
        row = {"t": run.isoformat(), "session": g.session.iloc[0], "median": float(g.premium.median()),
               "abs_median": float(g.premium.abs().median()), "tokens": int(g.mint.nunique())}
        for i, gi in g.groupby("issuer_name"):
            if gi.mint.nunique() >= 5:
                row[i] = float(gi.premium.median())
        series.append(row)
    last = f[f.run == f.run.max()]
    by = ses.set_index("session")

    def get(s, k):
        return float(by.loc[s, k]) if s in by.index else None
    reg, wk = get("Regular", "abs_median"), get("Weekend", "abs_median")
    summary = {
        "from": f.ts.min().isoformat(), "to": f.ts.max().isoformat(), "hours": int(f.run.nunique()),
        "tokens": int(f.mint.nunique()), "obs": int(len(f)), "min_liquidity": PREMIUM_MIN_LIQ,
        "regular_abs": reg, "weekend_abs": wk, "weekend_x_regular": (wk / reg) if reg and wk else None,
        "regular_median": get("Regular", "median"), "weekend_median": get("Weekend", "median"),
        "sessions_seen": ses.session.tolist(),
        "latest_session": last.session.iloc[0] if len(last) else None,
        "latest_median": float(last.premium.median()) if len(last) else None,
        "latest_abs": float(last.premium.abs().median()) if len(last) else None,
    }
    latest = (last.groupby("rwa_id").premium.median().rename("premium").reset_index()
              .merge(rwas[["rwa_id", "symbol", "name"]], on="rwa_id", how="left"))
    return {"sessions": ses, "issuers": iss, "series": series, "latest": latest, "summary": summary, "frame": f}


# ------------------------------------------------------------------------------------------------- gold context
def gold_context(d, dep: pd.DataFrame, rwas: pd.DataFrame) -> dict:
    """Gold on Solana, as context (commodities stay out of the headline figures): tokens of physical gold (CoinGecko
    asset_type commodity, the "gold" asset) against tokens of gold ETFs (ETFs whose name says gold, excluding miners).
    Holders, 24 h DEX volume and DEX liquidity per Solana mint are CoinGecko's onchain token figures (the same as for
    stock tokens); the all-chain share uses every chain deployment of the physical-gold asset."""
    if dep is None or dep.empty or d.markets.empty:
        return {"tokens": pd.DataFrame(), "summary": {}}
    m = d.markets
    phys = set(m[m.asset_type == "commodity"].rwa_id) & set(m[m.name.str.contains("gold", case=False)].rwa_id)
    etf = rwas[(rwas.asset_type == "etf") & rwas.name.str.contains("gold", case=False)
               & ~rwas.name.str.contains("miner", case=False)]
    etf_ids = set(etf.rwa_id)
    sym = dict(zip(d.tokens.token_id, d.tokens.token_symbol)) if "token_symbol" in d.tokens else {}
    sd = dep[(dep.network == "solana") & dep.rwa_id.isin(phys | etf_ids)].drop_duplicates("address").copy()
    if sd.empty:
        return {"tokens": pd.DataFrame(), "summary": {}}
    sd["kind"] = np.where(sd.rwa_id.isin(phys), "Physical gold", "Gold ETF")
    sd["symbol"] = sd.token_id.map(sym).fillna(sd.token_id)
    for c in ("holders", "volume_h24", "reserve_usd"):
        sd[c] = pd.to_numeric(sd[c], errors="coerce")
    tok = (sd[["symbol", "issuer_name", "kind", "rwa_id", "address", "holders", "volume_h24", "reserve_usd"]]
           .rename(columns={"issuer_name": "issuer", "address": "mint", "volume_h24": "volume", "reserve_usd": "liquidity"})
           .sort_values("holders", ascending=False).reset_index(drop=True))
    tok = tok[tok.holders.fillna(0) > 0]
    by = tok.groupby("kind").agg(tokens=("mint", "size"), holders=("holders", "sum"), volume=("volume", "sum"),
                                 liquidity=("liquidity", "sum"))
    allg = dep[dep.rwa_id.isin(phys)].copy()
    for c in ("holders", "volume_h24"):
        allg[c] = pd.to_numeric(allg[c], errors="coerce").fillna(0)
    sol = allg[allg.network == "solana"]

    def kv(kind, col):
        return float(by.loc[kind, col]) if kind in by.index else 0.0
    ph, eh = kv("Physical gold", "holders"), kv("Gold ETF", "holders")
    top_e = tok[tok.kind == "Gold ETF"].head(1)
    summary = {
        "physical_tokens": int(kv("Physical gold", "tokens")), "physical_holders": ph,
        "physical_volume": kv("Physical gold", "volume"), "physical_liquidity": kv("Physical gold", "liquidity"),
        "etf_tokens": int(kv("Gold ETF", "tokens")), "etf_holders": eh, "etf_volume": kv("Gold ETF", "volume"),
        "etf_liquidity": kv("Gold ETF", "liquidity"), "etf_x_physical_holders": (eh / ph) if ph else None,
        "top_etf": top_e.iloc[0][["symbol", "issuer", "holders", "volume", "liquidity"]].to_dict() if len(top_e) else None,
        "physical_mcap_all_chains": float(m[m.rwa_id.isin(phys)].market_cap.sum()),
        "solana_share_physical_holders": float(sol.holders.sum() / allg.holders.sum()) if allg.holders.sum() else None,
        "solana_share_physical_volume": float(sol.volume_h24.sum() / allg.volume_h24.sum()) if allg.volume_h24.sum() else None,
    }
    return {"tokens": tok, "summary": summary}
