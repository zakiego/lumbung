import type { createAgent } from "@ui-sdk/react/agent"

type Warning = { component?: string; message?: string }

/**
 * The last warning ui-sdk recorded, to compare before and after a render. The
 * test setup makes most warnings throw, but one raised from a timer throws
 * outside the test, so a test that cares asks here too.
 */
export function lastUiSdkWarning(): Warning | undefined {
  const history = (globalThis as unknown as Record<symbol, { warnings?: Warning[] } | undefined>)[Symbol.for("ui-sdk.devtools.history@1")]
  return history?.warnings?.at(-1)
}

/** Long enough for ui-sdk's deferred checks, like a tooltip trigger's name, to run. */
export const settle = () => new Promise((r) => setTimeout(r, 5))

/**
 * The ref of the one component labeled exactly `label`. An agent's lookup by
 * name also reads the text of the row a component sits in, so in a row that
 * holds an open dialog one name can match several components. A ref can't.
 */
export function refOf(agent: ReturnType<typeof createAgent>, label: string): string {
  const found = agent.snapshot().filter((e) => !e.offPage && e.label === label)
  if (found.length !== 1) throw new Error(`${found.length} components are labeled "${label}"`)
  return found[0]!.ref
}
