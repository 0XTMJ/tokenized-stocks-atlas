"""Solana trading that CoinGecko's pool data does not see.

CoinGecko's onchain data sums the volume of pools it indexes. Three kinds of trading escape it:

* jupiter_stats: Jupiter's own 24 h buy and sell volume per token (Tokens API v2), which counts trades on venues
  Jupiter indexes but CoinGecko does not (prop AMMs, order books such as Archer). A second measure of the same
  market, not an addition to it.
* ondo_flow: Ondo's Solana tokens trade by request for quote (Jupiter Z, Titan): Ondo mints the token when a buyer is
  filled (MintWithUsdc) and burns it when a seller is (RedeemForUsdc). No pool is involved, so neither CoinGecko nor
  Jupiter's quote API sees it. We read every transaction of Ondo's mint program and keep hourly totals per token and
  router (see _router).
* archer: Archer, an onchain order book that CoinGecko does not index. Its markets are read from the chain (base mint
  at byte 40 and quote mint at byte 72 of each market account); its protocol volume comes from its public stats
  endpoint. Per-market volume needs an Archer API key (ARCHER_API_KEY), so without one only the totals are kept.

No wallet address is stored by any of these tasks.
"""
from __future__ import annotations

import collections
import datetime as dt
import logging
import os
import re
import time

from common.http import Http

log = logging.getLogger("flows")

USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"
STABLES = {USDC, USDT}
B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def b58encode(b: bytes) -> str:
    n = int.from_bytes(b, "big")
    s = ""
    while n:
        n, r = divmod(n, 58)
        s = B58[r] + s
    return "1" * (len(b) - len(b.lstrip(b"\0"))) + s


