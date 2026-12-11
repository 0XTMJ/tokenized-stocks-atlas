import { ImageResponse } from "next/og";
import { getCard } from "@/lib/data";

export const alt = "Tokenized Stocks Atlas finding";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const dynamic = "force-dynamic";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const card = getCard(id);
  const title = card?.title || "Tokenized Stocks Atlas";
  const sentence = card?.sentence || card?.detail || "How tokenized stocks are really growing.";
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#09090b",
          color: "#f2f2f2",
          padding: "64px 72px",
          fontFamily: "monospace",
        }}
      >
        <div style={{ display: "flex", fontSize: 24, letterSpacing: 3, textTransform: "uppercase", color: "#9f9fa9" }}>
          Tokenized Stocks Atlas · {title}
        </div>
        <div style={{ display: "flex", fontSize: sentence.length > 160 ? 40 : 50, lineHeight: 1.25, fontWeight: 600 }}>{sentence}</div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 24, color: "#9f9fa9" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ display: "flex", width: 18, height: 18, borderRadius: 9, background: "#22d3ee" }} />
            <span style={{ color: "#f2f2f2" }}>BasisPoint</span>
          </div>
          <span>Data: CoinGecko API</span>
        </div>
      </div>
    ),
    size,
  );
}
