"""Wallet concentration on Solana: how many wallets hold several stock tokens, and how much.

Lists every token account of every Solana stock mint (SPL Token and Token-2022), reading only the owner and the
amount, groups the accounts by owning wallet in memory, and keeps only aggregate counts. No wallet address is
logged, stored or published.

Source: Helius `getProgramAccountsV2` (pages of 10,000 accounts) when HELIUS_API_KEY is set; otherwise plain
`getProgramAccounts` on SOLANA_RPC_URL, with big mints split into 256 requests by the owner's first byte (slow,
and the public RPC rate-limits it hard). The key only ever appears in the request URL: it is never logged, and
error messages are scrubbed of it.

Left out of the wallet counts, each reported on its own:
- program owners: owner keys that are not on the ed25519 curve are program-derived addresses (AMM pool vaults,
  lending and bridge programs, issuer escrow), not anyone's wallet;
- issuer keys: the mint, freeze, permanent-delegate, multiplier, pause and metadata authorities read from each
  mint account;
- custodians: the published holder-exclusion list (CoinGecko-labelled pool addresses, and addresses in the top 40
  holders of five or more stock tokens, csv/holder_exclusions.csv).

Groups (sector, fund type, listing; labels come from wallet_mints.json, built by analytics/sectors.py) are kept as
one more bitmask per owner, so the scan can say how many wallets hold any tech stock, any ETF or any fixed-income
fund, and how many hold only one sector. Only counts per group are kept.
"""
from __future__ import annotations

import asyncio
import base64
import bisect
import csv
import json
import logging
import math
import os
import pathlib
import random
import struct
import time

from common.http import Http

log = logging.getLogger("wallets")

B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
PUBLIC_RPC = "https://api.mainnet-beta.solana.com"
SPLIT_ABOVE_HOLDERS = 40_000          # public RPC only: holder count above which a mint is fetched in 256 parts
PAGE = 10_000
AT_LEAST_VALUE = [1, 100, 500, 1_000, 10_000, 100_000, 1_000_000]
AT_LEAST_STOCKS = [1, 2, 3, 5, 10, 25]
VALUE_BANDS = [(0, 500, "Under $500"), (500, 1_000, "$500–1k"), (1_000, 10_000, "$1k–10k"),
               (10_000, 100_000, "$10k–100k"), (100_000, None, "$100k or more")]
STOCK_BUCKETS = [(1, 1), (2, 4), (5, 9), (10, None)]
CDF_EDGES = [round(10 ** (k / 10), 6) for k in range(-20, 91)]   # $0.01 to $1B, ten steps per decade
PDA_SAMPLE = 1000                    # program owners looked up each run to see which programs they belong to
# Programs that own the sampled program-derived owners. System-owned or bare PDAs may be smart wallets.
OWNER_PROGRAMS = {
    "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P": ("launchpad", "Pump.fun bonding curves"),
    "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA": ("pool", "PumpSwap"),
    "LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj": ("launchpad", "Raydium LaunchLab"),
    "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN": ("launchpad", "Meteora bonding curves"),
    "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK": ("pool", "Raydium CLMM"),
    "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": ("pool", "Raydium AMM"),
    "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C": ("pool", "Raydium CPMM"),
    "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc": ("pool", "Orca"),
    "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo": ("pool", "Meteora DLMM"),
    "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG": ("pool", "Meteora DAMM"),
    "SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf": ("smart_wallet", "Squads"),
    "11111111111111111111111111111111": ("maybe_wallet", "System-owned PDA"),
}

# ------------------------------------------------------------------------------------------------- keys
_P = 2 ** 255 - 19
_D = (-121665 * pow(121666, _P - 2, _P)) % _P
_E = (_P - 1) // 2


def on_curve(key: bytes) -> bool:
    """True if a 32-byte key decompresses to an ed25519 point (a normal wallet); False for PDAs."""
    y = int.from_bytes(key, "little") & ((1 << 255) - 1)
    if y >= _P:
        return False
    # x^2 = (y^2 - 1) / (d y^2 + 1) has a root iff the product (y^2 - 1)(d y^2 + 1) is a square: one pow, no inverse.
    y2 = y * y % _P
    t = (y2 - 1) * (_D * y2 + 1) % _P
    return t == 0 or pow(t, _E, _P) == 1


