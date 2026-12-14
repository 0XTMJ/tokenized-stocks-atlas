"""Story cards: one chart, one honest sentence, one CSV each. A card whose data is missing is marked pending,
never filled with a guess."""
from __future__ import annotations

import pandas as pd

from .fmt import frac_words, num, ok, ordinal, pct, times, usd
from .reference import DEX_NAMES
from .reference_external import company_caps


CONTEXT = {"perps-eat-spot", "perp-basis", "crypto-overbuys", "pre-ipo", "long-tail", "fragmentation", "etfs-vs-stocks",
           "gold-on-solana"}
# Solana cards first, in this order; everything in CONTEXT goes under "Context" on the site
ORDER = ["holders-vs-volume", "weekend-market", "session-premium", "amm-gap", "cost-to-trade", "solana-venues", "solana-issuers", "issuer-controls", "issuer-gap", "solana-holder-growth",
         "sector-mix", "stocks-as-quote", "perps-eat-spot", "perp-basis", "etfs-vs-stocks", "fragmentation", "long-tail", "crypto-overbuys",
         "pre-ipo", "gold-on-solana"]


def _card(cid, title, sentence, chart, csv, source, status="ok", detail=None, caveat=None):
    return {"id": cid, "title": title, "sentence": sentence, "chart": chart, "csv": csv, "source": source,
            "status": status, "detail": detail, "caveat": caveat, "scope": "context" if cid in CONTEXT else "solana"}


