"use client"

import { RootProvider } from "fumadocs-ui/provider/next"
import type { ReactNode } from "react"
import DocsSearch from "./search"

// The theme follows the system until the reader picks one in the docs, and the
// landing page follows the same choice. Rocket Loader runs on the zone, so the
// theme script opts out of it (a deferred script flashes the wrong theme). No
// hotkey: a stray "d" would flip the theme, which the site never did.
export function Provider({ children }: { children: ReactNode }) {
  return (
    <RootProvider
      theme={{ defaultTheme: "system", enableSystem: true, hotKey: false, scriptProps: { "data-cfasync": "false" } }}
      search={{ SearchDialog: DocsSearch }}
    >
      {children}
    </RootProvider>
  )
}
