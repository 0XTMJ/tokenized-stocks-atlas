"""tokenized-stocks-atlas collector.

Tasks (snapshots into Postgres):
  rwa_daily   daily    /rwas/markets (all pages) + /rwas/{id} detail sweep -> tokens, issuers, chains, perps
  pools       6 h      Solana pools for every Solana tokenized-stock mint (liquidity history starts here)
  meta        1 h      Jupiter price v3 per Solana mint (price, liquidity, underlying stock price, multiplier)
  holders     daily    holder-count history + top holders per Solana mint        (CoinGecko Analyst key only)
  tickers     daily    venues per RWA (CEX + DEX, depth, spread)                  (CoinGecko paid key only)
  history     daily    tokenized market cap / volume history backfill per RWA     (CoinGecko paid key only)
  wallets     daily    every holder of every Solana stock mint over Solana RPC, grouped by wallet; aggregates only
  controls    daily    each Solana stock mint's issuer powers (freeze, permanent delegate, pause, fees, ...)
  quotes      daily    Jupiter round-trip quotes at $100 / $1k / $10k for the most-held Solana stock mints
  perps       12 h     perp tickers on tokenized-stock underlyings (price, index, funding, OI) on the top 100 venues
  jup_stats   6 h      Jupiter's own 24 h volume per Solana stock mint (venues CoinGecko's pools miss)
  ondo_flow   6 h      Ondo's request-for-quote fills on Solana: every mint/redeem of its mint program, hourly per token
  archer      daily    Archer order-book markets on stock tokens (from the chain) and its public volume totals
  defi        6 h      stock tokens in Solana lending: Kamino reserves, Jupiter Lend vaults, Loopscale collateral, with rates
  + collector/sources.py: networks, token_markets, chain_tokens, holder_snaps, pool_ohlcv, token_history

Run: python -m collector.main            (needs DATABASE_URL)
     python -m collector.main --dry-run   (no DB: a few calls, prints what it sees)
"""
from __future__ import annotations

import argparse
import asyncio
import datetime as dt
import logging
import os
import pathlib

from common.coingecko import CoinGecko
from common.db import insert_many, j, migrate, open_pool
from common.extra_tokens import CG_ADDRESSES, LIVE_TOKEN_ROWS, extra_tokens
from common.http import Http
from common.jupiter_meta import token_meta
from common.runner import every

from . import sources as S

log = logging.getLogger("collector")
ROOT = pathlib.Path(__file__).resolve().parents[1]


def make_http() -> Http:
    http = Http(os.getenv("HTTP_USER_AGENT", "tokenized-stocks-atlas/0.1 (hackathon research collector)"))
    http.limit("jupiter", float(os.getenv("JUP_RPS", "0.5")))
    http.limit("jupiter_quote", float(os.getenv("JUP_QUOTE_RPS", "0.8")))
    http.limit("archer", 0.5)
    http.limit("kamino", 2.0)
    http.limit("loopscale", 1.0)
    return http


def today() -> dt.date:
    return dt.datetime.now(dt.timezone.utc).date()


