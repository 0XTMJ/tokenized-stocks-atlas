"""Issuer tokens that CoinGecko's /rwas detail does not list, mapped to their RWA by hand (reference/extra_tokens.csv).

Each row is a real deployment checked on the chain (the evidence column says how). The collector adds them to
rwa_tokens every day, so pools, holders, onchain token data, controls, quotes and wallets cover them like any other
token; CoinGecko's onchain endpoints work by address, so their figures are still CoinGecko data. /coins/markets has
no id for them, so analytics derives their market cap and volume from the onchain token data instead.

Rows inserted from the CSV carry rwa_tokens.source = 'manual'. When CoinGecko starts listing one (same address under
any token id, or the same token id), the collector stops inserting it and every reader (LIVE_TOKEN_ROWS) uses
CoinGecko's row, so it is never counted twice. Deleting a CSV row switches the token off within three days in the
collector and at once in analytics.
"""
from __future__ import annotations

import csv
import pathlib

PATH = pathlib.Path(__file__).resolve().parents[1] / "reference" / "extra_tokens.csv"


def extra_tokens() -> list[dict]:
    if not PATH.exists():
        return []
    with PATH.open(newline="") as f:
        return [r for r in csv.DictReader(f) if r.get("rwa_id") and r.get("token_id") and r.get("address")]


def extra_token_ids() -> set[str]:
    return {r["token_id"] for r in extra_tokens()}


# Rows rwa_tokens readers should use: CoinGecko's, plus hand-mapped ones that are current (re-inserted daily while in the
# CSV) and whose addresses CoinGecko does not list under any token. Once CoinGecko lists a hand-mapped token, its row
# drops out here, so nothing is counted twice; the CSV row can then be deleted at leisure.
CG_ADDRESSES = """select distinct lower(e.value) as a from rwa_tokens r, jsonb_each_text(coalesce(r.platforms, '{}'::jsonb)) e
                  where r.source = 'coingecko'"""
LIVE_TOKEN_ROWS = f"""(select * from rwa_tokens r where r.source = 'coingecko'
   or (r.snap_date >= current_date - 3
       and not exists (select 1 from rwa_tokens c where c.token_id = r.token_id and c.source = 'coingecko')
       and not exists (select 1 from jsonb_each_text(coalesce(r.platforms, '{{}}'::jsonb)) e
                       where lower(e.value) in ({CG_ADDRESSES}))))"""
