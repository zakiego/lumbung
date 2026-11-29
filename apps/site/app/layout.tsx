import "@fontsource-variable/inter"
import "@fontsource-variable/jetbrains-mono"
import type { Metadata, Viewport } from "next"
import { Provider } from "@/components/docs/provider"
import { site, themeColor } from "@/lib/site"
import "./globals.css"

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: site.title, template: `%s · ${site.name}` },
  description: site.description,
  applicationName: site.name,
  authors: [{ name: "Zakiego", url: "https://zakiego.com" }],
  robots: { index: true, follow: true },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/favicon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-touch-icon.png",
  },
  manifest: "/site.webmanifest",
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: themeColor.dark },
    { media: "(prefers-color-scheme: light)", color: themeColor.light },
  ],
  colorScheme: "dark light",
}

// Runs before first paint, after the theme script next-themes adds. It marks
// that JS runs (the landing's loops only play with JS, since their pause
// control needs it) and points the browser chrome (theme-color) at the theme
// on the page, also when the reader switches it. Rocket Loader would defer it
// without data-cfasync.
const prePaint = `(() => {
  const root = document.documentElement
  const colors = ${JSON.stringify(themeColor)}
  const apply = () => {
    const theme = root.classList.contains("light") ? "light" : "dark"
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.content = colors[theme]
  }
  apply()
  new MutationObserver(apply).observe(root, { attributes: true, attributeFilter: ["class"] })
  root.dataset.js = ""
})()`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // Dark until the theme script runs, and without JS: the site is dark first.
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script data-cfasync="false" dangerouslySetInnerHTML={{ __html: prePaint }} />
      </head>
      <body className="flex min-h-dvh flex-col">
        <Provider>{children}</Provider>
      </body>
    </html>
  )
}
