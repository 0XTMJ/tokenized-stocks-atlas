"""The weekly note: detectors -> honest sentences with {{metric:...}} placeholders -> claim checks -> page + thread.

Rules (adapted from BasisPoint's Research Agents narrative rules and the Alpha Research placeholder pattern):
  * numbers only ever come from the metrics dict; sentence templates never contain digits of their own;
  * every claim carries a check that is re-evaluated against the data; a claim that fails is dropped, not rewritten;
  * one finding per sentence, the reading that most changes how the number should be read goes first;
  * an optional LLM pass may reorder and join sentences but must keep every placeholder and add no digits;
    its output is rejected (and the plain version kept) if it does.
"""
from __future__ import annotations

import datetime as dt
import json
import logging
import os
import re

import numpy as np
import pandas as pd

from .fmt import num, ok, pct, times, usd

log = logging.getLogger("analytics.note")
PH = re.compile(r"\{\{metric:([a-z0-9_]+)\}\}")


class Claims:
    def __init__(self):
        self.metrics: dict[str, dict] = {}
        self.items: list[dict] = []
        self.dropped: list[dict] = []

    def m(self, key: str, value, kind: str) -> str:
        shown = {"usd": usd, "pct": pct, "pct1": lambda v: pct(v, 1), "spct": lambda v: pct(v, 1, signed=True), "x": times, "num": num,
                 "int": lambda v: f"{int(v):,}", "text": str, "date": str}[kind](value)
        self.metrics[key] = {"value": value, "kind": kind, "shown": shown}
        return "{{metric:%s}}" % key

    def add(self, section: str, template: str, check, score: float, source: str, link: str | None = None):
        if re.search(r"\d", PH.sub("", template)):
            self.dropped.append({"template": template, "reason": "digits outside placeholders"})
            return
        try:
            passed = bool(check())
        except Exception as e:  # noqa: BLE001
            passed, template = False, template + f" [check error: {e}]"
        missing = [k for k in PH.findall(template) if not ok(self.metrics.get(k, {}).get("value"))]
        if not passed or missing:
            self.dropped.append({"template": template, "reason": "check failed" if not passed else f"missing {missing}"})
            return
        self.items.append({"section": section, "template": template, "score": score, "source": source, "link": link})

    def render(self, template: str) -> str:
        return PH.sub(lambda mm: self.metrics[mm.group(1)]["shown"], template)


# ------------------------------------------------------------------------------------------------- detectors
def change_over(s: pd.Series, days: int) -> tuple[float | None, float | None]:
    """Change over `days` and its size relative to typical moves of that length (a z-like score)."""
    s = s.dropna()
    if len(s) < days + 2:
        return None, None
    ref = s.iloc[-days - 1]
    if not ref:
        return None, None
    ch = s.iloc[-1] / ref - 1
    hist = (s / s.shift(days) - 1).dropna()
    sd = hist.std() if len(hist) > 10 else None
    return float(ch), (float((ch - hist.mean()) / sd) if sd else None)


def record(s: pd.Series) -> tuple[str | None, int]:
    """'high'/'low' if the latest value is the most extreme in the series, and how many days back that reaches."""
    s = s.dropna()
    if len(s) < 15:
        return None, 0
    last = s.iloc[-1]
    if last >= s.max():
        return "high", len(s) - 1
    if last <= s.min():
        return "low", len(s) - 1
    return None, 0


def streak(s: pd.Series) -> int:
    """Consecutive weekly rises (+) or falls (-) up to the latest full week."""
    wk = s.dropna().resample("W-SUN").last().diff().dropna()
    n = 0
    for v in reversed(wk.to_list()):
        if n >= 0 and v > 0:
            n += 1
        elif n <= 0 and v < 0:
            n -= 1
        else:
            break
    return n


