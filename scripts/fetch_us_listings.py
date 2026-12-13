"""Refresh reference/us_listings.csv: every stock listed on Nasdaq, NYSE and NYSE American, with exchange, country,
and Nasdaq's sector and industry labels (external source: the Nasdaq.com stock screener, one call per exchange).

analytics/sectors.py uses it to say where each tokenized stock is listed and, through a mapping from Nasdaq's
industry labels to GICS-style sectors, which sector it is in. Hand-checked corrections, ETFs, pre-IPO names and
foreign listings are in reference/classification_overrides.csv.

Run: python scripts/fetch_us_listings.py
"""
from __future__ import annotations

import csv
import datetime as dt
import pathlib

import httpx

ROOT = pathlib.Path(__file__).resolve().parents[1]
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
EXCHANGES = {"nasdaq": "Nasdaq", "nyse": "NYSE", "amex": "NYSE American"}


def main() -> None:
    today = dt.datetime.now(dt.timezone.utc).date().isoformat()
    out: dict[str, dict] = {}
    with httpx.Client(headers={"User-Agent": UA, "Accept": "application/json"}, timeout=60) as client:
        for ex, label in EXCHANGES.items():
            r = client.get("https://api.nasdaq.com/api/screener/stocks",
                           params={"tableonly": "true", "download": "true", "exchange": ex})
            r.raise_for_status()
            rows = ((r.json() or {}).get("data") or {}).get("rows") or []
            for x in rows:
                sym = (x.get("symbol") or "").strip().upper().replace("/", ".")
                if not sym or sym in out:
                    continue
                out[sym] = {"symbol": sym, "name": (x.get("name") or "").strip(), "exchange": label,
                            "country": (x.get("country") or "").strip(), "nasdaq_sector": (x.get("sector") or "").strip(),
                            "nasdaq_industry": (x.get("industry") or "").strip(), "ipo_year": x.get("ipoyear") or "",
                            "as_of": today}
            print(f"{label}: {len(rows)} rows")
    p = ROOT / "reference" / "us_listings.csv"
    with p.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["symbol", "name", "exchange", "country", "nasdaq_sector", "nasdaq_industry",
                                          "ipo_year", "as_of"])
        w.writeheader()
        w.writerows(sorted(out.values(), key=lambda r: r["symbol"]))
    print(f"wrote {len(out)} listings to {p}")


if __name__ == "__main__":
    main()