def build_cards(c: dict, w) -> list[dict]:
    cards = []
    stocks, perps, chains, chain_mix, offh, sol, tail, rwas = (c["stocks"], c["perps"], c["chains"], c["chain_mix"],
                                                               c["offh"], c["sol"], c["tail"], c["rwas"])

    # 1. Perps eat spot ----------------------------------------------------------------------------------------
    pr = perps.get("rows", pd.DataFrame())
    if len(pr):
        top = pr.head(12)
        cards.append(_card(
            "perps-eat-spot", "Perps eat spot",
            f"Perpetual futures on the underlyings of {perps['n']} tokenized stocks traded {usd(perps['perp_volume'])} in 24 h, "
            f"{times(perps['ratio'])} the {usd(perps['spot_volume'])} traded in their tokenized spot tokens; perps were bigger "
            f"for {pct(perps['share_perps_bigger'])} of them.",
            {"type": "bar_pair", "x": "symbol", "series": [["perp_volume", "Perp volume 24h"], ["volume", "Tokenized spot volume 24h"]],
             "log": True, "data": top[["symbol", "perp_volume", "volume"]]},
            w.csv("card_perps_eat_spot", pr), "CoinGecko /rwas/{id} perps_market_data + tokenized_market_data",
            caveat="Perp volume is CoinGecko's aggregate across perp venues for the underlying; one day's snapshot."))

    # 2. Which stocks does crypto over-buy? --------------------------------------------------------------------
    caps = company_caps()
    if caps is not None and len(caps):
        # common equity only: preferred shares (e.g. "Strategy PP Variable") have no comparable company value
        common = stocks[~stocks.pre_ipo & ~stocks.name.str.contains(r"\bPP\b|Preferred", case=False, regex=True)]
        s = common.merge(caps, left_on="symbol", right_on="ticker", how="inner")
        s = s[s.company_market_cap > 0].copy()
        s["share_bps"] = s.market_cap / s.company_market_cap * 1e4
        s["share_of_company"] = s.market_cap / s.company_market_cap
        s = s.sort_values("share_bps", ascending=False)
        if len(s):
            t = s.iloc[0]
            med = s.share_bps.median()

            def p(bps: float) -> str:  # basis points -> a readable percent
                v = bps / 100
                return f"{v:.1f}%" if v >= 1 else f"{v:.2f}%" if v >= 0.01 else f"{v:.4f}%"
            big = s[s.company_market_cap >= 5e11]
            iss = (f" ({pct(t['top_issuer_share'])} of it from {t['top_issuer']})"
                   if ok(t.get("top_issuer_share")) and t.get("top_issuer") else "")
            poss = f"{t['name']}'" if str(t['name']).endswith("s") else f"{t['name']}'s"
            sentence = (f"{poss} tokens are worth {p(t['share_bps'])} of the company's market value{iss}, the highest of "
                        f"{len(s)} listed companies; the median is {p(med)}")
            if len(big):
                sentence += f", and for the {len(big)} companies worth over $500B it is {p(big.share_bps.median())}"
            cards.append(_card(
                "crypto-overbuys", "Which stocks does crypto over-buy?", sentence + ".",
                {"type": "bar", "x": "symbol", "y": "share_of_company", "ylabel": "Tokenized mcap as a share of company mcap",
                 "log": True, "data": s.head(15)[["symbol", "share_of_company"]]},
                w.csv("card_crypto_overbuys", s[["symbol", "name", "market_cap", "company_market_cap", "share_bps", "top_issuer",
                                                 "top_issuer_share", "as_of"]]),
                "CoinGecko /rwas/markets + /coins/markets; company market caps from Nasdaq.com",
                caveat=(f"Company market caps as of {s.as_of.iloc[0]} (Nasdaq.com). Tokenized market cap is CoinGecko's "
                        "circulating supply × price; where an issuer counts unsold inventory as circulating, this overstates "
                        "what investors hold. Basis points = 1/100 of a percent.")))
    else:
        cards.append(_card("crypto-overbuys", "Which stocks does crypto over-buy?", None, None, None, None, status="pending",
                           detail="Needs company market caps (external source)."))

    # 3. Holders vs volume (title follows the data) ------------------------------------------------------------------------
    sb = c.get("solana_block") or {}
    k = sb.get("kpis") or {}
    if len(chains) and chains.holders.sum() > 0 and ok(k.get("holder_share")):
        ch = chains[chains.holders > 0].head(6)
        hr = k.get("holders_rank")
        lead = "The most holders" if hr == 1 else f"The {ordinal(hr)}-most holders" if hr else "Holders"
        where = "more than any other chain" if hr == 1 else (f"the {ordinal(hr)}-largest share of any chain" if hr else "")
        cards.append(_card(
            "holders-vs-volume", f"{lead}, {frac_words(k['dex_volume_share'])} of the volume",
            f"Solana carries {pct(k['holder_share'])} of tokenized-stock holder positions across "
            f"the {int(chains.holders.gt(0).sum())} chains with holder data{', ' + where if where else ''}, but "
            f"{'only ' if (k.get('dex_volume_share') or 0) < (k.get('holder_share') or 0) else ''}{pct(k['dex_volume_share'])} of "
            f"onchain DEX volume and {pct(k['dex_liquidity_share'])} of DEX liquidity.",
            {"type": "bar_pair", "x": "network_name", "series": [["holders_share", "Share of holder positions"],
                                                                 ["dex_volume_share", "Share of DEX volume (24 h)"]],
             "data": ch[["network_name", "holders_share", "dex_volume_share"]]},
            w.csv("card_holders_vs_volume", chains), "CoinGecko onchain token info (holders) and tokens/multi (volume, reserves) per chain deployment",
            caveat="A holder position is one wallet holding one token; a wallet holding five tokens counts five times. "
                   "DEX volume is onchain only; centralised exchanges are not included."))

    # 4. Issuers on Solana ---------------------------------------------------------------------------------------------
    iss = sb.get("issuers")
    if iss is not None and len(iss):
        i0 = iss.iloc[0]
        # all Solana trading (pools, venues CoinGecko misses, Ondo's RFQ fills) when the build has it; else pool volume
        vcol, vname = (("volume_share", "Solana trading") if "volume_share" in iss and iss.volume_share.notna().any()
                       else ("dex_volume_share", "DEX volume"))
        vlead = iss.sort_values(vcol, ascending=False).iloc[0]
        sentence = (f"On Solana, {i0.issuer_name} holds {pct(i0.holders_share)} of holder positions across {int(i0.n_solana):,} tokens; "
                    f"{vlead.issuer_name} has {int(vlead.n_solana):,} tokens but takes {pct(vlead[vcol])} of {vname}.")
        if vlead.issuer_name == i0.issuer_name:
            sentence = f"On Solana, {i0.issuer_name} holds {pct(i0.holders_share)} of holder positions and {pct(i0[vcol])} of {vname}."
        top = iss[iss.holders_share.fillna(0) > 0.005]
        cards.append(_card(
            "solana-issuers", "Who issues on Solana", sentence,
            {"type": "bar_pair", "x": "issuer_name", "series": [["holders_share", "Share of Solana holder positions"],
                                                                [vcol, f"Share of {vname} (24 h)"]],
             "data": top[["issuer_name", "holders_share", vcol]]},
            sb.get("csv_issuers"), "CoinGecko /rwas/{id} tokens + onchain token info per Solana mint",
            caveat="Issuers with under 0.5% of Solana holder positions are left off the chart; they are in the CSV."))

    # 4b. Where they trade on Solana ------------------------------------------------------------------------------------
    by = sb.get("by_dex_stock_pairs")
    wk_all = (sb.get("venue_windows") or {}).get("week_all")
    if wk_all and wk_all.get("days", 0) >= 3:
        # a week's average over every pool beats one rolling 24 h (a Sunday snapshot misses weekday venues)
        by = pd.DataFrame(wk_all["rows"])
        span = f"average daily volume over {wk_all['days']} days ({wk_all['from']} to {wk_all['to']})"
    else:
        span = "24 h volume"
    if by is not None and len(by):
        top3 = by.head(3)
        cards.append(_card(
            "solana-venues", "Where they trade on Solana",
            f"Three venues carry {pct(top3.volume_share.sum())} of {span} in Solana stock-token pools: "
            + ", ".join(f"{r.dex_name} {pct(r.volume_share)}" for r in top3.itertuples())
            + f". {sb.get('n_stock_pair_pools', 0):,} pools trade a stock token; {sb.get('n_pools_10k', 0):,} of them hold $10k or more.",
            {"type": "bar", "x": "dex_name", "y": "volume_share", "ylabel": "Share of volume",
             "data": by.head(8)[["dex_name", "volume_share"]]},
            sb.get("csv_by_dex_stock_pairs"), "CoinGecko onchain pools per Solana mint (stock token as base)",
            caveat="Pools where the stock token is the base asset (against USDC, SOL and the like). Manifest order books are "
                   "listed with no reserve figure, so they show volume but no liquidity. Archer's order book and Ondo's "
                   "request-for-quote fills are not CoinGecko pools and are not in these shares."))

    # 4c. Holder growth on Solana ---------------------------------------------------------------------------------------
    hs = sb.get("holder_series") or []
    if len(hs) > 31 and ok(k.get("holders_30d_change")):
        cards.append(_card(
            "solana-holder-growth", "Holder growth on Solana",
            f"Holder positions in Solana tokenized stocks rose {pct(k['holders_30d_change'])} in thirty days to "
            f"{num(k['holder_positions'])}; {sb.get('tokens_over_1k_holders', 0):,} tokens have more than a thousand holders.",
            {"type": "line", "x": "d", "y": "holders", "ylabel": "Holder positions on Solana", "data": hs},
            w.csv("card_solana_holder_growth", hs), "CoinGecko onchain holders_chart per Solana mint",
            caveat="Daily history per mint, carried forward between observations; mints enter the sum when CoinGecko's history starts."))

    # 5. The weekend market --------------------------------------------------------------------------------------
    if offh.get("closed_share") is not None:
        b = offh["by_bucket"]
        tot = sum(b.values())
        sentence = (f"{pct(offh['closed_share'])} of Solana tokenized-stock DEX volume traded while the NYSE was closed "
                    f"({offh['window_start']} to {offh['window_end']}), against {pct(offh['closed_hours_share'])} of hours being closed hours; "
                    f"weekends alone took {pct(offh['weekend_share'])} of volume in {pct(offh['weekend_hours_share'])} of the time.")
        cards.append(_card(
            "weekend-market", "The weekend market", sentence,
            {"type": "bar", "x": "bucket", "y": "share", "ylabel": "Share of volume",
             "data": [{"bucket": k, "share": v / tot} for k, v in b.items()]},
            w.csv("card_weekend_market", [{"bucket": k, "volume_usd": v, "share": v / tot} for k, v in b.items()]),
            "CoinGecko onchain pool OHLCV (hourly), top Solana pools by volume; NYSE calendar",
            caveat=f"Top {offh['pools']} Solana pools by volume; hours are bucketed by their midpoint."))

    # 6. Pre-IPO tokens ------------------------------------------------------------------------------------------
    pi = stocks[stocks.pre_ipo & (stocks.market_cap.fillna(0) > 0)].sort_values("market_cap", ascending=False)
    if len(pi):
        tot_pi = pi.market_cap.sum()
        tot_st = stocks.market_cap.sum()
        cards.append(_card(
            "pre-ipo", "Pre-IPO tokens",
            f"{len(pi)} tokens give exposure to private companies, worth {usd(tot_pi)} ({pct(tot_pi / tot_st)} of all tokenized "
            f"stocks); {pi.iloc[0]['name']} alone is {usd(pi.iloc[0]['market_cap'])}.",
            {"type": "bar", "x": "name", "y": "market_cap", "ylabel": "Tokenized market cap", "data": pi.head(10)[["name", "market_cap", "volume"]]},
            w.csv("card_pre_ipo", pi[["rwa_id", "name", "market_cap", "volume", "perp_volume", "n_tokens"]]),
            "CoinGecko /rwas/markets", caveat="Pre-IPO tokens are claims via SPVs or similar; structure differs by issuer."))

    # 7. Stocks as quote currency --------------------------------------------------------------------------------
    q = sol.get("quote_pools", pd.DataFrame())
    if len(q):
        byq = q.groupby("quote").agg(pools=("pool_address", "count"), volume=("volume_h24", "sum")).reset_index().sort_values("pools", ascending=False)
        bydex = q.dex.value_counts()
        top3 = ", ".join(f"{DEX_NAMES.get(k, k)} {v:,}" for k, v in bydex.head(3).items())
        cards.append(_card(
            "stocks-as-quote", "Stocks as quote currency",
            f"{len(q):,} Solana pools price another token, mostly new memecoins, in a tokenized stock ({top3}); "
            f"{byq.iloc[0]['quote']} is the most used quote ({int(byq.iloc[0]['pools'])} pools), and together they traded "
            f"{usd(q.volume_h24.sum())} in 24 h.",
            {"type": "bar", "x": "quote", "y": "pools", "ylabel": "Pools quoted in this stock", "data": byq.head(10)},
            w.csv("card_stocks_as_quote", q), "CoinGecko onchain pools per Solana mint",
            caveat="Only pools found from tokenized-stock mints (first page of pools per mint)."))

    # 8. The long tail -------------------------------------------------------------------------------------------
    if tail:
        cards.append(_card(
            "long-tail", "The long tail is very long",
            f"The 10 most-traded of {tail['n']:,} tokenized stocks and ETFs take {pct(tail['top10_share'])} of volume; the bottom "
            f"{tail['bottom60_n']:,} have a median of {usd(tail['bottom60_median'], 0)} traded in 24 h, and {tail['under_1k']:,} trade under $1k.",
            {"type": "lorenz", "x": "rank_pct", "y": "cum_volume_share", "data": tail["lorenz"]},
            w.csv("card_long_tail", rwas[["rwa_id", "symbol", "name", "asset_type", "volume", "market_cap"]]),
            "CoinGecko /rwas/markets tokenized_market_data.total_volume"))

    # 9. Fragmentation -------------------------------------------------------------------------------------------
    fr = stocks[stocks.n_tokens.fillna(0) > 0].sort_values(["n_tokens", "market_cap"], ascending=False)
    if len(fr):
        t = fr.iloc[0]
        multi = (stocks.n_issuers.fillna(0) >= 3).sum()
        cards.append(_card(
            "fragmentation", "One stock, many tokens",
            f"{t['name']} exists as {int(t['n_tokens'])} different tokens from {int(t['n_issuers'])} issuers on {int(t['n_chains'] or 0)} chains; "
            f"{int(multi)} stocks have three or more issuers.",
            {"type": "bar", "x": "symbol", "y": "n_tokens", "ylabel": "Issuer tokens", "data": fr.head(15)[["symbol", "n_tokens", "n_issuers", "n_chains"]]},
            w.csv("card_fragmentation", fr[["rwa_id", "symbol", "name", "n_tokens", "n_issuers", "n_chains", "issuer_hhi", "top_issuer", "top_issuer_share"]]),
            "CoinGecko /rwas/{id}?tokens=true"))

    # 10. The AMM gap on Solana ----------------------------------------------------------------------------------
    cov = sol.get("coverage", pd.DataFrame())
    if len(cov):
        cv = cov[cov.mints >= 20].copy()  # issuers with a real Solana line-up
        cv["share_10k"] = cv.with_10k_pool / cv.mints
        if len(cv):
            cv = cv.sort_values(["share_10k", "mints"], ascending=[True, False])
            low, high = cv.iloc[0], cv.iloc[-1]
            cards.append(_card(
                "amm-gap", "Listed on Solana, but where is the liquidity?",
                f"{int(low.with_10k_pool)} of {low.issuer}'s {int(low.mints):,} Solana tokens have an AMM pool with $10k+ of liquidity "
                f"({pct(low.share_10k)}), against {int(high.with_10k_pool)} of {int(high.mints):,} for {high.issuer} ({pct(high.share_10k)}).",
                {"type": "bar_pair", "x": "issuer", "series": [["mints", "Solana tokens"], ["with_10k_pool", "With a $10k+ AMM pool"]],
                 "data": cv[["issuer", "mints", "with_10k_pool"]]},
                w.csv("card_amm_gap", cov), "CoinGecko onchain pools per Solana mint",
                caveat="Manifest order books are listed by CoinGecko with no reserve figure, so tokens traded only there show no liquidity here."))
    cards += sector_cards(c, w)
    cards += issuer_gap_cards(c, w)
    cards += issuer_control_cards(c, w)
    cards += trade_cost_cards(c, w)
    cards += perp_basis_cards(c, w)
    cards += session_premium_cards(c, w)
    cards += gold_cards(c, w)
    rank = {cid: i for i, cid in enumerate(ORDER)}
    return sorted(cards, key=lambda x: rank.get(x["id"], len(ORDER)))


