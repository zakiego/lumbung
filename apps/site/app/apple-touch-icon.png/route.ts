import { iconResponse } from "@/lib/icons"

export const dynamic = "force-static"

export function GET() {
  return iconResponse("apple-touch-icon.png")
}
