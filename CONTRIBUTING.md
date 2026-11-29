# Contributing

Thanks for looking. Lumbung is a personal project with one maintainer, so small, focused pull requests get reviewed fastest. For anything bigger than a bug fix, open an issue first so we can agree on the approach.

## Setup

You need Node (version in `.nvmrc`), pnpm (version in `package.json`) and Go (version in `apps/engine/go.mod`, an older Go downloads it on first use).

```bash
pnpm install
pnpm dev:engine      # lumbungd on 127.0.0.1:4870
pnpm dev:site        # landing and docs on localhost:4872
```

## Before you open a PR

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm check:wording
bash scripts/check-style.sh
node scripts/release.ts check
```

CI runs the same checks. `AGENTS.md` lists every command, including the end-to-end test and the generators.

## Conventions

- Commits, branches, pull requests and changelog entries follow [docs/style/git.md](docs/style/git.md). In short: [Conventional Commits](https://www.conventionalcommits.org), one logical change per commit, and a change someone running Lumbung would notice adds one line under `## Unreleased` in `apps/site/src/content/docs/docs/changelog.md`.
- Text follows [docs/style/writing.md](docs/style/writing.md), code follows [docs/style/code.md](docs/style/code.md), and anything visible follows [docs/style/ui.md](docs/style/ui.md). `bash scripts/check-style.sh` checks the writing rules.
- `apps/engine/openapi.json`, the API reference pages and `packages/client/src/generated.ts` are generated. After changing an API handler, a setting or an error code, run `openapi:gen`, `docs:gen` and `sdk:gen` and commit the output.
- Docs ship with the feature, and code samples in the docs must pass `pnpm docs:test`.
- Describe Lumbung on its own terms. No comparisons to named hosted database products in code, docs, commits or PR text. `scripts/check-wording.sh` enforces it.
- The isolation tests (one database or workspace never reaches another) are never skipped or weakened.
- Don't put real names, phone numbers, emails or tokens in tests, fixtures or docs. Use placeholders that are plainly made up.

`AGENTS.md` has the full set of conventions.

## Security

Found a vulnerability? Don't open an issue or a pull request. Follow [SECURITY.md](SECURITY.md).

## Code of conduct

Taking part means following the [code of conduct](CODE_OF_CONDUCT.md).

## License

By contributing, you agree your work is released under the [MIT License](LICENSE).
