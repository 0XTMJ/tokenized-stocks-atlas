"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { fmtCount, fmtPct, fmtPrice, fmtUsd, fmtNum, shortAddr } from "@/lib/format";

type Holding = {
  mint: string;
  token_id: string | null;
  rwa_id: string | null;
  symbol: string | null;
  name: string | null;
  issuer: string | null;
  token_units: number;
  multiplier: number;
  shares: number;
  price: number | null;
  value: number | null;
  holders: number | null;
  top10_pct: number | null;
  p11_20_pct: number | null;
  p21_40_pct: number | null;
  rest_pct: number | null;
  rank: number | null;
  below_top40: boolean;
  top40_n: number | null;
};
type Mix = { label: string; value: number; share: number | null };
type Result = { tracked_mints: number; holdings: Holding[]; total_value: number; issuer_mix: Mix[]; stock_mix: Mix[] };
/** Aggregate distributions from the daily wallet scan, for placing one wallet among all of them. */
export type WalletRanks = {
  wallets: number;
  as_of: string;
  cdf_value: { usd: number; below: number | null }[];
  cdf_stocks: { stocks: number; below: number | null }[];
};

/** Share of wallets worth less than `v` (step lookup on the scan's log-spaced edges). */
function belowValue(r: WalletRanks, v: number): number | null {
  let out: number | null = 0;
  for (const e of r.cdf_value) {
    if (e.usd <= v) out = e.below;
    else break;
  }
  return out;
}
/** A rank share that never reads as 100% or 0% when it isn't. */
function rankPct(x: number | null): string {
  if (x === null) return "n/a";
  if (x > 0.99) return `${Math.min(99.9, Math.floor(x * 1000) / 10)}%`;
  return fmtPct(x);
}
/** Share of wallets holding fewer different stocks than `k`. */
function belowStocks(r: WalletRanks, k: number): number | null {
  const last = r.cdf_stocks[r.cdf_stocks.length - 1];
  if (last && k > last.stocks) return last.below;
  return r.cdf_stocks.find((e) => e.stocks === k)?.below ?? null;
}

// ui.tsx imports lib/data (node:fs), so this client component keeps its own copies of these two.
const COINGECKO_API = "https://www.coingecko.com/en/api";

function Solscan({ mint }: { mint: string }) {
  return (
    <a className="figure text-[0.8125rem] underline decoration-rule-strong underline-offset-2 hover:text-solana" href={`https://solscan.io/token/${mint}`} target="_blank" rel="noopener noreferrer" title={mint}>
      {`${mint.slice(0, 4)}…${mint.slice(-4)}`}
    </a>
  );
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

type PhantomProvider = { isPhantom?: boolean; connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey: { toString(): string } }> };

function provider(): PhantomProvider | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { phantom?: { solana?: PhantomProvider }; solana?: PhantomProvider };
  return w.phantom?.solana ?? w.solana ?? null;
}

function pct01(v: number | null): number | null {
  if (v === null) return null;
  return v > 1.0001 ? v / 100 : v;
}

const OPS = [1, 0.6, 0.35, 0.15];

/** Where the token's supply sits: one hue, darkest = most concentrated. */
function Dist({ h, className = "w-[15rem]" }: { h: Holding; className?: string }) {
  const parts = [
    ["top 10", pct01(h.top10_pct)],
    ["11-20", pct01(h.p11_20_pct)],
    ["21-40", pct01(h.p21_40_pct)],
    ["rest", pct01(h.rest_pct)],
  ] as const;
  const tot = parts.reduce((a, [, v]) => a + (v ?? 0), 0);
  if (!tot) return <span className="text-[0.8125rem] text-ink-3">distribution pending</span>;
  return (
    <div className={className}>
      <div className="flex h-2 w-full overflow-hidden bg-wash" role="img" aria-label={parts.map(([l, v]) => `${l} ${fmtPct(v)}`).join(", ")}>
        {parts.map(([l, v], i) => (
          <div key={l} title={`${l}: ${fmtPct(v, 1)}`} className="h-full border-r border-paper last:border-r-0" style={{ width: `${((v ?? 0) / tot) * 100}%`, background: "var(--solana)", opacity: OPS[i] }} />
        ))}
      </div>
      <div className="figure mt-1 flex flex-wrap gap-x-2.5 whitespace-nowrap text-[0.6875rem] leading-snug text-ink-3">
        {parts.map(([l, v]) => (
          <span key={l}>
            {l} {fmtPct(v)}
          </span>
        ))}
      </div>
    </div>
  );
}

