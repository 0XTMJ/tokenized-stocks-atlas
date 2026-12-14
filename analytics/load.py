"""Load the latest snapshots and histories from Postgres into pandas frames."""
from __future__ import annotations

import csv
import os
import pathlib
from dataclasses import dataclass, field

import pandas as pd
import psycopg

from common.extra_tokens import LIVE_TOKEN_ROWS, extra_token_ids

Q = {
    # latest markets snapshot (all RWAs)
    "markets": """select m.rwa_id, m.symbol, m.name, m.asset_type, m.price, m.market_cap, m.volume, m.snap_date,
                         m.raw->'tokenized_market_data'->>'market_cap_change_percentage_24h' as mcap_chg_24h
                  from rwa_markets_snap m where snap_date = (select max(snap_date) from rwa_markets_snap)""",
    "markets_hist": """select snap_date, rwa_id, asset_type, market_cap, volume from rwa_markets_snap""",
    # latest detail per RWA: perps
    "detail": """select distinct on (rwa_id) rwa_id, snap_date,
                        (raw->'perps_market_data'->>'volume_24h')::float as perp_volume,
                        (raw->'perps_market_data'->>'open_interest_24h')::float as perp_oi,
                        raw->'image'->>'small' as image
                 from rwa_detail_snap order by rwa_id, snap_date desc""",
    "perps_hist": """select snap_date, rwa_id, (raw->'perps_market_data'->>'volume_24h')::float as perp_volume,
                            (raw->'perps_market_data'->>'open_interest_24h')::float as perp_oi,
                            (raw->'tokenized_market_data'->>'total_volume')::float as spot_volume
                     from rwa_detail_snap""",
    # CoinGecko's tokens plus current hand-mapped ones it does not list (common.extra_tokens.LIVE_TOKEN_ROWS)
    "tokens": f"""select distinct on (token_id) token_id, rwa_id, token_symbol, issuer_id, issuer_name, platforms,
                        solana_mint, (perps->>'volume_24h')::float as perp_volume,
                        (perps->>'open_interest_24h')::float as perp_oi, source
                 from {LIVE_TOKEN_ROWS} t order by token_id, snap_date desc""",
    "token_mkt": """select distinct on (token_id) token_id, price, market_cap, fdv, volume, circ_supply, total_supply, ts,
                           raw->>'name' as name, raw->>'last_updated' as last_updated
                    from token_market_snap order by token_id, ts desc""",
    # every /coins/markets snapshot (6-hourly): issuer price gaps over time
    "token_mkt_hist": """select token_id, ts, price, volume, raw->>'last_updated' as last_updated
                         from token_market_snap where price > 0""",
    "chain": """select distinct on (network, address) network, address, token_id, supply, price, reserve_usd, volume_h24, ts
                from chain_token_snap order by network, address, ts desc""",
    "holders": """select distinct on (network, address) network, address, token_id, holders, top10_pct, p11_20_pct,
                         p21_40_pct, rest_pct, source_ts, ts
                  from holder_snap order by network, address, ts desc""",
    "holders_snaps": """select date_trunc('day', ts)::date as d, network, address, token_id, max(holders) as holders
                        from holder_snap group by 1,2,3,4""",
    "holder_history": """select network, address, d, holders from holder_history""",
    "pools": """select distinct on (pool_address) pool_address, mint, dex, name, base_token, quote_token, reserve_usd,
                       volume_h24, fee_pct, pool_created_at, ts,
                       (transactions->'h24'->>'buys')::int + (transactions->'h24'->>'sells')::int as tx_h24
                from pool_snap where ts > (select max(ts) from pool_snap) - interval '1 day'
                order by pool_address, ts desc""",
    "pool_series": """select date_trunc('hour', ts) as t, pool_address, dex, max(reserve_usd) reserve_usd,
                             max(volume_h24) volume_h24 from pool_snap group by 1,2,3""",
    "ohlcv": """select pool_address, tf, t, c, v_usd from pool_ohlcv""",
    "token_history": """select token_id, d, price, market_cap, volume from token_history""",
    "rwa_history": """select rwa_id, d, price, market_cap, volume from rwa_history""",
    # usd_price is Jupiter's price per share (per UI amount); stock_price is the issuer's underlying stock price
    "meta": """select distinct on (mint) mint, usd_price, liquidity, stock_price, multiplier, new_multiplier,
                      raw->'scaledUiConfig'->>'newMultiplierEffectiveAt' as new_multiplier_at, ts
               from token_meta order by mint, ts desc""",
    "network_map": """select platform_id, network_id, name from network_map""",
    "runs": """select task, max(ts) filter (where ok) as last_ok, count(*) filter (where not ok and ts > now() - interval '1 day') as fails_24h
               from collector_runs group by task""",
    "usage": """select ts, detail from collector_runs where task = 'usage' and ok order by ts desc limit 1""",
    "raw_tickers": """select distinct on (key) key, ts, payload from raw_payloads where kind = 'rwa_tickers'
                      and ts > (select max(ts) from raw_payloads where kind = 'rwa_tickers') - interval '2 days'
                      order by key, ts desc""",
    "raw_top_holders": """select distinct on (key) key, payload from raw_payloads where kind = 'top_holders' order by key, ts desc""",
    "wallet_conc": """select ts, payload from raw_payloads where kind = 'wallet_concentration' order by ts desc limit 120""",
    "mint_controls": """select ts, payload from raw_payloads where kind = 'mint_controls' order by ts desc limit 1""",
    "quotes": """select ts, payload from raw_payloads where kind = 'jupiter_quotes' order by ts desc limit 1""",
    # Jupiter per-share price vs the issuer's underlying stock price, every meta run (hourly) for traded mints
    "meta_hist": """select mint, ts, usd_price, stock_price, liquidity, stock_source from token_meta
                    where ts > now() - interval '45 days' and usd_price > 0 and stock_price > 0 and liquidity >= 10000""",
    # flows CoinGecko's pools miss (collector/flows.py)
    "jup_stats": """select ts, payload from raw_payloads where kind = 'jupiter_token_stats' order by ts desc limit 1""",
    "ondo_flow": """select ts, payload from raw_payloads where kind = 'ondo_flow' and ts > now() - interval '60 days' order by ts""",
    "archer": """select ts, payload from raw_payloads where kind = 'archer_markets' order by ts desc limit 1""",
    # each pool's 24 h volume per UTC day (the day's highest 12-hourly snapshot), last 8 days: venue shares over every pool
    "pool_days": """select pool_address, date_trunc('day', ts)::date as d, max(volume_h24) as volume_h24 from pool_snap
                     where ts > now() - interval '8 days' group by 1, 2""",
    "perps_latest": """select ts, payload from raw_payloads where kind = 'perp_tickers' order by ts desc limit 1""",
    # every perp sweep, aggregated per stock in SQL (the raw payloads are large): OI and OI-weighted premium/funding
    "perps_runs": """select p.ts, t->>'rwa_id' as rwa_id, count(*) as venues, sum((t->>'oi')::float) as oi,
                            sum((t->>'oi')::float * ((t->>'last')::float / (t->>'index')::float - 1)) as oi_premium,
                            sum((t->>'oi')::float * coalesce((t->>'funding')::float, 0)) as oi_funding,
                            sum((t->>'oi')::float) filter (where coalesce((t->>'funding')::float, 0) <> 0) as oi_funding_live
                     from raw_payloads p, jsonb_array_elements(p.payload->'tickers') t
                     where p.kind = 'perp_tickers' and p.ts > now() - interval '60 days'
                       and (t->>'oi')::float > 0 and (t->>'last')::float > 0 and (t->>'index')::float > 0
                     group by p.ts, t->>'rwa_id'""",
    # DeFi lending (collector/defi.py): latest scan, Kamino reserve histories, and Jupiter Lend totals per scan
    "defi_latest": """select ts, payload from raw_payloads where kind = 'defi_lending' order by ts desc limit 1""",
    "kamino_hist": """select key, ts, payload from raw_payloads where kind = 'kamino_reserve_history' order by ts""",
    "defi_jup_hist": """select p.ts,
                               sum((v->>'collateral')::float * (v->>'oracle_price')::float * (v->'borrow_token'->>'price')::float) as supplied_usd,
                               sum((v->>'debt')::float * (v->'borrow_token'->>'price')::float) as debt_usd,
                               sum((v->>'debt')::float * (v->'borrow_token'->>'price')::float * (v->>'borrow_rate')::float) as debt_x_rate
                        from raw_payloads p, jsonb_array_elements(p.payload->'jupiter'->'vaults') v
                        where p.kind = 'defi_lending' and jsonb_typeof(p.payload->'jupiter'->'vaults') = 'array'
                        group by p.ts""",
}


