import { remarkAdmonition } from "fumadocs-core/mdx-plugins"
import { createGetUrl, loader } from "fumadocs-core/source"
import { metaSchema, pageSchema } from "fumadocs-core/source/schema"
import { applyMdxPreset } from "fumadocs-mdx/config"
import { defineDocs } from "fumadocs-mdx/macro"

const docs = defineDocs({
  dir: "content/docs",
  docs: {
    // fumadocs-mdx 16 loads pages lazily by default. The site is a static
    // export, so load every page up front and keep page.data.body and toc.
    async: false,
    schema: pageSchema,
    mdxOptions: applyMdxPreset({
      // `:::note` blocks become Callouts. Each fence line is its own
      // paragraph, so leave a blank line after `:::note` and before `:::`.
      // Not remark-directive with remarkDirectiveAdmonition: that also reads
      // `:name` in prose (the generated MCP reference has "(:name, @name,
      // $name)") as a directive and drops it.
      remarkPlugins: [remarkAdmonition],
      // Screenshots keep their /docs/screenshots/ URL, so the theme swap in
      // globals.css and the Markdown copies can match them by name.
      remarkImageOptions: { useImport: false },
      // vesper on dark is the landing's code colors.
      rehypeCodeOptions: { themes: { light: "github-light", dark: "vesper" } },
    }),
  },
  meta: { schema: metaSchema },
})

export const source = loader({
  baseUrl: "/docs",
  source: docs.toFumadocsSource(),
})

// Not /api/search: a static export has no API routes, so the index ships as a file.
export const searchIndexRoute = "/search.json"

// Each docs page as Markdown. The build moves these to /docs/<page>.md
// (scripts/move-md.mjs), the URL /llms.txt links to.
export const docsContentRoute = "/llms.mdx/docs"

const getContentUrl = createGetUrl(docsContentRoute)

export function getPageMarkdownUrl(page: { slugs: string[]; locale?: string }) {
  const segments = [...page.slugs, "content.md"]
  return { segments, url: getContentUrl(segments, page.locale) }
}

// The public URL of a page's Markdown copy: /docs.md and /docs/<page>.md.
export function getPublicMarkdownPath(page: { url: string }) {
  return `${page.url}.md`
}

// The page's own Open Graph card, /og/docs.png or /og/docs/<page>.png.
export function getPageImagePath(page: { url: string }) {
  return `/og${page.url}.png`
}

// Drop MDX comments and docs-test markers: they mean nothing to a reader. A
// screenshot is no use as text, so the dark copy goes and the light one
// becomes its alt text.
export function cleanMarkdown(body: string): string {
  return body
    .replace(/^---\n[\s\S]*?\n---\n/, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}\n*/g, "")
    .replace(/<!--\s*docs-test:[^>]*-->\n*/g, "")
    .replace(/^!\[[^\]]*\]\([^)]*-dark\.png\)$\n?/gm, "")
    .replace(/^!\[([^\]]*)\]\([^)]*\)$/gm, "Screenshot: $1")
    .trim()
}

type MarkdownPage = { data: { title: string; description?: string; getText: (type: "raw") => Promise<string> } }

// A page as plain Markdown: its title, its description, then its body.
export async function renderMarkdown(page: MarkdownPage): Promise<string> {
  const { title, description } = page.data
  const head = `# ${title}\n\n${description ? `${description}\n\n` : ""}`
  return `${head}${cleanMarkdown(await page.data.getText("raw"))}\n`
}
