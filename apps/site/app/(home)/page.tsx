import type { Metadata } from "next"
import { CodeBlock } from "@/components/landing/code-block"
import { CodeFrame } from "@/components/landing/code-frame"
import { AgentBranch, BranchTree, Clients, Files } from "@/components/landing/feature-graphs"
import { Orbit } from "@/components/landing/orbit"
import { Mark } from "@/components/mark"
import { ogVersion, site, siteHost } from "@/lib/site"
import "../landing.css"

const image = { url: `/og/index.png?v=${ogVersion}`, width: 1200, height: 630, alt: site.ogAlt }

export const metadata: Metadata = {
  title: { absolute: site.title },
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    siteName: site.name,
    locale: "en_US",
    title: site.title,
    description: site.description,
    images: [image],
  },
  twitter: { card: "summary_large_image", title: site.title, description: site.description, images: [image] },
}

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: site.name,
  description: site.description,
  url: `${site.url}/`,
  applicationCategory: "DeveloperApplication",
  operatingSystem: "macOS, Linux",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  sameAs: site.github,
  image: `${site.url}${image.url}`,
  author: { "@type": "Person", name: "Zakiego", url: "https://zakiego.com" },
}

const sdk = `import { createClient } from "@lumbung/client"

const db = createClient({
  url: "http://127.0.0.1:4870",
  token: process.env.LUMBUNG_TOKEN!,
  database: "shop",
  branch: "pr-42",
})

const { rows } = await db.query("SELECT * FROM orders")`

const compose = `git clone https://github.com/zakiego/lumbung.git
cd lumbung
docker compose up -d --build`

// Plays each feature graph once, the first time all of it is clear of the
// fold. Rocket Loader would defer this without data-cfasync.
const playGraphs = `(() => {
  const graphs = document.querySelectorAll(".fg")
  const seen = (graph) => graph.setAttribute("data-seen", "")
  if (!("IntersectionObserver" in window)) return graphs.forEach(seen)
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        seen(entry.target)
        observer.unobserve(entry.target)
      }
    },
    { threshold: 1, rootMargin: "0px 0px -10% 0px" },
  )
  graphs.forEach((graph) => observer.observe(graph))
})()`

const link =
  "group/link -my-1.5 inline-flex items-center gap-1.5 self-start py-1.5 text-[13px] text-muted-foreground transition-[color] duration-100 ease-(--ease-out-quad) hover:text-foreground active:text-foreground"
const arrow = "transition-transform duration-100 ease-(--ease-out-quart) motion-safe:group-hover/link:translate-x-0.5"
const pill = "press inline-flex items-center rounded-full font-[510]"
const primary = `${pill} bg-primary text-primary-foreground hover:bg-primary-hover`
const secondary = `${pill} bg-secondary text-foreground shadow-[inset_0_0_0_1px_var(--hairline)] hover:bg-secondary-hover`
const footerLink = "transition-[color] duration-100 hover:text-foreground active:text-foreground"

