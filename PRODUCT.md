# Lumbung

Self-hosted SQLite databases with branches. One server holds many databases, and you reach them through an HTTP API, a TypeScript SDK, the libSQL protocol, a CLI, an MCP endpoint for AI agents, and a web dashboard.

## Users

- Us first: one instance on our own home server, used by our own apps and agents.
- Later, anyone who clones the repo and runs it on their own machine. So nothing in the product may depend on our hostnames, our tunnel or our accounts.

No public sign-up, no billing, no multi-org tenancy. One instance is one team. Workspaces separate that team's apps and agents from each other; they aren't organizations.

## Surfaces

- Dashboard (`apps/dashboard`, TanStack Start, ui-sdk and Better Auth): a client of the engine API. See `docs/ui-contract.md`.
- Public site (`apps/site`): the landing page at `/` and the docs under `/docs`. See `docs/site-contract.md`.
- Engine (`apps/engine`, `lumbungd`): REST under `/v1`, `/mcp`, `/libsql`, the S3 API and `/health`.
- CLI (`lumbung`, from `apps/engine/cmd/lumbung`).
- SDK (`packages/client`): `@lumbung/client` and its Drizzle adapter.
- Agent skill (`skills/lumbung`): connecting an app or agent to an instance.

## Product truth

- The engine works without the dashboard. Everything the dashboard does goes through the public REST API.
- The browser never talks to the engine. Dashboard server functions call it with a service token and pass the acting user for the audit log.
- A read-only member is enforced by the engine opening a read-only connection, never by the dashboard inspecting SQL.
- Every database starts with a default branch named `main`. The default branch is always protected.
- Branches do not merge data back. The supported flow is: branch, test a migration on the branch, then apply the same migration to the default branch.
- Restore never overwrites in place. It creates a new branch from the snapshot. Promoting it is a separate, explicit step.
- Deleting a database is a soft delete into `trash/` with a retention period, and can be undone until purge.
- Only a SHA-256 hash of a token is stored. The full token is shown once.

## Visual authority

The dashboard uses ui-sdk components, Inter for what people read and JetBrains Mono for what machines wrote (ids, SQL, tokens), self-hosted because the dashboard runs on a private network (`apps/dashboard/src/styles/app.css`). The public site follows `docs/style/ui.md`. See `docs/ui-contract.md` and `docs/site-contract.md` for the build contracts.