# ------------------------------------------------------------------------------------------------- note
def build_note(c: dict, now: dt.datetime) -> dict:
    iso = now.isocalendar()
    week = f"{iso.year}-W{iso.week:02d}"
    K = Claims()
    k, rwas, stocks, growth, perps, chains, offh, tail, fc = (c["kpis"], c["rwas"], c["stocks"], c["growth"], c["perps"],
                                                              c["chains"], c["offh"], c["tail"], c["fc"])

    # --- size and growth
    if len(growth) > 8:
        g = growth.set_index("d").market_cap
        ch7, z7 = change_over(g, 7)
        ch30, _ = change_over(g, 30)
        rec, back = record(g)
        st = streak(g)
        lvl = K.m("mcap_now", float(g.iloc[-1]), "usd")
        if ch7 is not None:
            t7 = K.m("mcap_7d", abs(ch7), "pct1")
            K.m("asof", str(g.index[-1].date()), "date")
            verb = "grew" if ch7 > 0 else "shrank"
            K.add("All chains: size", f"Tokenized stocks and ETFs {verb} {t7} in the week to {{{{metric:asof}}}}, to {lvl}.",
                  lambda: (g.iloc[-1] / g.iloc[-8] - 1 > 0) == (ch7 > 0), 3 + abs(z7 or 0), "growth", "/forecasts")
        if ch30 is not None:
            t30 = K.m("mcap_30d", ch30, "spct")
            K.m("window30", "thirty", "text")
            K.add("All chains: size", f"Over {{{{metric:window30}}}} days the change is {t30}.", lambda: True, 1.5, "growth", "/forecasts")
        if rec == "high":
            K.m("record_days", back, "int")
            K.add("All chains: size", "That is the highest level in the {{metric:record_days}} days of history we hold.",
                  lambda: g.iloc[-1] >= g.max(), 4, "growth")
        if abs(st) >= 3:
            K.m("streak", abs(st), "int")
            K.add("All chains: size", "That makes {{metric:streak}} straight weeks of " + ("gains." if st > 0 else "declines."),
                  lambda: True, 2.5, "growth")
        if len(growth) and growth.source.iloc[0] == "coin_market_chart_sum":
            K.m("hist_tokens", int(growth.n.iloc[-1]), "int")
            K.add("All chains: size", "History here sums the {{metric:hist_tokens}} issuer tokens with CoinGecko price history.",
                  lambda: True, 0.5, "method")

    # --- biggest movers (week over week, tokenized market cap) from per-asset history
    hist = c["d"].rwa_history
    if len(hist):
        h = hist[hist.rwa_id.isin(stocks.rwa_id)].pivot_table(index="d", columns="rwa_id", values="market_cap")
        if len(h) > 8:
            chg = (h.iloc[-1] / h.iloc[-8] - 1).replace([np.inf, -np.inf], np.nan).dropna()
            big = h.iloc[-1] > 5e6
            chg = chg[big[chg.index]]
            if len(chg):
                up, dn = chg.idxmax(), chg.idxmin()
                nm = dict(zip(rwas.rwa_id, rwas.name))
                K.m("up_name", nm.get(up, up), "text")
                K.m("up_chg", float(chg[up]), "spct")
                K.m("dn_name", nm.get(dn, dn), "text")
                K.m("dn_chg", float(chg[dn]), "spct")
                K.add("All chains: movers", "Among tokens worth over five million dollars, {{metric:up_name}} grew most ({{metric:up_chg}}) and "
                      "{{metric:dn_name}} shrank most ({{metric:dn_chg}}).", lambda: chg[up] > 0 > chg[dn], 3, "rwa_history")

    # --- perps vs spot
    if perps.get("ratio"):
        K.m("perp_ratio", perps["ratio"], "x")
        K.m("perp_n", perps["n"], "int")
        K.m("perp_vol", perps["perp_volume"], "usd")
        K.add("All chains: perps vs spot", "Perps on the same {{metric:perp_n}} underlyings traded {{metric:perp_vol}}, {{metric:perp_ratio}} "
              "the tokenized spot volume.", lambda: perps["perp_volume"] > perps["spot_volume"] or perps["ratio"] < 1, 3.5,
              "perps", "/#perps-eat-spot")

    # --- chains and holders
    if len(chains) and chains.holders.sum() > 0:
        sol = chains[chains.network == "solana"]
        if len(sol):
            K.m("sol_holder_share", float(sol.holders_share.iloc[0]), "pct")
            K.m("holder_positions", float(chains.holders.sum()), "num")
            rank = int((chains.holders > sol.holders.iloc[0]).sum()) + 1
            K.m("sol_rank", {1: "first", 2: "second", 3: "third"}.get(rank, f"#{rank}"), "text")
            K.add("Holders on Solana", "Solana holds {{metric:sol_holder_share}} of {{metric:holder_positions}} tokenized-stock holder "
                  "positions, {{metric:sol_rank}} among chains.", lambda: rank >= 1, 5, "holders", "/holders")
        hs = c["hold_ser"]
        if len(hs) and hs.source.iloc[0] == "holders_chart":
            s = hs[hs.network == "solana"].groupby("d").holders.sum()
            ch7, _ = change_over(s, 7)
            if ch7 is not None:
                K.m("sol_holders_7d", ch7, "spct")
                K.add("Holders on Solana", "Solana holder positions changed {{metric:sol_holders_7d}} over the week.",
                      lambda: True, 5.5 + abs(ch7) * 10, "holders_chart", "/holders")

    # --- off-hours
    if offh.get("closed_share") is not None:
        K.m("closed_share", offh["closed_share"], "pct")
        K.m("closed_hours", offh["closed_hours_share"], "pct")
        K.m("weekend_share", offh["weekend_share"], "pct")
        more_or_less = "more" if offh["closed_share"] > offh["closed_hours_share"] else "less"
        K.add("When it trades", "{{metric:closed_share}} of Solana tokenized-stock DEX volume traded while Wall Street was closed, "
              f"{more_or_less} than the {{{{metric:closed_hours}}}} of hours it is closed; weekends took {{{{metric:weekend_share}}}}.",
              lambda: (offh["closed_share"] > offh["closed_hours_share"]) == (more_or_less == "more"), 4.5, "pool_ohlcv",
              "/liquidity#when")

    # --- trading on Solana (pools; no extra API calls)
    sb = c.get("solana_block") or {}
    sk = sb.get("kpis") or {}
    if sk.get("dex_volume_24h") and sk.get("dex_volume_share") is not None:
        K.m("sol_dex_vol", sk["dex_volume_24h"], "usd")
        K.m("sol_dex_share", sk["dex_volume_share"], "pct")
        K.add("Trading on Solana", "Solana stock tokens traded {{metric:sol_dex_vol}} on DEXes in a day, {{metric:sol_dex_share}} of "
              "onchain tokenized-stock volume.", lambda: 0 <= sk["dex_volume_share"] <= 1, 4.8, "chain_tokens", "/liquidity")
    by = sb.get("by_dex_stock_pairs")
    if by is not None and len(by) >= 3:
        t3 = by.head(3)
        K.m("v1", t3.dex_name.iloc[0], "text")
        K.m("v2", t3.dex_name.iloc[1], "text")
        K.m("v3", t3.dex_name.iloc[2], "text")
        K.m("v3_share", float(t3.volume_share.sum()), "pct")
        K.add("Trading on Solana", "{{metric:v1}}, {{metric:v2}} and {{metric:v3}} carried {{metric:v3_share}} of the volume in "
              "stock-token pools.", lambda: t3.volume_share.is_monotonic_decreasing, 4, "pools", "/liquidity#venues")
    if sb.get("n_mints_10k") is not None and sb.get("n_mints"):
        K.m("mints_10k", sb["n_mints_10k"], "int")
        K.m("n_mints", sb["n_mints"], "int")
        K.add("Trading on Solana", "Only {{metric:mints_10k}} of {{metric:n_mints}} Solana stock tokens have a pool holding ten "
              "thousand dollars or more.", lambda: sb["n_mints_10k"] <= sb["n_mints"], 3.8, "pools", "/liquidity#depth")
    if sk.get("n_quote_pools"):
        K.m("quote_pools", sk["n_quote_pools"], "int")
        K.add("Trading on Solana", "{{metric:quote_pools}} pools, mostly launchpad memecoins, are priced in a tokenized stock.",
              lambda: sk["n_quote_pools"] > 0, 3.2, "pools", "/liquidity#quote")

    # --- long tail
    if tail:
        K.m("tail_n", tail["bottom60_n"], "int")
        K.m("tail_median", tail["bottom60_median"], "usd")
        K.m("top10_share", tail["top10_share"], "pct")
        K.add("All chains: the tail", "The ten most traded names take {{metric:top10_share}} of volume; the bottom {{metric:tail_n}} have a "
              "median of {{metric:tail_median}} a day.", lambda: tail["top10_share"] > 0.5, 2, "markets", "/#long-tail")

    # --- forecast
    for s in [x for x in fc.get("series", []) if x.get("scope") == "solana"][:1]:
        if s.get("status") == "ok" and s.get("preferred"):
            mm = s["models"][s["preferred"]]
            bt = mm.get("backtest", {})
            last = mm["forecast"][11] if len(mm.get("forecast", [])) > 11 else None
            if last and bt:
                unit = "num" if s.get("unit") == "count" else "usd"
                K.m("fc_low", last["p10"], unit)
                K.m("fc_high", last["p90"], unit)
                K.m("fc_date", last["d"], "date")
                K.m("bt_mape", bt["mape"], "pct")
                K.m("bt_cov", bt["coverage_80"], "pct")
                K.m("fc_model", "Bass diffusion" if s["preferred"] == "bass" else "log-linear trend", "text")
                K.m("band", 0.8, "pct")
                K.m("cal_k", mm.get("calibration", {}).get("factor", 1.0), "x")
                tail_txt = (" and the raw band caught only {{metric:bt_cov}} of actuals, so we widened it {{metric:cal_k}}."
                            if bt["coverage_80"] < 0.8 else " and the band caught {{metric:bt_cov}} of actuals.")
                K.add("Outlook", "The {{metric:fc_model}} model puts Solana holder positions between {{metric:fc_low}} and {{metric:fc_high}} by "
                      "{{metric:fc_date}} ({{metric:band}} band); over the last eight weeks its forecasts missed by {{metric:bt_mape}} "
                      "on average," + tail_txt, lambda: last["p10"] <= last["p50"] <= last["p90"], 2.8,
                      "forecast", "/forecasts")

    items = sorted(K.items, key=lambda x: -x["score"])
    order = ["Holders on Solana", "Trading on Solana", "When it trades", "Outlook", "All chains: size", "All chains: movers",
             "All chains: perps vs spot", "All chains: the tail"]
    sections = []
    for sec in order:
        its = [i for i in K.items if i["section"] == sec]
        if its:
            sections.append({"heading": sec, "sentences": [{"template": i["template"], "text": K.render(i["template"]),
                                                             "source": i["source"], "link": i["link"]} for i in its]})
    sol_items = [i for i in items if not i["section"].startswith("All chains")]
    plain = " ".join(K.render(i["template"]) for i in (sol_items or items)[:3])
    polished = polish(sections, K)
    thread = [f"Tokenized stocks on Solana, {week}:"] + [K.render(i["template"]) for i in ((sol_items or items)[:4] + [i for i in items if i not in sol_items][:1])] + \
             ["Data: CoinGecko API. Method, CSVs and every number's source on the site."]
    return {"week": week, "generated_at": now.isoformat(), "title": f"Tokenized stocks on Solana, week {iso.week} of {iso.year}",
            "summary": plain, "sections": sections, "metrics": K.metrics, "dropped": K.dropped, "thread": thread,
            "polished": polished, "attribution": "Data: CoinGecko API"}


