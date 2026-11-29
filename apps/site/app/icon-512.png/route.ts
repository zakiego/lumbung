import { iconResponse } from "@/lib/icons"

export const dynamic = "force-static"

export function GET() {
  return iconResponse("icon-512.png")
}
