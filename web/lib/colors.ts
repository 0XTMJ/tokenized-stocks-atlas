// Chart colour assignment. Solana always gets its own violet; nothing else may use it.
// Other categories take a validated 4-hue order (blue, aqua, yellow, magenta) in fixed
// order, never cycled; anything past the fourth folds into "Other" (neutral grey).

export const SOLANA = "var(--solana)";
export const OTHER = "var(--cat-other)";
export const CAT = ["var(--cat-1)", "var(--cat-2)", "var(--cat-3)", "var(--cat-4)"];
export const MAX_CATS = CAT.length;
export const OTHER_KEY = "Other";

export function isSolana(key: unknown): boolean {
  if (typeof key !== "string") return false;
  const k = key.toLowerCase();
  return k === "solana" || k === "sol";
}

/**
 * Given category keys ordered by importance, return a stable key->colour map.
 * Solana keys get violet; the first four non-Solana keys get the palette; the rest
 * are meant to be folded into "Other".
 */
export function colorMap(keys: string[]): { colors: Record<string, string>; kept: string[]; folded: string[] } {
  const colors: Record<string, string> = {};
  const kept: string[] = [];
  const folded: string[] = [];
  let i = 0;
  for (const k of keys) {
    if (isSolana(k)) {
      colors[k] = SOLANA;
      kept.push(k);
    } else if (i < MAX_CATS) {
      colors[k] = CAT[i++];
      kept.push(k);
    } else {
      folded.push(k);
    }
  }
  colors[OTHER_KEY] = OTHER;
  return { colors, kept, folded };
}

/** Single-series bar colour; violet if the row is Solana. */
export function barColor(label: unknown): string {
  return isSolana(label) ? SOLANA : "var(--cat-1)";
}
