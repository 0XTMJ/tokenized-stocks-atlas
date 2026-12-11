"""Refresh reference/company_caps.csv: company market caps for the tokenized stocks with the largest tokenized
market cap (external source: Nasdaq.com quote summary; listed companies only, pre-IPO excluded).

Run: python scripts/fetch_company_caps.py [path/to/stocks.json] [max_tickers]
"""
from __future__ import annotations

import csv
import datetime as dt
import json
import pathlib
import sys
import time

import httpx

ROOT = pathlib.Path(__file__).resolve().parents[1]
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"


def cap(client: httpx.Client, ticker: str) -> float | None:
    for cls in ("stocks", "etf"):
        r = client.get(f"https://api.nasdaq.com/api/quote/{ticker}/summary", params={"assetclass": cls})
        if r.status_code != 200:
            continue
        data = (r.json() or {}).get("data") or {}
        v = ((data.get("summaryData") or {}).get("MarketCap") or {}).get("value")
        if v and v not in ("N/A", "NA"):
            try:
                return float(str(v).replace(",", "").replace("$", ""))
            except ValueError:
                return None
        if cls == "stocks":
            return None
    return None


def main() -> None:
    src = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "web" / "data" / "stocks.json"
    limit = int(sys.argv[2]) if len(sys.argv) > 2 else 150
    rows = json.loads(src.read_text())["rows"]
    stocks = [r for r in rows if r.get("asset_type") == "stock" and not r.get("pre_ipo") and (r.get("market_cap") or 0) > 0]
    stocks.sort(key=lambda r: -(r.get("market_cap") or 0))
    out, today = [], dt.datetime.now(dt.timezone.utc).date().isoformat()
    with httpx.Client(headers={"User-Agent": UA, "Accept": "application/json"}, timeout=20) as client:
        for r in stocks[:limit]:
            t = (r.get("symbol") or "").upper()
            if not t:
                continue
            try:
                v = cap(client, t)
            except Exception as e:  # noqa: BLE001
                print("fail", t, e)
                v = None
            if v and v > 1e8:
                out.append({"ticker": t, "company_market_cap": v, "as_of": today, "source": "Nasdaq.com quote summary"})
            time.sleep(0.6)
    p = ROOT / "reference" / "company_caps.csv"
    with p.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["ticker", "company_market_cap", "as_of", "source"])
        w.writeheader()
        w.writerows(out)
    print(f"wrote {len(out)} of {min(limit, len(stocks))} tickers to {p}")


if __name__ == "__main__":
    main()
