"""Issuer tokens that CoinGecko's /rwas detail does not list, mapped to their RWA by hand (reference/extra_tokens.csv).

Each row is a real deployment checked on the chain (the evidence column says how). The collector adds them to
rwa_tokens every day, so pools, holders, onchain token data, controls, quotes and wallets cover them like any other
token; CoinGecko's onchain endpoints work by address, so their figures are still CoinGecko data. /coins/markets has
no id for them, so analytics derives their market cap and volume from the onchain token data instead.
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