# ------------------------------------------------------------------------------------------------- sectors
SECTOR_WORD = {"Information Technology": "tech", "Communication Services": "communication services",
               "Consumer Discretionary": "consumer discretionary", "Financials": "financials",
               "Crypto-linked": "crypto-linked companies", "Health Care": "health care", "Industrials": "industrials",
               "Pre-IPO / private": "pre-IPO names"}


def sector_cards(c: dict, w) -> list[dict]:
    """Which sectors holders hold (Solana first, all chains for context), and ETFs against single stocks."""
    sb = c.get("sectors") or {}
    sec, ft, kinds = sb.get("sectors"), sb.get("fund_types"), sb.get("kinds")
    out = []
    if sec is not None and len(sec) and sec.holders_solana.sum() > 0:
        s = sec.sort_values("holders_solana", ascending=False)
        a, b = s.iloc[0], s.iloc[1]
        wa, wb = SECTOR_WORD.get(a.group, a.group.lower()), SECTOR_WORD.get(b.group, b.group.lower())
        tied = abs(a.holders_solana_share - b.holders_solana_share) < 0.02
        title = (f"On Solana, {wa} and {wb} lead holders" if tied else f"On Solana, {wa} leads holders")
        title = title[:1].upper() + title[1:]
        it = sec[sec.group == "Information Technology"]
        cr = sec[sec.group == "Crypto-linked"]
        pi = sec[sec.group == "Pre-IPO / private"]
        parts = [f"{a.group} has {pct(a.holders_solana_share)} of Solana holder positions in single stocks and {b.group} "
                 f"{pct(b.holders_solana_share)}"]
        if len(pi) and pi.iloc[0].group not in (a.group, b.group):
            parts.append(f"pre-IPO names take {pct(pi.iloc[0].holders_solana_share)}, against {pct(pi.iloc[0].market_cap_share)} "
                         f"of market cap")
        sentence = "; ".join(parts) + "."
        if len(it):
            r = it.iloc[0]
            x = r.held_vs_mcap
            lean = ("roughly in line with its value" if 0.95 <= x <= 1.05 else
                    ("slightly " if 0.85 <= x < 1 or 1 < x <= 1.15 else "") +
                    ("fewer holders than its value suggests" if x < 1 else "more holders than its value suggests"))
            sentence += (f" Across all chains tech is {pct(r.holders_all_share)} of holder positions against {pct(r.market_cap_share)} "
                         f"of market cap and {pct(r.volume_share)} of volume, {lean}")
            if len(cr):
                sentence += (f"; crypto-linked companies are {pct(cr.iloc[0].market_cap_share)} of market cap but "
                             f"{pct(cr.iloc[0].holders_all_share)} of holders")
            sentence += "."
        top = sec[(sec.holders_all_share > 0.003) | (sec.holders_solana_share > 0.003)]
        out.append(_card(
            "sector-mix", title, sentence,
            {"type": "bar_pair", "x": "label", "series": [["holders_solana_share", "Share of Solana holder positions"],
                                                          ["market_cap_share", "Share of tokenized market cap"]],
             "data": top[["label", "holders_solana_share", "market_cap_share"]]},
            sb.get("csv_sectors"), "CoinGecko /rwas/markets and onchain token info; sectors from Nasdaq.com listings + hand-checked labels",
            caveat="Single stocks only, by underlying company. GICS-style sectors plus Crypto-linked and Pre-IPO; a holder "
                   "position is one wallet holding one token. Sectors with under 0.3% of holders are left off the chart."))
    if kinds is not None and len(kinds) == 2 and ft is not None and len(ft):
        e = kinds[kinds.group == "ETFs"].iloc[0]
        g = {r.group: r for r in ft.itertuples()}
        bits = []
        if "Broad index" in g:
            bits.append(f"broad index funds such as SPY and QQQ take {pct(g['Broad index'].holders_all_share, 1)} of holder positions")
        if "Fixed income" in g:
            bits.append(f"fixed-income funds are {pct(g['Fixed income'].market_cap_share, 1)} of market cap but "
                        f"{pct(g['Fixed income'].holders_all_share, 1)} of holders")
        if "Leveraged / inverse" in g:
            bits.append(f"leveraged and inverse ETFs trade {pct(g['Leveraged / inverse'].volume_share)} of volume with "
                        f"{pct(g['Leveraged / inverse'].holders_all_share, 1)} of holders")
        sentence = (f"ETFs are {pct(e.market_cap_share)} of tokenized market cap but {pct(e.holders_all_share)} of holder positions "
                    f"({pct(e.holders_solana_share)} on Solana)" + ("; " + ", ".join(bits) if bits else "") + ".")
        title = f"ETFs: {frac_words(e.market_cap_share)} of the value, {frac_words(e.holders_all_share)} of the holders"
        out.append(_card(
            "etfs-vs-stocks", title, sentence,
            {"type": "bar_pair", "x": "label", "series": [["holders_all_share", "Share of holder positions"],
                                                          ["market_cap_share", "Share of tokenized market cap"]],
             "data": ft[["label", "holders_all_share", "market_cap_share"]]},
            sb.get("csv_fund_types"), "CoinGecko /rwas/markets and onchain token info; fund types hand-checked",
            caveat="All chains. Fund types are hand-labelled per ETF; leveraged funds are listed under their own type, "
                   "whatever they track."))
    return out


