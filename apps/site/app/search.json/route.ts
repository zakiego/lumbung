import { createFromSource } from "fumadocs-core/search/server"
import { source } from "@/lib/source"

// The search index as a static file, read by the search dialog in the browser.
export const revalidate = false

export const { staticGET: GET } = createFromSource(source, { language: "english" })
