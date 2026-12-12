"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const NAV = [
  ["/", "Overview"],
  ["/holders", "Holders"],
  ["/liquidity", "Trading"],
  ["/issuers", "Issuers"],
  ["/stocks", "Stocks"],
  ["/forecasts", "Forecasts"],
  ["/chains", "vs other chains"],
  ["/notes", "Notes"],
  ["/wallet", "Wallet"],
  ["/method", "Method"],
] as const;

/** The BasisPoint crosshair mark, drawn for a paper background. */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 60 60" fill="none" aria-hidden>
      <g stroke="#16181d" strokeOpacity="0.55" strokeWidth="3" strokeLinecap="round">
        <line x1="30" y1="4" x2="30" y2="17" />
        <line x1="30" y1="43" x2="30" y2="56" />
        <line x1="4" y1="30" x2="17" y2="30" />
        <line x1="43" y1="30" x2="56" y2="30" />
      </g>
      <circle cx="30" cy="30" r="11" fill="#22d3ee" />
    </svg>
  );
}

export function Lockup() {
  return (
    <span className="flex items-center gap-2.5">
      <Mark />
      <span className="text-[15px] font-semibold tracking-tight text-ink">BasisPoint</span>
      <span className="h-4 w-px bg-rule-strong" aria-hidden />
      <span className="display text-[19px] text-ink" style={{ letterSpacing: "-0.01em" }}>
        Atlas
      </span>
      <span className="hidden text-[13px] text-ink-3 md:inline">Tokenized stocks on Solana</span>
    </span>
  );
}

export default function Nav() {
  const path = usePathname() || "/";
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  return (
    <header className="border-b border-rule bg-paper">
      <div className="mx-auto flex max-w-[1200px] items-center justify-between px-5 pt-5 pb-3 sm:px-8">
        <Link href="/" aria-label="BasisPoint Atlas home" prefetch={false}>
          <Lockup />
        </Link>
        <a
          href="https://www.coingecko.com/en/api"
          target="_blank"
          rel="noopener noreferrer"
          className="hidden text-[12px] text-ink-3 hover:text-ink sm:block"
        >
          Data: CoinGecko API
        </a>
      </div>
      <nav aria-label="Main" className="mx-auto max-w-[1200px] overflow-x-auto px-5 sm:px-8 [scrollbar-width:none]">
        <ul className="flex min-w-max gap-6 text-[14px]">
          {NAV.map(([href, label]) => {
            const on = active(href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  prefetch={false}
                  aria-current={on ? "page" : undefined}
                  className={`block border-b-2 pb-2.5 pt-1 ${
                    on ? "border-solana text-ink" : "border-transparent text-ink-2 hover:border-rule-strong hover:text-ink"
                  }`}
                >
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </header>
  );
}
