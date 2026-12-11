"""Story cards: one chart, one honest sentence, one CSV each. A card whose data is missing is marked pending,
never filled with a guess."""
from __future__ import annotations

import pandas as pd

from .fmt import num, ok, pct, times, usd
from .reference_external import company_caps


def _card(cid, title, sentence, chart, csv, source, status="ok", detail=None, caveat=None):
    return {"id": cid, "title": title, "sentence": sentence, "chart": chart, "csv": csv, "source": source,
            "status": status, "detail": detail, "caveat": caveat}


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

    # 3. Where do holders live? ----------------------------------------------------------------------------------
    if len(chains) and chains.holders.sum() > 0:
        ch = chains[chains.holders > 0].head(10)
        s0 = chains[chains.network == "solana"]
        sol_share = float(s0.holders_share.iloc[0]) if len(s0) else None
        lead = chains.iloc[0]
        sentence = (f"Solana carries {pct(sol_share)} of tokenized-stock holder positions across {int(chains.holders.gt(0).sum())} chains"
                    + (", more than any other chain." if lead.network == "solana" else
                       f"; {lead.network_name} leads with {pct(lead.holders_share)}."))
        cards.append(_card(
            "where-holders-live", "Where do tokenized-stock holders live?", sentence,
            {"type": "bar", "x": "network_name", "y": "holders", "ylabel": "Holder positions", "data": ch[["network_name", "holders"]]},
            w.csv("card_where_holders_live", chains), "CoinGecko onchain token info (holders) per chain deployment",
            caveat="A holder position is one wallet holding one token; a wallet holding five tokens counts five times."))

    # 4. One issuer per chain? -----------------------------------------------------------------------------------
    if len(chain_mix):
        mix = chain_mix[chain_mix.network.isin(chains.head(5).network)].copy()
        tot = mix.groupby("network").holders.transform("sum")
        mix["share"] = mix.holders / tot
        nname = dict(zip(chains.network, chains.network_name))
        mix["network_name"] = mix.network.map(nname)
        lead = mix.sort_values("share", ascending=False).drop_duplicates("network")
        sol_lead = lead[lead.network == "solana"]
        others = lead[lead.network != "solana"]
        if len(sol_lead):
            sentence = (f"On Solana, {sol_lead.issuer_name.iloc[0]} holds {pct(sol_lead.share.iloc[0])} of holder positions"
                        + ("; " + "; ".join(f"on {r.network_name} the leader is {r.issuer_name} ({pct(r.share)})" for r in others.head(2).itertuples())
                           if len(others) else "") + ".")
            cards.append(_card(
                "one-issuer-per-chain", "One issuer per chain?", sentence,
                {"type": "stacked_share", "x": "network_name", "stack": "issuer_name", "y": "share",
                 "data": mix[["network_name", "issuer_name", "share", "holders"]]},
                w.csv("card_issuer_by_chain", mix), "CoinGecko /rwas/{id} tokens + onchain holders",
                caveat="Shares of holder positions per chain."))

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
        top3 = ", ".join(f"{k} {v:,}" for k, v in bydex.head(3).items())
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
                caveat="Order-book venues such as Manifest are not covered by CoinGecko pool data, so tokens traded there show no liquidity here."))
    return cards
