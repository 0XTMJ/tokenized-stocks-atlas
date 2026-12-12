"use client";

import { useState } from "react";

/** Copies text; `path` values are resolved against the current origin. */
export default function CopyButton({
  text,
  path,
  iframe,
  label,
  className = "",
}: {
  text?: string;
  path?: string;
  iframe?: { path: string; height?: number; title?: string };
  label: string;
  className?: string;
}) {
  const [done, setDone] = useState(false);
  async function copy() {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    let value = text ?? "";
    if (path) value = origin + path;
    if (iframe)
      value = `<iframe src="${origin}${iframe.path}" width="100%" height="${iframe.height ?? 460}" style="border:0;max-width:720px" loading="lazy" title="${(iframe.title ?? "BasisPoint Atlas: tokenized stocks on Solana").replace(/"/g, "&quot;")}"></iframe>`;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = value;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch {}
      ta.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 1500);
  }
  return (
    <button type="button" onClick={copy} className={`cursor-pointer underline decoration-rule-strong underline-offset-2 hover:text-ink ${className}`} aria-live="polite">
      {done ? "copied" : label}
    </button>
  );
}
