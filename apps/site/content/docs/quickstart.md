---
title: Quickstart
description: From nothing to a first query in five minutes, with Docker Compose and the lumbung CLI.
---

<!-- docs-test: fresh -->

You'll start Lumbung, create a SQLite database, query it and try a branch. You need Docker with Compose, git and curl, and Go to build the CLI. No Docker? [Install](/docs/install/#as-a-binary) gets to the same first query with two binaries.

## 1. Start Lumbung

<!-- docs-test: skip starts containers; the docs test runs the engine binary directly -->
```sh
git clone https://github.com/zakiego/lumbung.git
cd lumbung
docker compose up -d --build
```

The first run builds both images from source and takes a few minutes. Later starts take seconds. Check that the engine is up:

```sh
curl -s http://127.0.0.1:4870/health
```

```text
{"meta_version":6,"status":"ok","version":"dev"}
```

The engine listens on `http://127.0.0.1:4870` and the dashboard on `http://localhost:4871/app`, only on this machine. On first start the engine creates a service token: an admin token for the whole instance. You log in with it below.

## 2. Install the CLI and log in

<!-- docs-test: skip builds from source and reads the token inside the container -->
```sh
(cd apps/engine && go install ./cmd/lumbung)
export LUMBUNG_TOKEN=$(docker compose exec -T engine lumbungd service-token)
lumbung login --url http://127.0.0.1:4870
```

```text
Logged in to http://127.0.0.1:4870 as profile "default" (saved in <your config folder>/lumbung/config.json)
```

`lumbung login` reads the token from `LUMBUNG_TOKEN` and saves it with the URL in your config folder, readable only by you. The variable also serves the curl example below. If the shell says `lumbung: command not found`, add Go's bin folder to your `PATH`: `export PATH="$PATH:$(go env GOPATH)/bin"`.

## 3. Create a database and query it

```sh
lumbung db create app
lumbung query "CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT)" --db app
lumbung query "INSERT INTO users (email, name) VALUES (?, ?)" --db app --arg ana@example.com --arg Ana
lumbung query "SELECT id, email, name FROM users" --db app
```

```text
Created database app (db_1co3dcu0b94k0oxfi5ud)
OK, 0 rows changed (2ms)
OK, 1 row changed (1ms)
id  email            name
1   ana@example.com  Ana
1 row (1ms)
```

Your id and timings will differ. The same query over HTTP:

```sh
curl -s http://127.0.0.1:4870/v1/databases/app/query \
  -H "Authorization: Bearer $LUMBUNG_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"sql": "SELECT id, email, name FROM users"}'
```

```text
{"columns":[{"name":"id","decltype":"INTEGER"},{"name":"email","decltype":"TEXT"},{"name":"name","decltype":"TEXT"}],"rows":[[{"type":"integer","value":"1"},{"type":"text","value":"ana@example.com"},{"type":"text","value":"Ana"}]],"rows_affected":0,"last_insert_rowid":"0"}
```

Values come back typed, for example `{"type": "integer", "value": "1"}`; see [Value encoding](/docs/reference/value-encoding/).

## 4. Try a branch

A branch is a full copy of the database. Change the copy, compare it with `main`, and throw it away. `main` is never touched.

```sh
lumbung branch create try-name-index --db app
lumbung query "CREATE INDEX users_name ON users(name)" --db app --branch try-name-index
lumbung branch diff try-name-index --db app
```

```text
Created branch try-name-index (br_otl2t3o28ml2c5st0c17)
OK, 0 rows changed (2ms)
+ index users_name
    + CREATE INDEX users_name ON users(name)
```

The `+` means the branch has an index that `main` doesn't. `main` has no such index, only the one SQLite made for the unique `email`:

```sh
lumbung query "PRAGMA index_list(users)" --db app
```

```text
seq  name                      unique  origin  partial
0    sqlite_autoindex_users_1  1       u       0
1 row (1ms)
```

## 5. Open the dashboard

Open `http://localhost:4871/app`. The first visit asks for the service token (`echo "$LUMBUNG_TOKEN"` prints it), then your name, email and a password of at least 10 characters. Open `app`: the **Data** tab shows the row you inserted, and **Branches** shows `main` and `try-name-index`.

![The setup page a new dashboard opens with](/docs/screenshots/setup-light.png)
![The setup page a new dashboard opens with](/docs/screenshots/setup-dark.png)

:::note

Open the dashboard at `localhost`, not `127.0.0.1`. Sign-in is tied to the address in `LUMBUNG_DASHBOARD_URL`, which is `http://localhost:4871` in the shipped Compose file.

:::

## 6. Delete the branch

```sh
lumbung branch delete try-name-index --db app --yes
```

`app` stays: the guides after this use it. To stop Lumbung, run `docker compose stop` in the repository folder. Your data is kept, and `docker compose up -d` starts it again.

## Next

- [Use the dashboard](/docs/guides/dashboard/): set up the owner and look at `app` and its branches.
- [Connect from Node](/docs/guides/node/) with the TypeScript SDK.
- [Use the REST API](/docs/guides/rest/) with curl, from any language.
- [Tokens and scopes](/docs/concepts/tokens/): make a token for each app instead of using the service token.
- [Use from an AI agent](/docs/guides/ai-agents/): connect an agent over MCP.
- [Docker Compose](/docs/self-hosting/docker-compose/) for running it for real.
