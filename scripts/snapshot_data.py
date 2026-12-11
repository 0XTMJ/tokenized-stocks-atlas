"""Copy a built data dir into web/data as the committed snapshot (so the site runs with no database).
Keeps every top-level JSON, all CSVs and notes, and per-stock drilldowns for the `top` largest names.

Run: python scripts/snapshot_data.py SRC_DIR [top=250]
"""
from __future__ import annotations

import json
import pathlib
import shutil
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
src = pathlib.Path(sys.argv[1])
top = int(sys.argv[2]) if len(sys.argv) > 2 else 250
dst = ROOT / "web" / "data"
shutil.rmtree(dst, ignore_errors=True)
dst.mkdir(parents=True)
for p in src.iterdir():
    if p.is_file():
        shutil.copy(p, dst / p.name)
for sub in ("csv", "notes"):
    if (src / sub).exists():
        shutil.copytree(src / sub, dst / sub)
rows = json.loads((src / "stocks.json").read_text())["rows"]
keep = [r["rwa_id"] for r in sorted(rows, key=lambda r: -(r.get("market_cap") or 0)) if r.get("has_detail")][:top]
(dst / "stock").mkdir()
for rid in keep:
    f = src / "stock" / f"{rid}.json"
    if f.exists():
        shutil.copy(f, dst / "stock" / f.name)
print(f"snapshot: {len(keep)} drilldowns -> {dst}")
