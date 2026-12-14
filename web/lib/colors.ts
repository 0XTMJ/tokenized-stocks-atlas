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

/** "solana" charts lead with purple and green; "context" charts (not about Solana) use blue and amber, never purple. */
export type Tone = "solana" | "context";
export const CONTEXT_1 = "#2F6FDE";
export const CONTEXT_2 = "#F2A541";
export const TONE_1: Record<Tone, string> = { solana: SOLANA, context: CONTEXT_1 };
export const TONE_2: Record<Tone, string> = { solana: GREEN, context: CONTEXT_2 };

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

// ------------------------------------------------------------------ named categories with their own colours
// Issuers and chains keep one colour everywhere they appear, so a reader can follow xStocks or BNB Chain
// from chart to chart. Solana stays purple; nothing else uses purple.

const ISSUER_COLORS: [RegExp, string][] = [
  [/^xstocks/i, "#2F6FDE"],
  [/^backpack/i, "#E4572E"],
  [/^ondo/i, "#12A4B6"],
  [/^prestocks/i, "#F2A541"],
  [/^btech|^bstocks/i, "#9A7B4F"],
  [/^robinhood/i, "#3FA34D"],
  [/^coinbase/i, "#1F4E9C"],
  [/^tessera/i, "#D96BA0"],
  [/^dinari/i, "#5C946E"],
  [/^securitize/i, "#6B7280"],
  [/^republic/i, "#A3A3A3"],
];

/** A stable colour for an issuer, by name ("xStocks", "Backpack Securities", "Ondo Finance"...). */
export function issuerColor(name: unknown, i = 0): string {
  const s = String(name ?? "");
  for (const [re, c] of ISSUER_COLORS) if (re.test(s)) return c;
  return [GREY_2, GREY, "#A39F97", "#CFCBC3"][i % 4];
}

const CHAIN_COLORS: Record<string, string> = {
  solana: SOLANA,
  bsc: "#E0A21B",
  robinhood: "#3FA34D",
  base: "#2F6FDE",
  eth: "#4A5A8C",
  ethereum: "#4A5A8C",
  ton: "#12A4B6",
  arbitrum: "#6FA8DC",
  monad: "#D96BA0",
  "x-layer": "#16181D",
  hyperevm: "#5C946E",
  hyperliquid: "#5C946E",
  ink: "#E4572E",
  avax: "#C0392B",
  polygon_pos: "#9A7B4F",
  mantle: "#7F8C8D",
};

/** A stable colour for a chain, by CoinGecko onchain network id. */
export function chainColor(network: unknown): string {
  return CHAIN_COLORS[String(network ?? "").toLowerCase()] ?? GREY;
}

/** Perp venues: Solana venues purple, Hyperliquid green, other onchain venues blue, centralised exchanges grey. */
export function venueColor(v: { solana?: unknown; onchain?: unknown; ex?: unknown; venue?: unknown }): string {
  if (v.solana) return SOLANA;
  if (/hyperliquid/i.test(String(v.ex ?? v.venue ?? ""))) return "#3FA34D";
  if (v.onchain) return "#2F6FDE";
  return GREY;
}
