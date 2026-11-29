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
export const ogVersion = 6

// Dark first, matching the landing page; light follows the docs' theme.
export const themeColor = { dark: dark.background, light: "#ffffff" }

// The mark from public/favicon.svg, on a 32-unit grid: a round granary, a
// cone roof over a drum of two stacked disks (a database), on stilts.
export const markPath = "M16 1.2 1.4 11.6A14.6 3.65 0 0 0 30.6 11.6ZM5.4 15.51A14.6 3.65 0 0 0 26.6 15.51V18.2A10.6 2.65 0 0 1 5.4 18.2ZM5.4 20.2A10.6 2.65 0 0 0 26.6 20.2V22.4A10.6 2.65 0 0 1 5.4 22.4ZM7.6 27H11.4V30.6H7.6ZM20.6 27H24.4V30.6H20.6Z"
