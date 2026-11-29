# Lumbung site: design contract

The contract for `apps/site`: the landing page and the docs. Written before building, and the finish gate checks against it. The shared look is in `docs/style/ui.md`. This file only holds what is specific to Lumbung.

## Audience and task

People who run their own apps and agents and want SQLite databases on their own machine (`PLAN.md` section 1).

Primary task: see what Lumbung is in one screen, then go to the Quickstart (running instance to first query in under 5 minutes).

## Landing page shape

The section order is the one in `docs/style/ui.md`. For Lumbung (`apps/site/app/(home)/page.tsx`):

- Header: the mark and the name, then Docs, GitHub and, after a divider, the "Get started" pill.
- Hero: the headline and the sentence from `lib/site.ts`, one "Get started" pill to `/docs/quickstart/`, and the Orbit graph. From 1024px the graph sits beside the copy.
- Middle: six feature articles in a two-column grid, each with a graph or a code frame, a title, one sentence and a link to its docs page: Branches are SQLite files, Agents get their own branch, Works with libSQL clients, Files next to your data, Query from TypeScript, Runs on your machine.
- Closing: "Branch your first database in five minutes", with "Get started" (`/docs/quickstart/`) and "Read the docs" (`/docs/`).
- Footer: the shared links plus `llms.txt`.

## Content rules

- Lumbung is described on its own terms, with no comparison to a named hosted database product (`PLAN.md` section 2). `scripts/check-wording.sh` enforces it in CI.
- Every code sample in the docs is extracted and run against a live engine in CI (`scripts/docs-test`). A sample that can't run is marked and explained.
- API, CLI and configuration reference pages are generated from the code, never typed by hand.
- A link checker and the wording check run in CI.
- `llms.txt` and per-page Markdown are served for agents.
- Each page answers one question, leads with the working example, and uses real values that work against the quickstart instance.

## Look

Follows `docs/style/ui.md`. Specific to Lumbung:

- Mark: the round granary, a cone roof over a drum of two stacked disks on stilts (`markPath` in `lib/site.ts`, from `public/favicon.svg`), in cream `#e8e2cf` on dark and `#1f2a1f` on light.
- Hero visual: Orbit, branches and files circling main (`DESIGN.md`, 2026-11-15). Main is drawn solid and the orbit lines are dotted. No labels: icons say which moon is a branch and which is the bucket.
- Mono face: JetBrains Mono, to match the dashboard.
- Theme: the landing follows the docs' theme choice (next-themes, set from the docs' theme switch), else the system's, so it has a light mode (`app/layout.tsx`).

## Docs

- Start: What is Lumbung, Quickstart, Install.
- Concepts: Databases, Branches, Snapshots, Tokens and scopes, Limits, Security model.
- Guides: Connect from Node, from Workers, from Next.js. Use with Drizzle. Run migrations. A branch per pull request. Back up and restore. Import an existing SQLite file. Use from an AI agent.
- Reference: REST API (generated from OpenAPI), SDK, CLI (generated), MCP tools, Error codes, Configuration (every setting with default), Value encoding.
- Self-hosting: Docker Compose, Reverse proxy and TLS, Backups, Upgrades, Monitoring, Hardening.
- Troubleshooting, Changelog.

## Motion

- The Orbit loop is CSS only, so it runs before the island hydrates, and it has a pause control.
- The feature graphs play once, the first time all of one is clear of the fold.
- Reduced motion and no JS show the finished picture (`app/landing.css`).
