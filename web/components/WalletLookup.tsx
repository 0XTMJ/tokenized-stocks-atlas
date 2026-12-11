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

function Dist({ h }: { h: Holding }) {
  const parts = [
    ["top 10", pct01(h.top10_pct)],
    ["11-20", pct01(h.p11_20_pct)],
    ["21-40", pct01(h.p21_40_pct)],
    ["rest", pct01(h.rest_pct)],
  ] as const;
  const tot = parts.reduce((a, [, v]) => a + (v ?? 0), 0);
  if (!tot) return <span className="text-muted-foreground">distribution pending</span>;
  const ops = [1, 0.7, 0.45, 0.22];
  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-sm bg-muted">
        {parts.map(([l, v], i) => (
          <div key={l} title={`${l}: ${fmtPct(v, 1)}`} className="h-full border-r-2 border-card last:border-r-0" style={{ width: `${((v ?? 0) / tot) * 100}%`, background: "var(--cat-1)", opacity: ops[i] }} />
        ))}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-muted-foreground">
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
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-2 text-[12px]">
          <span className="truncate" title={r.label}>
            {r.label}
          </span>
          <span className="h-2.5 rounded-sm bg-muted">
            <span className="block h-full rounded-sm" style={{ width: `${max ? Math.max(1, (r.value / max) * 100) : 0}%`, background: "var(--cat-1)" }} />
          </span>
          <span className="w-12 text-right tabular-nums text-muted-foreground">{fmtPct(r.share)}</span>
        </li>
      ))}
    </ul>
  );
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
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          lookup(addr);
        }}
      >
        <input
          value={addr}
          onChange={(e) => setAddr(e.target.value)}
          placeholder="Paste a Solana wallet address"
          aria-label="Solana wallet address"
          spellCheck={false}
          autoComplete="off"
          className="h-10 min-w-0 flex-1 rounded-md border bg-card px-3 text-[13px] outline-none focus:border-primary"
        />
        <button type="submit" disabled={busy} className="h-10 rounded-md bg-accent px-4 text-[13px] font-medium text-accent-foreground disabled:opacity-60">
          {busy ? "Reading…" : "Look up"}
        </button>
        <button type="button" onClick={connect} disabled={busy} className="h-10 rounded-md border px-4 text-[13px] text-muted-foreground hover:text-foreground disabled:opacity-60">
          Connect Phantom
        </button>
      </form>
      <p className="mt-2 text-[11px] text-muted-foreground">
        Read-only: we read public token balances through a Solana RPC. Nothing is signed, stored or logged.
      </p>

      {err && (
        <div role="alert" className="mt-4 rounded-md border border-destructive/50 px-3 py-2 text-[13px] text-destructive">
          {err}
        </div>
      )}

      {res && (
        <div className="mt-6">
          <div className="mb-3 text-[13px] text-muted-foreground">
            {shortAddr(looked)}: {res.holdings.length} tokenized stock position{res.holdings.length === 1 ? "" : "s"} among {res.tracked_mints} tracked Solana mints
            {res.holdings.length > 0 && (
              <>
                , worth <b className="text-foreground">{fmtUsd(res.total_value)}</b>
              </>
            )}
            .
          </div>
          {res.holdings.length === 0 ? (
            <div className="rounded-md border border-dashed px-4 py-6 text-[13px] text-muted-foreground">No tracked tokenized stocks in this wallet.</div>
          ) : (
            <>
              <div className="grid gap-3">
                {res.holdings.map((h) => (
                  <div key={h.mint} className="surface p-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <span className="font-semibold">{h.symbol}</span> <span className="text-muted-foreground">{h.name}</span>
                        <span className="ml-2 text-[11px] text-muted-foreground">{h.issuer}</span>
                      </div>
                      <div className="text-right tabular-nums">
                        <div className="font-semibold">{fmtUsd(h.value)}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {fmtNum(h.shares, 4)} shares × {fmtPrice(h.price)}
                          {h.multiplier !== 1 ? ` (multiplier ${fmtNum(h.multiplier, 4)})` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,14rem)_1fr]">
                      <div className="text-[13px]">
                        <div className="eyebrow">Your position</div>
                        <div className="mt-1">
                          {h.rank !== null ? (
                            <>
                              <b>#{h.rank}</b> of {fmtCount(h.holders)} holders
                            </>
                          ) : h.below_top40 ? (
                            <>Below the {h.top40_n === 40 ? "40th" : `${h.top40_n}th`}-largest holder</>
                          ) : (
                            <span className="text-muted-foreground">rank pending (needs top-holder amounts)</span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          {fmtNum(h.token_units, 4)} token units · {fmtCount(h.holders)} holders
                        </div>
                      </div>
                      <div>
                        <div className="eyebrow mb-1">Where the supply sits</div>
                        <Dist h={h} />
                      </div>
                    </div>
                    {h.rwa_id && (
                      <Link href={`/stocks/${h.rwa_id}`} className="link mt-2 inline-block text-[12px]">
                        {h.name} across issuers and chains →
                      </Link>
                    )}
                  </div>
                ))}
              </div>
              {res.holdings.length > 1 && (
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div className="surface p-4">
                    <div className="eyebrow mb-2">Your issuer mix</div>
                    <MixBars rows={res.issuer_mix} />
                  </div>
                  <div className="surface p-4">
                    <div className="eyebrow mb-2">Your stock mix</div>
                    <MixBars rows={res.stock_mix} />
                  </div>
                </div>
              )}
              <p className="mt-3 text-[11px] text-muted-foreground">
                Values use the CoinGecko price snapshot; ranks compare your token units with the snapshot&apos;s 40 largest holders. Data: CoinGecko API.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
