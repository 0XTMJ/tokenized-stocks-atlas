"""Number formatting for sentences (one place, so cards, note and site agree)."""
from __future__ import annotations

import math


def ok(x) -> bool:
    return x is not None and not (isinstance(x, float) and (math.isnan(x) or math.isinf(x)))


def usd(x, dp: int = 1) -> str:
    if not ok(x):
        return "n/a"
    a = abs(x)
    for div, suf in ((1e12, "T"), (1e9, "B"), (1e6, "M"), (1e3, "k")):
        if a >= div:
            v = x / div
            return f"${v:,.{dp if v < 100 else 0}f}{suf}"
    return f"${x:,.0f}"


def num(x, dp: int = 0) -> str:
    if not ok(x):
        return "n/a"
    a = abs(x)
    if a >= 1e6:
        return f"{x / 1e6:,.1f}M"
    if a >= 1e4:
        return f"{x / 1e3:,.0f}k"
    return f"{x:,.{dp}f}"


def pct(x, dp: int = 0, signed: bool = False) -> str:
    if not ok(x):
        return "n/a"
    v = round(x * 100, dp)
    s = f"{abs(v):.{dp}f}%"
    if signed and v != 0:
        return ("+" if v > 0 else "-") + s
    return ("-" if v < 0 else "") + s if not signed else s


def times(x) -> str:
    if not ok(x):
        return "n/a"
    return f"{x:,.0f}×" if x >= 10 else f"{x:,.1f}×"
