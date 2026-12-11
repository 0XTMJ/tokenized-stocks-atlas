import { NextRequest, NextResponse } from "next/server";
import { getWalletMints, type WalletMint } from "@/lib/data";

// Read-only wallet lookup. The RPC call stays on the server; SOLANA_RPC_URL (which may
// contain an API key) is never echoed in responses or errors. Addresses are neither
// logged nor stored.

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const RATE_LIMIT = 10; // requests
const RATE_WINDOW_MS = 60_000;
const RPC_TIMEOUT_MS = 12_000;

const hits = new Map<string, number[]>();

function rateLimit(ip: string): number {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    hits.set(ip, recent);
    return Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - recent[0])) / 1000));
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < RATE_WINDOW_MS)) hits.delete(k);
  }
  return 0;
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...extra } });
}

class RpcBusy extends Error {}
class RpcFailed extends Error {}

type ParsedAccount = {
  account?: { data?: { parsed?: { info?: { mint?: string; tokenAmount?: { amount?: string; decimals?: number } } } } };
};

async function tokenAccounts(owner: string, programId: string): Promise<ParsedAccount[]> {
  const url = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), RPC_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      signal: ctrl.signal,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getTokenAccountsByOwner",
        params: [owner, { programId }, { encoding: "jsonParsed", commitment: "confirmed" }],
      }),
    });
    if (res.status === 429 || res.status === 503) throw new RpcBusy();
    if (!res.ok) throw new RpcFailed();
    const body = (await res.json()) as { result?: { value?: ParsedAccount[] }; error?: { code?: number; message?: string } };
    if (body.error) {
      const code = body.error.code ?? 0;
      if (code === 429 || code === -32005 || /rate|too many|busy/i.test(body.error.message ?? "")) throw new RpcBusy();
      if (code === -32602) throw new RpcFailed(); // invalid params (e.g. not a wallet)
      throw new RpcFailed();
    }
    return Array.isArray(body.result?.value) ? body.result!.value! : [];
  } catch (e) {
    if (e instanceof RpcBusy || e instanceof RpcFailed) throw e;
    // abort/timeouts and network errors: treat as busy
    throw new RpcBusy();
  } finally {
    clearTimeout(timer);
  }
}

function pos(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export async function GET(req: NextRequest) {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
  const wait = rateLimit(ip);
  if (wait) {
    return json({ error: `Too many lookups. Try again in ${wait} s.`, code: "rate_limited", retry_after: wait }, 429, { "Retry-After": String(wait) });
  }

  const address = (req.nextUrl.searchParams.get("address") || "").trim();
  if (!BASE58.test(address)) {
    return json({ error: "That does not look like a Solana address (base58, 32-44 characters).", code: "invalid_address" }, 400);
  }

  const { mints } = getWalletMints();
  const byMint = new Map<string, WalletMint>(mints.map((m) => [m.mint, m]));

  let accounts: ParsedAccount[] = [];
  try {
    const [a, b] = await Promise.all([tokenAccounts(address, TOKEN_PROGRAM), tokenAccounts(address, TOKEN_2022_PROGRAM)]);
    accounts = [...a, ...b];
  } catch (e) {
    if (e instanceof RpcBusy) return json({ error: "The Solana RPC is busy, retry shortly.", code: "rpc_busy" }, 503);
    return json({ error: "The Solana RPC could not read this address. Check it is a wallet address and retry.", code: "rpc_error" }, 502);
  }

  // sum raw amounts per tracked mint (a wallet can hold several accounts of one mint)
  const units = new Map<string, number>();
  for (const acc of accounts) {
    const info = acc.account?.data?.parsed?.info;
    const mint = info?.mint;
    if (!mint || !byMint.has(mint)) continue;
    const raw = Number(info?.tokenAmount?.amount ?? "0");
    const dec = Number(info?.tokenAmount?.decimals ?? 0);
    if (!Number.isFinite(raw) || raw <= 0) continue;
    units.set(mint, (units.get(mint) ?? 0) + raw / Math.pow(10, Number.isFinite(dec) ? dec : 0));
  }

  const holdings = [...units.entries()].map(([mint, tokenUnits]) => {
    const m = byMint.get(mint)!;
    const multiplier = pos(m.multiplier) ?? 1;
    const shares = tokenUnits * multiplier;
    const price = pos(m.price);
    const value = price !== null ? shares * price : null;
    let rank: number | null = null;
    let below_top40 = false;
    let top40_n: number | null = null;
    const top = Array.isArray(m.top40_amounts) ? m.top40_amounts.filter((x) => typeof x === "number" && Number.isFinite(x)) : null;
    if (top && top.length) {
      top40_n = top.length;
      const sortedTop = [...top].sort((x, y) => y - x);
      const larger = sortedTop.filter((x) => x > tokenUnits * (1 + 1e-9)).length;
      if (larger < sortedTop.length || (sortedTop.length < 40 && larger === sortedTop.length)) rank = larger + 1;
      else below_top40 = true;
    }
    return {
      mint,
      token_id: m.token_id ?? null,
      rwa_id: m.rwa_id ?? null,
      symbol: m.symbol ?? null,
      name: m.name ?? null,
      issuer: m.issuer ?? null,
      token_units: tokenUnits,
      multiplier,
      shares,
      price,
      value,
      holders: pos(m.holders),
      top10_pct: pos(m.top10_pct),
      p11_20_pct: pos(m.p11_20_pct),
      p21_40_pct: pos(m.p21_40_pct),
      rest_pct: pos(m.rest_pct),
      rank,
      below_top40,
      top40_n,
    };
  });
  holdings.sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

  const total = holdings.reduce((s, h) => s + (h.value ?? 0), 0);
  const group = (key: "issuer" | "symbol") => {
    const g = new Map<string, number>();
    for (const h of holdings) g.set(h[key] || "Unknown", (g.get(h[key] || "Unknown") ?? 0) + (h.value ?? 0));
    return [...g.entries()].map(([label, value]) => ({ label, value, share: total ? value / total : null })).sort((a, b) => b.value - a.value);
  };

  return json({
    tracked_mints: mints.length,
    token_accounts_checked: accounts.length,
    holdings,
    total_value: total,
    issuer_mix: group("issuer"),
    stock_mix: group("symbol"),
  });
}
