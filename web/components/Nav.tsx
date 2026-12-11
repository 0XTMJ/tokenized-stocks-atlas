"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import ThemeToggle from "./ThemeToggle";

export const NAV = [
  ["/", "Home"],
  ["/stocks", "Stocks"],
  ["/issuers", "Issuers"],
  ["/chains", "Chains"],
  ["/holders", "Holders"],
  ["/liquidity", "Liquidity"],
  ["/forecasts", "Forecasts"],
  ["/notes", "Notes"],
  ["/wallet", "Wallet"],
  ["/method", "Method"],
] as const;

export default function Nav() {
  const path = usePathname() || "/";
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4">
        <Link href="/" className="flex shrink-0 items-center gap-3" aria-label="Tokenized Stocks Atlas home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/basispoint-logo-dark.svg" alt="BasisPoint" className="h-6 w-auto light:hidden" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/basispoint-logo-light.svg" alt="BasisPoint" className="hidden h-6 w-auto light:block" />
          <span className="hidden border-l pl-3 text-xs text-muted-foreground sm:inline">Tokenized Stocks Atlas</span>
        </Link>
        <nav className="ml-auto hidden items-center gap-0.5 xl:flex" aria-label="Main">
          {NAV.map(([href, label]) => (
            <Link
              key={href}
              href={href}
              className={`rounded-md px-2 py-1 text-[13px] ${
                active(href) ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2 xl:ml-2">
          <ThemeToggle />
          <button
            type="button"
            className="h-8 rounded-md border px-2 text-xs text-muted-foreground xl:hidden"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-label="Toggle menu"
          >
            {open ? "close" : "menu"}
          </button>
        </div>
      </div>
      {open && (
        <nav className="grid grid-cols-2 gap-1 border-t px-4 py-3 xl:hidden" aria-label="Main mobile">
          {NAV.map(([href, label]) => (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className={`rounded-md px-2 py-2 text-sm ${active(href) ? "bg-muted text-foreground" : "text-muted-foreground"}`}
            >
              {label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
