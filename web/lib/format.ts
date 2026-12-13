// Number formatting shared by server and client components. Every helper accepts
// anything (null, undefined, numeric strings) and returns "n/a" when it cannot format.

export const NA = "n/a";

export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function trim(s: string): string {
  return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
}

/** $1.2B, $350k, $36, $0.42 */
export function fmtUsd(v: unknown, opts: { digits?: number } = {}): string {
  const n = num(v);
  if (n === null) return NA;
  const sign = n < 0 ? "-" : "";
  const a = Math.abs(n);
  const d = opts.digits ?? 1;
  if (a >= 1e12) return `${sign}$${trim((a / 1e12).toFixed(d))}T`;
  if (a >= 1e9) return `${sign}$${trim((a / 1e9).toFixed(d))}B`;
  if (a >= 1e6) return `${sign}$${trim((a / 1e6).toFixed(d))}M`;
  if (a >= 1e3) return `${sign}$${trim((a / 1e3).toFixed(a >= 1e5 ? 0 : d))}k`;
  if (a >= 1) return `${sign}$${a.toFixed(0)}`;
  if (a === 0) return "$0";
  return `${sign}$${a.toPrecision(2)}`;
}

/** Price: keeps cents. */
export function fmtPrice(v: unknown): string {
  const n = num(v);
  if (n === null) return NA;
  if (Math.abs(n) >= 1000) return `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  if (Math.abs(n) >= 1) return `$${n.toFixed(2)}`;
  return `$${n.toPrecision(3)}`;
}

/** 0.12 -> 12% (share in [0,1]). */
export function fmtPct(v: unknown, digits?: number): string {
  const n = num(v);
  if (n === null) return NA;
  const p = n * 100;
  const d = digits ?? (Math.abs(p) < 1 && p !== 0 ? 1 : 0);
  return `${trim(p.toFixed(d))}%`;
}

/** Like fmtPct, but a non-zero share that would round to "0%" gets finer precision: 0.03%, or <0.01% when tinier. */
export function fmtShare(v: unknown, digits?: number): string {
  const n = num(v);
  if (n !== null && n > 0) {
    const p = n * 100;
    const d = digits ?? (p < 1 ? 1 : 0);
    if (p < 0.5 * 10 ** -d) return p < 0.005 ? "<0.01%" : `${trim(p.toFixed(2))}%`;
  }
  return fmtPct(v, digits);
}

/** Already-in-percent values such as CoinGecko's 24h change (0.87 -> +0.9%). */
export function fmtChange(v: unknown): string {
  const n = num(v);
  if (n === null) return NA;
  return `${n > 0 ? "+" : ""}${n.toFixed(1)}%`;
}

/** 8.4x */
export function fmtX(v: unknown): string {
  const n = num(v);
  if (n === null) return NA;
  if (Math.abs(n) >= 100) return `${n.toFixed(0)}×`;
  if (Math.abs(n) >= 10) return `${trim(n.toFixed(0))}×`;
  return `${trim(n.toFixed(1))}×`;
}

export function fmtInt(v: unknown): string {
  const n = num(v);
  if (n === null) return NA;
  return Math.round(n).toLocaleString("en-US");
}

/** Compact count: 12.3k, 1.2M */
export function fmtCount(v: unknown): string {
  const n = num(v);
  if (n === null) return NA;
  const a = Math.abs(n);
  if (a >= 1e6) return `${trim((n / 1e6).toFixed(1))}M`;
  if (a >= 1e4) return `${trim((n / 1e3).toFixed(1))}k`;
  return Math.round(n).toLocaleString("en-US");
}

export function fmtNum(v: unknown, digits = 2): string {
  const n = num(v);
  if (n === null) return NA;
  return trim(n.toFixed(digits));
}

/** Format by a kind string used in data files (usd, pct, x, int, ...). */
export function fmtKind(v: unknown, kind?: string | null): string {
  switch (kind) {
    case "usd":
      return fmtUsd(v);
    case "pct":
    case "share":
      return fmtPct(v);
    case "x":
      return fmtX(v);
    case "int":
    case "count":
      return fmtInt(v);
    default:
      return typeof v === "number" ? fmtNum(v) : v == null ? NA : String(v);
  }
}

export function fmtDate(v: unknown): string {
  if (!v || typeof v !== "string") return NA;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return d.toISOString().slice(0, 10);
}

export function fmtDateTime(v: unknown): string {
  if (!v || typeof v !== "string") return NA;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export function shortAddr(a: unknown): string {
  if (!a || typeof a !== "string") return NA;
  return a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a;
}

/** Axis tick formatter for USD values. */
export function tickUsd(v: number): string {
  return fmtUsd(v, { digits: 1 });
}

const FRACTIONS: [number, string][] = [
  [2, "half"],
  [3, "a third"],
  [4, "a quarter"],
  [5, "a fifth"],
  [6, "a sixth"],
  [7, "a seventh"],
  [8, "an eighth"],
  [9, "a ninth"],
  [10, "a tenth"],
];

/** A share in words that follows the data: 0.142 -> "a seventh", 0.12 -> "about an eighth"; else a percentage. */
export function fracWords(v: unknown): string {
  const x = num(v);
  if (x === null || x <= 0) return "n/a";
  for (const [n, word] of FRACTIONS) {
    const rel = Math.abs(x - 1 / n) * n;
    if (rel <= 0.015) return word;
    if (rel <= 0.07) return `about ${word}`;
  }
  return fmtPct(x);
}

export function ordinalWord(n: unknown): string {
  const k = num(n);
  if (k === null) return "";
  return ["", "first", "second", "third", "fourth", "fifth"][k] ?? `${k}th`;
}

/** A share change with its sign: 0.22 -> "+22%", -0.05 -> "−5%". */
export function signedPct(v: unknown): string {
  const x = num(v);
  if (x === null) return "n/a";
  return `${x >= 0 ? "+" : "−"}${fmtPct(Math.abs(x))}`;
}
