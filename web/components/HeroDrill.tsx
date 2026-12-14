"use client";

import { createContext, useContext, useEffect, useId, useRef, useState } from "react";

/**
 * Click-to-chart for the home hero: each headline number is a <DrillButton>, and clicking one opens its
 * panel of charts under the hero (clicking again, or another number, closes or swaps it). Panels are
 * server-rendered and passed in as props; only the open one is mounted, so charts measure their width.
 */

type Panel = { title: string; body: React.ReactNode };
type Ctx = { open: string | null; toggle: (id: string) => void; base: string };

const DrillCtx = createContext<Ctx | null>(null);

export function DrillArea({ panels, children }: { panels: Record<string, Panel>; children: React.ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);
  const base = useId();
  const ref = useRef<HTMLDivElement>(null);
  const panel = open ? panels[open] : null;

  useEffect(() => {
    if (open && ref.current) {
      const r = ref.current.getBoundingClientRect();
      if (r.top > window.innerHeight - 160) ref.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [open]);

  return (
    <DrillCtx.Provider value={{ open, toggle: (id) => setOpen((o) => (o === id ? null : id)), base }}>
      {children}
      {panel && (
        <div ref={ref} id={`${base}-panel`} role="region" aria-label={panel.title} className="mt-10 scroll-mt-6 border-t border-ink pt-6">
          <div className="mb-6 flex items-baseline justify-between gap-4">
            <h2 className="display text-[1.5rem] leading-snug text-ink sm:text-[1.75rem]">{panel.title}</h2>
            <button
              type="button"
              onClick={() => setOpen(null)}
              className="shrink-0 cursor-pointer text-[13px] text-ink-2 hover:text-solana focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solana"
            >
              Close ×
            </button>
          </div>
          {panel.body}
        </div>
      )}
    </DrillCtx.Provider>
  );
}

export function DrillButton({ id, children, className = "" }: { id: string; children: React.ReactNode; className?: string }) {
  const c = useContext(DrillCtx);
  const active = c?.open === id;
  return (
    <button
      type="button"
      onClick={() => c?.toggle(id)}
      aria-expanded={active}
      aria-controls={active ? `${c?.base}-panel` : undefined}
      className={`group block w-full min-w-0 cursor-pointer self-start text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-solana ${className}`}
    >
      {children}
      <span className={`mt-1.5 inline-flex items-center gap-1 text-[0.75rem] ${active ? "text-solana" : "text-ink-3 group-hover:text-solana"}`}>
        <svg width="12" height="10" viewBox="0 0 12 10" aria-hidden="true" className="opacity-80">
          <rect x="0" y="5" width="2.5" height="5" fill="currentColor" />
          <rect x="4.75" y="2" width="2.5" height="8" fill="currentColor" />
          <rect x="9.5" y="0" width="2.5" height="10" fill="currentColor" />
        </svg>
        <span className="underline decoration-dotted underline-offset-2">{active ? "Hide chart" : "Show chart"}</span>
      </span>
    </button>
  );
}
