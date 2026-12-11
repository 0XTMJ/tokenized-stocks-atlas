import Link from "next/link";
import CardView from "@/components/CardView";
import { Kpi, KpiGrid, Pending } from "@/components/ui";
import { asOf, getCards, getNote, getNoteWeeks, getOverview } from "@/lib/data";
import { fmtInt, fmtPct, fmtUsd, fmtX, num } from "@/lib/format";

export const dynamic = "force-dynamic";

export default function Home() {
  const ov = getOverview();
  const k = ov.kpis ?? {};
  const cards = getCards();
  const asof = asOf();
  const weeks = getNoteWeeks();
  const note = weeks[0] ? getNote(weeks[0]) : null;
  const vol = (num(k.stock_volume) ?? 0) + (num(k.etf_volume) ?? 0);
  const ok = cards.filter((c) => c.status !== "pending" && c.sentence);
  const pending = cards.filter((c) => !(c.status !== "pending" && c.sentence));

  return (
    <div>
      <div className="mb-8 max-w-4xl">
        <div className="eyebrow mb-3">Research · CoinGecko API · Solana</div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Tokenized Stocks Atlas</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
          How tokenized stocks are really growing: fragmentation, holders, volume and an honest forecast, with Solana&apos;s share as
          the running thread.
        </p>
      </div>

      <KpiGrid>
        <Kpi label="Stock mcap" value={fmtUsd(k.stock_mcap)} sub={`${fmtInt(k.n_stocks)} stocks`} />
        <Kpi label="ETF mcap" value={fmtUsd(k.etf_mcap)} sub={`${fmtInt(k.n_etfs)} ETFs`} />
        <Kpi label="24h volume" value={vol ? fmtUsd(vol) : fmtUsd(k.stock_volume)} sub="tokenized spot" />
        <Kpi label="Perps ÷ spot" value={fmtX(k.perp_spot_ratio)} sub={`perps ${fmtUsd(k.perp_volume)}`} />
        <Kpi label="Issuers" value={fmtInt(k.n_issuers)} sub={`${fmtInt(k.n_issuer_tokens)} issuer tokens`} />
        <Kpi label="Chains" value={fmtInt(k.n_chains)} sub={`max ${fmtInt(k.max_issuers_one_stock)} issuers / stock`} />
        <Kpi
          label="Solana holders"
          solana
          value={fmtPct(k.solana_holder_share)}
          sub={k.solana_holder_share == null ? "pending: needs holder counts" : `${fmtInt(k.stocks_on_solana)} stocks on Solana`}
        />
        <Kpi
          label="Off-hours share"
          value={fmtPct(k.offhours_share)}
          sub={k.offhours_share == null ? "pending: needs hourly OHLCV" : `vs ${fmtPct(k.offhours_hours_share)} of hours`}
        />
      </KpiGrid>
      <p className="-mt-6 text-[11px] text-muted-foreground">
        Snapshot {asof ?? "n/a"} ·{" "}
        <a className="link" href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">
          Data: CoinGecko API
        </a>{" "}
        · <Link className="link" href="/method">Method</Link>
      </p>

      <h2 className="mb-3 mt-10 text-base font-semibold">Findings</h2>
      {cards.length === 0 ? (
        <Pending>No story cards in this snapshot yet.</Pending>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {[...ok, ...pending].map((c) => (
            <CardView key={c.id} card={c} asOf={asof} />
          ))}
        </div>
      )}

      <h2 className="mb-3 mt-10 text-base font-semibold">Latest weekly note</h2>
      {note ? (
        <div className="surface p-4 sm:p-5">
          <div className="eyebrow">{note.week}</div>
          <h3 className="mt-1 text-[15px] font-semibold">{note.title || note.week}</h3>
          {note.summary && <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">{note.summary}</p>}
          <Link href={`/notes/${note.week}`} className="link mt-3 inline-block text-[13px]">
            Read the note →
          </Link>
        </div>
      ) : (
        <Pending>The first weekly note is generated after the next ETL run.</Pending>
      )}
    </div>
  );
}
