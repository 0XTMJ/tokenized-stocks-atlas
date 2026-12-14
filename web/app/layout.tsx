import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// One family for every piece of text: Newsreader (variable weight and optical size), self-hosted from
// @fontsource (OFL) so builds never call Google Fonts.
const display = localFont({
  src: [
    { path: "../node_modules/@fontsource-variable/newsreader/files/newsreader-latin-opsz-normal.woff2", weight: "200 800", style: "normal" },
    { path: "../node_modules/@fontsource-variable/newsreader/files/newsreader-latin-opsz-italic.woff2", weight: "200 800", style: "italic" },
  ],
  variable: "--font-newsreader",
  display: "swap",
  fallback: ["Iowan Old Style", "Georgia", "serif"],
});

const SITE_URL = process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://atlas.basispoint.xyz";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Tokenized stocks on Solana · BasisPoint Atlas", template: "%s · Tokenized stocks on Solana" },
  description:
    "An atlas of tokenized stocks on Solana: who holds them, where and when they trade, which issuers lead, and an honest forecast. Other chains as context. Data: CoinGecko API.",
  icons: { icon: "/brand/basispoint-icon.svg" },
  openGraph: { siteName: "BasisPoint Atlas: tokenized stocks on Solana", type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#faf8f4",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={display.variable}>
      <body>{children}</body>
    </html>
  );
}