@dataclass
class Data:
    frames: dict[str, pd.DataFrame] = field(default_factory=dict)

    def __getattr__(self, k: str) -> pd.DataFrame:
        try:
            return self.frames[k]
        except KeyError as e:
            raise AttributeError(k) from e


def load(dsn: str | None = None) -> Data:
    dsn = dsn or os.environ["DATABASE_URL"]
    out = Data()
    with psycopg.connect(dsn) as conn:
        for name, sql in Q.items():
            try:
                cur = conn.execute(sql)
                cols = [c.name for c in cur.description]
                out.frames[name] = pd.DataFrame(cur.fetchall(), columns=cols)
            except psycopg.errors.UndefinedTable:
                conn.rollback()
                out.frames[name] = pd.DataFrame()
    for name in ("token_history", "rwa_history", "holder_history", "holders_snaps"):
        f = out.frames[name]
        if len(f):
            f["d"] = pd.to_datetime(f["d"])
    tok = out.frames.get("tokens", pd.DataFrame())
    if len(tok):
        # a hand-mapped token counts only while it is in reference/extra_tokens.csv (deleting the row switches it off)
        manual = tok.source.eq("manual") if "source" in tok else pd.Series(False, index=tok.index)
        out.frames["tokens"] = tok[~manual | tok.token_id.isin(extra_token_ids())].reset_index(drop=True)
    _extra_token_markets(out)
    _merge_rwas(out)
    return out


