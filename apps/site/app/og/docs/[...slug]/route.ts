import { notFound } from "next/navigation"
import { renderCard } from "@/lib/og"
import { siteHost } from "@/lib/site"
import { source } from "@/lib/source"

// One Open Graph card per docs page, at /og/docs/<page>.png.
export const dynamic = "force-static"
export const dynamicParams = false

export async function GET(_req: Request, { params }: RouteContext<"/og/docs/[...slug]">) {
  const { slug } = await params
  const page = source.getPage([...slug.slice(0, -1), slug.at(-1)!.replace(/\.png$/, "")])
  if (!page) notFound()
  const png = await renderCard({ title: page.data.title, line: page.data.description, section: "Docs", host: siteHost })
  return new Response(png, { headers: { "Content-Type": "image/png" } })
}

export function generateStaticParams() {
  return source
    .getPages()
    .filter((page) => page.slugs.length > 0)
    .map((page) => ({ slug: [...page.slugs.slice(0, -1), `${page.slugs.at(-1)}.png`] }))
}