function MixBars({ rows }: { rows: Mix[] }) {
  const max = Math.max(0, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(0,9rem)_1fr_3.5rem] items-center gap-3 text-[0.875rem]">
          <span className="truncate text-ink" title={r.label}>
            {r.label}
          </span>
          <span className="h-2">
            <span className="block h-full" style={{ width: `${max ? Math.max(1, (r.value / max) * 100) : 0}%`, background: "var(--solana)" }} />
          </span>
          <span className="figure text-right text-[0.8125rem] text-ink">{fmtPct(r.share)}</span>
        </li>
      ))}
    </ul>
  );
}

function TokenName({ h }: { h: Holding }) {
  return (
    <>
      {h.rwa_id ? (
        <Link href={`/stocks/${h.rwa_id}`} prefetch={false} className="font-medium text-ink hover:text-solana hover:underline" title={`${h.name ?? ""} across issuers and chains`}>
          {h.symbol}
        </Link>
      ) : (
        <span className="font-medium">{h.symbol}</span>
      )}
    </>
  );
}

/** Below 768px each position is a stacked card instead of a nine-column table row. */
function PositionCard({ h }: { h: Holding }) {
  const facts: [string, ReactNode][] = [
    ["Shares", <span key="shares">{fmtNum(h.shares, 4)}{h.multiplier !== 1 && <span className="block text-[0.6875rem] text-ink-3">× {fmtNum(h.multiplier, 4)} multiplier</span>}</span>],
    ["Price", fmtPrice(h.price)],
    ["Token units", fmtNum(h.token_units, 4)],
    ["Issuer", <span key="issuer" className="font-sans">{h.issuer ?? "n/a"}</span>],
  ];
  return (
    <li className="border-t border-rule py-4 first:border-t-ink">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[1rem]">
            <TokenName h={h} />
          </div>
          <div className="truncate text-[0.8125rem] text-ink-3">{h.name}</div>
        </div>
        <div className="shrink-0 text-right">
          <div className="figure text-[1.125rem] text-ink">{fmtUsd(h.value)}</div>
          <div className="figure text-[0.8125rem]">
            <Rank h={h} />
          </div>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-[0.6875rem] uppercase tracking-[0.06em] text-ink-3">{k}</dt>
            <dd className="figure truncate text-[0.875rem] text-ink-2">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-1 text-[0.6875rem] uppercase tracking-[0.06em] text-ink-3">Where the supply sits</div>
          <Dist h={h} className="w-full max-w-[18rem]" />
        </div>
        <div className="shrink-0 pb-0.5">
          <Solscan mint={h.mint} />
        </div>
      </div>
    </li>
  );
}

function Rank({ h }: { h: Holding }) {
  if (h.rank !== null)
    return (
      <>
        <span className="text-solana">#{h.rank}</span> <span className="text-ink-3">of {fmtCount(h.holders)}</span>
      </>
    );
  if (h.below_top40) return <span className="font-sans text-[0.8125rem] text-ink-2">below the {h.top40_n === 40 ? "40th" : `${h.top40_n}th`}-largest</span>;
  return <span className="font-sans text-[0.8125rem] text-ink-3">pending</span>;
}

