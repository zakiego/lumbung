---
title: What is Lumbung
description: A self-hosted server for many SQLite databases, each with branches.
---

Lumbung is a server you run yourself that holds many SQLite databases. Each database has branches: full copies you can change without touching the one your app uses.

SQLite is a file on one machine. Lumbung puts a server in front of many such files, so an app on another machine, a CI job or an AI agent can reach a database over HTTP with a token, and so you can copy, compare and restore a database while it keeps serving.

The files stay plain SQLite: you can download any branch as a SQLite file, or [import one](/docs/guides/import/) you already have.

![The Lumbung dashboard: a workspace with three databases, their size, requests and errors](../../../assets/docs/screenshots/overview-light.png)
![The Lumbung dashboard: a workspace with three databases, their size, requests and errors](../../../assets/docs/screenshots/overview-dark.png)

## Use it when

- You run several small apps and want their databases and files in one place, on a machine you control.
- You want to try a migration on a copy, read the schema diff, and only then run it for real.
- You want to give an app or an AI agent a database it can't reach out of: a token for one database, one branch or one workspace.
- You want a snapshot before a risky change, and a trash for what you delete by mistake.

## How the parts fit

```text
             browser                       apps, agents, CLI
                │                                  │
        ┌───────▼────────┐   REST + service   ┌────▼──────────────────────┐
        │   dashboard    │ ─────── token ───▶ │  lumbungd (engine)        │
        │    web app     │                    │  /v1 REST   /mcp   /libsql│
        │                │                    │  /v1/s3     /health       │
        └────────────────┘                    └────┬──────────────────────┘
                                                   │
                                     meta.db + one SQLite file per branch
                                     + object files, on local disk
```

- **Engine** (`lumbungd`): one program. It serves everything below and keeps its data in one folder: `meta.db` for its own records, one SQLite file per branch, and the files in your buckets.
- **Dashboard**: a web app that runs next to the engine and uses the same API you do.
- **CLI** (`lumbung`) and **SDK** (`@lumbung/client`): two more clients of that API.

## Ways in

You reach every database through:

- an [HTTP API](/docs/reference/rest-api/) under `/v1`
- the `@lumbung/client` [SDK](/docs/reference/sdk/) for TypeScript
- the [libSQL protocol](/docs/guides/libsql/), for `@libsql/client` and Drizzle
- the `lumbung` [CLI](/docs/reference/cli/)
- an [MCP endpoint](/docs/guides/ai-agents/) at `/mcp` for AI agents
- a [web dashboard](/docs/guides/dashboard/)

Files go in [buckets](/docs/concepts/buckets/), with an [S3-compatible API](/docs/reference/s3-api/).

## Words you'll meet

| Word | What it means |
|---|---|
| Instance | One running engine and its data folder. One instance is one team: there's no public sign-up and no billing. |
| [Workspace](/docs/concepts/workspaces/) | A space that owns databases, buckets and tokens. Every instance starts with one, `default`, and you can ignore workspaces until you need a second. |
| [Database](/docs/concepts/databases/) | A named SQLite database with one or more branches. |
| [Branch](/docs/concepts/branches/) | A full copy of a database. The default branch, `main` at first, is the one a request reaches when it names none. |
| [Snapshot](/docs/concepts/snapshots/) | A copy of one branch at one moment, restored as a new branch. |
| [Bucket](/docs/concepts/buckets/) | A folder of files (objects) with an S3-compatible API. |
| [Token](/docs/concepts/tokens/) | What a request shows to get in. It has a scope (what it reaches) and an access level (`read`, `write` or `admin`). |
| [Service token](/docs/concepts/tokens/#the-service-token) | The admin token the engine creates on first start. The dashboard uses it, and you use it to log in the first time. |

Next: the [Quickstart](/docs/quickstart/) gets you to a first query and a first branch.
