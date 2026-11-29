import { DocsBody, DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/layouts/docs/page"
import { createRelativeLink } from "fumadocs-ui/mdx"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getMDXComponents } from "@/components/docs/mdx"
import { ogVersion, site } from "@/lib/site"
import { getPageImagePath, source } from "@/lib/source"

export default async function Page(props: PageProps<"/docs/[[...slug]]">) {
  const params = await props.params
  const page = source.getPage(params.slug)
  if (!page) notFound()

  const MDX = page.data.body

  return (
    <DocsPage toc={page.data.toc} full={page.data.full}>
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsDescription>{page.data.description}</DocsDescription>
      <DocsBody>
        <MDX components={getMDXComponents({ a: createRelativeLink(source, page) })} />
      </DocsBody>
    </DocsPage>
  )
}

export function generateStaticParams() {
  return source.generateParams()
}

export async function generateMetadata(props: PageProps<"/docs/[[...slug]]">): Promise<Metadata> {
  const params = await props.params
  const page = source.getPage(params.slug)
  if (!page) notFound()

  const { title, description } = page.data
  // Each page shares its own card (app/og/docs/), not the landing's.
  const image = { url: `${getPageImagePath(page)}?v=${ogVersion}`, width: 1200, height: 630, alt: title }
  const url = `${page.url}/`
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "article", url, siteName: site.name, locale: "en_US", title: `${title} · ${site.name}`, description, images: [image] },
    twitter: { card: "summary_large_image", title: `${title} · ${site.name}`, description, images: [image] },
  }
}
