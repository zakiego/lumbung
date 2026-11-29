import { renderCard } from "@/lib/og"
import { site, siteHost } from "@/lib/site"

// The landing page's Open Graph card.
export const dynamic = "force-static"

export async function GET() {
  const png = await renderCard({ title: site.headline, line: site.description, host: siteHost })
  return new Response(png, { headers: { "Content-Type": "image/png" } })
}
