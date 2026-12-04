import { cleanup, configure } from "@testing-library/react"
import { afterEach } from "vitest"

declare global {
  var __UI_SDK_STRICT__: boolean | undefined
}
globalThis.__UI_SDK_STRICT__ = true

// jsdom gaps ui-sdk's popups need. Assigned, not ??=: jsdom has some of these
// without the parts that matter.
HTMLElement.prototype.showPopover = function () {}
HTMLElement.prototype.hidePopover = function () {}
Element.prototype.getAnimations = () => []
Element.prototype.scrollIntoView = function () {}
Element.prototype.checkVisibility = () => true
Element.prototype.getClientRects = () => [] as unknown as DOMRectList
document.elementFromPoint = () => null
document.elementsFromPoint = () => []
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
document.head.append(
  Object.assign(document.createElement("style"), {
    textContent: "[popover] { display: block !important }",
  }),
)

// ui-sdk copies messages into a hidden live region 100ms after they show, so a
// text query could find the field error twice depending on how fast the runner
// is. Text queries skip the region; tests that check an announcement use
// getByRole("status"). The region outlives cleanup, so it goes too, or one
// test's announcement would still be there in the next.
configure({ defaultIgnore: "script, style, [data-ui-sdk-announcer]" })

afterEach(() => {
  cleanup()
  for (const region of document.querySelectorAll("[data-ui-sdk-announcer]")) region.remove()
})