def b58(b: bytes) -> str:
    n = int.from_bytes(b, "big")
    s = ""
    while n:
        n, r = divmod(n, 58)
        s = B58[r] + s
    return "1" * (len(b) - len(b.lstrip(b"\0"))) + s


def b58decode(s: str) -> bytes | None:
    try:
        n = 0
        for ch in s:
            n = n * 58 + B58.index(ch)
        pad = len(s) - len(s.lstrip("1"))
        raw = n.to_bytes((n.bit_length() + 7) // 8, "big") if n else b""
        out = b"\0" * pad + raw
        return out if len(out) == 32 else None
    except ValueError:
        return None


def _authorities(info: dict) -> set[str]:
    """Every authority / delegate key named in a parsed mint account (top level and extensions)."""
    out = {info.get("mintAuthority"), info.get("freezeAuthority")}
    for ext in info.get("extensions") or []:
        for k, v in (ext.get("state") or {}).items():
            if isinstance(v, str) and ("authority" in k.lower() or "delegate" in k.lower()):
                out.add(v)
    return {a for a in out if a}


# ------------------------------------------------------------------------------------------------- RPC
class Rpc:
    def __init__(self, http: Http):
        self.http = http
        key = os.getenv("HELIUS_API_KEY", "").strip()
        self._secret = key or None
        self.keyed = bool(key)
        self.url = f"https://mainnet.helius-rpc.com/?api-key={key}" if key else (os.getenv("SOLANA_RPC_URL") or PUBLIC_RPC)
        self.limiter = "helius" if key else "solana_rpc"
        http.limit(self.limiter, float(os.getenv("WALLETS_RPS", "5" if key else "2")))
        self.calls = 0

    def _scrub(self, msg: str) -> str:
        return msg.replace(self._secret, "REDACTED") if self._secret else msg

    async def call(self, method: str, params: list, timeout: float = 120, tries: int = 6):
        body = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}
        delay = 2.0
        for attempt in range(tries):
            self.calls += 1
            err = None
            try:
                # retries=0: the shared client would log the URL on retry, and the URL carries the key.
                r = await self.http.request("POST", self.url, limiter=self.limiter, retries=0, timeout=timeout, json=body)
                if r.status_code == 200:
                    res = r.json()
                    if "error" not in res:
                        return res["result"]
                    err = str(res["error"].get("message", res["error"]))
                else:
                    err = f"HTTP {r.status_code}"
                    if r.status_code not in (429, 500, 502, 503, 504):
                        raise RuntimeError(f"{method}: {err}")
            except RuntimeError:
                raise
            except Exception as e:  # noqa: BLE001  (transport errors)
                err = type(e).__name__
            if attempt < tries - 1:
                log.warning("%s retry %d: %s", method, attempt + 1, self._scrub(err or "")[:120])
                await asyncio.sleep(delay + random.random())
                delay = min(60.0, delay * 2)
        raise RuntimeError(f"{method}: {self._scrub(err or 'failed')[:160]}")

    async def mints(self, mints: list[str]) -> dict[str, dict]:
        """Program, decimals, current scaled-UI multiplier and authority keys for each mint."""
        out = {}
        for i in range(0, len(mints), 100):
            chunk = mints[i:i + 100]
            res = await self.call("getMultipleAccounts", [chunk, {"encoding": "jsonParsed"}])
            for mint, acc in zip(chunk, res["value"]):
                if not acc or not isinstance(acc.get("data"), dict):
                    continue
                info = acc["data"]["parsed"]["info"]
                mult = 1.0
                for ext in info.get("extensions") or []:
                    if ext.get("extension") == "scaledUiAmountConfig":
                        st = ext.get("state") or {}
                        mult = float(st.get("multiplier") or 1)
                        ts = st.get("newMultiplierEffectiveTimestamp")
                        if ts and time.time() >= float(ts):
                            mult = float(st.get("newMultiplier") or mult)
                out[mint] = {"program": acc["owner"], "decimals": int(info["decimals"]), "multiplier": mult,
                             "authorities": _authorities(info)}
        return out

    def jobs(self, program: str, mint: str, holders: float) -> list[list]:
        """Filter sets for one mint: one paged job (Helius), or 1 / 256 plain jobs (public RPC)."""
        base = [{"memcmp": {"offset": 0, "bytes": mint}}]
        if program == TOKEN:
            base.append({"dataSize": 165})
        if self.keyed or holders <= SPLIT_ABOVE_HOLDERS:
            return [base]
        return [base + [{"memcmp": {"offset": 32, "bytes": b58(bytes([i]))}}] for i in range(256)]

    async def balances(self, program: str, filters: list) -> list[tuple[bytes, int]]:
        """(owner bytes, raw amount) for every non-empty token account matching the filters."""
        cfg = {"encoding": "base64", "filters": filters, "dataSlice": {"offset": 32, "length": 40}}
        pages: list[list] = []
        if self.keyed:
            pk = None
            while True:
                c = dict(cfg, limit=PAGE, **({"paginationKey": pk} if pk else {}))
                res = await self.call("getProgramAccountsV2", [program, c])
                pages.append(res.get("accounts") or [])
                pk = res.get("paginationKey")
                if not pk:
                    break
        else:
            pages.append(await self.call("getProgramAccounts", [program, cfg], timeout=180))
        out = []
        for accs in pages:
            for a in accs:
                b = base64.b64decode(a["account"]["data"][0])
                amt = struct.unpack_from("<Q", b, 32)[0]
                if amt:
                    out.append((b[:32], amt))
        return out