# ------------------------------------------------------------------------------------------------- issuer price gap
def issuer_gap_cards(c: dict, w) -> list[dict]:
    """Same stock, different issuer: how far apart the prices are (Solana issuers first, all issuers as context)."""
    g = c.get("gap") or {}
    s, a = g.get("summary") or {}, g.get("assets")
    if a is None or not len(a) or not s.get("solana_stocks"):
        return []
    sol = a[(~a.pre_ipo.astype(bool)) & (a.n_solana.fillna(0) >= 2)].sort_values("volume", ascending=False)
    small = (s.get("solana_median_gap") or 0) < 0.005
    title = "Same stock, nearly the same price on Solana" if small else "Same stock, different price on Solana"
    sentence = (f"Across the {s['solana_stocks']:,} stocks with two or more traded Solana issuer tokens, the cheapest and dearest "
                f"are a median {pct(s['solana_median_gap'], 2)} apart, and {s['solana_n_over_1pct']:,} are more than 1% apart; "
                f"across every issuer on every chain ({s['stocks']:,} stocks) the median gap is {pct(s['median_gap'], 2)}.")
    pm = s.get("pre_ipo_max")
    if pm and ok(pm.get("gap")) and pm["gap"] > 0.02:
        sentence += (f" Pre-IPO tokens have no listed price to anchor them: {pm['name'].replace(' (Pre-IPO)', '')}'s "
                     f"{int(pm['n'])} tokens are {pct(pm['gap'])} apart.")
    top = sol.head(15).assign(label=lambda x: x.symbol)
    return [_card(
        "issuer-gap", title, sentence,
        {"type": "bar", "x": "label", "y": "gap_solana", "ylabel": "Gap between cheapest and dearest Solana issuer", "fmt": "pct2",
         "data": top[["label", "gap_solana", "n_solana"]]},
        w.csv("card_issuer_gap", a[["rwa_id", "symbol", "name", "asset_type", "pre_ipo", "n", "lo", "hi", "median", "gap",
                                    "n_solana", "gap_solana", "cheapest", "dearest", "volume"]]),
        "CoinGecko /coins/markets (issuer-token prices), /rwas/{id} tokens; Token-2022 multipliers via Jupiter",
        caveat=(f"Prices per share, from CoinGecko's aggregate price for each issuer token. A token counts if it traded "
                f"{usd(s['min_volume'], 0)} or more in 24 h and its price is no more than {s['max_stale_h']} hours older than "
                "the freshest token of the same stock. The 15 most-traded stocks with two or more Solana issuers are shown; "
                "every stock is in the CSV."))]


