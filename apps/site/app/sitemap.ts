import type { MetadataRoute } from "next"
import { site } from "@/lib/site"
import { source } from "@/lib/source"

export const dynamic = "force-static"

// Trailing slashes, like every page URL (trailingSlash in next.config.ts).
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${site.url}/` }, ...source.getPages().map((page) => ({ url: `${site.url}${page.url}/` }))]
}
