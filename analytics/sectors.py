"""Sectors, fund types and listings: what kind of company or fund each tokenized RWA tracks, and who holds which.

Classification is per underlying (rwa_id), from two reference files (no API calls at build time):
- reference/us_listings.csv: every Nasdaq / NYSE / NYSE American stock with exchange, country and Nasdaq's
  sector and industry labels (scripts/fetch_us_listings.py, Nasdaq.com screener). Nasdaq's industry labels are
  mapped to GICS-style sectors by INDUSTRY_TO_SECTOR below.
- reference/classification_overrides.csv: hand-checked labels that win over the mapping: every ETF (fund type,
  what it holds, where its exposure is), pre-IPO names, foreign listings (.HK, .KS, .L), "Crypto-linked"
  companies, and GICS corrections where Nasdaq's labels differ (Alphabet and Meta are Communication Services,
  Visa and Mastercard are Financials, Amazon and Tesla are Consumer Discretionary, and so on).
An RWA found in neither file is "Unclassified" and is counted and listed, never guessed.
"""
from __future__ import annotations

import pathlib

import numpy as np
import pandas as pd

ROOT = pathlib.Path(__file__).resolve().parents[1]

IT, CS, CD, FIN, HC, EN, IND, ST, MAT, UT, RE = (
    "Information Technology", "Communication Services", "Consumer Discretionary", "Financials", "Health Care", "Energy",
    "Industrials", "Consumer Staples", "Materials", "Utilities", "Real Estate")
CRYPTO_LINKED, PRE_IPO = "Crypto-linked", "Pre-IPO / private"
UNCLASSIFIED = "Unclassified"
SECTORS = [IT, CS, CD, FIN, CRYPTO_LINKED, HC, IND, EN, ST, MAT, UT, RE, PRE_IPO]
# "tech, broadly": the GICS tech sector plus the internet, media and telecom companies GICS moved out of it in 2018
TECH_BROAD = {IT, CS}
SINGLE = "Single stock"
FUND_TYPES = [SINGLE, "Broad index", "Country / region index", "Sector / thematic", "Fixed income", "Commodity",
              "Crypto fund", "Leveraged / inverse", "Income, options & other"]

# Nasdaq sector -> default GICS-style sector, then (Nasdaq sector, industry) exceptions.
SECTOR_DEFAULT = {"Technology": IT, "Telecommunications": CS, "Consumer Discretionary": CD, "Consumer Staples": ST,
                  "Finance": FIN, "Health Care": HC, "Energy": EN, "Industrials": IND, "Basic Materials": MAT,
                  "Utilities": UT, "Real Estate": RE, "Miscellaneous": IND}
