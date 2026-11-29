import { site, themeColor } from "@/lib/site"

// At /site.webmanifest, the URL the site has always used, rather than Next's
// app/manifest.ts (/manifest.webmanifest).
export const dynamic = "force-static"

export function GET() {
  return new Response(
    JSON.stringify({
      name: site.name,
      short_name: site.name,
      description: site.description,
      start_url: "/",
      display: "browser",
      background_color: themeColor.dark,
      theme_color: themeColor.dark,
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    }),
    { headers: { "Content-Type": "application/manifest+json" } },
  )
}