MERGES_PATH = pathlib.Path(__file__).resolve().parents[1] / "reference" / "rwa_merges.csv"


def rwa_merges() -> dict[str, str]:
    """CoinGecko assets folded into another underlying (reference/rwa_merges.csv): {from_rwa_id: to_rwa_id}."""
    if not MERGES_PATH.exists():
        return {}
    with MERGES_PATH.open(newline="") as f:
        return {r["from_rwa_id"]: r["to_rwa_id"] for r in csv.DictReader(f)
                if r.get("from_rwa_id") and r.get("to_rwa_id") and r["from_rwa_id"] != r["to_rwa_id"]}


def _merge_rwas(out: Data) -> None:
    """Count a CoinGecko asset's issuer tokens under another underlying (e.g. PreStocks' pre-IPO Anthropic token under
    Anthropic). Tokens keep their own rows, marked with merged_from; the asset's market cap and volume are added to the
    target's; its perps are dropped (they track the merged asset's own price, not the target's). Applied only while the
    target is in the same markets snapshot, so a missing target never makes the merged tokens disappear."""
    mg = rwa_merges()
    mk = out.frames.get("markets", pd.DataFrame())
    if mg and len(mk):
        live = set(mk.rwa_id)
        mg = {a: b for a, b in mg.items() if a in live and b in live}
    tok = out.frames.get("tokens", pd.DataFrame())
    if len(tok):
        tok["merged_from"] = tok.rwa_id.where(tok.rwa_id.isin(mg)) if mg else None
        if mg:
            tok["rwa_id"] = tok.rwa_id.replace(mg)
    if not mg:
        return

    def fold(name: str, keys: list[str], sums: list[str]) -> None:
        f = out.frames.get(name, pd.DataFrame())
        if not len(f):
            return
        f = f.copy()
        src = f.rwa_id.isin(mg)
        f["rwa_id"] = f.rwa_id.replace(mg)
        for c in sums:
            f[c] = pd.to_numeric(f[c], errors="coerce")
        # target's own row first, so its non-summed columns (price, name, symbol...) win
        f = f.assign(_src=src).sort_values("_src", kind="stable")
        agg = {c: (lambda s: s.sum(min_count=1)) if c in sums else "first" for c in f.columns if c not in keys + ["_src"]}
        out.frames[name] = f.groupby(keys, as_index=False, sort=False).agg(agg)

    fold("markets", ["rwa_id"], ["market_cap", "volume"])
    fold("markets_hist", ["snap_date", "rwa_id"], ["market_cap", "volume"])
    fold("rwa_history", ["rwa_id", "d"], ["market_cap", "volume"])
    for name in ("detail", "perps_hist", "perps_runs"):
        f = out.frames.get(name, pd.DataFrame())
        if len(f) and "rwa_id" in f:
            out.frames[name] = f[~f.rwa_id.isin(mg)].reset_index(drop=True)
    rt = out.frames.get("raw_tickers", pd.DataFrame())
    if len(rt):   # key is "<rwa_id>:<page>": spot tickers count under the target
        rt = rt.copy()
        rt["key"] = [(mg.get(k.rsplit(":", 1)[0], k.rsplit(":", 1)[0]) + ":" + k.rsplit(":", 1)[1]) if ":" in str(k) else k
                     for k in rt.key]
        out.frames["raw_tickers"] = rt
    pl = out.frames.get("perps_latest", pd.DataFrame())
    if len(pl):   # perp tickers carry rwa_id inside the payload: drop the merged asset's
        pl = pl.copy()
        pl["payload"] = [{**(p or {}), "tickers": [t for t in (p or {}).get("tickers") or [] if t.get("rwa_id") not in mg]}
                         for p in pl.payload]
        out.frames["perps_latest"] = pl


