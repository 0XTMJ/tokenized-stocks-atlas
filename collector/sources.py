"""Collector tasks feeding the metrics layer (work keyless; faster and richer with the CoinGecko key).

  networks        daily   /onchain/networks -> network_map (CoinGecko platform id -> onchain network id)
  token_markets   6 h     /coins/markets for every issuer token -> token_market_snap
  chain_tokens    daily   /onchain/networks/{net}/tokens/multi per chain deployment -> chain_token_snap
  holder_snaps    daily   /onchain/networks/{net}/tokens/{addr}/info (holders + distribution) -> holder_snap
  pool_ohlcv      daily   /onchain/networks/solana/pools/{addr}/ohlcv/day|hour for the top Solana pools -> pool_ohlcv
  token_history   daily   /coins/{id}/market_chart (365 d keyless) backfill per issuer token -> token_history
Parsers for the key-only payloads (rwa_market_chart, holders_chart) also live here.
"""
from __future__ import annotations

import datetime as dt
import logging

from common.coingecko import CoinGecko
from common.db import insert_many, j
from common.extra_tokens import LIVE_TOKEN_ROWS

log = logging.getLogger("collector.sources")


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


async def _rows(pool, sql: str, *args) -> list[tuple]:
    async with pool.connection() as conn:
        cur = await conn.execute(sql, args or None)
        return await cur.fetchall()


async def _exec_many(pool, sql: str, rows: list[tuple]) -> int:
    if not rows:
        return 0
    async with pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.executemany(sql, rows)
    return len(rows)


# Hand-mapped tokens (no /coins/markets row) get their market cap from the onchain token data, so holder-history and
# top-holder thresholds treat them like any other token.
LATEST_TOKENS = f"""
  with t as (select distinct on (token_id) token_id, rwa_id, platforms, source from {LIVE_TOKEN_ROWS} x
             order by token_id, snap_date desc),
       m as (select distinct on (token_id) token_id, market_cap from token_market_snap order by token_id, ts desc),
       c as (select token_id, sum(supply * price) as mcap from (
               select distinct on (network, address) token_id, supply, price from chain_token_snap
               where ts > now() - interval '3 days' and token_id in (select token_id from t where source = 'manual')
               order by network, address, ts desc) x group by token_id)
  select t.token_id, t.rwa_id, t.platforms,
         coalesce(m.market_cap, case when t.source = 'manual' then c.mcap end, 0) as mcap
  from t left join m using (token_id) left join c using (token_id)
  order by 4 desc"""


# ------------------------------------------------------------------------------------------------- networks
async def task_networks(pool, cg: CoinGecko) -> tuple[int, dict]:
    rows = []
    for page in range(1, 40):
        d = await cg.networks(page)
        data = d.get("data") or []
        for n in data:
            a = n.get("attributes") or {}
            if a.get("coingecko_asset_platform_id"):
                rows.append((a["coingecko_asset_platform_id"], n["id"], a.get("name")))
        if not (d.get("links") or {}).get("next") or not data:
            break
    n = await _exec_many(pool, """insert into network_map (platform_id, network_id, name) values (%s,%s,%s)
                                  on conflict (platform_id) do update set network_id = excluded.network_id,
                                  name = excluded.name, ts = now()""", rows)
    return n, {"pages": page}


async def deployments(pool) -> list[tuple[str, str, str, str, float]]:
    """(network, address, token_id, rwa_id, token_mcap) for every chain deployment we can map, biggest first."""
    nm = dict(await _rows(pool, "select platform_id, network_id from network_map"))
    out, seen = [], set()
    for token_id, rwa_id, plats, mcap in await _rows(pool, LATEST_TOKENS):
        for plat, addr in (plats or {}).items():
            net = nm.get(plat)
            if not net or not addr or (net, addr) in seen:
                continue
            seen.add((net, addr))
            out.append((net, addr, token_id, rwa_id, mcap or 0.0))
    return out


# ------------------------------------------------------------------------------------------------- token markets
async def task_token_markets(pool, cg: CoinGecko) -> tuple[int, dict]:
    # CoinGecko's own token ids only: a hand-mapped token has no /coins id until CoinGecko lists it
    ids = [r[0] for r in await _rows(pool, "select token_id from rwa_tokens group by token_id having bool_or(source = 'coingecko')")]
    n = 0
    for i in range(0, len(ids), 200):
        try:
            data = await cg.coins_markets(ids[i:i + 200])
        except Exception as e:  # noqa: BLE001
            log.warning("coins/markets chunk %d failed: %s", i, e)
            continue
        rows = [(m["id"], _f(m.get("current_price")), _f(m.get("market_cap")), _f(m.get("fully_diluted_valuation")),
                 _f(m.get("total_volume")), _f(m.get("circulating_supply")), _f(m.get("total_supply")), j(m))
                for m in data or []]
        n += await insert_many(pool, "token_market_snap", ["token_id", "price", "market_cap", "fdv", "volume",
                                                           "circ_supply", "total_supply", "raw"], rows)
    return n, {"tokens": len(ids)}