def issuer_control_cards(c: dict, w) -> list[dict]:
    """What the issuer can do to a holder: each Token-2022 power, weighted by Solana stock-token holdings."""
    k = c.get("controls") or {}
    s, iss = k.get("summary") or {}, k.get("issuers")
    if not s or iss is None or not len(iss):
        return []
    from .metrics import CONTROL_POWERS
    rows = []
    for key, label in CONTROL_POWERS:
        src = s.get("hook_set" if key == "transfer_hook" else key) or {}
        if key == "transfer_hook" or src.get("holders_pct") is None:
            continue
        rows.append({"label": label, "holders_pct": src["holders_pct"], "mints": src["mints"]})
    data = pd.DataFrame(rows).sort_values("holders_pct", ascending=False)
    pdl = s["permanent_delegate"]
    nod = [i for i in s.get("issuers_no_delegate") or []]
    sentence = (f"{pct(pdl['holders_pct'])} of Solana stock-token holdings are in tokens the issuer can move or burn from any "
                f"wallet, and every token can be frozen.")
    if nod:
        sentence += f" Only {' and '.join(nod)} tokens can't be moved by their issuer."
    tf = s.get("transfer_fee") or {}
    if tf.get("mints"):
        sentence += (f" {' and '.join(s.get('issuers_fee') or [])} charge up to {s['fee_bps_max'] / 100:g}% on every "
                     f"transfer ({pct(tf['holders_pct'])} of holdings).")
    return [_card(
        "issuer-controls", "Your token, the issuer's keys", sentence,
        {"type": "bar", "x": "label", "y": "holders_pct", "ylabel": "Share of Solana stock-token holdings", "fmt": "pct",
         "data": data},
        w.csv("card_issuer_controls", iss),
        "Solana RPC getMultipleAccounts (every stock mint account, jsonParsed); holders from CoinGecko onchain",
        caveat=("Holdings are wallet-token pairs: a wallet holding two tokens counts twice. A power is held when the mint "
                "names a key for it; whether a key is a single signer or a multisig is read from the chain where it can be "
                f"(plain key or program-controlled). {s.get('paused_now', 0)} tokens are paused right now."))]


