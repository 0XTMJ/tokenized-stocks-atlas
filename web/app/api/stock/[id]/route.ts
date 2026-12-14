import { NextResponse } from "next/server";
import { stockTokens } from "@/lib/stockTokens";

// Every issuer token of one stock, for the stock picker on /stocks. Reads the per-stock detail file.

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = stockTokens(id);
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(t, { headers: { "Cache-Control": "public, max-age=300" } });
}
