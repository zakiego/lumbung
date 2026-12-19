// Turns `:::note` ... `:::` blocks into <Callout> elements. A copy of
// fumadocs-core 16's remarkAdmonition, which fumadocs 17 removed in favor of
// remarkDirectiveAdmonition. That one needs remark-directive, which also reads
// `:name` in prose (the generated MCP reference has "(:name, @name, $name)") as
// a directive and drops it, so the docs keep this plain-paragraph version.
//
// Each fence line is its own paragraph, so a page leaves a blank line after
// `:::note` and before `:::`. An optional `[Title]` after the type becomes the
// Callout's title.

type Node = { type: string; value?: unknown; children?: Node[]; [key: string]: unknown }
type Attribute = { type: "mdxJsxAttribute"; name: string; value: string }

const TAG = ":::"
const TYPES: Record<string, string> = {
  info: "info",
  warn: "warn",
  note: "info",
  tip: "info",
  warning: "warn",
  danger: "error",
}

function flatten(node: Node): string {
  if (node.children) return node.children.map(flatten).join("")
  return typeof node.value === "string" ? node.value : ""
}

function walk(node: Node, visit: (node: Node) => void): void {
  visit(node)
  for (const child of node.children ?? []) walk(child, visit)
}

function replace(nodes: Node[]): Node[] {
  let open = -1
  let attributes: Attribute[] = []
  let nested = false
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i]!.type !== "paragraph") continue
    const text = flatten(nodes[i]!)
    const type = Object.keys(TYPES).find((name) => text.startsWith(`${TAG}${name}`))
    if (type) {
      if (open !== -1) {
        nested = true
        continue
      }
      open = i
      attributes.push({ type: "mdxJsxAttribute", name: "type", value: TYPES[type]! })
      const meta = text.slice(`${TAG}${type}`.length)
      if (meta.startsWith("[") && meta.endsWith("]")) {
        attributes.push({ type: "mdxJsxAttribute", name: "title", value: meta.slice(1, -1) })
      }
    }
    if (open !== -1 && text === TAG) {
      const children = nodes.slice(open + 1, i)
      nodes.splice(open, i - open + 1, {
        type: "mdxJsxFlowElement",
        name: "Callout",
        attributes,
        children: nested ? replace(children) : children,
      })
      // Start over: the splice shifted every index after the block.
      i = -1
      open = -1
      nested = false
      attributes = []
    }
  }
  return nodes
}

export function remarkAdmonition() {
  return (tree: Node) => {
    walk(tree, (node) => {
      if (node.children) replace(node.children)
    })
  }
}