def trade_cost_cards(c: dict, w) -> list[dict]:
    """What a $1,000 round trip costs on Solana, per issuer (Jupiter quotes)."""
    t = c.get("trade") or {}
    s, iw = t.get("summary") or {}, t.get("issuers")
    bs = s.get("by_size") or {}
    k1, k10 = bs.get("1000") or {}, bs.get("10000") or {}
    if iw is None or not len(iw) or not ok(k1.get("holder_median")):
        return []
    sentence = (f"For the token the typical Solana holder holds, buying $1,000 and selling it straight back costs "
                f"{pct(k1['holder_median'], 2)}")
    if ok(k10.get("holder_median")):
        sentence += f"; at $10,000 it costs {pct(k10['holder_median'], 2)}"
    sentence += "."
    big = iw[iw.quoted >= 5]
    dead = big[big.holder_median_100.isna()].issuer.tolist() if "holder_median_100" in big else []
    rfq = [x for x in dead if x.startswith("Ondo")]
    plain = [x for x in dead if not x.startswith("Ondo")]
    if plain:
        sentence += (f" For the typical {' and '.join(plain)} token Jupiter's router finds no route at all, even for $100.")
    if rfq:
        sentence += (f" {' and '.join(rfq)} tokens show no route here because they fill by request for quote (Jupiter Z, "
                     f"Ondo minting on demand), which the router's quotes leave out; they trade in Jupiter's app during "
                     f"US market hours.")
    if s.get("no_10k_pool_under_1pct"):
        sentence += (f" {s['no_10k_pool_under_1pct']:,} of the {s['no_10k_pool']:,} sampled tokens with no $10k pool still "
                     f"round-trip $1,000 for 1% or less, through order books and prop AMMs that pool reserves miss.")
    data = iw[iw.quoted >= 5].dropna(subset=["holder_median_1000"]).sort_values("holder_median_1000")
    return [_card(
        "cost-to-trade", "What a $1,000 round trip costs", sentence,
        {"type": "bar", "x": "issuer", "y": "holder_median_1000", "ylabel": "$1,000 round trip, typical holder's token",
         "fmt": "pct2", "data": data[["issuer", "holder_median_1000", "quoted"]]},
        w.csv("card_cost_to_trade", iw),
        "Jupiter swap quotes (lite-api.jup.ag/swap/v1/quote), USDC to token and back; holders from CoinGecko onchain",
        caveat=(f"Quotes for {s['mints']:,} Solana stock tokens: every token with {s.get('min_holders')}+ holders and each "
                f"issuer's {s.get('per_issuer')} most-held. Cost includes pool fees and price impact on both legs, not "
                "network or front-end fees. One snapshot a day; costs widen when the NYSE is closed."))]


