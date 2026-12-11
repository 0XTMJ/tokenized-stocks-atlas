"""External (non-CoinGecko) reference data, read from reference/*.csv (refreshed by scripts/fetch_company_caps.py)."""
from __future__ import annotations

import pathlib

import pandas as pd

ROOT = pathlib.Path(__file__).resolve().parents[1]


def company_caps() -> pd.DataFrame | None:
    """ticker, company_market_cap (USD), as_of, source."""
    p = ROOT / "reference" / "company_caps.csv"
    if not p.exists():
        return None
    df = pd.read_csv(p)
    df["ticker"] = df.ticker.str.upper()
    return df
