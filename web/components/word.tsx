import type { ReactNode } from "react";

/** Placeholders that can land in a figure cell. They are words, so they are set in Plex Sans, not Mono. */
const WORDS = new Set(["n/a", "no route", "no Solana price", "pending"]);

/** Pass a formatted figure through; wrap a placeholder word so it reads as text (plans/type-spec.md rule 3). */
export function na(v: ReactNode): ReactNode {
  return typeof v === "string" && WORDS.has(v) ? <span className="unit">{v}</span> : v;
}
