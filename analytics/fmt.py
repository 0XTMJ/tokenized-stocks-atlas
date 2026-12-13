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


FRACTIONS = {2: "half", 3: "a third", 4: "a quarter", 5: "a fifth", 6: "a sixth", 7: "a seventh", 8: "an eighth",
             9: "a ninth", 10: "a tenth"}


def frac_words(x) -> str:
    """A share in words that follows the data: 0.142 -> 'about a seventh'; falls back to a percentage."""
    if not ok(x) or x <= 0:
        return "n/a"
    for n, word in FRACTIONS.items():
        rel = abs(x - 1 / n) * n
        if rel <= 0.015:
            return word
        if rel <= 0.07:
            return f"about {word}"
    return pct(x)


def ordinal(n: int) -> str:
    return {1: "first", 2: "second", 3: "third", 4: "fourth", 5: "fifth"}.get(n, f"{n}th")
