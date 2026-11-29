import { notFound } from "next/navigation"
import { getPageMarkdownUrl, renderMarkdown, source } from "@/lib/source"

// Each docs page as plain Markdown, for agents. scripts/move-md.mjs moves the
// built files to /docs/<page>.md after the build.
export const dynamic = "force-static"
export const dynamicParams = false

export async function GET(_req: Request, { params }: RouteContext<"/llms.mdx/docs/[[...slug]]">) {
  const { slug } = await params
  // Drop the trailing "content.md" to get the page's slug.
  const page = source.getPage(slug?.slice(0, -1))
  if (!page) notFound()

  return new Response(await renderMarkdown(page), {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  })
}

export function generateStaticParams() {
  return source.getPages().map((page) => ({ slug: getPageMarkdownUrl(page).segments }))
}