def _iso(ts: float | None) -> str | None:
    return dt.datetime.fromtimestamp(ts, dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if ts else None


# ------------------------------------------------------------------------------------------------- Jupiter stats
JUP_TOKENS_URL = "https://lite-api.jup.ag/tokens/v2/search"


async def jupiter_stats(http: Http, mints: list[str], batch: int = 100) -> dict:
    """Jupiter Tokens API v2 for every mint: rolling 24 h buy/sell volume and trade counts, liquidity, holders."""
    out: dict[str, dict] = {}
    failed = 0
    for i in range(0, len(mints), batch):
        chunk = mints[i:i + batch]
        try:
            data = await http.get_json(JUP_TOKENS_URL, params={"query": ",".join(chunk)}, limiter="jupiter")
        except Exception as e:  # noqa: BLE001
            log.warning("jupiter tokens batch %d failed: %s", i, type(e).__name__)
            failed += len(chunk)
            continue
        for t in data or []:
            if not isinstance(t, dict) or t.get("id") not in chunk:
                continue
            s = t.get("stats24h") or {}
            out[t["id"]] = {"buy": s.get("buyVolume"), "sell": s.get("sellVolume"), "n_buys": s.get("numBuys"),
                            "n_sells": s.get("numSells"), "traders": s.get("numTraders"), "liquidity": t.get("liquidity"),
                            "holders": t.get("holderCount"), "price": t.get("usdPrice")}
    return {"as_of": _iso(time.time()), "window": "24h", "mints_asked": len(mints), "failed": failed, "tokens": out}


# ------------------------------------------------------------------------------------------------- Ondo RFQ flow
ONDO_PROGRAM = "XzTT4XB8m7sLD2xi6snefSasaswsKCxx5Tifjondogm"
ONDO_IX = re.compile(r"Program log: Instruction: ((?:Mint|Redeem)\w*)")
FIRST_RUN_DAYS = float(os.getenv("ONDO_FIRST_RUN_DAYS", "7"))
MAX_SIGS = 30_000
MAX_TX_VERSION = 1          # Ondo's fills include version-1 transactions; asking for 0 makes the RPC refuse them
MAX_FAILED_SHARE = 0.01     # a run with more failed reads than this keeps no totals and is read again next time


# Which router brought an Ondo fill. Jupiter Z settles through Jupiter's order engine (documented); Titan has no
# settlement program of its own, so its fills are known by its co-signing key and its fee wallet (inferred from the
# chain and Titan's RFQ docs, not confirmed by Titan). Checked in this order; anything else is a direct mint/redeem.
JUPITER_Z = "61DFfeTKM7trxYcPQCM78bJ794ddZprZpAwAnLiwTpYH"
JUPITER_ROUTE = {"fd3nMFYTQjX1yr5ER8u7tPdHJB7qt8RpDpNtLQX2Br5", "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4"}
TITAN_SIGNER = "6J6ESRyAdJ9oUoeVs8GrVQz2DsupcGrueWEGjbQMneeU"
TITAN_FEE_OWNER = "FdTEHJ9f7v2CmUph93TK1wn1obpSY4vKvSQvZoxuskKs"
OTHER_RFQ = {"sKrfqqbScLzZF3e1sbCfccPFEbCvofnQUGixEAgUGbs"}


def _router(tx: dict) -> str:
    msg = (tx.get("transaction") or {}).get("message") or {}
    progs = {ix.get("programId") for ix in msg.get("instructions") or []}
    keys = msg.get("accountKeys") or []
    signers = {k.get("pubkey") for k in keys if isinstance(k, dict) and k.get("signer")}
    if JUPITER_Z in progs:
        return "Jupiter Z"
    if progs & JUPITER_ROUTE:
        return "Jupiter route"
    meta = tx.get("meta") or {}
    pre = {b["accountIndex"]: float(b["uiTokenAmount"].get("uiAmount") or 0) for b in meta.get("preTokenBalances") or []
           if b.get("owner") == TITAN_FEE_OWNER and b.get("mint") in STABLES}
    fee = any(b.get("owner") == TITAN_FEE_OWNER and b.get("mint") in STABLES
              and float(b["uiTokenAmount"].get("uiAmount") or 0) > pre.get(b["accountIndex"], 0.0)
              for b in meta.get("postTokenBalances") or [])
    if TITAN_SIGNER in signers or fee:
        return "Titan"
    if progs & OTHER_RFQ:
        return "Other RFQ"
    return "Direct"


def _ondo_tx(tx: dict, ondo_mints: set[str]) -> dict | None:
    """One Ondo mint-program transaction -> {mint, kind, usd, tokens}, or None if it is not a mint or redeem."""
    meta = tx.get("meta") or {}
    ixs = [m.group(1) for m in (ONDO_IX.match(x) for x in meta.get("logMessages") or []) if m]
    if not ixs:
        return None
    kind = "buy" if ixs[0].startswith("Mint") else "sell"

    def deltas(pred) -> dict[int, tuple[str, float]]:
        pre = {b["accountIndex"]: (b["mint"], float(b["uiTokenAmount"].get("uiAmount") or 0))
               for b in meta.get("preTokenBalances") or [] if pred(b["mint"])}
        post = {b["accountIndex"]: (b["mint"], float(b["uiTokenAmount"].get("uiAmount") or 0))
                for b in meta.get("postTokenBalances") or [] if pred(b["mint"])}
        return {k: ((post.get(k) or pre.get(k))[0], (post.get(k, ("", 0.0))[1]) - (pre.get(k, ("", 0.0))[1]))
                for k in set(pre) | set(post)}

    usd = sum(d for _, d in deltas(lambda m: m in STABLES).values() if d > 0)
    stock = deltas(lambda m: m in ondo_mints)
    if not stock:
        return None
    by_mint: dict[str, float] = collections.defaultdict(float)
    for m, d in stock.values():
        by_mint[m] = max(by_mint[m], abs(d))
    mint = max(by_mint, key=by_mint.get)
    return {"mint": mint, "kind": kind, "ix": ixs[0], "usd": usd, "tokens": by_mint[mint], "router": _router(tx)}


async def ondo_flow(rpc, ondo_mints: set[str], last_sig: str | None) -> dict:
    """Every Ondo mint-program transaction since `last_sig` (or the last FIRST_RUN_DAYS days), summed by hour,
    token and side. USD is the stablecoin leg (USDC or USDT); fills with no stablecoin leg are counted apart."""
    t0 = time.monotonic()
    cutoff = time.time() - FIRST_RUN_DAYS * 86400
    sigs: list[dict] = []
    before = None
    while len(sigs) < MAX_SIGS:
        opts: dict = {"limit": 1000}
        if before:
            opts["before"] = before
        if last_sig:
            opts["until"] = last_sig
        page = await rpc.call("getSignaturesForAddress", [ONDO_PROGRAM, opts]) or []
        sigs += page
        if len(page) < 1000 or (not last_sig and (page[-1].get("blockTime") or 0) < cutoff):
            break
        before = page[-1]["signature"]
    sigs = [s for s in sigs if not s.get("err") and (last_sig or (s.get("blockTime") or 0) >= cutoff)]
    hours: dict[tuple, dict] = {}
    ix_counts: collections.Counter = collections.Counter()
    failed = no_usd = 0
    for s in sigs:
        try:
            tx = await rpc.call("getTransaction", [s["signature"], {"encoding": "jsonParsed",
                                                                     "maxSupportedTransactionVersion": MAX_TX_VERSION}], tries=3)
        except Exception as e:  # noqa: BLE001
            failed += 1
            log.warning("ondo tx failed: %s", str(e)[:80])
            continue
        if not tx:
            failed += 1
            continue
        f = _ondo_tx(tx, ondo_mints)
        if not f:
            continue
        ix_counts[f["ix"]] += 1
        if f["usd"] <= 0:
            no_usd += 1
        h = dt.datetime.fromtimestamp(tx.get("blockTime") or s.get("blockTime") or 0, dt.timezone.utc).strftime("%Y-%m-%dT%H:00:00Z")
        r = hours.setdefault((h, f["mint"], f["kind"], f["router"]),
                             {"h": h, "mint": f["mint"], "kind": f["kind"], "router": f["router"], "n": 0, "usd": 0.0, "tokens": 0.0})
        r["n"] += 1
        r["usd"] += f["usd"]
        r["tokens"] += f["tokens"]
    newest = sigs[0] if sigs else None
    # A few unreadable transactions are dropped (a small undercount, reported in "failed"); more than that and the
    # run keeps no totals and leaves the cursor where it was, so the next run reads the range again (no double count).
    usable = failed <= MAX_FAILED_SHARE * max(len(sigs), 1)
    if not usable:
        hours = {}
    return {"as_of": _iso(time.time()), "program": ONDO_PROGRAM,
            "newest_sig": (newest["signature"] if newest and usable else last_sig),
            "since_sig": last_sig, "from": _iso(sigs[-1].get("blockTime")) if sigs else None,
            "to": _iso(newest.get("blockTime")) if newest else None,
            "complete": usable and len(sigs) < MAX_SIGS, "usable": usable,
            "transactions": len(sigs), "fills": sum(r["n"] for r in hours.values()), "fills_no_usd": no_usd,
            "failed": failed, "instructions": dict(ix_counts), "hours": sorted(hours.values(), key=lambda r: r["h"]),
            "seconds": round(time.monotonic() - t0)}


# ------------------------------------------------------------------------------------------------- Archer
ARCHER_PROGRAM = "Archer8kgiavM61GyusMzaaS2ft5sALtNsD1HxkUPMhy"
ARCHER_MARKET_TAG = b"ACHRMKT1"
ARCHER_API = "https://api.archer.exchange"


async def archer(http: Http, rpc, stock_mints: set[str]) -> dict:
    """Archer's stock markets from the chain, protocol volume (all markets) from its public stats endpoint, and
    per-market 24 h volume when ARCHER_API_KEY is set."""
    accts = await rpc.call("getProgramAccounts", [ARCHER_PROGRAM, {
        "encoding": "base64", "dataSlice": {"offset": 0, "length": 104},
        "filters": [{"memcmp": {"offset": 0, "bytes": b58encode(ARCHER_MARKET_TAG)}}]}], timeout=180)
    import base64
    markets, n_markets = [], 0
    for a in accts or []:
        raw = base64.b64decode(a["account"]["data"][0])
        if raw[:8] != ARCHER_MARKET_TAG or len(raw) < 104:
            continue
        n_markets += 1
        base, quote = b58encode(raw[40:72]), b58encode(raw[72:104])
        if base in stock_mints:
            markets.append({"market": a["pubkey"], "base_mint": base, "quote_mint": quote})
    totals = {}
    now = int(time.time())
    for key, secs in (("24h", 86400), ("7d", 7 * 86400)):
        try:
            d = await http.get_json(f"{ARCHER_API}/v1/stats/dimensions", params={"start": now - secs, "end": now}, limiter="archer")
            totals[key] = {"volume_usd": float(d.get("volumeUsd") or 0), "transactions": d.get("transactions"),
                           "active_users": d.get("activeUsers")}
        except Exception as e:  # noqa: BLE001
            log.warning("archer stats %s failed: %s", key, type(e).__name__)
    per_market = None
    key = os.getenv("ARCHER_API_KEY", "").strip()
    if key:
        try:
            rows = await http.get_json(f"{ARCHER_API}/v1/markets/stats", headers={"X-API-Key": key}, limiter="archer")
            per_market = {}
            for r in rows or []:
                v = (r.get("stats") or {}).get("volume") or {}
                lq = (r.get("stats") or {}).get("liquidity") or {}
                per_market[r.get("market")] = {"volume_24h": float(v["totalVolume24h"]) if v.get("totalVolume24h") else None,
                                               "liquidity": float(lq["totalUsd"]) if lq.get("totalUsd") else None,
                                               "asset_class": ((r.get("baseToken") or {}).get("assetClass"))}
        except Exception as e:  # noqa: BLE001
            log.warning("archer market stats failed: %s", type(e).__name__)
    for m in markets:
        pm = (per_market or {}).get(m["market"]) or {}
        m["volume_24h"] = pm.get("volume_24h")
        m["liquidity"] = pm.get("liquidity")
    return {"as_of": _iso(time.time()), "program": ARCHER_PROGRAM, "markets_total": n_markets, "stock_markets": markets,
            "totals": totals, "per_market_volume": per_market is not None}
