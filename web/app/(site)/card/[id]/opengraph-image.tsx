import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { getCard } from "@/lib/data";

export const alt = "BasisPoint Atlas: a finding on tokenized stocks on Solana";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const dynamic = "force-dynamic";

const PAPER = "#FAF8F4";
const INK = "#16181D";
const INK_2 = "#4A4F57";
const INK_3 = "#8A8F98";
const RULE = "#E4E0D8";
const SOLANA = "#7A2EFF";

// Satori reads TTF/OTF/WOFF but not WOFF2, so static WOFF copies of Newsreader and IBM Plex Sans (OFL, from
// @fontsource) live in web/assets/og and ship in the image. The image has no figures outside the sentence, so it
// needs no Plex Mono. Same families and wordmark as the site (plans/type-spec.md); next/og's default font is
// only a fallback if a file is missing.
const FONT_DIR = path.join(process.cwd(), "assets", "og");

type OgFont = { name: string; data: Buffer; weight: 400 | 500 | 600; style: "normal" };

async function loadFonts(): Promise<OgFont[]> {
  const want: [string, 400 | 500 | 600, string][] = [
    ["Plex", 400, "ibm-plex-sans-latin-400-normal.woff"],
    ["Plex", 500, "ibm-plex-sans-latin-500-normal.woff"],
    ["Plex", 600, "ibm-plex-sans-latin-600-normal.woff"],
    ["Newsreader", 400, "newsreader-latin-400-normal.woff"],
  ];
  const out: OgFont[] = [];
  for (const [name, weight, file] of want) {
    try {
      out.push({ name, data: await readFile(path.join(FONT_DIR, file)), weight, style: "normal" });
    } catch {
      // font not shipped in this build: use the default
    }
  }
  return out;
}

function sentenceSize(n: number): number {
  if (n <= 110) return 60;
  if (n <= 170) return 50;
  if (n <= 230) return 44;
  return 38;
}

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const card = getCard(id);
  const title = card?.title || "Tokenized stocks on Solana";
  const sentence = card?.sentence || card?.detail || "Who holds tokenized stocks on Solana, where and when they trade, and which issuers lead.";
  const fonts = await loadFonts();
  const family = fonts.some((f) => f.name === "Plex") ? "Plex" : undefined;
  const serif = fonts.some((f) => f.name === "Newsreader") ? "Newsreader" : family;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: PAPER,
          color: INK,
          fontFamily: family,
        }}
      >
        <div style={{ display: "flex", height: 8, width: "100%", background: SOLANA }} />
        <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "48px 72px 44px" }}>
          <div style={{ display: "flex", fontSize: 20, fontWeight: 500, letterSpacing: 1.2, color: INK_3 }}>BASISPOINT ATLAS · TOKENIZED STOCKS ON SOLANA</div>
          <div style={{ display: "flex", marginTop: 34, fontSize: 26, fontWeight: 500, color: SOLANA }}>{title}</div>
          <div style={{ display: "flex", marginTop: 18, fontSize: sentenceSize(sentence.length), lineHeight: 1.2, fontWeight: 400, letterSpacing: "-0.01em", color: INK, fontFamily: serif }}>{sentence}</div>
          <div style={{ display: "flex", flex: 1 }} />
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderTop: `1px solid ${RULE}`,
              paddingTop: 20,
              fontSize: 22,
              color: INK_2,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ fontWeight: 600, letterSpacing: "-0.03em", color: INK }}>BasisPoint</span>
              <span style={{ fontFamily: serif, fontSize: 28, color: INK }}>Atlas</span>
            </div>
            <span>Data: CoinGecko API</span>
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: fonts.length ? fonts : undefined },
  );
}