def perp_basis_cards(c: dict, w) -> list[dict]:
    """Perps on the same stocks: where open interest sits, and how far perp prices sit from their index and from
    Solana spot."""
    p = c.get("perp_funding") or {}
    s, ven = p.get("summary") or {}, p.get("venues")
    if not s or ven is None or not len(ven):
        return []
    sentence = (f"Perps on {s['stocks']:,} tokenized stocks and ETFs trade on {s['venues']} venues with "
                f"{usd(s['oi'])} of open interest; {pct(s['onchain_oi_share'])} of it sits on onchain venues.")
    if ok(s.get("spot_vs_perp_abs_median")):
        sentence += (f" For the {s['spot_vs_perp_n']:,} stocks with a traded Solana token, Solana spot sits a median "
                     f"{pct(s['spot_vs_perp_abs_median'], 2)} from the perp price.")
    if ok(s.get("funding_live_share")) and s["funding_live_share"] < 0.5:
        sentence += (f" At this snapshot{' (NYSE closed)' if not s.get('nyse_open') else ''}, venues holding "
                     f"{pct(1 - s['funding_live_share'])} of the open interest were charging no funding.")
    data = ven.head(12).assign(label=lambda x: x.venue)
    return [_card(
        "perp-basis", "Perps on the same stocks", sentence,
        {"type": "bar", "x": "label", "y": "oi", "ylabel": "Open interest on stock and ETF perps", "fmt": "usd",
         "data": data[["label", "oi", "stocks", "onchain"]]},
        w.csv("card_perp_basis", ven),
        "CoinGecko /derivatives/exchanges/{id} (tickers tagged with rwa_id)",
        caveat=("Open interest and price as each venue reports them to CoinGecko, for perps CoinGecko maps to a "
                "tokenized stock or ETF. Funding intervals differ by venue (1 to 8 hours), so funding is shown as "
                "reported and annualised only for Hyperliquid (hourly)."))]


