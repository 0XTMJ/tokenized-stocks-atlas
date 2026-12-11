import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// JetBrains Mono, self-hosted (OFL, via @fontsource-variable) so builds never depend on Google Fonts.
const mono = localFont({
  src: [
    { path: "../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2", weight: "100 800", style: "normal" },
    { path: "../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-italic.woff2", weight: "100 800", style: "italic" },
  ],
  variable: "--font-jetbrains",
  display: "swap",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
});

const SITE_URL = process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Tokenized Stocks Atlas", template: "%s · Tokenized Stocks Atlas" },
  description:
    "How tokenized stocks are really growing: fragmentation, holders, volume and an honest forecast, with Solana's share as the running thread. Data: CoinGecko API.",
  icons: { icon: "/brand/basispoint-icon.svg" },
  openGraph: { siteName: "Tokenized Stocks Atlas", type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0c",
  width: "device-width",
  initialScale: 1,
};

// Runs before paint so the persisted theme never flashes.
const themeScript = `try{if(localStorage.getItem('btst-theme')==='light')document.documentElement.classList.add('light')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={mono.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
