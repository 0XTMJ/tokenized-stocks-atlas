"""Tokenized stocks in Solana DeFi lending: Kamino, Jupiter Lend and Loopscale.

For each protocol the task finds every market, vault or collateral that holds a tokenized-stock mint (matched against
the Solana mints of the RWA universe, so new listings are picked up without a code change) and keeps, in compact form:

* kamino: every lending market's reserves (/kamino-market/{market}/reserves/metrics). A stock reserve is the stock
  token deposited (mostly as collateral) and, where allowed, borrowed. The stablecoin reserves of the same market are
  what borrowers take out against the stocks; they are kept too, with their supply and borrow APYs.
* jupiter: Jupiter Lend borrow vaults (/lend/v1/borrow/vaults) whose collateral is a stock token: collateral, debt,
  borrow rate, limits and positions; plus the Earn rates of the debt tokens (/lend/v1/earn/tokens), which is what
  lenders of that stablecoin earn.
* loopscale: the collateral deposited per principal (/markets/stats), and for every principal lent against a stock,
  the daily history per stock collateral of principal lent, collateral deposited and the weighted borrow rate
  (/markets/rates/principal_collateral/history). Loopscale is a fixed-rate order book: lenders earn the loan's rate.

Kamino's daily reserve history (/kamino-market/{m}/reserves/{r}/metrics/history) is saved separately per reserve
(raw_payloads kind kamino_reserve_history): a full backfill once, then only the last few days. Read-only public APIs;
no wallet address is requested or stored.
"""
from __future__ import annotations

import datetime as dt
import logging
import time

from common.http import Http

log = logging.getLogger("defi")

KAMINO = "https://api.kamino.finance"
JUP_LEND = "https://lite-api.jup.ag/lend/v1"
LOOPSCALE = "https://tars.loopscale.com/v1/markets"
KAMINO_HISTORY_START = dt.date(2025, 6, 1)     # xStocks launched on Kamino in July 2025
LOOPSCALE_LOOKBACK_DAYS = 400


def _f(v):
    try:
        return float(v) if v is not None and v != "" else None
    except (TypeError, ValueError):
        return None


def _iso(ts: float | None = None) -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(ts) if ts else time.gmtime())


# ------------------------------------------------------------------------------------------------- Kamino
def _kamino_reserve(r: dict) -> dict:
    return {"reserve": r.get("reserve"), "symbol": r.get("liquidityToken"), "mint": r.get("liquidityTokenMint"),
            "max_ltv": _f(r.get("maxLtv")), "supply": _f(r.get("totalSupply")), "borrow": _f(r.get("totalBorrow")),
            "supply_usd": _f(r.get("totalSupplyUsd")), "borrow_usd": _f(r.get("totalBorrowUsd")),
            "supply_apy": _f(r.get("supplyApy")), "borrow_apy": _f(r.get("borrowApy"))}


async def kamino(http: Http, stock_mints: set[str]) -> dict:
    markets = await http.get_json(f"{KAMINO}/v2/kamino-market", limiter="kamino")
    out, failed = [], 0
    for m in markets or []:
        addr = m.get("lendingMarket")
        try:
            rs = await http.get_json(f"{KAMINO}/kamino-market/{addr}/reserves/metrics", params={"env": "mainnet-beta"},
                                     limiter="kamino")
        except Exception as e:  # noqa: BLE001
            failed += 1
            log.warning("kamino market %s failed: %s", addr, type(e).__name__)
            continue
        if not any(r.get("liquidityTokenMint") in stock_mints for r in rs or []):
            continue
        out.append({"market": addr, "name": m.get("name"), "curated": bool(m.get("isCurated")),
                    "reserves": [_kamino_reserve(r) for r in rs]})
    return {"markets_scanned": len(markets or []), "failed": failed, "markets": out}


