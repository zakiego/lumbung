import { markPath } from "@/lib/site"

// The granary mark, in the --mark color of the theme on the page.
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" fill="currentColor">
      <path d={markPath} />
    </svg>
  )
}
