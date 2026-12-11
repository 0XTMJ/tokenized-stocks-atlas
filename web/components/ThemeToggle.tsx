"use client";

import { useEffect, useState } from "react";

export default function ThemeToggle() {
  const [light, setLight] = useState(false);
  useEffect(() => setLight(document.documentElement.classList.contains("light")), []);
  function toggle() {
    const next = !light;
    setLight(next);
    document.documentElement.classList.toggle("light", next);
    try {
      localStorage.setItem("btst-theme", next ? "light" : "dark");
    } catch {}
  }
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={light ? "Switch to dark theme" : "Switch to light theme"}
      className="h-8 rounded-md border px-2 text-xs text-muted-foreground hover:text-foreground"
    >
      {light ? "dark" : "light"}
    </button>
  );
}