# ------------------------------------------------------------------------------------------------- scan
def _custodians(data_dir: pathlib.Path) -> set[bytes]:
    p = data_dir / "csv" / "holder_exclusions.csv"
    if not p.exists():
        return set()
    with p.open() as f:
        return {k for k in (b58decode(r.get("address") or "") for r in csv.DictReader(f)) if k}


def _value_summary(values: list[float]) -> dict:
    v = sorted(values, reverse=True)
    tot = sum(v)
    n = len(v)

    def top(k):
        return sum(v[:max(1, k)]) / tot if n and tot else None
    return {"total": tot, "top10_wallets": top(10), "top100_wallets": top(100),
            "top1pct": top(math.ceil(n * 0.01)), "top10pct": top(math.ceil(n * 0.10)),
            "median": v[n // 2] if n else None, "mean": tot / n if n else None}


def _group_summary(group_idx: dict[str, int], gmasks: dict[tuple[int, bool], int]) -> dict | None:
    """Per group label ("sector:Information Technology", "type:Fixed income", ...): wallets holding any of it, the
    same among wallets worth $1k+, and wallets whose holdings in that dimension are only this group; plus, per
    dimension, how many groups wallets hold. Counts only."""
    if not group_idx:
        return None
    dims: dict[str, int] = {}
    for g, i in group_idx.items():
        d = g.split(":", 1)[0]
        dims[d] = dims.get(d, 0) | (1 << i)
    out: dict = {"wallets": sum(gmasks.values()), "wallets_1k": sum(v for (m, big), v in gmasks.items() if big),
                 "groups": {}, "per_dimension": {}}
    for g, i in group_idx.items():
        bit, dm = 1 << i, dims[g.split(":", 1)[0]]
        out["groups"][g] = {"any": sum(v for (m, _), v in gmasks.items() if m & bit),
                            "any_1k": sum(v for (m, big), v in gmasks.items() if big and m & bit),
                            "only": sum(v for (m, _), v in gmasks.items() if m & dm == bit)}
    for d, dm in dims.items():
        cnt = {"0": 0, "1": 0, "2": 0, "3+": 0}
        for (m, _), v in gmasks.items():
            k = (m & dm).bit_count()
            cnt["3+" if k >= 3 else str(k)] += v
        out["per_dimension"][d] = cnt
    return out


async def scan(http: Http, data_dir: pathlib.Path, limit: int | None = None, concurrency: int | None = None) -> dict:
    rpc = Rpc(http)
    conc = concurrency or (3 if rpc.keyed else 1)
    wm = json.loads((data_dir / "wallet_mints.json").read_text())["mints"]
    wm = [m for m in wm if m.get("mint")]
    wm.sort(key=lambda m: -(m.get("holders") or 0))
    if limit:
        wm = wm[:limit]
    info = await rpc.mints([m["mint"] for m in wm])
    issuer_keys = {k for k in (b58decode(a) for mi in info.values() for a in mi["authorities"]) if k}
    custodians = _custodians(data_dir)

    stock_idx: dict[str, int] = {}
    issuer_idx: dict[str, int] = {}
    group_idx: dict[str, int] = {}
    # owner -> [stock bitmask, issuer bitmask, token count, value USD, unpriced token count, group bitmask]
    owners: dict[bytes, list] = {}
    queue: asyncio.Queue = asyncio.Queue()
    parts_left: dict[str, int] = {}
    bad: set[str] = set()
    priced = 0
    for m in wm:
        mi = info.get(m["mint"])
        if not mi:
            bad.add(m["mint"])
            continue
        sbit = 1 << stock_idx.setdefault(m.get("rwa_id") or m["mint"], len(stock_idx))
        ibit = 1 << issuer_idx.setdefault(m.get("issuer") or "other", len(issuer_idx))
        gbit = 0
        for g in m.get("groups") or []:
            gbit |= 1 << group_idx.setdefault(g, len(group_idx))
        price = m.get("price")
        unit = (mi["multiplier"] * float(price) / 10 ** mi["decimals"]) if price else None
        priced += unit is not None
        parts = rpc.jobs(mi["program"], m["mint"], m.get("holders") or 0)
        parts_left[m["mint"]] = len(parts)
        for f in parts:
            queue.put_nowait((m["mint"], mi["program"], f, sbit, ibit, gbit, unit))

    t0 = time.monotonic()
    accounts = 0
    done_mints = 0

    def add(rows, sbit, ibit, gbit, unit):
        up = 0 if unit is not None else 1
        u = unit or 0.0
        for owner, amt in rows:
            o = owners.get(owner)
            if o is None:
                owners[owner] = [sbit, ibit, 1, amt * u, up, gbit]
            else:
                o[0] |= sbit
                o[1] |= ibit
                o[2] += 1
                o[3] += amt * u
                o[4] += up
                o[5] |= gbit

    async def worker():
        nonlocal accounts, done_mints
        while True:
            try:
                mint, program, f, sbit, ibit, gbit, unit = queue.get_nowait()
            except asyncio.QueueEmpty:
                return
            if mint in bad:
                continue
            try:
                rows = await rpc.balances(program, f)
            except Exception as e:  # noqa: BLE001
                bad.add(mint)
                log.warning("holder scan failed for one mint: %s", rpc._scrub(str(e))[:160])
                continue
            accounts += len(rows)
            add(rows, sbit, ibit, gbit, unit)
            parts_left[mint] -= 1
            if parts_left[mint] == 0:
                done_mints += 1
                if done_mints % 200 == 0:
                    log.info("wallet scan: %d/%d mints, %d accounts, %d owners, %d calls, %.0fs", done_mints, len(wm),
                             accounts, len(owners), rpc.calls, time.monotonic() - t0)

    await asyncio.gather(*(worker() for _ in range(conc)))
    done = sum(1 for k, v in parts_left.items() if v == 0 and k not in bad)
    fetched_s = round(time.monotonic() - t0)

    # Split owners into wallets and the three excluded groups (CPU-bound: a thread keeps the event loop alive).
    def classify():
        excl = {"program": [0, 0.0, 0], "issuer": [0, 0.0, 0], "custodian": [0, 0.0, 0]}   # owners, value, positions
        wallets, pdas = [], []   # wallets: (stocks, issuers, tokens, value, unpriced tokens)
        gmasks: dict[tuple[int, bool], int] = {}   # (group bitmask, worth $1k+) -> wallets
        for key, (smask, imask, ntok, val, unp, gmask) in owners.items():
            grp = ("issuer" if key in issuer_keys else "custodian" if key in custodians
                   else None if on_curve(key) else "program")
            if grp:
                e = excl[grp]
                e[0] += 1
                e[1] += val
                e[2] += ntok
                if grp == "program":
                    pdas.append(key)
            else:
                wallets.append((smask.bit_count(), imask.bit_count(), ntok, val, unp))
                gk = (gmask, val >= 1_000)
                gmasks[gk] = gmasks.get(gk, 0) + 1
        sample = random.sample(pdas, min(PDA_SAMPLE, len(pdas)))
        owners.clear()
        return excl, wallets, sample, gmasks

    excl, wallets, sample, gmasks = await asyncio.to_thread(classify)

    # Which programs own a sample of the program owners (counts by program only; the sample is not kept).
    tally: dict[str, int] = {}
    for i in range(0, len(sample), 100):
        try:
            res = await rpc.call("getMultipleAccounts", [[b58(k) for k in sample[i:i + 100]],
                                                         {"encoding": "base64", "dataSlice": {"offset": 0, "length": 0}}])
        except Exception as e:  # noqa: BLE001
            log.warning("program-owner sample failed: %s", rpc._scrub(str(e))[:120])
            break
        for a in res["value"]:
            prog = "none" if a is None else a["owner"]
            tally[prog] = tally.get(prog, 0) + 1
    del sample
    looked = sum(tally.values())
    groups: dict[str, int] = {}
    for prog, c in tally.items():
        kind = "maybe_wallet" if prog == "none" else OWNER_PROGRAMS.get(prog, ("other_program", ""))[0]
        groups[kind] = groups.get(kind, 0) + c
    top_programs = sorted(tally.items(), key=lambda kv: -kv[1])[:8]
    program_sample = {"n": looked, "groups": {k: v / looked for k, v in groups.items()} if looked else {},
                      "programs": [{"program": p, "label": "No account (bare PDA)" if p == "none"
                                    else OWNER_PROGRAMS.get(p, ("", "Other program"))[1], "share": c / looked}
                                   for p, c in top_programs]}

    n = len(wallets)
    stocks = [w[0] for w in wallets]
    values = [w[3] for w in wallets]
    positions = sum(w[2] for w in wallets)
    unpriced_positions = sum(w[4] for w in wallets)

    def bucket(lo, hi):
        sel = [w for w in wallets if w[0] >= lo and (hi is None or w[0] <= hi)]
        label = f"{lo}" if lo == hi else (f"{lo}+" if hi is None else f"{lo}–{hi}")
        return {"label": label, "lo": lo, "hi": hi, "wallets": len(sel), "value": sum(s[3] for s in sel)}

    bands = []
    for lo, hi, label in VALUE_BANDS:
        sel = [v for v in values if v >= lo and (hi is None or v < hi)]
        bands.append({"label": label, "lo": lo, "hi": hi, "wallets": len(sel), "value": sum(sel)})
    sv, ss = sorted(values), sorted(stocks)
    return {
        "as_of": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "source": "helius getProgramAccountsV2" if rpc.keyed else "solana getProgramAccounts",
        "rpc_calls": rpc.calls, "seconds": round(time.monotonic() - t0), "fetch_seconds": fetched_s,
        "mints_total": len(wm), "mints_scanned": done, "mints_failed": len(wm) - done, "mints_priced": priced,
        "stocks_scanned": len(stock_idx), "issuers": len(issuer_idx),
        "token_accounts": accounts,
        "wallets": n, "positions": positions,
        "positions_unpriced": unpriced_positions,
        "unpriced_position_share": (unpriced_positions / positions) if positions else None,
        "excluded": {k: {"owners": v[0], "value": v[1], "positions": v[2]} for k, v in excl.items()},
        "program_sample": program_sample,
        "at_least_stocks": {str(k): sum(1 for s in stocks if s >= k) for k in AT_LEAST_STOCKS},
        "at_least_value": {str(t): sum(1 for v in values if v >= t) for t in AT_LEAST_VALUE},
        "by_stocks": [bucket(lo, hi) for lo, hi in STOCK_BUCKETS],
        "by_tokens": {"1": sum(1 for w in wallets if w[2] == 1), "2-4": sum(1 for w in wallets if 2 <= w[2] <= 4),
                      "5+": sum(1 for w in wallets if w[2] >= 5)},
        "value_bands": bands,
        "by_issuers": {"1": sum(1 for w in wallets if w[1] == 1), "2": sum(1 for w in wallets if w[1] == 2),
                       "3+": sum(1 for w in wallets if w[1] >= 3)},
        "cross": {str(t): {"n": sum(1 for v in values if v >= t),
                           "2": sum(1 for w in wallets if w[3] >= t and w[0] >= 2),
                           "5": sum(1 for w in wallets if w[3] >= t and w[0] >= 5)} for t in (0, 500, 1_000, 10_000)},
        "value": _value_summary(values),
        "groups": _group_summary(group_idx, gmasks),
        "mean_stocks": (sum(stocks) / n) if n else None,
        "cdf_value": [{"usd": e, "below": bisect.bisect_left(sv, e) / n if n else None} for e in CDF_EDGES],
        "cdf_stocks": [{"stocks": k, "below": bisect.bisect_left(ss, k) / n if n else None} for k in range(1, 61)],
    }