export default function WalletLookup({ ranks }: { ranks?: WalletRanks | null }) {
  const [addr, setAddr] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const [looked, setLooked] = useState<string | null>(null);

  async function lookup(a: string) {
    const address = a.trim();
    setErr(null);
    if (!BASE58.test(address)) {
      setErr("That does not look like a Solana address (base58, 32-44 characters).");
      return;
    }
    setBusy(true);
    setRes(null);
    try {
      const r = await fetch(`/api/wallet?address=${encodeURIComponent(address)}`, { cache: "no-store" });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErr(body?.error || (r.status === 429 ? "Too many lookups, try again shortly." : "The Solana RPC is busy, retry shortly."));
      } else {
        setRes(body as Result);
        setLooked(address);
      }
    } catch {
      setErr("The Solana RPC is busy, retry shortly.");
    } finally {
      setBusy(false);
    }
  }

  async function connect() {
    setErr(null);
    const p = provider();
    if (!p) {
      setErr("No Phantom wallet found in this browser. Paste an address instead.");
      return;
    }
    try {
      // connect() only shares the public key; nothing is ever signed.
      const { publicKey } = await p.connect();
      const k = publicKey.toString();
      setAddr(k);
      await lookup(k);
    } catch {
      setErr("Wallet connection was cancelled.");
    }
  }

  return (
    <div>
      <form
        className="flex max-w-[48rem] flex-col gap-4 sm:flex-row sm:items-end sm:gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          lookup(addr);
        }}
      >
        <label className="block min-w-0 flex-1">
          <span className="kicker block">Solana wallet address</span>
          <input
            value={addr}
            onChange={(e) => setAddr(e.target.value)}
            placeholder="Paste a public address"
            aria-label="Solana wallet address"
            spellCheck={false}
            autoComplete="off"
            className="figure mt-1 h-11 w-full min-w-0 rounded-none border-0 border-b border-ink bg-transparent px-0 text-[0.9375rem] text-ink outline-none placeholder:font-sans placeholder:text-ink-3 focus:border-solana"
          />
        </label>
        <div className="flex items-baseline gap-6 pb-2.5">
          <button type="submit" disabled={busy} className="cursor-pointer text-[0.9375rem] font-medium text-ink underline decoration-ink underline-offset-4 hover:text-solana hover:decoration-solana disabled:cursor-default disabled:opacity-50">
            {busy ? "Reading…" : "Look up →"}
          </button>
          <button type="button" onClick={connect} disabled={busy} className="cursor-pointer text-[0.9375rem] text-ink-2 underline decoration-rule-strong underline-offset-4 hover:text-solana disabled:cursor-default disabled:opacity-50">
            Connect Phantom
          </button>
        </div>
      </form>
      <p className="caption mt-3">Read-only: we read public token balances through a Solana RPC. Nothing is signed, stored or logged.</p>

      {err && (
        <p role="alert" className="mt-6 border-l-2 border-negative py-1 pl-4 text-[0.875rem] text-negative">
          {err}
        </p>
      )}

      {res && (
        <div className="mt-12 border-t border-ink pt-8">
          <div className="kicker mb-3">
            Wallet <span className="figure normal-case tracking-normal text-ink-2">{shortAddr(looked)}</span>
          </div>
          {res.holdings.length > 0 ? (
            <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
              <div>
                <div className="display text-[3.25rem] leading-none text-solana sm:text-[4rem]">{fmtUsd(res.total_value)}</div>
                <div className="mt-2 text-[0.875rem] text-ink-2">in tokenized stocks on Solana</div>
              </div>
              <p className="max-w-[40ch] pb-1 text-[0.9375rem] leading-relaxed text-ink-2">
                <span className="figure text-ink">{res.holdings.length}</span> position{res.holdings.length === 1 ? "" : "s"} among <span className="figure text-ink">{res.tracked_mints}</span> tracked Solana
                mints.
              </p>
            </div>
          ) : null}
          {res.holdings.length > 0 && ranks ? (
            (() => {
              const nStocks = new Set(res.holdings.filter((h) => h.token_units > 0).map((h) => h.rwa_id ?? h.mint)).size;
              const bv = belowValue(ranks, res.total_value);
              const bs = belowStocks(ranks, nStocks);
              const same = (belowStocks(ranks, nStocks + 1) ?? 0) - (bs ?? 0);
              return (
                <div className="mt-8 grid gap-6 border-t border-rule pt-6 sm:grid-cols-2">
                  <div>
                    <div className="kicker mb-1">Value</div>
                    <p className="text-[0.9375rem] leading-relaxed text-ink-2">
                      Worth more than <span className="figure text-[1.25rem] text-solana">{rankPct(bv)}</span> of the <span className="figure text-ink">{fmtCount(ranks.wallets)}</span> Solana wallets holding stock tokens.
                    </p>
                  </div>
                  <div>
                    <div className="kicker mb-1">Spread</div>
                    <p className="text-[0.9375rem] leading-relaxed text-ink-2">
                      Holds <span className="figure text-ink">{nStocks}</span> different stock{nStocks === 1 ? "" : "s"}
                      {bs !== null && bs > 0 ? (
                        <>
                          , more than <span className="figure text-[1.25rem] text-solana">{rankPct(bs)}</span> of those wallets.
                        </>
                      ) : (
                        <>
                          , like <span className="figure text-[1.25rem] text-solana">{fmtPct(same)}</span> of those wallets.
                        </>
                      )}
                    </p>
                  </div>
                  <p className="caption sm:col-span-2">This wallet&apos;s live balances, ranked against the daily scan of every Solana stock wallet ({ranks.as_of.slice(0, 10)}). The full distribution is on the Holders page.</p>
                </div>
              );
            })()
          ) : null}
          {res.holdings.length > 0 ? null : (
            <p className="display max-w-[36ch] text-[1.5rem] leading-snug text-ink">
              No tracked tokenized stocks in this wallet.
              <span className="mt-2 block font-sans text-[0.9375rem] text-ink-2">
                Checked against <span className="figure">{res.tracked_mints}</span> tracked Solana mints.
              </span>
            </p>
          )}

          {res.holdings.length > 0 && (
            <>
              <h3 className="display mt-10 text-[1.2rem] text-ink">Your positions, and where they rank</h3>
              <ul className="mt-4 md:hidden" aria-label="Your positions">
                {res.holdings.map((h) => (
                  <PositionCard key={h.mint} h={h} />
                ))}
              </ul>
              <div className="pin-first mt-4 hidden overflow-x-auto md:block">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Token</th>
                      <th>Issuer</th>
                      <th>Mint</th>
                      <th className="num">Token units</th>
                      <th className="num">Shares</th>
                      <th className="num">Price</th>
                      <th className="num">Value</th>
                      <th className="num">Your rank</th>
                      <th>Where the supply sits</th>
                    </tr>
                  </thead>
                  <tbody>
                    {res.holdings.map((h) => (
                      <tr key={h.mint}>
                        <td>
                          <TokenName h={h} />
                          <div className="max-w-[8.5rem] truncate text-[0.75rem] text-ink-3 sm:max-w-[14rem]" title={h.name ?? undefined}>
                            {h.name}
                          </div>
                        </td>
                        <td className="text-ink-2">{h.issuer}</td>
                        <td>
                          <Solscan mint={h.mint} />
                        </td>
                        <td className="num">{fmtNum(h.token_units, 4)}</td>
                        <td className="num">
                          {fmtNum(h.shares, 4)}
                          {h.multiplier !== 1 && <div className="text-[0.6875rem] text-ink-3">× {fmtNum(h.multiplier, 4)} multiplier</div>}
                        </td>
                        <td className="num">{fmtPrice(h.price)}</td>
                        <td className="num text-ink">{fmtUsd(h.value)}</td>
                        <td className="num">
                          <Rank h={h} />
                        </td>
                        <td>
                          <Dist h={h} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="caption mt-3 max-w-[80ch]">
                Shares = token units × the issuer&apos;s multiplier. Rank compares your token units with the snapshot&apos;s 40 largest holders, out of all holders of that token. The token links
                to the stock across issuers and chains; the mint opens on Solscan.
              </p>

              {res.holdings.length > 1 && (
                <div className="mt-12 grid gap-10 md:grid-cols-2 md:gap-16">
                  <div className="rule-top pt-5">
                    <h3 className="display text-[1.2rem] text-ink">Your issuer mix</h3>
                    <p className="mt-1 text-[0.8125rem] text-ink-2">Share of your tokenized-stock value by issuer.</p>
                    <div className="mt-4">
                      <MixBars rows={res.issuer_mix} />
                    </div>
                  </div>
                  <div className="rule-top pt-5">
                    <h3 className="display text-[1.2rem] text-ink">Your stock mix</h3>
                    <p className="mt-1 text-[0.8125rem] text-ink-2">Share of your tokenized-stock value by token.</p>
                    <div className="mt-4">
                      <MixBars rows={res.stock_mix} />
                    </div>
                  </div>
                </div>
              )}
              <p className="caption mt-8">
                Values use each token&apos;s price per share: CoinGecko&apos;s when fresh and within 20% of the stock, else Jupiter&apos;s, else the stock price for a token that trades somewhere. Ranks compare your token units with the snapshot&apos;s 40 largest holders.{" "}
                <a className="underline decoration-rule-strong underline-offset-2 hover:text-ink" href={COINGECKO_API} target="_blank" rel="noopener noreferrer">
                  Data: CoinGecko API
                </a>
                .
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