def _kamino_point(p: dict) -> dict:
    m = p.get("metrics") or {}
    return {"t": (p.get("timestamp") or "")[:10], "supply_usd": _f(m.get("depositTvl")), "borrow_usd": _f(m.get("borrowTvl")),
            "supply": _f(m.get("totalSupply")), "borrow": _f(m.get("totalBorrows")), "price": _f(m.get("assetPriceUSD")),
            "supply_apy": _f(m.get("supplyInterestAPY")), "borrow_apy": _f(m.get("borrowInterestAPY")),
            "max_ltv": _f(m.get("loanToValue"))}


async def kamino_history(http: Http, market: str, reserve: str, start: dt.date) -> list[dict]:
    """Daily reserve metrics from `start` to today (Kamino stamps each day at 00:00 UTC)."""
    end = dt.datetime.now(dt.timezone.utc).date() + dt.timedelta(days=1)
    d = await http.get_json(f"{KAMINO}/kamino-market/{market}/reserves/{reserve}/metrics/history", limiter="kamino",
                            params={"env": "mainnet-beta", "frequency": "day", "start": f"{start.isoformat()}T00:00Z",
                                    "end": f"{end.isoformat()}T00:00Z"})
    return [_kamino_point(p) for p in (d or {}).get("history") or []]


# ------------------------------------------------------------------------------------------------- Jupiter Lend
def _tok(t: dict) -> dict:
    sc = t.get("scaledUiConfig") or {}
    return {"mint": t.get("address"), "symbol": t.get("uiSymbol") or t.get("symbol"), "decimals": t.get("decimals"),
            "price": _f(t.get("price")), "multiplier": _f(sc.get("multiplier")), "new_multiplier": _f(sc.get("newMultiplier")),
            "new_multiplier_at": _f(sc.get("newMultiplierEffectiveTimestamp"))}


def _jup_vault(v: dict) -> dict:
    s, b = v.get("supplyToken") or {}, v.get("borrowToken") or {}
    sd, bd = int(s.get("decimals") or 0), int(b.get("decimals") or 0)
    raw = lambda k, dec: (int(v[k]) / 10 ** dec) if v.get(k) not in (None, "") else None  # noqa: E731
    # oraclePrice: debt-token units per collateral-token unit, scaled 1e15 (checked against SOL/USDC and SPYx/USDC)
    px = _f(v.get("oraclePrice"))
    return {"id": v.get("id"), "address": v.get("address"), "supply_token": _tok(s), "borrow_token": _tok(b),
            "collateral": raw("totalSupply", sd), "debt": raw("totalBorrow", bd),
            "oracle_price": px / 1e15 if px else None,
            "supply_rate": (_f(v.get("supplyRate")) or 0) / 1e4, "borrow_rate": (_f(v.get("borrowRate")) or 0) / 1e4,
            "collateral_factor": (_f(v.get("collateralFactor")) or 0) / 1e3,
            "liquidation_threshold": (_f(v.get("liquidationThreshold")) or 0) / 1e3,
            "liquidation_penalty": (_f(v.get("liquidationPenalty")) or 0) / 1e4,
            "borrowable": raw("borrowable", bd), "borrow_limit": raw("borrowLimit", bd),
            "positions": v.get("totalPositions"), "multiply": bool(((v.get("metadata") or {}).get("multiply") or {}).get("enabled"))}


async def jupiter(http: Http, stock_mints: set[str]) -> dict:
    vaults = await http.get_json(f"{JUP_LEND}/borrow/vaults", limiter="jupiter")
    earn = await http.get_json(f"{JUP_LEND}/earn/tokens", limiter="jupiter")
    keep = [_jup_vault(v) for v in vaults or []
            if (v.get("supplyToken") or {}).get("address") in stock_mints or (v.get("borrowToken") or {}).get("address") in stock_mints]
    debt = {v["borrow_token"]["mint"] for v in keep}
    rates = [{"mint": (e.get("asset") or {}).get("address"), "symbol": (e.get("asset") or {}).get("uiSymbol") or (e.get("asset") or {}).get("symbol"),
              "supply_rate": (_f(e.get("supplyRate")) or 0) / 1e4, "rewards_rate": (_f(e.get("rewardsRate")) or 0) / 1e4,
              "total_rate": (_f(e.get("totalRate")) or 0) / 1e4,
              "total_assets": (int(e["totalAssets"]) / 10 ** int((e.get("asset") or {}).get("decimals") or 0)) if e.get("totalAssets") else None,
              "price": _f((e.get("asset") or {}).get("price"))}
             for e in earn or [] if (e.get("asset") or {}).get("address") in debt]
    return {"vaults_scanned": len(vaults or []), "vaults": keep, "earn": rates}


