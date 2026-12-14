// The shared chart theme: colours, fonts, gridlines and number formats live here and in globals.css
// (the .recharts-* rules). Solana is purple; the second series is Solana green; everything that is
// not Solana is grey. Hex values (not CSS variables) so the same constants work in SVG and OG images.

export const SOLANA = "#7A2EFF";
export const GREEN = "#0E9F6E";
export const GREY = "#B8B4AC";
export const GREY_2 = "#8A8F98";
export const GREY_3 = "#D9D5CD";
export const INK = "#16181D";
export const INK_2 = "#4A4F57";
export const INK_3 = "#8A8F98";
export const RULE = "#E4E0D8";
export const PAPER = "#FAF8F4";
export const OTHER = GREY_3;
export const OTHER_KEY = "Other";

// Every piece of text is Newsreader; the three names stay so call sites keep saying what role the text plays.
export const FONT_DISPLAY = "var(--font-newsreader), Newsreader, Georgia, serif";
export const FONT_SANS = FONT_DISPLAY;
export const FONT_MONO = FONT_DISPLAY;

/** Categories inside Solana (issuers, DEXes): purple, green, then two greys; the rest fold into Other. */
export const WITHIN = [SOLANA, GREEN, GREY_2, GREY];
/** Categories across chains: Solana purple; every other chain a grey. */
export const ACROSS = [GREY_2, GREY, "#A39F97", "#CFCBC3"];
export const MAX_CATS = 4;

/** "solana" charts lead with purple; "context" charts (not about Solana) stay grey. */
export type Tone = "solana" | "context";
export const TONE_1: Record<Tone, string> = { solana: SOLANA, context: GREY_2 };
export const TONE_2: Record<Tone, string> = { solana: GREEN, context: GREY };

export function isSolana(key: unknown): boolean {
  if (typeof key !== "string") return false;
  const k = key.toLowerCase();
  return k === "solana" || k === "sol";
}

/**
 * Given category keys ordered by importance, return a stable key->colour map.
 * If any key is Solana, it is a cross-chain chart: Solana purple, others grey.
 * Otherwise the categories all live on Solana: purple, green, grey, grey.
 */
/** Neutral ramp for categories that are neither Solana nor inside Solana (e.g. issuers across chains). */
export const NEUTRAL = ["#4A4F57", GREY_2, GREY, "#DCD8D0"];

export function colorMap(keys: string[], neutral = false): { colors: Record<string, string>; kept: string[]; folded: string[] } {
  const across = keys.some(isSolana);
  const pal = neutral ? NEUTRAL : across ? ACROSS : WITHIN;
  const colors: Record<string, string> = {};
  const kept: string[] = [];
  const folded: string[] = [];
  let i = 0;
  for (const k of keys) {
    if (across && isSolana(k)) {
      colors[k] = SOLANA;
      kept.push(k);
    } else if (i < MAX_CATS) {
      colors[k] = pal[i++];
      kept.push(k);
    } else {
      folded.push(k);
    }
  }
  colors[OTHER_KEY] = OTHER;
  return { colors, kept, folded };
}

export function barColor(label: unknown, tone: Tone = "solana"): string {
  return isSolana(label) ? SOLANA : tone === "solana" ? SOLANA : GREY_2;
}
