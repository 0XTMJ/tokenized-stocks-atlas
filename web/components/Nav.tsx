"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

export const NAV = [
  ["/", "Overview"],
  ["/holders", "Holders"],
  ["/sectors", "Sectors"],
  ["/liquidity", "Trading"],
  ["/defi", "DeFi"],
  ["/issuers", "Issuers"],
  ["/stocks", "Stocks"],
  ["/chains", "vs other chains"],
  ["/forecasts", "Forecasts"],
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
  const current = NAV.find(([href]) => active(href))?.[1];

  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  const close = useCallback(() => setOpen(false), []);

  // Close on route change.
  useEffect(() => {
    setOpen(false);
  }, [path]);

  // Focus into the menu on open, back to the button on close; lock page scroll while open.
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      panel.current?.querySelector<HTMLElement>("a")?.focus();
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prev;
      };
    }
    if (wasOpen.current) {
      wasOpen.current = false;
      // Deferred so a tap outside (whose default focuses the body) can't steal it back.
      const id = window.setTimeout(() => button.current?.focus(), 0);
      return () => window.clearTimeout(id);
    }
  }, [open]);

  // Escape, a tap outside, or growing past the mobile breakpoint closes it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || button.current?.contains(t)) return;
      setOpen(false);
    };
    const mq = window.matchMedia("(min-width: 768px)");
    const onMq = () => mq.matches && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    mq.addEventListener("change", onMq);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
      mq.removeEventListener("change", onMq);
    };
  }, [open]);

  return (
    <header className="relative z-40 border-b border-rule bg-paper">
      <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-5 pt-5 pb-3 sm:px-8">
        <div className="min-w-0">
          <Link href="/" aria-label="BasisPoint Atlas home" prefetch={false}>
            <Lockup />
          </Link>
          {current && (
            <p className="mt-1 pl-[32px] text-[13px] leading-tight text-ink-2 md:hidden">{current}</p>
          )}
        </div>
        <a
          href="https://www.coingecko.com/en/api"
          target="_blank"
          rel="noopener noreferrer"
          className="hidden text-[12px] text-ink-3 hover:text-ink md:block"
        >
          Data: CoinGecko API
        </a>
        <button
          ref={button}
          type="button"
          className="-mr-2 flex shrink-0 items-center gap-1.5 self-start px-2 py-2 text-[15px] font-medium text-ink md:hidden"
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((o) => !o)}
        >
          {open ? "Close" : "Menu"}
          <svg
            width="10"
            height="10"
            viewBox="0 0 10 10"
            aria-hidden
            className={`transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          >
            <path d="M1.5 3.5 5 7l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      {/* 768px and up: the underlined text nav. */}
      <nav aria-label="Main" className="mx-auto hidden max-w-[1200px] px-5 sm:px-8 md:block">
        <ul className="flex flex-wrap gap-x-4 text-[14px] lg:gap-x-6">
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

      {/* Below 768px: a full-width panel under the header. */}
      {open && (
        <>
          <div
            aria-hidden
            className="menu-fade absolute inset-x-0 top-full h-[100dvh] bg-[rgba(22,24,29,0.12)] md:hidden"
            onClick={close}
          />
          <div
            ref={panel}
            id="mobile-menu"
            className="menu-drop absolute inset-x-0 top-full max-h-[calc(100dvh-5rem)] overflow-y-auto border-b border-rule-strong bg-paper md:hidden"
          >
            <nav aria-label="Main">
              <ul className="px-5">
                {NAV.map(([href, label]) => {
                  const on = active(href);
                  return (
                    <li key={href} className="border-b border-rule last:border-b-0">
                      <Link
                        href={href}
                        prefetch={false}
                        aria-current={on ? "page" : undefined}
                        onClick={close}
                        className={`-mx-5 flex min-h-12 items-center border-l-2 px-[18px] text-[16px] ${
                          on ? "border-solana font-medium text-ink" : "border-transparent text-ink-2 active:bg-wash"
                        }`}
                      >
                        {label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
            <p className="border-t border-rule px-5 py-3 text-[12px] text-ink-3">
              Data:{" "}
              <a className="link" href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">
                CoinGecko API
              </a>
            </p>
          </div>
        </>
      )}
    </header>
  );
}