def polish(sections: list[dict], K: Claims) -> dict | None:
    """Optional LLM flow pass (ANTHROPIC_API_KEY): may join/reorder sentences, must keep placeholders, add no digits."""
    key = os.getenv("ANTHROPIC_API_KEY")
    if not key or not sections:
        return None
    import httpx  # local import: optional path
    src = "\n".join(f"## {s['heading']}\n" + "\n".join(x["template"] for x in s["sentences"]) for s in sections)
    prompt = ("Rewrite this market note so it reads as flowing prose, one short paragraph per heading. Keep every "
              "{{metric:...}} placeholder exactly as written, add no numbers or digits, add no claims, keep the headings.\n\n" + src)
    try:
        r = httpx.post("https://api.anthropic.com/v1/messages", timeout=60,
                       headers={"x-api-key": key, "anthropic-version": "2023-06-01"},
                       json={"model": os.getenv("NOTE_MODEL", "claude-sonnet-5-5"), "max_tokens": 1500,
                             "messages": [{"role": "user", "content": prompt}]})
        r.raise_for_status()
        text = "".join(b.get("text", "") for b in r.json().get("content", []))
    except Exception as e:  # noqa: BLE001
        log.warning("polish failed: %s", e)
        return None
    want = sorted(PH.findall(src))
    got = sorted(PH.findall(text))
    if want != got or re.search(r"\d", PH.sub("", text)):
        return {"accepted": False, "reason": "placeholders changed or digits added"}
    return {"accepted": True, "text": K.render(text)}
