import { Bot, HardDrive, LayoutDashboard, Server, SquareTerminal, Warehouse } from "lucide-react"
import type { ReactNode } from "react"

import { Arrow, Diagram, Group, Join, Node } from "./primitives"

// The docs diagrams. Labels stay short: the prose around each diagram carries
// the details. The MDX children are the text description, read by screen
// readers and kept in the Markdown copy of the page.

type Props = { children: ReactNode }

export function ArchitectureDiagram({ children }: Props) {
  return (
    <Diagram description={children}>
      <Join label="HTTP, one API">
        <Node stack icon={LayoutDashboard} title="Dashboard" detail="web app" />
        <Node stack icon={Bot} title="Apps and agents" detail="SDK, libSQL, MCP" />
        <Node stack icon={SquareTerminal} title="CLI" detail="lumbung" />
      </Join>
      <Group icon={Server} label="Your server">
        <Node icon={Warehouse} title="Engine" detail="lumbungd: /v1, /v1/s3, /libsql, /mcp, /health" />
        <Arrow />
        <Node icon={HardDrive} title="Data folder" detail="meta.db, one SQLite file per branch, bucket files" />
      </Group>
    </Diagram>
  )
}
