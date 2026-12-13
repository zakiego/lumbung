---
title: Changelog
description: Every Lumbung release, newest first.
---

Lumbung uses [semantic versioning](https://semver.org). Each release is a git tag `vX.Y.Z` on `main`. `lumbung version` prints it.

- While the version starts with `0.`, a minor bump (`0.2.0`) adds features or changes behavior. A patch bump (`0.1.1`) only fixes things.
- From `1.0.0` on, a major bump means you have to do something when you upgrade, and the release notes say what.
- Each release groups its changes by feature. Changes that need action from you on upgrade come first, under "Breaking".
- Each entry ends with the PR that made it. The first release, `0.1.0`, sums up what existed before this changelog did, so its entries have no link.

## Unreleased

Nothing yet.

## 0.2.1 (2026-12-14)

### Self-hosting

- Fixed: the engine is built with Go 1.27.5, which fixes several net/http security issues in 1.27.4. ([#94](https://github.com/zakiego/lumbung/pull/94))

## 0.2.0 (2026-12-07)

### SDK and CLI

- Changed: the SDK refuses a string parameter with a lone surrogate with a `RangeError`, instead of storing U+FFFD. ([#86](https://github.com/zakiego/lumbung/pull/86))
- Changed: the SDK refuses `-2^63` as a JS number with a `RangeError`, like the rest of 2^53 to 2^63. ([#86](https://github.com/zakiego/lumbung/pull/86))
- Fixed: the SDK sends a `-0` parameter as `-0`, not `0`. ([#86](https://github.com/zakiego/lumbung/pull/86))
- Fixed: a column named `__proto__` is a key in the SDK's `result.rows`, not dropped. ([#86](https://github.com/zakiego/lumbung/pull/86))

## 0.1.0 (2026-12-04)

### Breaking

- Without a database, a bucket or grants, `POST /v1/tokens` (and `lumbung token create`) makes a workspace token in the request's workspace. It used to make an instance token.
- `GET /v1/audit` is the request's workspace. Read the log of the whole instance, and entries written before the upgrade, at `GET /v1/instance/audit`.
- Revoked tokens are removed after `LUMBUNG_TRASH_RETENTION`, the same retention that keeps deleted databases and workspaces in the trash. They were kept forever before.
- Instance tokens are made at `POST /v1/instance/tokens`. They and the service token are listed at `GET /v1/instance/tokens`, not in `GET /v1/tokens`.
- Database, bucket, token and audit bodies have a `workspace_id`, and a token's `scope` can be `workspace`. Update clients that read these fields.
- `LUMBUNG_AUDIT_MAX_ROWS` now applies to each workspace's entries. Check the value you set with that in mind.
- Existing tokens keep working. Instance tokens stay instance tokens and act in the default workspace on the usual URLs.
- Dashboard addresses are `/app/w/<workspace>/...`. The old ones open the same page in the default workspace.
- Dashboard members and read-only people keep their role, in the default workspace.
- Creating, renaming and deleting a database and reading the audit log take a workspace admin, where a member could before. Make admins of the people who need that.

### Databases

- Added: many SQLite databases on one server, each with branches.
- Added: a layered security model (authorizer, confined file access, read-only connections, limits), tested against an isolation table and a fuzz test.
- Added: branches can be created from a branch or snapshot, renamed, reset, promoted, protected and expired, and have a schema diff.
- Added: branch copies use SQLite's online backup, so writers keep going.
- Added: manual and scheduled snapshots with retention. Restoring one always makes a new branch.
- Added: deleted databases can be restored from the trash for 7 days.
- Added: import and download of SQLite files and SQL dumps.
- Added: stats per branch.
- Added: moving a database to another workspace. It takes an instance admin and revokes the tokens that reached it.
- Changed: the database list no longer tells a token limited to some branches about the branches it can't reach.
- Fixed: a statement that needs more memory than `LUMBUNG_CONN_MAX_MEMORY` fails with `memory_limit` and its connection is replaced. It used to be able to stop the engine.
- Fixed: many writes at once no longer fail with `instance_quota_exceeded` or `workspace_quota_exceeded` far under the quota. Each write used to reserve the whole branch size limit. ([#82](https://github.com/zakiego/lumbung/pull/82))

### Storage

- Added: moving a bucket to another workspace. It takes an instance admin and revokes the tokens that reached it.

### Workspaces

- Added: instance, database and branch tokens with read, write and admin access, expiry and rate limits.
- Added: an audit log.
- Added: workspaces own databases, buckets and tokens. Every instance has a `default` workspace, and an upgrade puts everything that exists into it.
- Added: a workspace token manages what is inside its workspace and can't tell that anything outside exists.
- Changed: database and bucket names are unique per workspace.
- Added: workspace tokens with read, write or admin access on everything in one workspace.
- Changed: a workspace admin token creates and deletes databases and buckets, which used to need an instance admin.
- Added: deleting a workspace moves it to the trash with everything in it, restorable for 7 days.
- Added: limits per workspace on databases, buckets, the bytes its databases and its buckets take, and live tokens.
- Changed: each workspace has its own audit log.

### API

- Added: a REST API under `/v1` with an OpenAPI document.
- Added: the REST API has typed values that never lose precision, problem+json errors with stable codes, cursor pagination and idempotency keys.
- Added: MCP at `/mcp` for AI agents, with annotated tools and results capped for a model's context.
- Added: the libSQL protocol at `/libsql/{db}/{branch}/`, so `@libsql/client` and Drizzle's libsql driver work against a branch by URL, including interactive transactions.
- Added: `/v1/workspaces/{workspace}/...` names a workspace on REST, the S3 API, the libSQL endpoint and MCP. URLs don't change for a workspace token.
- Added: MCP tools `get_workspace`, `delete_database`, `restore_database`, `delete_bucket`, `restore_snapshot` and `delete_snapshot`.
- Added: `get_playbook`, a read-only MCP tool that returns the operating rules for agents (token levels, query versus execute, branches, the trash, result caps and error codes), with a version hash.
- Changed: the MCP server instructions are short and point at `get_playbook` with the same version.
- Added: `GET /v1/databases/{db}/branches/{branch}/wait` (and `/v1/databases/{db}/wait` for the default branch) holds a request until the branch changes, for up to 60 seconds.
- Added: a wait answers with a cursor to pass to the next call, so a client that polled a table for new work can wait for writes instead.
- Added: only writes that changed rows or the schema, and resets, imports, promotions and deletes, end a wait.
- Added: a wait needs only read access, and waits don't show up as queries in a branch's stats.

### SDK and CLI

- Added: the TypeScript SDK `@lumbung/client` with a Drizzle adapter.
- Added: the `lumbung` CLI with migrations and a SQL shell.
- Added: `@lumbung/client` 0.2.0 has a `workspace` option, `client.workspaces`, `client.instance` and `move` on databases and buckets, with breaking changes listed in `packages/client/CHANGELOG.md`.
- Added: `client.wait(cursor?, { timeout, signal })` in the SDK, in the release after 0.2.0.
- Added: `lumbung workspace list|show|create|update|delete|restore|trash` in the CLI.
- Added: `--workspace` on the CLI, also set by `LUMBUNG_WORKSPACE` or saved by `lumbung login --workspace`.
- Added: `lumbung db move`, `lumbung bucket move` and `--instance` on the token commands.

### Dashboard

- Added: a workspace switcher, and a page per workspace for tokens, the audit log, the trash and settings (usage, limits, delete).
- Added: restoring deleted workspaces, and moving a database or a bucket to another workspace.
- Added: people get a role per workspace (admin, member or read-only) and see only the workspaces they have one in.
- Changed: the engine holds each person to their dashboard role, not only the dashboard.

### Self-hosting

- Added: `lumbungd backup` and `lumbungd restore`.

### Site

- Added: a guide to the REST API with curl, steps to restore a Docker install on a new machine, and four more dashboard screenshots. ([#75](https://github.com/zakiego/lumbung/pull/75))
- Changed: The landing page uses the shared header and footer, with a credit line. ([#62](https://github.com/zakiego/lumbung/pull/62))
- Changed: The landing page, its link preview and the first docs pages say up front that every branch is a plain SQLite file. ([#63](https://github.com/zakiego/lumbung/pull/63))
- Changed: The site runs on Next.js and Fumadocs, like the other projects. Page URLs, the Markdown copies and llms.txt stay the same. The sitemap is now /sitemap.xml. ([#64](https://github.com/zakiego/lumbung/pull/64))
- Changed: a new mark on the site, docs and dashboard: a round granary whose drum is a stack of database disks. ([#66](https://github.com/zakiego/lumbung/pull/66))
- Changed: the Configuration reference groups settings by area. ([#75](https://github.com/zakiego/lumbung/pull/75))
- Fixed: docs samples that failed when pages were followed in order, such as the binary install handing off to the Quickstart. ([#75](https://github.com/zakiego/lumbung/pull/75))
