"""Print a compact summary of a built data directory: KPIs, card sentences, forecasts, the note.

Run: python scripts/summarize.py [DATA_DIR]   (default: OUT_DIR env or web/data)
"""
from __future__ import annotations

import json
import os
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1] if "__file__" in globals() else pathlib.Path(".")
D = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else os.getenv("OUT_DIR", ROOT / "web" / "data"))


def load(name):
    p = D / f"{name}.json"
    return json.loads(p.read_text()) if p.exists() else {}


def r(x):
    return round(x, 4) if isinstance(x, float) else x


ov = load("overview")
print("== coverage", {k: v for k, v in (ov.get("coverage") or {}).items() if k not in ("collector_last_ok", "attribution")})
print("== kpis", {k: r(v) for k, v in (ov.get("kpis") or {}).items()})
for c in load("cards").get("cards", []):
    print(f"* [{c['id']}] {c['status']}: {c.get('sentence') or c.get('detail')}")
for s in load("forecasts").get("series", []):
    print("== forecast", s["name"], s["status"], "weeks", s.get("n_weeks"), "preferred", s.get("preferred"))
    for k, m in (s.get("models") or {}).items():
        bt = m.get("backtest") or {}
        fc = m.get("forecast") or []
        print("   ", k, "params", [r(x) for x in m.get("params", [])], "in-sample", r(m.get("in_sample_mape")),
              "bt mape", r(bt.get("mape")), "cov80", r(bt.get("coverage_80")), "bias", r(bt.get("bias")),
              "last", s["history"][-1] if s.get("history") else None, "wk12", fc[11] if len(fc) > 11 else None)
idx = load("notes/index").get("weeks", [])
if idx:
    n = load(f"notes/{idx[0]}")
    print("== note", n.get("title"))
    for sec in n.get("sections", []):
        for x in sec["sentences"]:
            print(f"  - {sec['heading']}: {x['text']}")
    print("  dropped:", n.get("dropped"))
h = load("holders")
print("== holders exclusions", h.get("exclusions"), "series pts", len(h.get("series", [])), h.get("series_source"))
v = load("venues")
print("== venues", {k: r(v.get(k)) for k in ("n_tickers", "n_excluded", "cex_volume", "dex_volume", "dex_share", "n_venues")})
for x in (v.get("venues") or [])[:8]:
    print("   ", x)
lq = load("liquidity")
print("== offhours", lq.get("offhours"))
for x in (lq.get("by_dex") or [])[:8]:
    print("   ", {k: r(x[k]) for k in ("dex", "pools", "liquidity", "volume_h24", "volume_share")})
ch = load("chains")
for x in (ch.get("rows") or [])[:10]:
    print("   chain", {k: r(x[k]) for k in ("network", "holders", "holders_share", "dex_volume_share", "dex_liquidity_share", "issuers")})
