import { Solscan, StockLink, TableWrap } from "@/components/ui";
import { getStockDetail, type StockRow } from "@/lib/data";
import { rankOf } from "@/lib/leaders";
import { fmtCount, fmtInt, fmtUsd, num } from "@/lib/format";

/**
 * One company across every issuer and chain: its rank among tokenized equities, then each issuer's
 * token with chains, holders, volume and liquidity. Built for Anthropic. A pre-IPO token can sit inside
 * the stock (folded in by reference/rwa_merges.csv, flagged per token) or, unmerged, be passed as `preIpo`.
 */

function ord(n: number): string {
  const words = ["", "first", "second", "third", "fourth", "fifth"];
  if (words[n]) return words[n];
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${s}`;
}

function list(xs: string[]): string {
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

const SHORT: Record<string, string> = {
  "BTech Holdings Limited": "bStocks",
  "Robinhood Assets (Jersey) Limited": "Robinhood",
  "EQX SPC Ltd.": "EQX",
  "Anchored Capital Ltd (BVI)": "Anchored",
  "Ondo Finance": "Ondo",
  "Backpack Securities": "Backpack",
  "Tessera Tokenized Pre-IPO Assets": "Tessera",
};
const short = (s?: string | null) => (s ? SHORT[s] ?? s : "");
/** xStocks’, Ondo’s */
const poss = (s: string) => (/s$/i.test(s) ? `${s}’` : `${s}’s`);

type TokenLine = {
  key: string;
  symbol: string;
  issuer: string;
  rwaId: string;
  hasDetail: boolean;
  preIpo: boolean;
  chains: number;
  holders: number | null;
  solHolders: number | null;
  solVolume: number | null;
  volume: number | null;
  handMapped: boolean;
  liquidity: number | null;
  mint: string | null;
};

export default function StockSpotlight({ rows, listed, preIpo }: { rows: StockRow[]; listed: string; preIpo?: string }) {
  const L = rows.find((r) => r.rwa_id === listed);
  if (!L) return null;
  const P = preIpo ? rows.find((r) => r.rwa_id === preIpo) : undefined;
  const name = L.name || L.symbol || listed;

  const volRank = rankOf(rows, listed, "volume");
  const dexRank = rankOf(rows, listed, "dex_volume_all");
  const holdRank = rankOf(rows, listed, "holders_all");
  const pSolRank = P ? rankOf(rows, P.rwa_id, "holders_solana") : null;
  const solVolRank = rankOf(rows, listed, "dex_volume_solana");
  const solHoldRank = rankOf(rows, listed, "holders_solana");

  // Token lines from the per-stock detail files (absent in thin snapshots: the table is then left out).
  const lines: TokenLine[] = [];
  const noData: string[] = [];
  for (const s of [L, P].filter(Boolean) as StockRow[]) {
    const d = getStockDetail(s.rwa_id);
    for (const t of d?.tokens ?? []) {
      const deps = (d?.deployments ?? []).filter((x) => x.token_id === t.token_id);
      const sum = (f: "holders" | "volume_h24" | "reserve_usd") => {
        const v = deps.map((x) => num(x[f])).filter((x): x is number => x !== null);
        return v.length ? v.reduce((a, b) => a + b, 0) : null;
      };
      const sol = deps.find((x) => x.network === "solana");
      const line: TokenLine = {
        key: t.token_id ?? `${s.rwa_id}-${t.token_symbol}`,
        symbol: t.token_symbol ?? "?",
        issuer: short(t.issuer_name),
        rwaId: s.rwa_id,
        hasDetail: !!s.has_detail,
        preIpo: !!s.pre_ipo || !!t.pre_ipo,
        chains: deps.length,
        holders: sum("holders"),
        solHolders: sol ? num(sol.holders) : null,
        solVolume: sol ? num(sol.volume_h24) : null,
        volume: num(t.volume),
        handMapped: t.coingecko_listed === false,
        liquidity: sum("reserve_usd"),
        mint: t.solana_mint ?? null,
      };
      if (line.volume === null && line.holders === null && line.liquidity === null) noData.push(line.issuer);
      else lines.push(line);
    }
  }
  lines.sort((a, b) => (b.volume ?? -1) - (a.volume ?? -1));

  // Solana: the listed stock's mints by DEX volume; the biggest gets its own clause, the rest are grouped.
  const solanaListed = lines.filter((l) => !l.preIpo && l.mint).sort((a, b) => (b.solVolume ?? 0) - (a.solVolume ?? 0));
  const solTop = solanaListed[0];
  const solVol = num(L.dex_volume_solana) ?? 0;
  const solTopShare = solTop && solVol > 0 ? (solTop.solVolume ?? 0) / solVol : 0;
  const solRest = solanaListed.slice(1);
  const solRestHolders = solRest.reduce((s, l) => s + (l.solHolders ?? 0), 0);
  const combinedHolders = (num(L.holders_all) ?? 0) + (num(P?.holders_all) ?? 0);
  // the pre-IPO token: its own CoinGecko asset (P), else the biggest Solana pre-IPO token folded into the stock
  const preLine = lines.filter((l) => l.preIpo && (l.solHolders ?? 0) > 0).sort((a, b) => (b.solHolders ?? 0) - (a.solHolders ?? 0))[0];
  const pre = P
    ? { issuer: short(P.top_issuer), symbol: P.symbol, solHolders: num(P.holders_solana), liquidity: num(P.dex_liquidity_solana) }
    : preLine
      ? { issuer: preLine.issuer, symbol: preLine.symbol, solHolders: preLine.solHolders, liquidity: preLine.liquidity }
      : null;
  const solHolders = num(L.holders_solana);
  const handMapped = lines.filter((l) => l.handMapped);

  return (
    <div>
      <h3 className="display text-[1.5rem] leading-snug text-ink">
        {name}: {fmtInt(L.n_issuers)} issuers, {fmtInt(L.n_chains)} chains
      </h3>
      <div className="prose-col mt-3 space-y-3 text-[1rem] leading-relaxed text-ink-2">
        <p>
          {volRank && (
            <>
              {name} is the {ord(volRank.rank)} most-traded tokenized equity on any chain: {fmtUsd(L.volume)} in 24 hours across {fmtInt(L.n_tokens)} issuer tokens
              {lines.length ? <> ({list(lines.filter((l) => !l.preIpo).slice(0, 4).map((l) => `${poss(l.issuer)} ${l.symbol}`))}{lines.filter((l) => !l.preIpo).length > 4 ? " and others" : ""})</> : null}.{" "}
            </>
          )}
          {dexRank && holdRank && (
            <>
              It ranks {ord(dexRank.rank)} by onchain DEX volume alone and {ord(holdRank.rank)} by holder positions ({fmtCount(L.holders_all)}).
            </>
          )}
          {L.top_issuer && num(L.top_issuer_share) !== null && (
            (num(L.top_issuer_share) ?? 0) < 0.5 ? (
              <> No issuer dominates: the largest, {short(L.top_issuer)}, has {Math.round((num(L.top_issuer_share) ?? 0) * 100)}% of its tokenized value.</>
            ) : (
              <> {short(L.top_issuer)} issues {Math.round((num(L.top_issuer_share) ?? 0) * 100)}% of its tokenized value.</>
            )
          )}
        </p>
        {(solVol > 0 || pre) && (
          <p>
            {solVol > 0 && solVolRank && (
              <>
                On Solana, {name} {solVolRank.rank === 1 ? "is the most-traded stock of all" : `ranks ${ord(solVolRank.rank)} by DEX volume`}: {fmtUsd(solVol)} in 24 hours
                {solTop && solTopShare >= 0.5 ? (
                  <>
                    , {solTopShare >= 0.9 ? "almost all" : "most"} of it in {poss(solTop.issuer)} {solTop.symbol}, which has {fmtCount(solTop.solHolders)} holders
                  </>
                ) : null}
                .{" "}
              </>
            )}
            {pre && (
              <>
                {poss(pre.issuer)} pre-IPO {pre.symbol} has {(pre.solHolders ?? 0) > Math.max(0, ...solanaListed.map((l) => l.solHolders ?? 0)) ? "the most holders" : "holders"}: {fmtCount(pre.solHolders)}
                {pSolRank ? <>, the {ord(pSolRank.rank)}-most-held tokenized equity on Solana,</> : null} with {fmtUsd(pre.liquidity)} of pool liquidity.{" "}
              </>
            )}
            {solRest.length > 0 && (
              <>
                {list(solRest.map((l) => `${poss(l.issuer)} ${l.symbol}`))} {solRest.length > 1 ? "have" : "has"} {fmtCount(solRestHolders)} {solRest.length > 1 ? "between them" : "holders"}.{" "}
              </>
            )}
            {P && <>Counting every token, {name} has {fmtCount(combinedHolders)} holder positions across chains.</>}
            {!P && pre && solHolders && (
              <>
                Counting both, {name} has {fmtCount(solHolders)} holder positions on Solana
                {solHoldRank ? <>, the {ord(solHoldRank.rank)}-most of any tokenized equity</> : null}, and {fmtCount(L.holders_all)} across chains.
              </>
            )}
          </p>
        )}
      </div>

      {lines.length > 0 && (
        <div className="mt-8">
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Token</th>
                  <th>Issuer</th>
                  <th className="num">Chains</th>
                  <th className="num">Holders</th>
                  <th className="num">On Solana</th>
                  <th className="num">Volume 24 h</th>
                  <th className="num">DEX liquidity</th>
                  <th>Solana mint</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.key}>
                    <td>
                      <StockLink id={l.rwaId} hasDetail={l.hasDetail}>
                        {l.symbol}
                      </StockLink>
                      {l.handMapped && <span className="text-ink-3">*</span>}
                      {l.preIpo && <span className="ml-2 text-[0.75rem] text-ink-3">pre-IPO</span>}
                    </td>
                    <td>{l.issuer}</td>
                    <td className="num">{fmtInt(l.chains)}</td>
                    <td className="num">{l.holders === null ? "n/a" : fmtInt(l.holders)}</td>
                    <td className={`num ${l.solHolders ? "text-solana" : "text-ink-3"}`}>{l.solHolders === null ? "–" : fmtInt(l.solHolders)}</td>
                    <td className="num">{fmtUsd(l.volume)}</td>
                    <td className="num">{l.liquidity === null ? "n/a" : fmtUsd(l.liquidity)}</td>
                    <td>{l.mint ? <Solscan mint={l.mint} /> : <span className="text-ink-3">–</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
          {handMapped.length > 0 && (
            <p className="mt-3 text-[0.8125rem] leading-relaxed text-ink-3">
              * {list(handMapped.map((l) => `${poss(l.issuer)} ${l.symbol}`))} is not in CoinGecko’s tokenized-stock listing, so the Atlas maps it to {name} by hand
              after checking the mint’s issuer keys and metadata; its pools, holders and volume are CoinGecko onchain data like every other token’s.
            </p>
          )}
          {noData.length > 0 && <p className="mt-3 text-[0.8125rem] text-ink-3">{list(noData)} also list {name} tokens, with no market data yet.</p>}
        </div>
      )}
    </div>
  );
}
