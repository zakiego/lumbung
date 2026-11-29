import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

// Building blocks for the docs diagrams, ported from recall's kit without its
// shadcn dependencies. Everything is vertical first: forks and joins stay
// inside one column of equal-width cells, so a diagram never needs sideways
// scrolling at 390px. Rows switch on the diagram's own width (`@2xl`, a
// container query), not the viewport, because the docs sidebar takes most of
// a tablet screen. docs/style/writing.md: a diagram is a drawn component with
// an icon on each box, never ASCII art in a code block.

// The gap between fork columns. The bracket line math below depends on it.
const GAP = "0.75rem"

/**
 * The frame. The drawing is hidden from assistive tech and the caption
 * carries the same information as text, so it's read once. The caption comes
 * from the MDX children, which keeps it in the per-page Markdown copy.
 */
export function Diagram({ children, description }: { children: ReactNode; description: ReactNode }) {
  return (
    <figure className="not-prose @container my-6 rounded-xl border border-fd-border bg-fd-card p-4">
      <div aria-hidden="true" className="mx-auto flex w-full max-w-2xl flex-col py-2 @2xl:px-2">
        {children}
      </div>
      <figcaption className="sr-only">{description}</figcaption>
    </figure>
  )
}

/** One box: an icon, a short name, and an optional real name in mono. */
export function Node({
  icon: Icon,
  title,
  detail,
  stack = false,
  className,
}: {
  icon: LucideIcon
  title: ReactNode
  /** The machine name (program, route, file). Rendered in mono. */
  detail?: ReactNode
  /** Icon above the text, centered. For cells in a 2 or 3 column row. */
  stack?: boolean
  className?: string
}) {
  return (
    <div
      data-slot="node"
      className={cn(
        "flex min-w-0 items-center gap-3 rounded-lg border border-fd-border bg-fd-background p-3",
        stack ? "flex-col justify-center gap-2 text-center" : "mx-auto w-full max-w-sm",
        className,
      )}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-fd-muted text-fd-foreground">
        <Icon aria-hidden="true" className="size-4" />
      </span>
      <span className={cn("flex min-w-0 flex-col gap-0.5", stack && "items-center")}>
        <span className="text-sm font-medium text-fd-foreground">{title}</span>
        {detail && (
          <span translate="no" className="font-mono text-xs break-words text-fd-muted-foreground">
            {detail}
          </span>
        )}
      </span>
    </div>
  )
}

/** A dashed region around boxes that belong together (a host, a folder). */
export function Group({
  icon: Icon,
  label,
  children,
  className,
}: {
  icon?: LucideIcon
  label: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex min-w-0 flex-col rounded-xl border border-dashed border-fd-border p-3 @2xl:p-4", className)}>
      <div className="mb-3 flex items-center gap-1.5 text-xs font-medium text-fd-muted-foreground">
        {Icon && <Icon aria-hidden="true" className="size-3.5 shrink-0" />}
        {label}
      </div>
      {children}
    </div>
  )
}

function Head() {
  return <span className="size-0 border-x-[5px] border-t-[6px] border-x-transparent border-t-fd-muted-foreground" />
}

/** A straight arrow down, with an optional label in the middle. */
export function Arrow({ label }: { label?: ReactNode }) {
  return (
    <div className="flex flex-col items-center">
      <span className="h-5 w-px bg-fd-muted-foreground" />
      {label && (
        <>
          <span className="px-2 py-1 text-center text-xs break-words text-fd-muted-foreground">{label}</span>
          <span className="h-2 w-px bg-fd-muted-foreground" />
        </>
      )}
      <Head />
    </div>
  )
}

const GRID_COLS: Record<number, string> = {
  2: "grid-cols-2",
  3: "grid-cols-3",
}

/** The line that ties the column centers together, under a row. */
function Bracket({ cols }: { cols: number }) {
  const inset = `calc((100% - ${cols - 1} * ${GAP}) / ${cols * 2})`
  return <span className="absolute top-0 h-px bg-fd-muted-foreground" style={{ left: inset, right: inset }} />
}

/** Columns that sit side by side and merge into one arrow. For inputs that all lead to the same place. */
export function Join({ label, children }: { label?: ReactNode; children: ReactNode[] }) {
  const cols = children.length
  return (
    <div className="flex flex-col">
      <div className={cn("grid", GRID_COLS[cols])} style={{ gap: GAP }}>
        {children.map((child, i) => (
          <div key={i} className="flex min-w-0 flex-col [&>[data-slot=node]]:flex-1">
            {child}
            <span className="mx-auto h-3 w-px shrink-0 bg-fd-muted-foreground" />
          </div>
        ))}
      </div>
      <div className="relative">
        <Bracket cols={cols} />
        <Arrow label={label} />
      </div>
    </div>
  )
}
