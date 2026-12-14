"""Tokenized stocks in Solana DeFi lending (collector/defi.py): how much is deposited, borrowed against, and at what rates.

Three measures, in USD, per protocol, market and stock token:

* supplied: stock tokens deposited in the protocol. On Kamino a stock reserve can also be lent out, so this is the
  reserve's total supply; on Jupiter Lend and Loopscale a stock is collateral only.
* borrowed_against: stablecoins (or other assets) borrowed with the stock as collateral. Jupiter Lend vaults and
  Loopscale's per-collateral history give it per stock. Kamino reports borrowing per market, not per collateral, so
  each market's debt is split across its collateral by borrowing power (deposits x max LTV); in the stock markets
  nearly all collateral is stocks, so the market total is close to exact and the split per stock is an estimate.
* stock_borrowed: stock tokens themselves borrowed (Kamino only), e.g. to short.

Rates are APYs as fractions: borrow_apy is what borrowers pay on debt backed by stocks; lend_apy is what lenders of
that debt asset earn (Kamino: the debt reserve's supply APY in the same market; Jupiter Lend: the Earn rate of the debt
token, including rewards; Loopscale: the loan rate, which its fixed-rate lenders receive before Loopscale's fee);
supply_apy is what depositing the stock token itself earns.
"""
from __future__ import annotations

import pandas as pd

PROTOCOLS = {"kamino": "Kamino", "jupiter": "Jupiter Lend", "loopscale": "Loopscale"}
RATE_MIN_DEBT_USD = 50_000   # history: rates shown once this much is borrowed against stocks on the protocol
LENDING_UTILIZATION = 0.2   # a Kamino reserve borrowed above this is a lending asset, not collateral, in the split


def _wavg(v: pd.Series, w: pd.Series) -> float | None:
    m = v.notna() & w.notna() & (w > 0)
    return float((v[m] * w[m]).sum() / w[m].sum()) if m.any() and w[m].sum() > 0 else None


def _info(mint_info: dict, mint: str, fallback: str | None = None) -> dict:
    i = mint_info.get(mint) or {}
    return {"mint": mint, "symbol": fallback or i.get("token_symbol"), "rwa_id": i.get("rwa_id"), "name": i.get("name"),
            "issuer": i.get("issuer"), "asset_type": i.get("asset_type")}


