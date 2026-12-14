-- Where an issuer-token row came from: 'coingecko' (/rwas/{id} detail) or 'manual' (reference/extra_tokens.csv).
-- Readers prefer CoinGecko's row for any address both cover, so a hand-mapped token steps aside once CoinGecko lists it.
alter table rwa_tokens add column if not exists source text not null default 'coingecko';
