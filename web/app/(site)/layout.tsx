import Nav from "@/components/Nav";

const GITHUB = "https://github.com/0XTMJ/tokenized-stocks-atlas";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <Nav />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:py-8">{children}</main>
      <footer className="border-t">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            Market data provided by{" "}
            <a className="link" href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">
              CoinGecko
            </a>
            . Research only: no quotes, no execution, no investment advice.
          </p>
          <p className="flex flex-wrap gap-x-3">
            <span>Built by BasisPoint for the CoinGecko × Superteam Long Tail hackathon</span>
            <a className="link" href={GITHUB} target="_blank" rel="noopener noreferrer">
              GitHub
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