# ------------------------------------------------------------------------------------------------- Kamino
def kamino_rows(k: dict | None, stock_mints: set[str], mint_info: dict) -> tuple[list[dict], list[dict]]:
    """(market rows, per-token rows) for Kamino's markets that hold a stock."""
    markets, toks = [], []
    for m in (k or {}).get("markets") or []:
        rs = pd.DataFrame(m["reserves"])
        if rs.empty:
            continue
        for c in ("supply_usd", "borrow_usd", "max_ltv", "supply_apy", "borrow_apy"):
            rs[c] = pd.to_numeric(rs[c], errors="coerce")
        rs["stock"] = rs.mint.isin(stock_mints)
        rs["util"] = (rs.borrow_usd / rs.supply_usd).where(rs.supply_usd > 0)
        debt = rs[~rs.stock & (rs.borrow_usd > 0)]
        coll = rs[(rs.max_ltv > 0) & (rs.stock | ~(rs.util.fillna(0) > LENDING_UTILIZATION))]
        coll = coll.assign(power=coll.supply_usd * coll.max_ltv)
        stock_power = coll[coll.stock].power.sum()
        total_power = coll.power.sum()
        debt_usd = float(debt.borrow_usd.sum())
        stock_share = stock_power / total_power if total_power > 0 else None
        st = rs[rs.stock]
        markets.append({
            "protocol": "kamino", "venue": m["name"], "address": m["market"], "curated": m.get("curated"),
            "collateral": ", ".join(st.sort_values("supply_usd", ascending=False).symbol.astype(str)),
            "debt_asset": ", ".join(debt.sort_values("borrow_usd", ascending=False).symbol.astype(str)),
            "supplied_usd": float(st.supply_usd.sum()), "stock_borrowed_usd": float(st.borrow_usd.sum()),
            "borrowed_against_usd": debt_usd * stock_share if stock_share is not None else None,
            "market_debt_usd": debt_usd, "stock_collateral_share": stock_share,
            "borrow_apy": _wavg(debt.borrow_apy, debt.borrow_usd), "lend_apy": _wavg(debt.supply_apy, debt.borrow_usd),
            "supply_apy": _wavg(st.supply_apy, st.supply_usd), "max_ltv": float(st.max_ltv.max()) if len(st) else None,
            "debt_available_usd": float((debt.supply_usd - debt.borrow_usd).clip(lower=0).sum()),
            "utilization": float(debt.borrow_usd.sum() / debt.supply_usd.sum()) if debt.supply_usd.sum() > 0 else None,
            "tokens": int((st.supply_usd >= 1000).sum()),
        })
        for r in st.itertuples():
            share = (r.supply_usd * r.max_ltv / total_power) if total_power > 0 and r.max_ltv > 0 else 0.0
            toks.append({**_info(mint_info, r.mint, r.symbol), "protocol": "kamino", "venue": m["name"],
                         "supplied_usd": r.supply_usd, "stock_borrowed_usd": r.borrow_usd,
                         "borrowed_against_usd": debt_usd * share, "borrowed_against_estimated": True,
                         "supply_apy": r.supply_apy, "stock_borrow_apy": r.borrow_apy,
                         "borrow_apy": _wavg(debt.borrow_apy, debt.borrow_usd), "lend_apy": _wavg(debt.supply_apy, debt.borrow_usd),
                         "max_ltv": r.max_ltv, "debt_asset": markets[-1]["debt_asset"]})
    return markets, toks


# ------------------------------------------------------------------------------------------------- Jupiter Lend
def _jup_collateral_usd(v: dict) -> float | None:
    """Collateral at the vault's own oracle (debt units per collateral token, multiplier included) x debt-token price;
    falls back to the token price x its scaled-UI multiplier."""
    c, b, s = v.get("collateral"), v.get("borrow_token") or {}, v.get("supply_token") or {}
    if c is None:
        return None
    if v.get("oracle_price") and b.get("price"):
        return c * v["oracle_price"] * b["price"]
    mult = s.get("multiplier") or 1.0
    return c * mult * (s.get("price") or 0) or None


def jupiter_rows(j: dict | None, stock_mints: set[str], mint_info: dict) -> tuple[list[dict], list[dict]]:
    earn = {e["mint"]: e for e in (j or {}).get("earn") or []}
    markets, toks = [], []
    for v in (j or {}).get("vaults") or []:
        s, b = v["supply_token"], v["borrow_token"]
        if s["mint"] not in stock_mints:
            continue   # a vault lending out a stock (none today) would be a stock borrow; not modelled
        coll = _jup_collateral_usd(v)
        debt = (v.get("debt") or 0) * (b.get("price") or 1.0)
        e = earn.get(b["mint"]) or {}
        row = {"protocol": "jupiter", "venue": f"{s['symbol']} / {b['symbol']} vault", "address": v.get("address"),
               "collateral": s["symbol"], "debt_asset": b["symbol"], "supplied_usd": coll, "stock_borrowed_usd": 0.0,
               "borrowed_against_usd": debt, "market_debt_usd": debt, "stock_collateral_share": 1.0,
               "borrow_apy": v.get("borrow_rate"), "lend_apy": e.get("total_rate"), "supply_apy": v.get("supply_rate"),
               "max_ltv": v.get("collateral_factor"), "liquidation_threshold": v.get("liquidation_threshold"),
               "debt_available_usd": (v.get("borrowable") or 0) * (b.get("price") or 1.0),
               "utilization": debt / coll if coll else None, "positions": v.get("positions"), "tokens": 1}
        markets.append(row)
        toks.append({**_info(mint_info, s["mint"], s["symbol"]), "protocol": "jupiter", "venue": row["venue"],
                     "supplied_usd": coll, "stock_borrowed_usd": 0.0, "borrowed_against_usd": debt,
                     "borrowed_against_estimated": False, "supply_apy": v.get("supply_rate"), "stock_borrow_apy": None,
                     "borrow_apy": v.get("borrow_rate"), "lend_apy": e.get("total_rate"), "max_ltv": v.get("collateral_factor"),
                     "debt_asset": b["symbol"], "positions": v.get("positions")})
    return markets, toks