def _f(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _ts(v):
    try:
        return dt.datetime.fromisoformat(str(v).replace("Z", "+00:00")) if v else None
    except ValueError:
        return None


# ------------------------------------------------------------------------------------------------- RWA daily
async def task_rwa_daily(pool, cg: CoinGecko) -> tuple[int, dict]:
    d = today()
    markets = await cg.rwas_markets_all()
    rows = []
    for m in markets:
        tm = m.get("tokenized_market_data") or {}
        rows.append((d, m["id"], m.get("symbol"), m.get("name"), m.get("asset_type"), tm.get("current_price"),
                     tm.get("market_cap"), tm.get("total_volume"), j(m)))
    async with pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.executemany("""insert into rwa_markets_snap (snap_date, rwa_id, symbol, name, asset_type, price,
                                     market_cap, volume, raw) values (%s,%s,%s,%s,%s,%s,%s,%s,%s)
                                     on conflict (snap_date, rwa_id) do nothing""", rows)
        cur = await conn.execute("select rwa_id from rwa_detail_snap where snap_date = %s", (d,))
        done = {r[0] for r in await cur.fetchall()}
    todo = [m for m in markets if m["id"] not in done]
    # biggest first, so a partial sweep still covers what matters
    todo.sort(key=lambda m: -((m.get("tokenized_market_data") or {}).get("market_cap") or 0))
    n_tok = 0
    for m in todo:
        try:
            det = await cg.rwa(m["id"])
        except Exception as e:  # noqa: BLE001
            log.warning("rwa detail %s failed: %s", m["id"], e)
            continue
        toks = []
        for t in det.get("tokens") or []:
            iss = t.get("issuer_details") or {}
            plats = t.get("platforms") or {}
            toks.append((d, m["id"], t.get("id"), (t.get("symbol") or "").upper(), iss.get("id"), iss.get("name"),
                         j(plats), plats.get("solana"), j(t.get("perps_market_data"))))
        async with pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute("insert into rwa_detail_snap (snap_date, rwa_id, raw) values (%s,%s,%s) on conflict do nothing",
                                  (d, m["id"], j(det)))
                if toks:
                    # CoinGecko's row wins over a hand-mapped one with the same id on the same day
                    await cur.executemany("""insert into rwa_tokens (snap_date, rwa_id, token_id, token_symbol, issuer_id,
                                             issuer_name, platforms, solana_mint, perps, source)
                                             values (%s,%s,%s,%s,%s,%s,%s,%s,%s,'coingecko')
                                             on conflict (snap_date, token_id) do update set rwa_id = excluded.rwa_id,
                                               token_symbol = excluded.token_symbol, issuer_id = excluded.issuer_id,
                                               issuer_name = excluded.issuer_name, platforms = excluded.platforms,
                                               solana_mint = excluded.solana_mint, perps = excluded.perps, source = 'coingecko'
                                             where rwa_tokens.source <> 'coingecko'""", toks)
        n_tok += len(toks)
    extra, listed = await upsert_extra_tokens(pool, d, {m["id"] for m in markets})
    return len(markets), {"markets": len(markets), "details_fetched": len(todo), "tokens": n_tok, "extra_tokens": extra,
                          "extra_now_listed": listed, "cg_tier": cg.tier}


async def upsert_extra_tokens(pool, d: dt.date, rwa_ids: set[str]) -> tuple[int, list[str]]:
    """Issuer tokens CoinGecko's /rwas detail misses (reference/extra_tokens.csv), for RWAs it lists. Skipped once
    CoinGecko lists the address (under any token) or the token id itself: its own row is then used instead."""
    async with pool.connection() as conn:
        cg_addr = {r[0] for r in await (await conn.execute(CG_ADDRESSES)).fetchall()}
        cg_ids = {r[0] for r in await (await conn.execute(
            "select distinct token_id from rwa_tokens where source = 'coingecko'")).fetchall()}
    extra, listed = [], []
    for r in extra_tokens():
        if r["rwa_id"] not in rwa_ids:
            continue
        if r["address"].lower() in cg_addr or r["token_id"] in cg_ids:
            listed.append(r["token_id"])
            continue
        extra.append((d, r["rwa_id"], r["token_id"], r["token_symbol"].upper(), r["issuer_id"], r["issuer_name"],
                      j({r["network"]: r["address"]}), r["address"] if r["network"] == "solana" else None, None))
    if listed:
        log.info("CoinGecko now lists %s: using its rows; these can be removed from reference/extra_tokens.csv", listed)
    if extra:
        async with pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.executemany("""insert into rwa_tokens (snap_date, rwa_id, token_id, token_symbol, issuer_id,
                                         issuer_name, platforms, solana_mint, perps, source)
                                         values (%s,%s,%s,%s,%s,%s,%s,%s,%s,'manual')
                                         on conflict (snap_date, token_id) do nothing""", extra)
    return len(extra), listed


async def solana_mints(pool) -> list[tuple[str, str]]:
    async with pool.connection() as conn:
        cur = await conn.execute(f"""select distinct on (solana_mint) solana_mint, rwa_id from {LIVE_TOKEN_ROWS} t
                                    where solana_mint is not null
                                    order by solana_mint, (source = 'coingecko') desc, snap_date desc""")
        return [(r[0], r[1]) for r in await cur.fetchall()]


# ------------------------------------------------------------------------------------------------- pools / meta
def _pool_rows(mint: str, payload: dict) -> list[tuple]:
    rows = []
    for p in payload.get("data") or []:
        a = p.get("attributes") or {}
        rel = p.get("relationships") or {}
        dex = ((rel.get("dex") or {}).get("data") or {}).get("id")
        base = ((rel.get("base_token") or {}).get("data") or {}).get("id")
        quote = ((rel.get("quote_token") or {}).get("data") or {}).get("id")
        vol = a.get("volume_usd") or {}
        rows.append((mint, a.get("address"), dex, a.get("name"), base, quote, _f(a.get("reserve_in_usd")),
                     _f(vol.get("h24")), _f(a.get("pool_fee_percentage")), _f(a.get("base_token_liquidity_usd")),
                     _f(a.get("quote_token_liquidity_usd")), _f(a.get("base_token_price_usd")),
                     _ts(a.get("pool_created_at")), j(vol), j(a.get("transactions")), j(a)))
    return rows


POOL_COLS = ["mint", "pool_address", "dex", "name", "base_token", "quote_token", "reserve_usd", "volume_h24", "fee_pct",
             "base_liq_usd", "quote_liq_usd", "price_usd", "pool_created_at", "volume", "transactions", "raw"]


async def task_pools(pool, cg: CoinGecko) -> tuple[int, dict]:
    mints = await solana_mints(pool)
    n = 0
    for mint, _ in mints:
        try:
            payload = await cg.token_pools("solana", mint)
        except Exception as e:  # noqa: BLE001
            log.warning("pools %s failed: %s", mint, e)
            continue
        n += await insert_many(pool, "pool_snap", POOL_COLS, _pool_rows(mint, payload))
    return n, {"mints": len(mints), "source": "coingecko" if cg.has_onchain else "geckoterminal"}


async def task_meta(pool, http: Http) -> int:
    mints = [m for m, _ in await solana_mints(pool)]
    meta = await token_meta(http, mints)
    rows = [(m, v["usd_price"], v["decimals"], v["liquidity"], v["stock_price"], v["stock_source"], v["multiplier"],
             v["new_multiplier"], j(v["raw"])) for m, v in meta.items()]
    return await insert_many(pool, "token_meta", ["mint", "usd_price", "decimals", "liquidity", "stock_price",
                                                  "stock_source", "multiplier", "new_multiplier", "raw"], rows)


# ------------------------------------------------------------------------------------------------- paid-key tasks
async def _save(pool, kind: str, key: str, payload) -> None:
    await insert_many(pool, "raw_payloads", ["kind", "key", "payload"], [(kind, key, j(payload))])


async def task_holders(pool, cg: CoinGecko, sol_min_mcap: float = 10_000, other_min_mcap: float = 1_000_000,
                       top_holders_min_mcap: float = 100_000) -> tuple[int, dict]:
    """Holder history (holders_chart: 'max' once, then the last 30 days daily) for Solana deployments of tokens worth
    >= $10k and other chains' deployments of tokens worth >= $1M; top 40 holders for Solana tokens worth >= $100k."""
    if not cg.is_paid:
        return 0, {"skipped": "needs CoinGecko Analyst key"}
    deps = [d for d in await S.deployments(pool)
            if d[4] >= (sol_min_mcap if d[0] == "solana" else other_min_mcap)]
    deps.sort(key=lambda d: (d[0] != "solana", -d[4]))
    async with pool.connection() as conn:
        cur = await conn.execute("select distinct key from raw_payloads where kind = 'holders_chart_max'")
        have_max = {r[0] for r in await cur.fetchall()}
    n = 0
    for net, addr, _, _, mcap in deps:
        key = f"{net}:{addr}"
        calls = [("holders_chart_30d", lambda: cg.holders_chart(net, addr, "30")) if key in have_max
                 else ("holders_chart_max", lambda: cg.holders_chart(net, addr, "max"))]
        if net == "solana" and mcap >= top_holders_min_mcap:
            calls.append(("top_holders", lambda: cg.top_holders(net, addr, 40)))
        for kind, call in calls:
            try:
                await _save(pool, kind, key, await call())
                n += 1
            except Exception as e:  # noqa: BLE001
                log.warning("%s %s failed: %s", kind, key, e)
    parsed = await S.parse_holder_history(pool)
    return n, {"deployments": len(deps), "history_rows": parsed}


async def _rwa_ids_with_tokens(pool) -> list[str]:
    async with pool.connection() as conn:
        cur = await conn.execute("""select rwa_id from rwa_markets_snap where snap_date = (select max(snap_date) from rwa_markets_snap)
                                    and coalesce(market_cap,0) > 0 order by market_cap desc""")
        return [r[0] for r in await cur.fetchall()]


async def task_tickers(pool, cg: CoinGecko) -> tuple[int, dict]:
    if not cg.is_paid:
        return 0, {"skipped": "needs CoinGecko paid key"}
    n = 0
    for rid in await _rwa_ids_with_tokens(pool):
        for page in range(1, 20):
            try:
                d = await cg.rwa_tickers(rid, page)
            except Exception as e:  # noqa: BLE001
                log.warning("tickers %s p%d failed: %s", rid, page, e)
                break
            await _save(pool, "rwa_tickers", f"{rid}:{page}", d)
            n += 1
            if len(d.get("tickers") or []) < 100:
                break
    return n, {}


async def task_history(pool, cg: CoinGecko) -> tuple[int, dict]:
    if not cg.is_paid:
        return 0, {"skipped": "needs CoinGecko paid key"}
    async with pool.connection() as conn:
        cur = await conn.execute("select distinct key from raw_payloads where kind = 'rwa_market_chart'")
        have = {r[0] for r in await cur.fetchall()}
    n = 0
    for rid in await _rwa_ids_with_tokens(pool):
        days = "2" if rid in have else "max"   # backfill once, then top up daily
        try:
            await _save(pool, "rwa_market_chart" if days == "max" else "rwa_market_chart_2d", rid, await cg.rwa_market_chart(rid, days))
            n += 1
        except Exception as e:  # noqa: BLE001
            log.warning("history %s failed: %s", rid, e)
    return n, {"parsed_rows": await S.parse_rwa_history(pool)}


# ------------------------------------------------------------------------------------------------- usage
USAGE_ALERT_REMAINING = 200_000


async def task_usage(cg: CoinGecko) -> tuple[int, dict]:
    """CoinGecko /key: monthly credits used and remaining for the (shared) key, logged to collector_runs."""
    if not cg.is_paid:
        return 0, {"skipped": "no key"}
    u = await cg.key_usage()
    rem = u.get("current_remaining_monthly_calls")
    if rem is not None and rem < USAGE_ALERT_REMAINING:
        log.warning("CoinGecko credits low: %s remaining this month", rem)
    return int(u.get("current_total_monthly_calls") or 0), {**u, "low": bool(rem is not None and rem < USAGE_ALERT_REMAINING)}


# ------------------------------------------------------------------------------------------------- wallets
async def task_wallets(pool, http: Http) -> tuple[int, dict]:
    """Wallet concentration on Solana: every holder of every stock mint, grouped by wallet. Only aggregate
    counts are stored (raw_payloads kind wallet_concentration); no address is kept or logged."""
    from . import wallets as WL
    out = pathlib.Path(os.getenv("OUT_DIR", "/data"))
    if not (out / "wallet_mints.json").exists():
        return 0, {"skipped": "wallet_mints.json not published yet"}
    res = await WL.scan(http, out)
    await _save(pool, "wallet_concentration", "solana", res)
    return res["wallets"], {k: res[k] for k in ("wallets", "token_accounts", "mints_scanned", "mints_failed", "seconds")}


async def task_controls(pool, http: Http) -> tuple[int, dict]:
    """Issuer control powers per Solana stock mint (raw_payloads kind mint_controls; key ids hashed)."""
    from . import controls as CT
    from .wallets import Rpc
    mints = sorted({m for m, _ in await solana_mints(pool)})
    res = await CT.scan(Rpc(http), mints)
    await _save(pool, "mint_controls", "solana", res)
    return len(res["mints"]), {"mints": len(res["mints"]), "missing": res["missing"], "keys": len(res["keys"])}


async def task_quotes(pool, http: Http) -> tuple[int, dict]:
    """Cost to trade: Jupiter round-trip quotes at fixed sizes (raw_payloads kind jupiter_quotes)."""
    from . import quotes as QT
    out = pathlib.Path(os.getenv("OUT_DIR", "/data"))
    if not (out / "wallet_mints.json").exists():
        return 0, {"skipped": "wallet_mints.json not published yet"}
    res = await QT.scan(http, out)
    await _save(pool, "jupiter_quotes", "solana", res)
    return len(res["mints"]), {"mints": len(res["mints"]), "errors": res["errors"], "seconds": res["seconds"]}


async def task_perps(pool, cg: CoinGecko) -> tuple[int, dict]:
    """Perp tickers with an rwa_id on the top derivatives exchanges (raw_payloads kind perp_tickers)."""
    from . import perps as PP
    res = await PP.scan(cg)
    await _save(pool, "perp_tickers", "all", res)
    return len(res["tickers"]), {"tickers": len(res["tickers"]), "exchanges": res["exchanges"], "failed": res["failed"]}


# ------------------------------------------------------------------------------------------------- flows CoinGecko misses
async def task_jup_stats(pool, http: Http) -> tuple[int, dict]:
    """Jupiter's 24 h buy/sell volume per Solana stock mint (raw_payloads kind jupiter_token_stats)."""
    from . import flows as FL
    res = await FL.jupiter_stats(http, sorted({m for m, _ in await solana_mints(pool)}))
    await _save(pool, "jupiter_token_stats", "solana", res)
    return len(res["tokens"]), {"tokens": len(res["tokens"]), "failed": res["failed"]}


async def task_ondo_flow(pool, http: Http) -> tuple[int, dict]:
    """Ondo's RFQ mint/redeem fills since the last run (raw_payloads kind ondo_flow; hourly totals, no addresses)."""
    from . import flows as FL
    from .wallets import Rpc
    async with pool.connection() as conn:
        cur = await conn.execute("""select distinct solana_mint from rwa_tokens
                                    where solana_mint is not null and issuer_name ilike 'ondo%'""")
        ondo = {r[0] for r in await cur.fetchall()}
        cur = await conn.execute("""select payload->>'newest_sig' from raw_payloads where kind = 'ondo_flow'
                                    and payload->>'newest_sig' is not null order by ts desc limit 1""")
        row = await cur.fetchone()
    if not ondo:
        return 0, {"skipped": "no Ondo mints yet"}
    res = await FL.ondo_flow(Rpc(http), ondo, row[0] if row else None)
    await _save(pool, "ondo_flow", "solana", res)
    return res["fills"], {k: res[k] for k in ("transactions", "fills", "fills_no_usd", "failed", "complete", "seconds")}


async def task_archer(pool, http: Http) -> tuple[int, dict]:
    """Archer's stock-token markets and volume totals (raw_payloads kind archer_markets)."""
    from . import flows as FL
    from .wallets import Rpc
    res = await FL.archer(http, Rpc(http), {m for m, _ in await solana_mints(pool)})
    await _save(pool, "archer_markets", "solana", res)
    return len(res["stock_markets"]), {"markets": res["markets_total"], "stock_markets": len(res["stock_markets"]),
                                       "per_market_volume": res["per_market_volume"]}


# ------------------------------------------------------------------------------------------------- DeFi lending
async def task_defi(pool, http: Http) -> tuple[int, dict]:
    """Stock tokens lent, borrowed and borrowed against on Kamino, Jupiter Lend and Loopscale (raw_payloads kind
    defi_lending), plus Kamino's daily history per reserve (kind kamino_reserve_history, key market:reserve)."""
    from . import defi as DF
    mints = {m for m, _ in await solana_mints(pool)}
    res = await DF.scan(http, mints)
    await _save(pool, "defi_lending", "solana", res)
    async with pool.connection() as conn:
        cur = await conn.execute("""select key, max(payload->>'last') from raw_payloads
                                    where kind = 'kamino_reserve_history' group by key""")
        last = {r[0]: r[1] for r in await cur.fetchall()}
    n_hist = 0
    for market, reserve, mint in DF.kamino_reserves(res):
        key = f"{market}:{reserve}"
        start = (dt.date.fromisoformat(last[key]) - dt.timedelta(days=3)) if last.get(key) else DF.KAMINO_HISTORY_START
        try:
            pts = await DF.kamino_history(http, market, reserve, start)
        except Exception as e:  # noqa: BLE001
            log.warning("kamino history %s failed: %s", key, type(e).__name__)
            continue
        if pts:
            await _save(pool, "kamino_reserve_history", key, {"market": market, "reserve": reserve, "mint": mint,
                                                              "last": pts[-1]["t"], "points": pts})
            n_hist += 1
    k, jv, ls = res.get("kamino") or {}, res.get("jupiter") or {}, res.get("loopscale") or {}
    return len(k.get("markets") or []) + len(jv.get("vaults") or []) + len(ls.get("deposited") or {}), {
        "kamino_markets": len(k.get("markets") or []), "jupiter_vaults": len(jv.get("vaults") or []),
        "loopscale_principals": len(ls.get("deposited") or {}), "kamino_histories": n_hist, "errors": res["errors"]}


# ------------------------------------------------------------------------------------------------- publish
async def task_publish() -> tuple[int, dict]:
    """Rebuild the site's JSON/CSV (analytics.build) into OUT_DIR; runs in a thread (pandas is CPU-bound)."""
    from analytics.build import build  # local import: keeps the collector importable without pandas
    out = pathlib.Path(os.getenv("OUT_DIR", "/data"))
    cov = await asyncio.to_thread(build, out)
    return cov.get("rwas_with_detail") or 0, {k: cov.get(k) for k in ("rwas_with_detail", "deployments_with_holders",
                                                                         "solana_pools", "growth_source", "key_tier")}


# ------------------------------------------------------------------------------------------------- entry
async def dry_run() -> None:
    http = make_http()
    cg = CoinGecko(http)
    print("coingecko tier:", cg.tier)
    mk = await cg.rwas_markets(1)
    print("rwas page1:", len(mk), "first:", mk[0]["id"])
    det = await cg.rwa("mcdonald-s")
    sol = [(t["id"], (t.get("platforms") or {}).get("solana")) for t in det.get("tokens") or [] if (t.get("platforms") or {}).get("solana")]
    print("mcdonald-s solana tokens:", sol)
    if sol:
        p = await cg.token_pools("solana", sol[-1][1])
        rows = _pool_rows(sol[-1][1], p)
        print("pools:", len(rows), [(r[2], r[6], r[7]) for r in rows[:3]])
        meta = await token_meta(http, [s[1] for s in sol])
        print("meta:", {k: {kk: vv for kk, vv in v.items() if kk != 'raw'} for k, v in meta.items()})
    await http.aclose()


async def main() -> None:
    http = make_http()
    cg = CoinGecko(http)
    pool = await open_pool()
    await migrate(pool, ROOT / "migrations")
    log.info("atlas collector starting: coingecko tier=%s", cg.tier)
    await asyncio.gather(
        every(pool, "rwa_daily", 24 * 3600, lambda: task_rwa_daily(pool, cg)),
        every(pool, "pools", 12 * 3600, lambda: task_pools(pool, cg), initial_delay_s=600),
        every(pool, "meta", 3600, lambda: task_meta(pool, http), initial_delay_s=900),   # hourly: premium by NYSE session
        every(pool, "holders", 24 * 3600, lambda: task_holders(pool, cg), initial_delay_s=1500),
        every(pool, "tickers", 24 * 3600, lambda: task_tickers(pool, cg), initial_delay_s=1800),
        every(pool, "history", 24 * 3600, lambda: task_history(pool, cg), initial_delay_s=2100),
        every(pool, "networks", 24 * 3600, lambda: S.task_networks(pool, cg), initial_delay_s=30),
        every(pool, "token_markets", 6 * 3600, lambda: S.task_token_markets(pool, cg), initial_delay_s=300),
        every(pool, "chain_tokens", 12 * 3600, lambda: S.task_chain_tokens(pool, cg), initial_delay_s=2700),
        every(pool, "holder_snaps", 12 * 3600, lambda: S.task_holder_snaps(pool, cg), initial_delay_s=3000),
        every(pool, "pool_ohlcv", 12 * 3600, lambda: S.task_pool_ohlcv(pool, cg), initial_delay_s=3300),
        every(pool, "token_history", 6 * 3600, lambda: S.task_token_history(pool, cg), initial_delay_s=3600),
        every(pool, "wallets", 24 * 3600, lambda: task_wallets(pool, http), initial_delay_s=4200),
        every(pool, "controls", 24 * 3600, lambda: task_controls(pool, http), initial_delay_s=240),
        every(pool, "quotes", 24 * 3600, lambda: task_quotes(pool, http), initial_delay_s=480),
        every(pool, "perps", 12 * 3600, lambda: task_perps(pool, cg), initial_delay_s=360),
        every(pool, "jup_stats", 6 * 3600, lambda: task_jup_stats(pool, http), initial_delay_s=420),
        every(pool, "ondo_flow", 6 * 3600, lambda: task_ondo_flow(pool, http), initial_delay_s=540),
        every(pool, "archer", 24 * 3600, lambda: task_archer(pool, http), initial_delay_s=660),
        every(pool, "defi", 6 * 3600, lambda: task_defi(pool, http), initial_delay_s=180),
        every(pool, "publish", 3600, task_publish, initial_delay_s=120),
        every(pool, "usage", 6 * 3600, lambda: task_usage(cg), initial_delay_s=60),
    )


async def run_once(name: str) -> None:
    """Run one task now (python -m collector.main --once holder_snaps)."""
    http = make_http()
    cg = CoinGecko(http)
    pool = await open_pool()
    await migrate(pool, ROOT / "migrations")
    tasks = {
        "rwa_daily": lambda: task_rwa_daily(pool, cg), "pools": lambda: task_pools(pool, cg),
        "meta": lambda: task_meta(pool, http), "holders": lambda: task_holders(pool, cg),
        "tickers": lambda: task_tickers(pool, cg), "history": lambda: task_history(pool, cg),
        "networks": lambda: S.task_networks(pool, cg), "token_markets": lambda: S.task_token_markets(pool, cg),
        "chain_tokens": lambda: S.task_chain_tokens(pool, cg), "holder_snaps": lambda: S.task_holder_snaps(pool, cg),
        "pool_ohlcv": lambda: S.task_pool_ohlcv(pool, cg), "token_history": lambda: S.task_token_history(pool, cg),
        "publish": task_publish, "usage": lambda: task_usage(cg), "wallets": lambda: task_wallets(pool, http),
        "controls": lambda: task_controls(pool, http),
        "quotes": lambda: task_quotes(pool, http),
        "perps": lambda: task_perps(pool, cg),
        "jup_stats": lambda: task_jup_stats(pool, http),
        "ondo_flow": lambda: task_ondo_flow(pool, http),
        "archer": lambda: task_archer(pool, http),
        "defi": lambda: task_defi(pool, http),
    }
    print(name, await tasks[name]())
    await pool.close()
    await http.aclose()


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--once", help="run one task now and exit")
    args = ap.parse_args()
    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(name)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    asyncio.run(dry_run() if args.dry_run else run_once(args.once) if args.once else main())
