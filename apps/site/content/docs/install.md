---
title: Install
description: Run the engine with Docker or as a single binary, and install the lumbung CLI.
---

Lumbung is two Go programs from one module: `lumbungd`, the engine, and `lumbung`, the CLI. Each is a single file with nothing else to install. Docker gives you the engine and the dashboard in one command. The binary route needs only Go.

## Requirements

- A local disk for the data folder. SQLite's file locking doesn't work on network file systems.
- Linux or macOS. On Linux, kernel 3.15 or newer (for open file description locks).
- Memory: about 128 MiB per busy connection at most (`LUMBUNG_CONN_MAX_MEMORY`); an idle instance uses much less.
- Go, to build from source. You need the version in `apps/engine/go.mod`; an older Go downloads it on its own.

## Get the code

<!-- docs-test: skip clones the repository -->
```sh
git clone https://github.com/zakiego/lumbung.git
cd lumbung
```

## With Docker

<!-- docs-test: skip builds an image -->
```sh
docker compose up -d --build
```

The image runs as a non-root user, keeps its data in the `data` volume at `/data`, and has a built-in health check. The [Quickstart](/docs/quickstart/) goes from here to a first query, and [Docker Compose](/docs/self-hosting/docker-compose/) covers running it for real.

## As a binary

<!-- docs-test: skip builds from source -->
```sh
cd apps/engine
go build -o bin/ ./cmd/lumbungd ./cmd/lumbung
./bin/lumbungd
```

```text
{"time":"...","level":"INFO","msg":"lumbungd starting","version":"dev","data_dir":".../apps/engine/data"}
{"time":"...","level":"INFO","msg":"lumbungd listening","addr":"127.0.0.1:4870"}
```

With no settings at all the engine starts: it creates `./data`, `meta.db` and a service token, and listens on `127.0.0.1:4870`. Leave it running. In a second terminal, in the same folder, put both binaries on your `PATH`, export the service token and log in:

<!-- docs-test: skip builds from source -->
```sh
export PATH="$PWD/bin:$PATH"
export LUMBUNG_TOKEN=$(lumbungd service-token)
lumbung login --url http://127.0.0.1:4870
```

`lumbungd service-token` reads the token from the data folder, so run it where the engine runs, or with the same `LUMBUNG_DATA_DIR`. Your shell is now where step 2 of the Quickstart leaves it, so [continue at step 3](/docs/quickstart/#3-create-a-database-and-query-it). Step 5 needs the dashboard: start it with [The dashboard without Docker](#the-dashboard-without-docker) and open the address that section gives, or skip the step.

### On a server

<!-- docs-test: skip needs root -->
```sh
sudo mkdir -p /var/lib/lumbung
sudo chown "$(id -un)" /var/lib/lumbung
LUMBUNG_DATA_DIR=/var/lib/lumbung ./bin/lumbungd
```

Every setting is an environment variable; see [Configuration](/docs/reference/configuration/). Read the token with the same variable: `LUMBUNG_DATA_DIR=/var/lib/lumbung ./bin/lumbungd service-token`.

## The CLI on its own

<!-- docs-test: skip builds from source -->
```sh
go install github.com/zakiego/lumbung/apps/engine/cmd/lumbung@latest
```

`go install` puts `lumbung` in Go's bin folder. If the shell can't find it, add that folder to your `PATH`: `export PATH="$PATH:$(go env GOPATH)/bin"`. Then:

```sh
lumbung version
lumbung --help
```

A build from source reports `dev`.

## The dashboard without Docker

The dashboard is a Node server. Building it needs Node and pnpm, at the versions in the root `package.json`. Build it once from the repository root, then start it next to the engine:

<!-- docs-test: skip builds the dashboard -->
```sh
pnpm install
pnpm --filter @lumbung/client build
pnpm --filter @lumbung/dashboard build
cd apps/dashboard
NODE_ENV=production HOST=127.0.0.1 PORT=4871 \
  LUMBUNG_ENGINE_URL=http://127.0.0.1:4870 \
  LUMBUNG_PUBLIC_ENGINE_URL=http://127.0.0.1:4870 \
  LUMBUNG_SERVICE_TOKEN_FILE=../engine/data/secrets/service-token \
  LUMBUNG_DASHBOARD_URL=http://127.0.0.1:4871 \
  node .output/server/index.mjs
```

Open `http://127.0.0.1:4871/app`, the address in `LUMBUNG_DASHBOARD_URL`. `LUMBUNG_PUBLIC_ENGINE_URL` is the engine address the Connect tab puts in its snippets; without it they show the dashboard's own address. Its own data goes in `./data` here; set `LUMBUNG_DASHBOARD_DATA_DIR` to put it elsewhere. [Use the dashboard](/docs/guides/dashboard/) takes it from the setup page.
