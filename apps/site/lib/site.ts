// What the landing page and the shared head tags say about the site.

// The public origin for canonical, Open Graph, sitemap and robots URLs. The
// Pages build sets SITE_URL. Without it, `next dev` stays on localhost and a
// build gets the production default, so a localhost URL never ships in those
// tags. Everything else reads the host from here, never from a literal.
const origin =
  process.env.SITE_URL || (process.env.NODE_ENV === "development" ? "http://localhost:4872" : "https://lumbung.zakiego.com")

export const site = {
  name: "Lumbung",
  url: origin.replace(/\/+$/, ""),
  title: "Lumbung: SQLite and file storage on your own server",
  headline: "SQLite and file storage on your own server",
  tagline: "Branch a database before you change it",
  description: "Every database is a plain SQLite file you can branch before you change it.",
  github: "https://github.com/zakiego/lumbung",
  ogAlt: "Lumbung: SQLite and file storage on your own server",
}

export const siteHost = new URL(site.url).host

// The landing page's dark tokens (app/landing.css), for the places
// that can't read CSS: the Open Graph cards, the icons and theme-color.
export const dark = {
  background: "#08090a",
  foreground: "#f7f8f8",
  muted: "#8a8f98",
  faint: "#62666d",
  mark: "#e8e2cf",
}

// Bump this when the Open Graph cards change, so a link shared before fetches
// the new one.
export const ogVersion = 5

// Dark first, matching the landing page; light follows the docs' theme.
export const themeColor = { dark: dark.background, light: "#ffffff" }

// The granary mark from public/favicon.svg, on a 32-unit grid.
export const markPath = "M16 3 3 13h4v9h18v-9h4L16 3Zm-5 12h10v5H11v-5Zm-2 9h2v5H9v-5Zm12 0h2v5h-2v-5Z"
