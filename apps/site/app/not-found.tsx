import Link from "next/link"

// Next writes this as out/404.html, which Cloudflare Pages serves for any
// path that has no file.
export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-[640px] flex-1 flex-col items-start justify-center gap-4 px-4 py-24 sm:px-6">
      <p className="font-mono text-[13px] text-fd-muted-foreground">404</p>
      <h1 className="text-[32px] leading-[1.12] font-[510] tracking-[-0.022em]">This page doesn't exist</h1>
      <p className="text-[15px] text-fd-muted-foreground">The link may be old, or the page may have moved.</p>
      <div className="mt-2 flex gap-4 text-[15px]">
        <Link href="/" className="underline underline-offset-4">
          Home
        </Link>
        <Link href="/docs/" className="underline underline-offset-4">
          Docs
        </Link>
      </div>
    </main>
  )
}
