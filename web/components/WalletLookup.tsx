"use client";

import Link from "next/link";
import { useState } from "react";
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
function Dist({ h }: { h: Holding }) {
  const parts = [
    ["top 10", pct01(h.top10_pct)],
    ["11-20", pct01(h.p11_20_pct)],
    ["21-40", pct01(h.p21_40_pct)],
    ["rest", pct01(h.rest_pct)],
  ] as const;
  const tot = parts.reduce((a, [, v]) => a + (v ?? 0), 0);
  if (!tot) return <span className="text-[0.8125rem] text-ink-3">distribution pending</span>;
  return (
    <div className="w-[15rem]">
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

export default function WalletLookup() {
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
          ) : (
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
              <div className="pin-first mt-4 overflow-x-auto">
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
                          {h.rwa_id ? (
                            <Link href={`/stocks/${h.rwa_id}`} prefetch={false} className="font-medium text-ink hover:text-solana hover:underline" title={`${h.name ?? ""} across issuers and chains`}>
                              {h.symbol}
                            </Link>
                          ) : (
                            <span className="font-medium">{h.symbol}</span>
                          )}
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
                Values use the CoinGecko price snapshot; ranks compare your token units with the snapshot&apos;s 40 largest holders.{" "}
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