export default function Home() {
  return (
    <>
      <a
        href="#main"
        className="sr-only z-50 bg-ring px-4 py-2 text-sm font-[510] text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:rounded-full"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-hairline bg-background/80 backdrop-blur-[20px] reduced-transparency:bg-background reduced-transparency:backdrop-blur-none">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center px-4 sm:h-16 sm:px-6 lg:px-8">
          <a href="/" className="flex items-center gap-2 rounded text-[15px] font-[590] tracking-[-0.01em]">
            <Mark className="size-6 text-(--mark)" />
            Lumbung
          </a>
          <nav aria-label="Main" className="ml-auto flex items-center gap-1 text-[13px]">
            <a href="/docs/" className="press flex h-8 items-center rounded-full px-3 text-muted-foreground hover:bg-hover hover:text-foreground">
              Docs
            </a>
            <a
              href={site.github}
              className="press hidden h-8 items-center rounded-full px-3 text-muted-foreground hover:bg-hover hover:text-foreground sm:flex"
            >
              GitHub{" "}
              <span aria-hidden="true" className="ml-1">
                ↗
              </span>
            </a>
            <span className="mx-2 h-5 w-px bg-border" aria-hidden="true"></span>
            <a href="/docs/quickstart/" className={`${primary} h-8 px-3 text-[13px]`}>
              Get started
            </a>
          </nav>
        </div>
      </header>

      <main id="main">
        <section className="mx-auto grid max-w-[1200px] items-center gap-10 px-4 pt-10 pb-20 sm:px-6 md:pt-20 md:pb-28 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-16 lg:px-8">
          <div>
            <p className="mb-4 flex h-[26px] w-fit items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] pr-[11px] pl-[9px] text-[12px] font-[510] text-[var(--secondary-text)] md:mb-5">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-[#d97706] shadow-[0_0_0_3px_rgb(217_119_6/0.16)]" />
              Experimental
            </p>
            <h1 className="-ml-0.5 text-[32px] leading-[1.12] font-[510] tracking-[-0.022em] text-balance md:text-[44px] md:leading-[1.08]">
              {site.headline}
            </h1>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-muted-foreground md:mt-5 md:text-[17px]">{site.tagline}</p>
            <a href="/docs/quickstart/" className={`${primary} mt-6 h-8 px-3 text-[13px] md:mt-8`}>
              Get started
            </a>
          </div>
          <Orbit />
        </section>

        <section aria-label="Features" className="border-t border-hairline">
          <div className="mx-auto grid max-w-[1200px] px-4 sm:px-6 md:grid-cols-2 lg:px-8">
            <article className="flex flex-col gap-6 border-b border-hairline py-12 md:border-r md:py-16 md:pr-12">
              <BranchTree />
              <div>
                <h2 className="text-[17px] font-[510] tracking-[-0.012em]">Branches are SQLite files</h2>
                <p className="mt-1.5 text-[15px] text-pretty text-muted-foreground">Full copies you can change, diff against main and throw away.</p>
              </div>
              <a href="/docs/concepts/branches/" className={link}>
                Branches{" "}
                <span aria-hidden="true" className={arrow}>
                  →
                </span>
              </a>
            </article>

            <article className="flex flex-col gap-6 border-b border-hairline py-12 md:py-16 md:pl-12">
              <AgentBranch />
              <div>
                <h2 className="text-[17px] font-[510] tracking-[-0.012em]">Agents get their own branch</h2>
                <p className="mt-1.5 text-[15px] text-pretty text-muted-foreground">MCP over HTTP, with a token scoped to one branch.</p>
              </div>
              <a href="/docs/guides/ai-agents/" className={link}>
                Use from an AI agent{" "}
                <span aria-hidden="true" className={arrow}>
                  →
                </span>
              </a>
            </article>

            <article className="flex min-w-0 flex-col gap-6 border-b border-hairline py-12 md:border-r md:py-16 md:pr-12">
              <Clients />
              <div>
                <h2 className="text-[17px] font-[510] tracking-[-0.012em]">Works with libSQL clients</h2>
                <p className="mt-1.5 text-[15px] text-pretty text-muted-foreground">Point @libsql/client or Drizzle at a branch URL.</p>
              </div>
              <a href="/docs/guides/libsql/" className={link}>
                libSQL client{" "}
                <span aria-hidden="true" className={arrow}>
                  →
                </span>
              </a>
            </article>

            <article className="flex min-w-0 flex-col gap-6 border-b border-hairline py-12 md:py-16 md:pl-12">
              <Files />
              <div>
                <h2 className="text-[17px] font-[510] tracking-[-0.012em]">Files next to your data</h2>
                <p className="mt-1.5 text-[15px] text-pretty text-muted-foreground">Buckets that any S3 client can read and write.</p>
              </div>
              <a href="/docs/concepts/buckets/" className={link}>
                Buckets{" "}
                <span aria-hidden="true" className={arrow}>
                  →
                </span>
              </a>
            </article>

            <article className="flex min-w-0 flex-col gap-6 border-b border-hairline py-12 md:border-r md:border-b-0 md:py-16 md:pr-12">
              <CodeFrame code={sdk} label="TypeScript example" copyLabel="Copy the TypeScript example">
                <CodeBlock code={sdk} lang="ts" />
              </CodeFrame>
              <div>
                <h2 className="text-[17px] font-[510] tracking-[-0.012em]">Query from TypeScript</h2>
                <p className="mt-1.5 text-[15px] text-pretty text-muted-foreground">A small client with no dependencies.</p>
              </div>
              <a href="/docs/reference/sdk/" className={link}>
                TypeScript SDK{" "}
                <span aria-hidden="true" className={arrow}>
                  →
                </span>
              </a>
            </article>

            <article className="flex min-w-0 flex-col gap-6 py-12 md:py-16 md:pl-12">
              <CodeFrame code={compose} label="Install commands" copyLabel="Copy the install commands">
                <CodeBlock code={compose} lang="sh" />
              </CodeFrame>
              <div>
                <h2 className="text-[17px] font-[510] tracking-[-0.012em]">Runs on your machine</h2>
                <p className="mt-1.5 text-[15px] text-pretty text-muted-foreground">One Compose file: the engine, the dashboard and your data.</p>
              </div>
              <a href="/docs/self-hosting/docker-compose/" className={link}>
                Docker Compose{" "}
                <span aria-hidden="true" className={arrow}>
                  →
                </span>
              </a>
            </article>
          </div>
        </section>

        <script data-cfasync="false" dangerouslySetInnerHTML={{ __html: playGraphs }} />

        <section className="border-t border-hairline px-4 py-28 text-center sm:px-6 md:py-40 lg:px-8">
          <h2 className="mx-auto max-w-2xl text-[32px] leading-[1.1] font-[510] tracking-[-0.022em] text-balance md:text-[48px] lg:text-[64px]">
            Branch your first database in five minutes
          </h2>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <a href="/docs/quickstart/" className={`${primary} h-11 px-5 text-base`}>
              Get started
            </a>
            <a href="/docs/" className={`${secondary} h-11 px-5 text-base`}>
              Read the docs
            </a>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-6 gap-y-4 px-4 py-10 text-[13px] text-muted-foreground sm:px-6 lg:px-8">
          <span>
            <span className="font-mono">{siteHost}</span> · built by{" "}
            <a href="https://zakiego.com" className={footerLink}>
              Zakiego
            </a>
          </span>
          <nav aria-label="Footer" className="ml-auto flex flex-wrap gap-x-6 gap-y-2">
            <a href="/docs/" className={footerLink}>
              Docs
            </a>
            <a href="/docs/changelog/" className={footerLink}>
              Changelog
            </a>
            <a href={site.github} className={footerLink}>
              GitHub <span aria-hidden="true">↗</span>
            </a>
            <a href="/llms.txt" className={footerLink}>
              llms.txt
            </a>
          </nav>
        </div>
      </footer>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </>
  )
}
