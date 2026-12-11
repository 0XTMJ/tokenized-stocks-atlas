import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-4 text-center">
      <div className="eyebrow">404</div>
      <h1 className="mt-2 text-lg font-semibold">Not in the atlas</h1>
      <p className="mt-2 text-[13px] text-muted-foreground">This page or record does not exist in the current data snapshot. Some detail pages appear only after the collector reaches them.</p>
      <Link href="/" className="link mt-4 text-[13px]">
        Back to the atlas
      </Link>
    </div>
  );
}