# ------------------------------------------------------------------------------------------------- chain tokens
async def task_chain_tokens(pool, cg: CoinGecko) -> tuple[int, dict]:
    deps = await deployments(pool)
    by_net: dict[str, list[tuple]] = {}
    for d in deps:
        by_net.setdefault(d[0], []).append(d)
    n, failed = 0, 0
    for net, items in by_net.items():
        tok_of = {a.lower(): t for _, a, t, _, _ in items}
        for i in range(0, len(items), 30):
            chunk = items[i:i + 30]
            try:
                payload = await cg.tokens_multi(net, [c[1] for c in chunk])
            except Exception as e:  # noqa: BLE001
                failed += 1
                log.warning("tokens multi %s failed: %s", net, e)
                continue
            rows = []
            for t in payload.get("data") or []:
                a = t.get("attributes") or {}
                addr = a.get("address") or ""
                rows.append((net, addr, tok_of.get(addr.lower()), _f(a.get("normalized_total_supply")),
                             _f(a.get("price_usd")), _f(a.get("market_cap_usd")), _f(a.get("fdv_usd")),
                             _f(a.get("total_reserve_in_usd")), _f((a.get("volume_usd") or {}).get("h24")), j(a)))
            n += await insert_many(pool, "chain_token_snap", ["network", "address", "token_id", "supply", "price",
                                                              "market_cap", "fdv", "reserve_usd", "volume_h24", "raw"], rows)
    return n, {"deployments": len(deps), "networks": len(by_net), "failed_calls": failed}


# ------------------------------------------------------------------------------------------------- holders
async def task_holder_snaps(pool, cg: CoinGecko, limit: int | None = None, other_top: int = 600) -> tuple[int, dict]:
    """Daily holder count + distribution: every Solana deployment, plus the `other_top` biggest elsewhere."""
    deps = await deployments(pool)
    sol = [x for x in deps if x[0] == "solana"]
    other = sorted([x for x in deps if x[0] != "solana"], key=lambda x: -x[4])[:other_top]
    deps = sol + other
    # Solana first (the lens), then everything else biggest first.
    deps.sort(key=lambda d: (d[0] != "solana", -d[4]))
    recent = {(a, b) for a, b in await _rows(pool, "select network, address from holder_snap where ts > now() - interval '20 hours'")}
    deps = [d for d in deps if (d[0], d[1]) not in recent]
    if limit:
        deps = deps[:limit]
    n, failed = 0, 0
    for net, addr, token_id, _, _ in deps:
        try:
            a = ((await cg.token_info(net, addr)).get("data") or {}).get("attributes") or {}
        except Exception as e:  # noqa: BLE001
            failed += 1
            log.debug("token info %s:%s failed: %s", net, addr, e)
            continue
        h = a.get("holders") or {}
        dist = h.get("distribution_percentage") or {}
        if h.get("count") is None:
            continue
        n += await insert_many(pool, "holder_snap", ["network", "address", "token_id", "holders", "top10_pct",
                                                     "p11_20_pct", "p21_40_pct", "rest_pct", "source_ts", "raw"],
                               [(net, addr, token_id, int(h["count"]), _f(dist.get("top_10")), _f(dist.get("11_20")),
                                 _f(dist.get("21_40")), _f(dist.get("rest")), _ts(h.get("last_updated")), j(h))])
    return n, {"deployments": len(deps), "failed_calls": failed}


# ------------------------------------------------------------------------------------------------- pool OHLCV
TOP_POOLS = """
  with p as (select distinct on (pool_address) pool_address, volume_h24, reserve_usd from pool_snap
             where ts > now() - interval '2 days' order by pool_address, ts desc)
  select pool_address from p where coalesce(volume_h24,0) > 0 or coalesce(reserve_usd,0) > 5000
  order by coalesce(volume_h24,0) desc limit %s"""


def _ohlcv_rows(net: str, pool_addr: str, tf: str, payload: dict) -> list[tuple]:
    lst = (((payload.get("data") or {}).get("attributes") or {}).get("ohlcv_list")) or []
    return [(net, pool_addr, tf, dt.datetime.fromtimestamp(int(r[0]), dt.timezone.utc), _f(r[1]), _f(r[2]), _f(r[3]),
             _f(r[4]), _f(r[5])) for r in lst if len(r) >= 6]


