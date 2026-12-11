import type { Metadata } from "next";
import WalletLookup from "@/components/WalletLookup";
import { PageHeader, SourceFooter } from "@/components/ui";
import { asOf, getWalletMints } from "@/lib/data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Where do I sit?", description: "Read-only: see how your Solana tokenized-stock holdings compare with each token's holder base." };

export default function WalletPage() {
  const { mints, note } = getWalletMints();
  return (
    <div className="max-w-4xl">
      <PageHeader
        eyebrow="Wallet · read-only"
        title="Where do I sit?"
        lead={`Paste a Solana address or connect Phantom (public key only). We match its token accounts against ${mints.length} tokenized-stock mints and show what it holds, what that is worth, and where it ranks in each token's holder base.`}
      />
      <WalletLookup />
      <SourceFooter source={`Solana JSON-RPC getTokenAccountsByOwner (SPL Token + Token-2022); mints, prices and holder distribution from CoinGecko.${note ? " " + note : ""}`} asOf={asOf()} />
    </div>
  );
}