def session_premium_cards(c: dict, w) -> list[dict]:
    """How far Solana stock tokens drift from the stock price in each NYSE session (Jupiter, hourly)."""
    p = c.get("premium") or {}
    s, ses = p.get("summary") or {}, p.get("sessions")
    if ses is None or not len(ses) or not ok(s.get("regular_abs")):
        return []
    sentence = (f"In NYSE regular hours, Solana stock tokens trade a median {pct(s['regular_abs'], 2)} from the stock "
                f"price")
    if ok(s.get("weekend_abs")):
        sentence += (f"; at weekends, against Friday's last price, they drift {pct(s['weekend_abs'], 2)} "
                     f"({times(s['weekend_x_regular'])} as far), and {'above' if (s.get('weekend_median') or 0) > 0 else 'below'} "
                     f"it more often than not")
    sentence += "."
    return [_card(
        "session-premium", "Off-hours, the token sets the price", sentence,
        {"type": "bar", "x": "session", "y": "abs_median", "ylabel": "Median distance from the stock price", "fmt": "pct2",
         "data": ses[["session", "abs_median", "median", "hours"]]},
        w.csv("card_session_premium", ses),
        "Jupiter Price API v3 (token price per share and the issuer's underlying stock price), hourly",
        caveat=(f"Every hourly snapshot of each Solana stock token with ${s['min_liquidity']:,}+ of Jupiter liquidity since "
                f"{str(s['from'])[:10]}; pre-IPO tokens are left out. The stock price is the issuer's feed as Jupiter shows it: "
                "it follows extended-hours and overnight trading and stops moving from Friday night to Sunday night."))]


def gold_cards(c: dict, w) -> list[dict]:
    """Gold on Solana as context: the gold-ETF token against tokens of physical gold."""
    g = c.get("gold") or {}
    s, tok = g.get("summary") or {}, g.get("tokens")
    if tok is None or not len(tok) or not s.get("physical_holders"):
        return []
    te = s.get("top_etf") or {}
    sentence = (f"On Solana, the gold-ETF token {te.get('symbol', 'GLDx')} ({te.get('issuer', 'xStocks')}) has "
                f"{num(te.get('holders'))} holders and {usd(te.get('volume'))} of 24 h DEX volume; all "
                f"{s['physical_tokens']} tokens of physical gold together have {num(s['physical_holders'])} holders and "
                f"{usd(s['physical_volume'])}.")
    if ok(s.get("solana_share_physical_holders")):
        sentence += (f" Physical-gold tokens are a {usd(s['physical_mcap_all_chains'])} market across chains, but Solana "
                     f"has {pct(s['solana_share_physical_holders'])} of their holders.")
    data = tok.head(10).assign(label=lambda x: x.symbol)
    return [_card(
        "gold-on-solana", "Gold on Solana: the ETF token beats the bullion", sentence,
        {"type": "bar", "x": "label", "y": "holders", "ylabel": "Solana holders", "fmt": "int",
         "data": data[["label", "holders", "kind", "issuer", "volume", "liquidity"]]},
        w.csv("card_gold_on_solana", tok),
        "CoinGecko /rwas (asset types), onchain token info and tokens/multi per Solana mint",
        caveat=("Context only: commodities stay out of Atlas's headline figures. Physical gold is CoinGecko's commodity "
                "asset \"Gold\" (XAUt0, PAXG, VNXAU, XAUm, DGLD…); gold ETFs are ETF tokens whose fund holds gold (not "
                "miners). Liquidity is CoinGecko's DEX reserve figure per token."))]
