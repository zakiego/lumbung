# AGENTS.md

Lumbung: a self-hosted SQLite database platform with branches, an HTTP API, MCP, a CLI and a dashboard. `PLAN.md` is the source of truth for scope and behavior. Read the section you're working on before writing code.

## Layout

```
apps/engine      Go module: cmd/lumbungd (server), cmd/lumbung (CLI)
apps/dashboard   TanStack Start (Nitro) + ui-sdk + Better Auth, a client of the engine API
apps/site        Next.js + Fumadocs, a static build: landing and docs (Cloudflare Pages)
apps/edge        Cloudflare Worker that routes our public hostname
packages/client  @lumbung/client TypeScript SDK and Drizzle adapter
examples/        Runnable examples, tested in CI (drizzle: drizzle-kit + lumbung migrate; libsql: @libsql/client and drizzle-orm/libsql)
docs/adr         Decision records
ops/             Our own deployment files and notes
scripts/         CI helpers, worktree setup, wording check, docs tests
skills/lumbung   Agent skill (SKILL.md) for connecting an app or agent to an instance; update it with API, CLI or SDK changes
.agents/skills   Repo workflow skills: changelog, release, PR (.claude/skills links here)
```

## Rules

- Lumbung is described on its own terms. No "clone of", no "alternative to", no comparison to a named hosted database product in any repo text, commit or PR. `scripts/check-wording.sh` runs in CI.
- Nothing in the product depends on our hostnames or accounts. Deployment specifics go in `ops/`.
- The isolation tests in PLAN 6.2 are never skipped, weakened or marked flaky. A failing one blocks everything.
- `apps/engine/openapi.json` is generated. Never edit it by hand. The SDK types and the API reference come from it.
- Docs ship with the feature. Code samples in docs must pass `scripts/docs-test`.
- Never type a tool or package version from memory. Use what `go version`, `node --version` and `pnpm --version` print, add dependencies with `go get` and `pnpm add`, and check current docs (Context7) before writing config.
- One heavy process at a time: installs, builds, Go tests, typechecks and Docker builds run one after another.
- English only in code, comments, commits and docs. No em dashes anywhere.
- Conventional Commits, one logical change per commit, tests passing at every commit.
- The shell hook blocks any Bash command whose text contains `.env`. Write such files with the Write or Edit tools.

## Commands

Run from the repo root. pnpm drives everything, including the Go module (`apps/engine/package.json` wraps the `go` commands), and root scripts run one package at a time.

```bash
pnpm install                          # TS dependencies (Go fetches its own on first build)
pnpm dev:engine                       # lumbungd on 127.0.0.1:4870 (scripts/dev.sh)
pnpm dev:site                         # landing and docs on localhost:4872
pnpm test                             # every package: Go tests with -race, TS tests (SDK tests build and start a real lumbungd)
pnpm typecheck                        # go vet and tsc in every TS package
pnpm lint                             # gofmt, go vet, staticcheck
pnpm build                            # engine binaries in apps/engine/bin, site in apps/site/out
pnpm check:wording                    # the wording rule (CI runs it with its self-test)
pnpm check:style                      # the writing rules in docs/style/writing.md (CI runs it with its self-test)
node scripts/release.ts check         # the changelog and the root package.json version agree
node scripts/release.ts suggest       # which bump Unreleased calls for, and the next version
node scripts/release.ts open <bump>   # cut a release on release/vX.Y.Z and push it (the release skill runs this)
pnpm e2e                              # end-to-end test (PLAN 13): builds lumbungd and the dashboard, boots both on free ports, walks setup to MCP (build the SDK first; E2E_SKIP_BUILD=1 reuses the dashboard build)
pnpm screenshots                      # retake the docs screenshots: a throwaway lumbungd and dashboard with made-up data, captured with agent-browser into apps/site/public/docs/screenshots (not in CI; SHOTS=a,b retakes only those)
pnpm proof:workspaces                 # workspace isolation through MCP (mcporter when installed), REST, libSQL and S3, against a fresh local lumbungd (PLAN 17)
pnpm rehearse:upgrade                 # the upgrade to workspaces on a local copy: an engine from before them, migration 6, the ops/README.md steps, backup and restore
pnpm --filter @lumbung/engine vulncheck   # govulncheck
pnpm --filter @lumbung/engine openapi:gen # regenerate apps/engine/openapi.json from the handlers
pnpm --filter @lumbung/engine docs:gen    # regenerate the configuration, error code and REST API reference pages
pnpm --filter @lumbung/engine sdk:gen     # regenerate packages/client/src/generated.ts from openapi.json
```

