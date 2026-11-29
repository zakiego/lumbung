import { site } from "@/lib/site"
import { getPublicMarkdownPath, source } from "@/lib/source"

// llms.txt: an index of the docs for agents, with links to each page as plain
// Markdown at /docs/<page>.md (a public contract: skills/lumbung/SKILL.md and
// apps/edge rely on it).
export const dynamic = "force-static"

export function GET() {
  const pages = source.getPages().sort((a, b) => a.url.localeCompare(b.url))
  const lines = [
    "# Lumbung",
    "",
    "> Self-hosted SQLite databases with branches. One server holds many databases, each with branches, reached through a REST API, the libSQL protocol, a TypeScript SDK, a CLI, MCP and a dashboard. Buckets store files next to them behind an S3-compatible API.",
    "",
    "## Docs",
    "",
    ...pages.map((p) => `- [${p.data.title}](${site.url}${getPublicMarkdownPath(p)}): ${p.data.description ?? ""}`),
    "",
  ]
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } })
}
