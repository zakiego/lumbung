// Runs after `next build` (the site's build script). Next writes each docs
// page's Markdown to out/llms.mdx/docs/<page>/content.md, since a route can't
// end in "<page>.md" next to the page's own folder. This moves each one to
// out/docs/<page>.md and the docs index to out/docs.md, the URLs /llms.txt
// and agents have always used, so every page has one Markdown URL.
//
//   node scripts/move-md.mjs
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"

const out = fileURLToPath(new URL("../out", import.meta.url))
const from = join(out, "llms.mdx", "docs")
if (!existsSync(from)) {
  console.error(`move-md: ${relative(process.cwd(), from)} doesn't exist; run next build first`)
  process.exit(2)
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

let moved = 0
for (const file of walk(from)) {
  if (!file.endsWith("/content.md")) continue
  const page = relative(from, dirname(file))
  const target = page ? join(out, "docs", `${page}.md`) : join(out, "docs.md")
  mkdirSync(dirname(target), { recursive: true })
  renameSync(file, target)
  moved++
}
rmSync(join(out, "llms.mdx"), { recursive: true, force: true })
console.log(`move-md: ${moved} pages`)