After adding or changing an MCP tool, update `apps/engine/internal/api/playbook.md`, the rules `get_playbook` serves: `TestMCPPlaybook` fails when a tool isn't in it, and its version moves on its own.

After changing an API handler, a setting or an error code, run `openapi:gen`, then `docs:gen` and `sdk:gen`, and commit the results: CI fails when either differs from a fresh generation. API tests compare error bodies with `apps/engine/internal/api/testdata/golden`; rewrite them with `go test ./internal/api/ -update` only when a change to an error is intended.

Inside `apps/engine` the plain Go commands work too: `go test -race ./...`, `go tool staticcheck ./...`, `go tool govulncheck ./...`. `go.mod` pins Go 1.27.4 (ADR 0002); an older local Go downloads it on first use.

Dev ports: engine 4870, dashboard 4871, site 4872 in the main checkout. A linked worktree gets its own block of three in 4900-4998, picked from its path by `scripts/dev.sh`, which prints the URL first.

T3 worktrees: `scripts/setup-worktree.sh` copies gitignored env files from the main checkout and installs pnpm and Go dependencies. `scripts/clean-worktree.sh` deletes dependencies and build output in a settled worktree and refuses to run in the main checkout. Actions in `t3.json` only take effect after importing them in Settings > Projects > Actions (already done for this project).

## Versions and changelog

- SemVer. The version lives only in the root `package.json` `"version"`. It is `0.0.0` until the first release, which is `0.1.0`.
- The changelog is `apps/site/content/docs/changelog.md` (https://lumbung.zakiego.com/docs/changelog/). Every user-visible PR adds one short line under `## Unreleased` in the same PR, ending with its PR link once the PR is open. `node scripts/release.ts check` fails when the changelog and the version disagree.
- A release is a PR from `release/vX.Y.Z`, opened with `node scripts/release.ts open <bump>`. Merging it is the maintainer's yes, and `node scripts/release.ts tag-merged` tags it after. Other PRs never bump the version. Never bump it by hand.
- `docs/style/git.md` has the full rules.

## Style

- `docs/style/writing.md`: every piece of text. `bash scripts/check-style.sh` checks it.
- `docs/style/code.md`: every code change.
- `docs/style/ui.md`: the public site's shared look.
- `docs/style/git.md`: branches, commits, pull requests, changelog entries and releases.
- `PRODUCT.md`, `DESIGN.md`, `docs/site-contract.md`, `docs/ui-contract.md`: what is specific to this product.

In this repo:

- The wording rule: Lumbung is described on its own terms, with no comparison to a named hosted database product (PLAN.md section 2). `scripts/check-wording.sh` enforces it in CI.
- Docs pages live in `apps/site/content/docs`. Each folder's `meta.json` sets the sidebar order. Guides sit in a group folder such as `guides/(connect)/`, which shapes the sidebar but not the URL. Screenshots are in `apps/site/public/docs/screenshots` and pages link them as `/docs/screenshots/<name>.png`.
- `skills/lumbung` is the product's skill for people connecting an app or agent to an instance, not a repo workflow. Update it with API, CLI or SDK changes.

## Skills

Repo workflows live in `.agents/skills/` (`.claude/skills` links there). Use them instead of improvising:

- `lumbung-changelog`: add an Unreleased entry for a user-visible change.
- `lumbung-release`: tag the merged release, open the next release PR.
- `lumbung-pr`: checks and conventions before opening a PR against `main`.