def merged_pre_ipo_tokens(d: Data) -> set[str]:
    """Tokens folded in from a pre-IPO asset: they keep their own price scale, so price comparisons leave them out."""
    tok = d.frames.get("tokens", pd.DataFrame())
    if not len(tok) or "merged_from" not in tok:
        return set()
    m = tok.merged_from.map(lambda r: isinstance(r, str) and any(k in r.lower() for k in ("pre-ipo", "pre ipo", "preipo")))
    return set(tok.token_id[m.astype(bool)])


def manual_token_ids(d: Data) -> set[str]:
    """Hand-mapped tokens still in use (CoinGecko does not list them): their market data is derived, and they are marked."""
    tok = d.frames.get("tokens", pd.DataFrame())
    return set(tok.token_id[tok.source.eq("manual")]) if len(tok) and "source" in tok else set()


def _extra_token_markets(out: Data) -> None:
    """Tokens from reference/extra_tokens.csv have no /coins/markets row: derive one from their onchain token data
    (price, supply x price as market cap, 24 h DEX volume), so issuer shares and price gaps count them."""
    ids = manual_token_ids(out)
    ch, tm = out.frames.get("chain", pd.DataFrame()), out.frames.get("token_mkt", pd.DataFrame())
    if not ids or not len(ch):
        return
    have = set(tm.token_id) if len(tm) else set()
    rows = []
    for tid, g in ch[ch.token_id.isin(ids - have)].groupby("token_id"):
        price = pd.to_numeric(g.price, errors="coerce")
        supply = pd.to_numeric(g.supply, errors="coerce")
        ts = g.ts.max()
        rows.append({"token_id": tid, "price": float(price.dropna().iloc[0]) if price.notna().any() else None,
                     "market_cap": float((supply * price).sum(min_count=1)) if (supply * price).notna().any() else None,
                     "fdv": None, "volume": float(pd.to_numeric(g.volume_h24, errors="coerce").sum()),
                     "circ_supply": None, "total_supply": float(supply.sum()) if supply.notna().any() else None,
                     "ts": ts, "name": None, "last_updated": pd.Timestamp(ts).isoformat() if pd.notna(ts) else None})
    if rows:
        out.frames["token_mkt"] = pd.concat([tm, pd.DataFrame(rows)], ignore_index=True) if len(tm) else pd.DataFrame(rows)
