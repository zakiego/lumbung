import { createMDX } from "fumadocs-mdx/next"
import type { NextConfig } from "next"

const config: NextConfig = {
  // Fully static: `next build` writes the site to out/, which Cloudflare
  // Pages serves as is. Nothing runs on a server.
  output: "export",
  // Pages build as docs/<page>/index.html and link as /docs/<page>/, the URLs
  // the site has always had (and that shared links and search engines know).
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  agentRules: false,
}

export default createMDX()(config)
