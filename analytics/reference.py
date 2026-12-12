"""Small reference tables (hand-maintained, sourced in the comments)."""

# NYSE full-day closures and 13:00 ET early closes (nyse.com/markets/hours-calendars).
NYSE_HOLIDAYS = {
    "2025-01-01", "2025-01-09", "2025-01-20", "2025-02-17", "2025-04-18", "2025-05-26", "2025-06-19", "2025-07-04",
    "2025-09-01", "2025-11-27", "2025-12-25",
    "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19", "2026-07-03", "2026-09-07",
    "2026-11-26", "2026-12-25",
}
NYSE_EARLY_CLOSE = {"2025-07-03", "2025-11-28", "2025-12-24", "2026-11-27", "2026-12-24"}

# Pre-IPO exposure is taken from CoinGecko's own labelling ("(Pre-IPO)" in the RWA name or id). Company names are
# not used: SpaceX (SPCX) and Anthropic (ANT) are listed on Nasdaq, and their listed-stock RWAs are not pre-IPO.
PRE_IPO = ("pre-ipo", "pre ipo", "preipo")

# Solana quote assets that are not memecoins (for the "stocks as quote currency" card).
STABLE_OR_MAJOR_SOLANA = {
    "So11111111111111111111111111111111111111112",   # wrapped SOL
    "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",  # USDC
    "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",  # USDT
    "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo",  # PYUSD
    "USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB",   # USD1
    "2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH",  # USDG
    "USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA",   # USDS
    "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn",  # JitoSOL
    "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So",   # mSOL
    "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",   # JUP
}

# display names for CoinGecko onchain dex ids on Solana
DEX_NAMES = {"raydium": "Raydium", "raydium-clmm": "Raydium CLMM", "raydium-launchlab": "Raydium LaunchLab",
             "orca": "Orca", "meteora": "Meteora", "meteora-damm-v2": "Meteora DAMM v2", "meteora-dbc": "Meteora DBC",
             "meteora-dlmm-pro": "Meteora DLMM Pro", "pumpswap": "PumpSwap", "pump-fun": "Pump.fun", "stonkfun": "Stonkfun",
             "manifest": "Manifest", "zerofi": "ZeroFi", "hadron": "Hadron", "humidifi": "HumidiFi", "byreal": "Byreal",
             "fluxbeam": "FluxBeam", "pancakeswap-v3-solana": "PancakeSwap v3"}
