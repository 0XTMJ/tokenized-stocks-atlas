"""Cost to trade on Solana: a real round trip at fixed sizes, quoted by Jupiter's router.

For each sampled stock mint and each size ($100, $1,000, $10,000): quote USDC -> token for that many dollars, then
quote selling exactly the tokens received back to USDC. Round-trip cost = 1 - USDC back / USDC in. Jupiter routes
across every Solana venue it knows (AMMs, concentrated-liquidity pools, order books such as Manifest, prop AMMs), so
this covers liquidity that pool reserves miss. Nothing is signed or sent; quotes only.

Sample: every mint with at least MIN_HOLDERS holders, plus the PER_ISSUER most-held mints of each issuer (so issuers
with many thinly held mints are still compared). A size is skipped once a smaller size found no route or cost more
than STOP_ABOVE, since larger sizes will only be worse.
"""
from __future__ import annotations

import json
import logging
import pathlib
import time

from common.http import Http

log = logging.getLogger("quotes")

QUOTE_URL = "https://lite-api.jup.ag/swap/v1/quote"
USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
SIZES = [100, 1_000, 10_000]
MIN_HOLDERS = 100
PER_ISSUER = 40
STOP_ABOVE = 0.25
SLIPPAGE_BPS = 300          # only bounds the quote's minimum-out; the cost uses the expected amount


def sample(mints: list[dict]) -> list[dict]:
    """Mints to quote: every mint with MIN_HOLDERS+ holders, plus each issuer's PER_ISSUER most-held mints."""
    ms = sorted((m for m in mints if m.get("mint")), key=lambda m: -(m.get("holders") or 0))
    keep, per = {}, {}
    for m in ms:
        iss = m.get("issuer") or "other"
        per[iss] = per.get(iss, 0) + 1
        if (m.get("holders") or 0) >= MIN_HOLDERS or per[iss] <= PER_ISSUER:
            keep[m["mint"]] = m
    return list(keep.values())


async def _quote(http: Http, src: str, dst: str, amount: int) -> dict | str:
    """One Jupiter quote, or "no_route" (Jupiter answers 400 when it finds none) or "error" (rate limit, outage)."""
    try:
        r = await http.request("GET", QUOTE_URL, limiter="jupiter_quote", params={
            "inputMint": src, "outputMint": dst, "amount": str(amount), "slippageBps": SLIPPAGE_BPS})
    except Exception as e:  # noqa: BLE001
        log.warning("quote failed: %s", type(e).__name__)
        return "error"
    if r.status_code == 400:
        return "no_route"
    if r.status_code != 200:
        return "error"
    q = r.json()
    return q if q.get("outAmount") else "no_route"


def _venues(q: dict) -> list[str]:
    return sorted({(rp.get("swapInfo") or {}).get("label") or "?" for rp in q.get("routePlan") or []})


async def round_trip(http: Http, mint: str, usd: int) -> dict:
    """Buy `usd` of the token with USDC, then sell what was bought; amounts in raw units."""
    usdc_in = usd * 10 ** 6
    buy = await _quote(http, USDC, mint, usdc_in)
    if isinstance(buy, str):
        return {"usd": usd, "route": False, "status": buy}
    sell = await _quote(http, mint, USDC, int(buy["outAmount"]))
    ok = not isinstance(sell, str)
    out = {"usd": usd, "route": ok, "status": "ok" if ok else sell, "tokens_raw": int(buy["outAmount"]),
           "buy_impact": float(buy.get("priceImpactPct") or 0), "buy_venues": _venues(buy),
           "buy_hops": len(buy.get("routePlan") or [])}
    if ok:
        back = int(sell["outAmount"])
        out.update({"usdc_back": back / 10 ** 6, "cost": 1 - back / usdc_in,
                    "sell_impact": float(sell.get("priceImpactPct") or 0), "sell_venues": _venues(sell)})
    return out


async def scan(http: Http, data_dir: pathlib.Path) -> dict:
    wm = json.loads((data_dir / "wallet_mints.json").read_text())["mints"]
    todo = sample(wm)
    t0 = time.monotonic()
    rows = []
    for i, m in enumerate(todo):
        legs = []
        for usd in SIZES:
            leg = await round_trip(http, m["mint"], usd)
            legs.append(leg)
            if leg.get("status") == "no_route" or (leg.get("cost") or 0) > STOP_ABOVE:
                break
        rows.append({"mint": m["mint"], "legs": legs})
        if (i + 1) % 50 == 0:
            log.info("quotes: %d/%d mints, %.0fs", i + 1, len(todo), time.monotonic() - t0)
    errors = sum(1 for r in rows for leg in r["legs"] if leg.get("status") == "error")
    return {"as_of": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "errors": errors, "sizes": SIZES, "min_holders": MIN_HOLDERS,
            "per_issuer": PER_ISSUER, "stop_above": STOP_ABOVE, "mints": rows, "seconds": round(time.monotonic() - t0)}