# ------------------------------------------------------------------------------------------------- Loopscale
async def loopscale(http: Http, stock_mints: set[str]) -> dict:
    tokens = await http.get_json(f"{LOOPSCALE}/tokens", limiter="loopscale")
    listed = [{"mint": m, "symbol": t.get("symbol"), "collateral": bool(t.get("isCollateral")), "principal": bool(t.get("isPrincipal"))}
              for m, t in (tokens or {}).items() if m in stock_mints]
    stats = await http.post_json(f"{LOOPSCALE}/stats", {
        "principalMints": [], "includePrincipal": True, "includePrincipalToCollateralDepositedUsd": True,
        "includeTotals": True}, limiter="loopscale")
    p2c = stats.get("principalToDepositedCollateralUsd") or {}
    deposited = {p: {m: usd for m, usd in cm.items() if m in stock_mints} for p, cm in p2c.items()}
    deposited = {p: cm for p, cm in deposited.items() if cm}
    principals = {p: {"symbol": (tokens or {}).get(p, {}).get("symbol"), "price": _f(v.get("principalPrice")),
                      "w_avg_borrow_apy": _f(v.get("wAvgBorrowApy")), "w_avg_lend_apy": _f(v.get("wAvgLendApy"))}
                  for p, v in (stats.get("principal") or {}).items()}
    history = {}
    for p, cm in deposited.items():
        try:
            h = await http.post_json(f"{LOOPSCALE}/rates/principal_collateral/history", {
                "principalMint": p, "collateralMints": sorted(cm)[:50], "timeLookback": LOOPSCALE_LOOKBACK_DAYS * 86400,
                "sortType": 0, "sampleIntervalSecs": 86400}, limiter="loopscale")
        except Exception as e:  # noqa: BLE001
            log.warning("loopscale history %s failed: %s", p, type(e).__name__)
            continue
        history[p] = {m: [{"t": _iso(pt.get("timestamp")), "lent_usd": _f(pt.get("totalPrincipalDeployedUsd")),
                           "collateral_usd": _f(pt.get("collateralDepositedUsd")),
                           "borrow_apy": (_f(pt.get("wAvgActiveBorrowRate")) or 0) / 100 if pt.get("wAvgActiveBorrowRate") is not None else None,
                           "offer_apy": (_f(pt.get("wAvgBorrowRate")) or 0) / 100 if pt.get("wAvgBorrowRate") is not None else None}
                          for pt in pts]
                      for m, pts in (h.get("perCollateral") or {}).items() if m in stock_mints}
    return {"listed": listed, "totals": stats.get("totals"), "deposited": deposited,
            "principals": {p: principals.get(p, {}) for p in deposited}, "history": history}


# ------------------------------------------------------------------------------------------------- scan
async def scan(http: Http, stock_mints: set[str]) -> dict:
    t0 = time.monotonic()
    out: dict = {"as_of": _iso(), "errors": []}
    for name, fn in (("kamino", kamino), ("jupiter", jupiter), ("loopscale", loopscale)):
        try:
            out[name] = await fn(http, stock_mints)
        except Exception as e:  # noqa: BLE001
            log.warning("defi %s failed: %s", name, e)
            out[name] = None
            out["errors"].append(name)
    out["seconds"] = round(time.monotonic() - t0)
    return out


def kamino_reserves(payload: dict) -> list[tuple[str, str, str]]:
    """(market, reserve, mint) of every reserve in a Kamino market that holds a stock."""
    return [(m["market"], r["reserve"], r["mint"]) for m in ((payload.get("kamino") or {}).get("markets") or [])
            for r in m["reserves"] if r.get("reserve")]
