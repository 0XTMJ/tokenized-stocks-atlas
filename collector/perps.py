"""Perps on tokenized-stock underlyings: price, index, funding and open interest per venue (CoinGecko derivatives).

/derivatives returns only the 100 largest perps, so the task lists the top EXCHANGES derivatives exchanges by open
interest (/derivatives/exchanges) and reads each one's unexpired tickers (/derivatives/exchanges/{id}). CoinGecko tags
a ticker with `rwa_id` when it tracks a real-world asset; only those tickers are kept, in a compact form. About 100
calls a run.
"""
from __future__ import annotations

import logging
import time

from common.coingecko import CoinGecko

log = logging.getLogger("perps")

EXCHANGES = 100


def _f(v):
    try:
        return float(v) if v is not None and v != "" else None
    except (TypeError, ValueError):
        return None


def compact(ex_id: str, t: dict) -> dict:
    return {"ex": ex_id, "symbol": t.get("symbol"), "rwa_id": t.get("rwa_id"), "last": _f(t.get("last")),
            "index": _f(t.get("index")), "funding": _f(t.get("funding_rate")), "oi": _f(t.get("open_interest_usd")),
            "volume": _f((t.get("converted_volume") or {}).get("usd")), "spread": _f(t.get("bid_ask_spread")),
            "last_traded": t.get("last_traded"), "contract": t.get("contract_type")}


async def scan(cg: CoinGecko, n_exchanges: int = EXCHANGES) -> dict:
    exs = await cg.get("/derivatives/exchanges", order="open_interest_btc_desc", per_page=n_exchanges, page=1)
    rows, venues, failed = [], [], 0
    for e in exs or []:
        try:
            d = await cg.get(f"/derivatives/exchanges/{e['id']}", include_tickers="unexpired")
        except Exception as x:  # noqa: BLE001
            failed += 1
            log.warning("derivatives exchange %s failed: %s", e.get("id"), type(x).__name__)
            continue
        ts = [t for t in (d.get("tickers") or []) if t.get("rwa_id") and t.get("contract_type") == "perpetual"]
        rows += [compact(e["id"], t) for t in ts]
        venues.append({"ex": e["id"], "name": e.get("name"), "oi_btc": _f(e.get("open_interest_btc")),
                       "tickers": len(d.get("tickers") or []), "rwa_tickers": len(ts)})
    return {"as_of": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "exchanges": len(exs or []),
            "failed": failed, "venues": venues, "tickers": rows}
