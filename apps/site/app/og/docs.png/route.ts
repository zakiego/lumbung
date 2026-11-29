import { notFound } from "next/navigation"
import { renderCard } from "@/lib/og"
import { siteHost } from "@/lib/site"
import { source } from "@/lib/source"

// The docs index's Open Graph card. The other pages' are under og/docs/.
export const dynamic = "force-static"

export async function GET() {
  const page = source.getPage([])
  if (!page) notFound()
  const png = await renderCard({ title: page.data.title, line: page.data.description, section: "Docs", host: siteHost })
  return new Response(png, { headers: { "Content-Type": "image/png" } })
}