# ------------------------------------------------------------------------------------------------- Loopscale
def _ls_daily(pts: list[dict]) -> pd.DataFrame:
    """Loopscale points (newest first, some intraday) -> one row per UTC day, the last of each day."""
    if not pts:
        return pd.DataFrame()
    f = pd.DataFrame(pts)
    f["t"] = pd.to_datetime(f.t, utc=True)
    f = f.sort_values("t")
    f["d"] = f.t.dt.tz_convert(None).dt.normalize()
    return f.groupby("d").last().reset_index()


def loopscale_rows(ls: dict | None, stock_mints: set[str], mint_info: dict) -> tuple[list[dict], list[dict], pd.DataFrame]:
    markets, toks, hist = [], [], []
    ls = ls or {}
    sym = {t["mint"]: t.get("symbol") for t in ls.get("listed") or []}
    for p, cm in (ls.get("history") or {}).items():
        pinfo = (ls.get("principals") or {}).get(p) or {}
        psym = pinfo.get("symbol") or p[:4]
        rows = []
        for mint, pts in cm.items():
            f = _ls_daily(pts)
            if f.empty:
                continue
            last = f.iloc[-1]
            rows.append({**_info(mint_info, mint, sym.get(mint)), "protocol": "loopscale", "venue": f"{psym} loans",
                         "supplied_usd": last.collateral_usd, "stock_borrowed_usd": 0.0, "borrowed_against_usd": last.lent_usd,
                         "borrowed_against_estimated": False, "supply_apy": 0.0, "stock_borrow_apy": None,
                         "borrow_apy": last.borrow_apy, "lend_apy": last.borrow_apy, "max_ltv": None, "debt_asset": psym})
            hist.append(f.assign(mint=mint, principal=psym)[["d", "mint", "principal", "collateral_usd", "lent_usd", "borrow_apy"]])
        if not rows:
            continue
        r = pd.DataFrame(rows)
        markets.append({"protocol": "loopscale", "venue": f"{psym} loans against stocks", "address": p,
                        "collateral": ", ".join(r.sort_values("supplied_usd", ascending=False).symbol.dropna().astype(str)),
                        "debt_asset": psym, "supplied_usd": float(r.supplied_usd.sum()), "stock_borrowed_usd": 0.0,
                        "borrowed_against_usd": float(r.borrowed_against_usd.sum()),
                        "market_debt_usd": float(r.borrowed_against_usd.sum()), "stock_collateral_share": 1.0,
                        "borrow_apy": _wavg(r.borrow_apy, r.borrowed_against_usd), "lend_apy": _wavg(r.lend_apy, r.borrowed_against_usd),
                        "supply_apy": 0.0, "max_ltv": None, "utilization": None,
                        "tokens": int((r.supplied_usd >= 1000).sum()), "w_avg_lend_apy_all": pinfo.get("w_avg_lend_apy")})
        toks += rows
    return markets, toks, (pd.concat(hist, ignore_index=True) if hist else pd.DataFrame())


