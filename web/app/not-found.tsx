import Link from "next/link";
import { Lockup } from "@/components/Nav";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <header className="border-b border-rule">
        <div className="mx-auto max-w-[1200px] px-5 pb-4 pt-5 sm:px-8">
          <Link href="/" prefetch={false} aria-label="BasisPoint Atlas home">
            <Lockup />
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-5 pb-16 pt-14 sm:px-8 sm:pt-20">
        <div className="kicker mb-4">
          <span className="figure num">404</span>
          <span className="mx-2 text-rule-strong">·</span>Not found
        </div>
        <h1 className="display max-w-[18ch] text-[2.5rem] text-ink sm:text-[3.25rem]">Not in the atlas</h1>
        <p className="standfirst prose-col mt-5">
          This page or record does not exist in the current data snapshot. Some detail pages appear only after the collector reaches them.
        </p>
        <p className="mt-8 border-t border-ink pt-5 text-[0.9375rem]">
          <Link href="/" prefetch={false} className="text-ink underline decoration-rule-strong underline-offset-4 hover:text-solana">
            Back to tokenized stocks on Solana →
          </Link>
        </p>
      </main>
      <footer className="border-t border-rule">
        <p className="mx-auto max-w-[1200px] px-5 py-6 text-[12px] text-ink-2 sm:px-8">
          <a className="link" href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">
            Data: CoinGecko API
          </a>{" "}
          · Research only, not investment advice.
        </p>
      </footer>
    </div>
  );
}