INDUSTRY_TO_SECTOR = {
    ("Consumer Discretionary", "Advertising"): CS, ("Consumer Discretionary", "Broadcasting"): CS,
    ("Consumer Discretionary", "Movies/Entertainment"): CS, ("Consumer Discretionary", "Air Freight/Delivery Services"): IND,
    ("Consumer Discretionary", "Marine Transportation"): IND, ("Consumer Discretionary", "Transportation Services"): IND,
    ("Consumer Discretionary", "Diversified Commercial Services"): IND, ("Consumer Discretionary", "Industrial Machinery/Components"): IND,
    ("Consumer Discretionary", "Metal Fabrications"): IND, ("Consumer Discretionary", "Rental/Leasing Companies"): IND,
    ("Consumer Discretionary", "Food Distributors"): ST, ("Consumer Discretionary", "Package Goods/Cosmetics"): ST,
    ("Consumer Discretionary", "Containers/Packaging"): MAT, ("Consumer Discretionary", "Paints/Coatings"): MAT,
    ("Consumer Discretionary", "Specialty Chemicals"): MAT, ("Consumer Discretionary", "Electronics Distribution"): IT,
    ("Consumer Discretionary", "Telecommunications Equipment"): CS, ("Consumer Discretionary", "Business Services"): IND,
    ("Consumer Discretionary", "Textiles"): CD,
    ("Consumer Staples", "Consumer Electronics/Appliances"): CD,
    ("Energy", "Electrical Products"): IND, ("Energy", "Industrial Machinery/Components"): IND,
    ("Finance", "Real Estate"): RE,
    ("Health Care", "Medicinal Chemicals and Botanical Products"): HC,
    ("Industrials", "Agricultural Chemicals"): MAT, ("Industrials", "Major Chemicals"): MAT,
    ("Industrials", "Containers/Packaging"): MAT, ("Industrials", "Building Materials"): MAT,
    ("Industrials", "Mining & Quarrying of Nonmetallic Minerals (No Fuels)"): MAT, ("Industrials", "Plastic Products"): MAT,
    ("Industrials", "Steel/Iron Ore"): MAT, ("Industrials", "Auto Manufacturing"): CD, ("Industrials", "Auto Parts:O.E.M."): CD,
    ("Industrials", "Garments and Clothing"): CD, ("Industrials", "Broadcasting"): CS,
    ("Industrials", "Biotechnology: Laboratory Analytical Instruments"): HC, ("Industrials", "Telecommunications Equipment"): IT,
    ("Industrials", "Electrical Products"): IT,
    ("Technology", "Consumer Electronics/Appliances"): IND,
    ("Telecommunications", "Computer Communications Equipment"): IT,
    ("Utilities", "Telecommunications Equipment"): IT, ("Utilities", "Environmental Services"): IND,
    ("Utilities", "Oil & Gas Production"): EN, ("Utilities", "Oil/Gas Transmission"): EN,
    ("Basic Materials", "Other Metals and Minerals"): MAT,
}
# chart labels (15 characters or fewer, so the charts never truncate them)
SHORT = {IT: "Info tech", CS: "Communication", CD: "Cons. discret.", FIN: "Financials", CRYPTO_LINKED: "Crypto-linked",
         HC: "Health care", IND: "Industrials", EN: "Energy", ST: "Cons. staples", MAT: "Materials", UT: "Utilities",
         RE: "Real estate", PRE_IPO: "Pre-IPO", "Country / region index": "Country/region", "Sector / thematic": "Sector/thematic",
         "Leveraged / inverse": "Leveraged/inv.", "Income, options & other": "Income & other",
         "US-listed, US company": "US company", "US-listed, foreign company": "Foreign co., US",
         "Foreign-listed (HK, Korea)": "HK/Korea listed", "Not listed (pre-IPO)": "Pre-IPO",
         "ETF: US exposure": "ETF, US", "ETF: non-US or global exposure": "ETF, non-US"}
US_TERRITORIES = {"Puerto Rico", "U.S. Virgin Islands"}
US_EXCHANGES = {"Nasdaq", "NYSE", "NYSE American", "Cboe", "US OTC", "US"}


def _read(name: str) -> pd.DataFrame:
    p = ROOT / "reference" / name
    return pd.read_csv(p, dtype=str, keep_default_na=False) if p.exists() else pd.DataFrame()


def classify(rwas: pd.DataFrame) -> pd.DataFrame:
    """One row per RWA: sector, fund_type, listing, exchange, country, adr, source, note."""
    lst = _read("us_listings.csv")
    ov = _read("classification_overrides.csv")
    lst = lst.set_index("symbol") if len(lst) else lst
    ov = ov.set_index("symbol") if len(ov) else ov
    out = []
    for r in rwas[["rwa_id", "symbol", "name", "asset_type"]].itertuples(index=False):
        sym = str(r.symbol or "").upper()
        o = ov.loc[sym].to_dict() if len(ov) and sym in ov.index else {}
        n = lst.loc[sym].to_dict() if len(lst) and sym in lst.index and r.asset_type == "stock" else {}
        sector = o.get("sector") or ""
        source = "hand-checked" if sector else ""
        if not sector and n:
            key = (n.get("nasdaq_sector", ""), n.get("nasdaq_industry", "").strip())
            sector = INDUSTRY_TO_SECTOR.get(key) or SECTOR_DEFAULT.get(key[0], "")
            source = "Nasdaq industry" if sector else ""
        exchange = o.get("exchange") or n.get("exchange") or ""
        country = o.get("country") or n.get("country") or ""
        country = "United States" if country in US_TERRITORIES else country
        fund_type = SINGLE if r.asset_type == "stock" else (o.get("fund_type") or "")
        if exchange == "Not listed":
            listing = "Not listed"
        elif exchange in US_EXCHANGES:
            listing = "US-listed"
        elif exchange:
            listing = "Foreign-listed"
        else:
            listing = ""
        if not sector or not listing or not fund_type:
            source = UNCLASSIFIED
        out.append({"rwa_id": r.rwa_id, "sector": sector or UNCLASSIFIED, "fund_type": fund_type or UNCLASSIFIED,
                    "listing": listing or UNCLASSIFIED, "exchange": exchange or None, "country": country or None,
                    "adr": bool(r.asset_type == "stock" and listing == "US-listed" and country and country != "United States"),
                    "source": source, "note": o.get("note") or None})
    return pd.DataFrame(out)


