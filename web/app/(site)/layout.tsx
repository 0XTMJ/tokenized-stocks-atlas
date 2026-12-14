import Link from "next/link";
import Nav from "@/components/Nav";
import PageToc from "@/components/PageToc";
import { asOf } from "@/lib/data";

const GITHUB = "https://github.com/0XTMJ/tokenized-stocks-atlas";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  const as = asOf();
  return (
    <div className="flex min-h-screen flex-col">
      <Nav />
      <PageToc />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-5 pb-16 pt-8 sm:px-8 sm:pt-12">{children}</main>
      <footer className="border-t border-rule">
        <div className="mx-auto grid max-w-[1200px] gap-3 px-5 py-8 text-[12px] leading-relaxed text-ink-2 sm:grid-cols-[1fr_auto] sm:px-8">
          <div className="space-y-1">
            <p>
              Data:{" "}
              <a className="link" href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">
                CoinGecko API
              </a>{" "}
              (markets, RWA detail and history, onchain pools, holders, OHLCV). Company market values: Nasdaq.com. NYSE calendar: NYSE.
            </p>
            <p>
              Snapshot {as ?? "n/a"} ·{" "}
              <Link className="link" href="/method" prefetch={false}>
                Method and coverage gaps
              </Link>{" "}
              · Research only, not investment advice.
            </p>
          </div>
          <p className="sm:text-right">
            BasisPoint Atlas · CoinGecko × Superteam Long Tail hackathon ·{" "}
            <a className="link" href={GITHUB} target="_blank" rel="noopener noreferrer">
              Source
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
