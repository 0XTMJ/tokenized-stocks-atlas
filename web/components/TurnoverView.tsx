"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { LogScatter, type ScatterPoint } from "@/components/charts";
import { Seg } from "@/components/VenueShare";
import { TURN_GROUPS, type TurnPoint } from "@/lib/turnover";
import { fmtCount, fmtShare as fmtPct, fmtUsd } from "@/lib/format";

type Mode = "holders" | "mcap";

const COLOR = Object.fromEntries(TURN_GROUPS.map((g) => [g.label, g.color]));

type Row = TurnPoint & { x: number; ratio: number };

/**
 * Held against traded, stock by stock: Solana holders, or the market cap of the stock's Solana tokens,
 * against 24 h Solana DEX volume, on log scales. With tables, the five highest and lowest turnovers.
 */
export default function TurnoverView({ points, tables = false, height = 360 }: { points: TurnPoint[]; tables?: boolean; height?: number }) {
  const hasMcap = points.some((p) => p.mcap !== null);
  const [mode, setMode] = useState<Mode>("holders");
  const m: Mode = hasMcap ? mode : "holders";
  const byHolders = m === "holders";

  const rows: Row[] = useMemo(
    () =>
      points
        .filter((p) => (byHolders ? p.holders : p.mcap) !== null)
        .map((p) => {
          const x = (byHolders ? p.holders : p.mcap) as number;
          return { ...p, x, ratio: p.vol / x };
        }),
    [points, byHolders],
  );

  const median = useMemo(() => {
    const v = rows.map((r) => r.ratio).sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)] : null;
  }, [rows]);

  const fmtRatio = (v: number) => (byHolders ? `${fmtUsd(v)} per holder` : `${fmtPct(v)} of its value`);

  // label the names worth finding: the most traded, the largest, and the biggest churners
  const tags = useMemo(() => {
    const t = new Set<string>();
    [...rows].sort((a, b) => b.vol - a.vol).slice(0, 5).forEach((r) => t.add(r.id));
    [...rows].sort((a, b) => b.x - a.x).slice(0, 3).forEach((r) => t.add(r.id));
    [...rows].filter((r) => r.vol >= 50_000).sort((a, b) => b.ratio - a.ratio).slice(0, 3).forEach((r) => t.add(r.id));
    return t;
  }, [rows]);

  const scatter: ScatterPoint[] = rows.map((r) => ({
    label: `${r.symbol} · ${r.name}`,
    x: r.x,
    y: r.vol,
    color: COLOR[r.group],
    sub: `${fmtRatio(r.ratio)} traded in 24 h`,
    tag: tags.has(r.id) ? r.symbol : undefined,
  }));

  const hot = [...rows].sort((a, b) => b.ratio - a.ratio).slice(0, 5);
  const cold = [...rows]
    .filter((r) => (byHolders ? r.x >= 10_000 : r.x >= 1_000_000))
    .sort((a, b) => a.ratio - b.ratio)
    .slice(0, 5);

  const chart = (
    <div className="min-w-0">
      <h3 className="display text-[1.2rem] leading-snug text-ink">
        {byHolders ? "Solana holders" : "Market cap of the Solana tokens"} against 24 h Solana DEX volume
      </h3>
      <p className="mt-1 text-[0.8125rem] leading-relaxed text-ink-2">
        One dot per stock or ETF, all issuers together.{byHolders ? "" : " Market cap is CoinGecko's figure for each token with a Solana mint, all chains."}
      </p>
      <div className="mb-3 mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        {hasMcap && (
          <Seg
            label="Against"
            value={m}
            options={[
              { key: "holders", label: "Holders" },
              { key: "mcap", label: "Market cap" },
            ]}
            onChange={setMode}
          />
        )}
        <span className="text-[12px] text-ink-2">
          {rows.length} stocks · median {median !== null ? (byHolders ? `${fmtUsd(median)} a day per holder` : `${fmtPct(median)} of value traded a day`) : "n/a"}
        </span>
      </div>
      <LogScatter
        points={scatter}
        xLabel={byHolders ? "Solana holders" : "Market cap of its Solana tokens"}
        yLabel="Solana DEX volume, 24 h"
        xFmt={byHolders ? "int" : "usd"}
        groups={TURN_GROUPS}
        height={height}
      />
    </div>
  );

  if (!tables) return chart;
  return (
    <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
      {chart}
      <div className="grid content-start gap-6">
        <TurnTable title="Highest turnover" sub={byHolders ? "24 h volume per holder." : "24 h volume as a share of market cap."} rows={hot} byHolders={byHolders} />
        <TurnTable
          title={byHolders ? "Widely held, rarely traded" : "Large, rarely traded"}
          sub={byHolders ? "10,000+ holders, lowest volume per holder." : "$1M+ market cap, lowest volume against value."}
          rows={cold}
          byHolders={byHolders}
        />
      </div>
    </div>
  );
}

function TurnTable({ title, sub, rows, byHolders }: { title: string; sub: string; rows: Row[]; byHolders: boolean }) {
  return (
    <div className="min-w-0">
      <h3 className="display text-[1.2rem] leading-snug text-ink">{title}</h3>
      <p className="mt-1 text-[0.8125rem] leading-relaxed text-ink-2">{sub}</p>
      <div className="pin-first mt-2 overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th>Stock</th>
              <th className="num">{byHolders ? "Holders" : "Market cap"}</th>
              <th className="num">Volume</th>
              <th className="num">{byHolders ? "Per holder" : "Of value"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="max-w-[10rem] truncate" title={r.name}>
                  {r.detail ? (
                    <Link className="hover:text-solana hover:underline" href={`/stocks/${r.id}`} prefetch={false}>
                      {r.symbol}
                    </Link>
                  ) : (
                    r.symbol
                  )}
                </td>
                <td className="num">{byHolders ? fmtCount(r.x) : fmtUsd(r.x)}</td>
                <td className="num">{fmtUsd(r.vol)}</td>
                <td className="num text-solana">{byHolders ? fmtUsd(r.ratio) : fmtPct(r.ratio)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