async def task_pool_ohlcv(pool, cg: CoinGecko, top: int = 150) -> tuple[int, dict]:
    pools = [r[0] for r in await _rows(pool, TOP_POOLS, top)]
    n, failed = 0, 0
    for addr in pools:
        for tf in ("day", "hour"):
            try:
                payload = await cg.pool_ohlcv("solana", addr, tf, limit=1000, currency="usd")
            except Exception as e:  # noqa: BLE001
                failed += 1
                log.debug("ohlcv %s %s failed: %s", addr, tf, e)
                continue
            n += await _exec_many(pool, """insert into pool_ohlcv (network, pool_address, tf, t, o, h, l, c, v_usd)
                                           values (%s,%s,%s,%s,%s,%s,%s,%s,%s) on conflict (pool_address, tf, t)
                                           do update set o=excluded.o, h=excluded.h, l=excluded.l, c=excluded.c,
                                           v_usd=excluded.v_usd""", _ohlcv_rows("solana", addr, tf, payload))
    return n, {"pools": len(pools), "failed_calls": failed}


# ------------------------------------------------------------------------------------------------- token history
def _chart_rows(key: str, payload: dict) -> list[tuple]:
    """market_chart -> one row per UTC day (last value wins). Accepts both /coins ({prices, market_caps,
    total_volumes}) and /rwas ({tokenized_prices, tokenized_market_caps, tokenized_total_volumes}) key names."""
    def field(kind: str):
        for k, v in (payload or {}).items():
            if isinstance(v, list) and kind in k:
                return v
        return []
    days: dict[dt.date, list] = {}
    for kind, idx in (("price", 0), ("market_cap", 1), ("volume", 2)):
        for pt in field(kind):
            if not isinstance(pt, (list, tuple)) or len(pt) < 2:
                continue
            d = dt.datetime.fromtimestamp(pt[0] / 1000, dt.timezone.utc).date()
            days.setdefault(d, [None, None, None])[idx] = _f(pt[1])
    return [(key, d, *vals) for d, vals in sorted(days.items())]


UPSERT_TOKEN_HIST = """insert into token_history (token_id, d, price, market_cap, volume) values (%s,%s,%s,%s,%s)
  on conflict (token_id, d) do update set price=excluded.price, market_cap=excluded.market_cap, volume=excluded.volume"""
UPSERT_RWA_HIST = """insert into rwa_history (rwa_id, d, price, market_cap, volume) values (%s,%s,%s,%s,%s)
  on conflict (rwa_id, d) do update set price=excluded.price, market_cap=excluded.market_cap, volume=excluded.volume"""


async def task_token_history(pool, cg: CoinGecko, min_mcap: float = 50_000, max_calls: int = 600) -> tuple[int, dict]:
    """Backfill once per token (365 d keyless), then top up the last 3 days. Fallback only: with the key,
    /rwas/{id}/market_chart (task 'history') is the history source and this task is skipped."""
    if cg.is_paid:
        return 0, {"skipped": "key present: rwa_market_chart is the history source"}
    have = dict(await _rows(pool, "select token_id, max(d) from token_history group by 1"))
    toks = [(t, m) for t, _, _, m in await _rows(pool, LATEST_TOKENS) if (m or 0) >= min_mcap]
    n = calls = 0
    for token_id, _ in toks:
        if calls >= max_calls:
            break
        last = have.get(token_id)
        if last and last >= dt.date.today() - dt.timedelta(days=1):
            continue
        days = "3" if last else ("max" if cg.is_paid else "365")
        try:
            payload = await cg.coin_market_chart(token_id, days)
        except Exception as e:  # noqa: BLE001
            log.debug("market_chart %s failed: %s", token_id, e)
            continue
        finally:
            calls += 1
        n += await _exec_many(pool, UPSERT_TOKEN_HIST, _chart_rows(token_id, payload))
    return n, {"eligible": len(toks), "calls": calls}


async def parse_rwa_history(pool) -> int:
    """Parse saved /rwas/{id}/market_chart payloads (key only) into rwa_history."""
    rows = await _rows(pool, """select distinct on (kind, key) key, payload from raw_payloads
                                where kind in ('rwa_market_chart', 'rwa_market_chart_2d') order by kind, key, ts desc""")
    n = 0
    for key, payload in rows:
        n += await _exec_many(pool, UPSERT_RWA_HIST, _chart_rows(key, payload or {}))
    return n


async def parse_holder_history(pool) -> int:
    """Parse saved holders_chart payloads (Analyst key) into holder_history."""
    rows = await _rows(pool, """select distinct on (kind, key) key, payload from raw_payloads
                                where kind like 'holders_chart%%' order by kind, key, ts desc""")
    n = 0
    for key, payload in rows:
        net, _, addr = key.partition(":")
        lst = (((payload or {}).get("data") or {}).get("attributes") or {}).get("token_holders_list") or []
        out = {}
        for item in lst:
            t, c = item[0], item[1]
            ts = (dt.datetime.fromtimestamp(t / (1000 if t > 1e11 else 1), dt.timezone.utc)
                  if isinstance(t, (int, float)) else _ts(t))
            if ts is not None and c is not None:
                out[ts.date()] = int(float(c))
        n += await _exec_many(pool, """insert into holder_history (network, address, d, holders) values (%s,%s,%s,%s)
                                       on conflict (network, address, d) do update set holders = excluded.holders""",
                               [(net, addr, d, c) for d, c in out.items()])
    return n