def listing_group(r) -> str:
    """Stocks: where listed and whose company. ETFs: where the exposure is."""
    if r.asset_type == "etf":
        return "ETF: US exposure" if r.country == "United States" else "ETF: non-US or global exposure"
    if r.listing == "Not listed":
        return "Not listed (pre-IPO)"
    if r.listing == "Foreign-listed":
        return "Foreign-listed (HK, Korea)"
    if r.listing == "US-listed":
        return "US-listed, foreign company" if r.adr else "US-listed, US company"
    return UNCLASSIFIED


MEASURES = [("market_cap", "market_cap"), ("volume", "volume"), ("holders_all", "holders_all"),
            ("holders_solana", "holders_solana"), ("dex_volume_solana", "dex_volume_solana"),
            ("dex_liquidity_solana", "dex_liquidity_solana")]


def group_table(df: pd.DataFrame, key: str, order: list[str] | None = None) -> pd.DataFrame:
    """Per group: underlyings, tokens, each measure and its share of the frame's total, and held-vs-valued ratios."""
    g = df.groupby(key)
    t = g.agg(underlyings=("rwa_id", "nunique"), tokens=("n_tokens", "sum"),
              solana_tokens=("n_solana_tokens", "sum"),
              **{m: (c, "sum") for m, c in MEASURES}).reset_index().rename(columns={key: "group"})
    for m, _ in MEASURES:
        tot = t[m].sum()
        t[f"{m}_share"] = t[m] / tot if tot else np.nan
    # >1: more holder positions than the group's share of market cap (or volume) would suggest
    t["held_vs_mcap"] = t.holders_all_share / t.market_cap_share.replace(0, np.nan)
    t["held_vs_volume"] = t.holders_all_share / t.volume_share.replace(0, np.nan)
    t["holders_per_underlying"] = t.holders_all / t.underlyings.replace(0, np.nan)
    t["label"] = t.group.map(lambda x: SHORT.get(x, x if len(x) <= 15 else x[:14] + "…"))
    if order:
        rank = {k: i for i, k in enumerate(order)}
        t["_o"] = t.group.map(lambda x: rank.get(x, len(order)))
        t = t.sort_values(["_o", "holders_all"], ascending=[True, False]).drop(columns="_o")
    else:
        t = t.sort_values("holders_all", ascending=False)
    return t.reset_index(drop=True)


def top_names(df: pd.DataFrame, key: str, k: int = 3) -> dict:
    """The k most-held underlyings in each group (symbol, holders)."""
    out = {}
    for grp, sub in df.groupby(key):
        s = sub.sort_values("holders_all", ascending=False).head(k)
        out[grp] = [{"symbol": r.symbol, "name": r.name, "holders": r.holders_all} for r in s.itertuples() if (r.holders_all or 0) > 0]
    return out


def wallet_groups(c: pd.Series) -> list[str]:
    """Group labels the daily wallet scan builds bitmasks from (aggregates only)."""
    g = [f"kind:{'ETF' if c.asset_type == 'etf' else 'Stock'}", f"type:{c.fund_type}"]
    if c.asset_type == "stock":
        g += [f"sector:{c.sector}", f"listing:{c.listing_group}"]
    if c.sector in TECH_BROAD:
        g.append("exposure:Tech (IT + Communication)")
    return g