# ------------------------------------------------------------------------------------------------- history
def kamino_history(hist: list[dict], markets: list[dict], stock_mints: set[str]) -> pd.DataFrame:
    """Daily Kamino supplied / stock borrowed / market debt over the stock markets, and debt-weighted APYs.
    Debt is every non-stock reserve's borrowing in a stock market (all four are stock-collateral markets)."""
    if not hist:
        return pd.DataFrame()
    rows = []
    stock_markets = {m["address"] for m in markets}
    for h in hist:
        if h["market"] not in stock_markets:
            continue
        stock = h["mint"] in stock_mints
        for p in h["points"]:
            rows.append({"d": p["t"], "market": h["market"], "stock": stock, "supply_usd": p.get("supply_usd"),
                         "borrow_usd": p.get("borrow_usd"), "supply_apy": p.get("supply_apy"), "borrow_apy": p.get("borrow_apy")})
    f = pd.DataFrame(rows)
    if f.empty:
        return f
    f["d"] = pd.to_datetime(f.d)
    f = f.drop_duplicates(["d", "market", "stock", "supply_usd", "borrow_usd"])
    st, dbt = f[f.stock], f[~f.stock & (f.borrow_usd > 0)]
    out = st.groupby("d").agg(supplied_usd=("supply_usd", "sum"), stock_borrowed_usd=("borrow_usd", "sum"))
    out["borrowed_against_usd"] = dbt.groupby("d").borrow_usd.sum()
    out["borrow_apy"] = dbt.groupby("d").apply(lambda g: _wavg(g.borrow_apy, g.borrow_usd))
    out["lend_apy"] = dbt.groupby("d").apply(lambda g: _wavg(g.supply_apy, g.borrow_usd))
    return out.reset_index()


def history(kh: pd.DataFrame, lsh: pd.DataFrame, jh: pd.DataFrame) -> pd.DataFrame:
    """One row per day: supplied, borrowed against and borrow APY per protocol (None where not yet covered)."""
    parts = []
    if len(kh):
        parts.append(kh.set_index("d")[["supplied_usd", "borrowed_against_usd", "stock_borrowed_usd", "borrow_apy", "lend_apy"]]
                     .add_prefix("kamino_"))
    if len(lsh):
        g = lsh.groupby("d")
        l = pd.DataFrame({"loopscale_supplied_usd": g.collateral_usd.sum(), "loopscale_borrowed_against_usd": g.lent_usd.sum(),
                          "loopscale_borrow_apy": g.apply(lambda x: _wavg(x.borrow_apy, x.lent_usd))})
        parts.append(l)
    if len(jh):
        j = jh.copy()
        j["d"] = pd.to_datetime(j.ts, utc=True).dt.tz_convert(None).dt.normalize()
        j = j.sort_values("ts").groupby("d").last()
        parts.append(pd.DataFrame({"jupiter_supplied_usd": j.supplied_usd, "jupiter_borrowed_against_usd": j.debt_usd,
                                   "jupiter_borrow_apy": (j.debt_x_rate / j.debt_usd).where(j.debt_usd > 0)}))
    if not parts:
        return pd.DataFrame()
    out = pd.concat(parts, axis=1).sort_index()
    out.index.name = "d"
    # rates: 7-day average of the daily debt-weighted APY (a pool at 100% use spikes for a day), and only once a
    # protocol lends a meaningful amount against stocks
    for p in PROTOCOLS:
        debt = out.get(f"{p}_borrowed_against_usd")
        for c in (f"{p}_borrow_apy", f"{p}_lend_apy"):
            if c in out and debt is not None:
                out[c] = out[c].where(debt >= RATE_MIN_DEBT_USD if p != "loopscale" else debt > 0).rolling(7, min_periods=1).mean()
    return out.reset_index()


