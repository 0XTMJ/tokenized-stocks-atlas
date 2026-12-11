import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { safeDataPath } from "@/lib/data";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TYPES: Record<string, string> = {
  ".csv": "text/csv; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

export async function GET(_req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: parts } = await params;
  const segs = (parts ?? []).map((p) => decodeURIComponent(p));
  if (!segs.length || segs.some((s) => !s || s === "." || s === ".." || s.includes("/") || s.includes("\\") || s.includes("\0") || s.startsWith("."))) {
    return new Response("Not found", { status: 404 });
  }
  const rel = segs.join("/");
  const ext = path.extname(rel).toLowerCase();
  const type = TYPES[ext];
  const full = safeDataPath(rel);
  if (!type || !full) return new Response("Not found", { status: 404 });
  try {
    const real = fs.realpathSync(full);
    const root = fs.realpathSync(safeDataPath(".")!);
    if (!real.startsWith(root + path.sep)) return new Response("Not found", { status: 404 });
    const st = fs.statSync(real);
    if (!st.isFile()) return new Response("Not found", { status: 404 });
    const body = fs.readFileSync(real);
    const headers: Record<string, string> = {
      "Content-Type": type,
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
      "X-Content-Type-Options": "nosniff",
    };
    if (ext === ".csv") headers["Content-Disposition"] = `attachment; filename="${path.basename(real).replace(/"/g, "")}"`;
    return new Response(body, { headers });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
