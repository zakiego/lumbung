# Lumbung dashboard: design contract

The contract for the dashboard. Written before building, and the finish gate checks against it. Only for a product that has a dashboard.

## Audience and task

The team that runs the instance: an owner created at first-run setup, and the people they invite, each with a role per workspace (admin, member or read-only). There is no public sign-up.

Primary task: see a database and its branches, and connect to it.

## Shell

Built on ui-sdk components (ADR 0004). A workspace switcher, and a branch switcher in the database header. Inter for what people read, JetBrains Mono for what machines wrote (ids, SQL, tokens).

Pages (`PLAN.md` section 10):

- First-run setup (creates the owner), login, accept invite.
- Databases: list with size, branch count, last activity. Create. Trash with restore.
- Database, with a branch switcher in the header:
  - Overview: size, table count, request chart, connect snippets (SDK, CLI, curl, MCP) with copy buttons. The branch tree leads (`DESIGN.md`, 2026-11-14, Branch map), and numbers and connect follow.
  - Data: browse a table, filter, sort, paginate, edit a cell, insert and delete rows.
  - SQL: editor, results, history, the plan for a query.
  - Schema: tables, columns, indexes, DDL.
  - Branches: list, create, diff against parent, reset, promote, delete.
  - Snapshots: list, create, schedule, restore to a new branch.
  - Settings: rename, limits, import, export, delete.
- Tokens (a new token is shown once with the MCP URL), Members and invites, Audit log, Instance settings.

## Rules (counted at the finish gate)

- Destructive actions need a typed confirmation.
- Every list has empty, loading and error states.
- Run `break-ui` on anything that renders user data: long table names, a 300-column table, a 5 MB text cell, blobs, NULLs, zero rows.
- Branches don't merge data back, and the UI says so plainly.