def build(rwas: pd.DataFrame) -> dict:
    cls = classify(rwas)
    df = rwas.merge(cls, on="rwa_id", how="left")
    for c in ("n_tokens", "n_solana_tokens"):
        df[c] = pd.to_numeric(df[c], errors="coerce").fillna(0).astype(int)
    for m, c in MEASURES:
        df[c] = pd.to_numeric(df[c], errors="coerce").fillna(0.0)
    df["listing_group"] = [listing_group(r) for r in df.itertuples()]
    stocks = df[df.asset_type == "stock"]
    etfs = df[df.asset_type == "etf"]
    sec = group_table(stocks, "sector", SECTORS)
    ftype = group_table(df, "fund_type", FUND_TYPES)
    etf_types = group_table(etfs, "fund_type", FUND_TYPES[1:])
    listing = group_table(df, "listing_group", ["US-listed, US company", "US-listed, foreign company",
                                                "Foreign-listed (HK, Korea)", "Not listed (pre-IPO)",
                                                "ETF: US exposure", "ETF: non-US or global exposure"])
    st_listing = group_table(stocks, "listing_group", ["US-listed, US company", "US-listed, foreign company",
                                                       "Foreign-listed (HK, Korea)", "Not listed (pre-IPO)"])
    countries = group_table(stocks[stocks.country.notna()], "country").head(15)
    exposure = group_table(df, "sector", SECTORS + ["Diversified", "Fixed income", "Commodities", "Crypto assets",
                                                     "Volatility", "Multi-asset"])
    kinds = group_table(df.assign(kind=np.where(df.asset_type == "etf", "ETFs", "Single stocks")), "kind",
                        ["Single stocks", "ETFs"])

    def share(t, groups, col="holders_all_share"):
        return float(t[t.group.isin(groups)][col].sum())

    spacex = stocks[stocks.symbol.str.upper().isin(["SPCX", "SPACEX"])]
    sp_share = float(spacex.holders_all.sum() / stocks.holders_all.sum()) if stocks.holders_all.sum() else None
    tech = {
        "it_holders": share(sec, [IT]), "it_mcap": share(sec, [IT], "market_cap_share"),
        "it_volume": share(sec, [IT], "volume_share"), "it_solana": share(sec, [IT], "holders_solana_share"),
        "broad_holders": share(sec, TECH_BROAD), "broad_mcap": share(sec, TECH_BROAD, "market_cap_share"),
        "broad_volume": share(sec, TECH_BROAD, "volume_share"), "broad_solana": share(sec, TECH_BROAD, "holders_solana_share"),
        "spacex_holders_share": sp_share,
    }
    tech["rank_it"] = int(sec.holders_all.rank(ascending=False, method="min")[sec.group == IT].iloc[0]) if (sec.group == IT).any() else None
    un = df[(df.source == UNCLASSIFIED)]
    cols = ["rwa_id", "symbol", "name", "asset_type", "sector", "fund_type", "listing", "listing_group", "exchange", "country",
            "adr", "source", "note", "market_cap", "volume", "holders_all", "holders_solana", "dex_volume_solana",
            "dex_liquidity_solana", "n_tokens", "n_solana_tokens"]
    return {
        "frame": df, "classified": df[cols].sort_values("holders_all", ascending=False),
        "sectors": sec, "fund_types": ftype, "etf_types": etf_types, "listing": listing, "stock_listing": st_listing,
        "countries": countries, "exposure": exposure, "kinds": kinds, "tech": tech,
        "top_by_sector": top_names(stocks, "sector"), "top_by_fund_type": top_names(df, "fund_type"),
        "top_by_listing": top_names(df, "listing_group"),
        "top_by_country": top_names(stocks[stocks.country.notna()], "country"),
        "coverage": {"rwas": int(len(df)), "stocks": int(len(stocks)), "etfs": int(len(etfs)),
                     "unclassified": int(len(un)), "unclassified_list": un[["rwa_id", "symbol", "name", "asset_type"]],
                     "by_source": {k: int(v) for k, v in df.source.value_counts().items()},
                     "listings_as_of": (_read("us_listings.csv").get("as_of", pd.Series(dtype=str)).max() or None)},
    }