# ------------------------------------------------------------------------------------------------- build
def build(payload: dict | None, kamino_hist: list[dict], jup_hist: pd.DataFrame, mint_info: dict) -> dict:
    """mint_info: Solana mint -> {rwa_id, token_symbol, name, issuer, asset_type, market_cap}. Returns frames + summary."""
    if not payload:
        return {"summary": None}
    stock_mints = set(mint_info)
    km, kt = kamino_rows(payload.get("kamino"), stock_mints, mint_info)
    jm, jt = jupiter_rows(payload.get("jupiter"), stock_mints, mint_info)
    lm, lt, lsh = loopscale_rows(payload.get("loopscale"), stock_mints, mint_info)
    markets = pd.DataFrame(km + jm + lm)
    pos = pd.DataFrame(kt + jt + lt)
    if markets.empty:
        return {"summary": None}
    markets["protocol_name"] = markets.protocol.map(PROTOCOLS)
    markets = markets.sort_values("supplied_usd", ascending=False)
    pos["protocol_name"] = pos.protocol.map(PROTOCOLS)
    pos = pos[(pos.supplied_usd.fillna(0) > 0) | (pos.borrowed_against_usd.fillna(0) > 0)]

    # per stock token, across protocols
    def tok(g: pd.DataFrame) -> pd.Series:
        by = {p: g[g.protocol == p] for p in PROTOCOLS}
        best = g[g.borrowed_against_usd.fillna(0) > 0]
        return pd.Series({
            "symbol": g.symbol.dropna().iloc[0] if g.symbol.notna().any() else None,
            "rwa_id": g.rwa_id.dropna().iloc[0] if g.rwa_id.notna().any() else None,
            "name": g["name"].dropna().iloc[0] if g["name"].notna().any() else None,
            "issuer": g.issuer.dropna().iloc[0] if g.issuer.notna().any() else None,
            "supplied_usd": g.supplied_usd.sum(), "borrowed_against_usd": g.borrowed_against_usd.sum(),
            "stock_borrowed_usd": g.stock_borrowed_usd.fillna(0).sum(),
            **{f"{p}_supplied_usd": by[p].supplied_usd.sum() if len(by[p]) else None for p in PROTOCOLS},
            **{f"{p}_borrowed_against_usd": by[p].borrowed_against_usd.sum() if len(by[p]) else None for p in PROTOCOLS},
            "borrow_apy": _wavg(best.borrow_apy, best.borrowed_against_usd),
            "min_borrow_apy": best.borrow_apy.min() if len(best) else None,
            "supply_apy": _wavg(g.supply_apy, g.supplied_usd), "max_ltv": g.max_ltv.max(),
            "stock_borrow_apy": g.stock_borrow_apy.dropna().min() if g.stock_borrow_apy.notna().any() else None,
            "protocols": int(g[g.supplied_usd.fillna(0) >= 1000].protocol.nunique()),
            "venues": int((g.supplied_usd.fillna(0) >= 1000).sum()),
        })
    tokens = pos.groupby("mint").apply(tok).reset_index()
    tokens["market_cap"] = tokens.mint.map(lambda m: (mint_info.get(m) or {}).get("market_cap"))
    tokens["supplied_share_of_mcap"] = (tokens.supplied_usd / tokens.market_cap).where(tokens.market_cap > 0)
    tokens["ltv_used"] = (tokens.borrowed_against_usd / tokens.supplied_usd).where(tokens.supplied_usd > 0)
    tokens = tokens.sort_values("supplied_usd", ascending=False)

    proto = []
    for p, name in PROTOCOLS.items():
        m, t = markets[markets.protocol == p], pos[pos.protocol == p]
        proto.append({"protocol": p, "name": name, "supplied_usd": float(m.supplied_usd.sum()),
                      "borrowed_against_usd": float(m.borrowed_against_usd.fillna(0).sum()),
                      "stock_borrowed_usd": float(m.stock_borrowed_usd.fillna(0).sum()),
                      "borrow_apy": _wavg(m.borrow_apy, m.borrowed_against_usd), "lend_apy": _wavg(m.lend_apy, m.borrowed_against_usd),
                      "supply_apy": _wavg(m.supply_apy, m.supplied_usd), "markets": int(len(m)),
                      "tokens": int(t[t.supplied_usd.fillna(0) >= 1000].mint.nunique()),
                      "positions": int(m.positions.fillna(0).sum()) if "positions" in m else None})
    proto = pd.DataFrame(proto)
    listed = (payload.get("loopscale") or {}).get("listed") or []
    sup, bor = markets.supplied_usd.sum(), markets.borrowed_against_usd.fillna(0).sum()
    kh = kamino_history(kamino_hist, km, stock_mints)
    hist = history(kh, lsh, jup_hist)
    top = tokens.iloc[0] if len(tokens) else None
    summary = {
        "as_of": payload.get("as_of"),
        "supplied_usd": float(sup), "borrowed_against_usd": float(bor),
        "stock_borrowed_usd": float(markets.stock_borrowed_usd.fillna(0).sum()),
        "ltv_used": float(bor / sup) if sup else None,
        "borrow_apy": _wavg(markets.borrow_apy, markets.borrowed_against_usd),
        "lend_apy": _wavg(markets.lend_apy, markets.borrowed_against_usd),
        "supply_apy": _wavg(markets.supply_apy, markets.supplied_usd),
        "borrow_apy_min": float(markets[markets.borrowed_against_usd > 0].borrow_apy.min()) if (markets.borrowed_against_usd > 0).any() else None,
        "borrow_apy_max": float(markets[markets.borrowed_against_usd > 0].borrow_apy.max()) if (markets.borrowed_against_usd > 0).any() else None,
        "tokens": int(tokens[tokens.supplied_usd >= 1000].mint.nunique()),
        "issuers": sorted(tokens[tokens.supplied_usd >= 1000].issuer.dropna().unique().tolist()),
        "markets": int(len(markets)),
        "jupiter_positions": int(markets[markets.protocol == "jupiter"].positions.fillna(0).sum()) if "positions" in markets else None,
        "loopscale_listed": len(listed),
        "top_symbol": top.symbol if top is not None else None, "top_supplied_usd": float(top.supplied_usd) if top is not None else None,
        "top_share": float(top.supplied_usd / tokens.supplied_usd.sum()) if top is not None and tokens.supplied_usd.sum() else None,
        "top5_share": float(tokens.head(5).supplied_usd.sum() / tokens.supplied_usd.sum()) if tokens.supplied_usd.sum() else None,
        "kamino_history_from": kh.d.min().date().isoformat() if len(kh) else None,
        "jupiter_history_from": (pd.to_datetime(jup_hist.ts).min().date().isoformat() if len(jup_hist) else None),
        "loopscale_history_from": lsh.d.min().date().isoformat() if len(lsh) else None,
    }
    return {"summary": summary, "protocols": proto, "markets": markets, "tokens": tokens, "positions": pos,
            "history": hist, "loopscale_listed": listed}


def write(w, res: dict) -> dict | None:
    """Write defi.json and its CSVs with build.Writer `w`; returns the summary (None when nothing was collected)."""
    if not res.get("summary"):
        return None
    tokens, markets, hist = res["tokens"], res["markets"], res["history"]
    w.json("defi", {
        "summary": res["summary"], "protocols": res["protocols"],
        "markets": markets.drop(columns=["w_avg_lend_apy_all"], errors="ignore"),
        "tokens": tokens[tokens.supplied_usd >= 1000].head(60),
        "positions": res["positions"][res["positions"].supplied_usd >= 1000].sort_values("supplied_usd", ascending=False),
        "history": hist, "loopscale_listed": res["loopscale_listed"],
        "csv": w.csv("defi_tokens", tokens), "csv_markets": w.csv("defi_markets", markets),
        "csv_positions": w.csv("defi_positions", res["positions"]),
        "csv_history": w.csv("defi_history", hist) if len(hist) else None,
    })
    return res["summary"]
