---
title: Use the REST API
description: Query a Lumbung database with curl or any HTTP client, run batches, read errors and create branches over plain JSON.
---

Every database answers plain JSON over HTTP, so any language with an HTTP client can use it. This is the Quickstart's query:

```sh
curl -s http://127.0.0.1:4870/v1/databases/app/query \
  -H "Authorization: Bearer $LUMBUNG_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"sql": "SELECT id, email, name FROM users"}'
```

```json
{"columns":[{"name":"id","decltype":"INTEGER"},{"name":"email","decltype":"TEXT"},{"name":"name","decltype":"TEXT"}],"rows":[[{"type":"integer","value":"1"},{"type":"text","value":"ana@example.com"},{"type":"text","value":"Ana"}]],"rows_affected":0,"last_insert_rowid":"0"}
```

Every request needs a token in `Authorization: Bearer`. [Tokens and scopes](/docs/concepts/tokens/) explains how to make one for an app.

## The URL

`/v1/databases/{db}/query` runs on the database's default branch. To pick a branch, name it: `/v1/databases/{db}/branches/{branch}/query`. Both `{db}` and `{branch}` take a name or an id.

```sh
curl -s http://127.0.0.1:4870/v1/databases/app/branches/main/query \
  -H "Authorization: Bearer $LUMBUNG_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"sql": "SELECT count(*) AS n FROM users"}'
```

## Parameters

Never paste values into the SQL text. Put them in `args` for `?` placeholders, in order:

```sh
curl -s http://127.0.0.1:4870/v1/databases/app/query \
  -H "Authorization: Bearer $LUMBUNG_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"sql": "INSERT INTO users (email, name) VALUES (?, ?)", "args": ["dewi@example.com", "Dewi"]}'
```

Or in `named` for `:name` placeholders, keyed with or without the colon:

```sh
curl -s http://127.0.0.1:4870/v1/databases/app/query \
  -H "Authorization: Bearer $LUMBUNG_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"sql": "INSERT INTO users (email, name) VALUES (:email, :name)", "named": {"email": "eko@example.com", "name": "Eko"}}'
```

A plain JSON string binds text and a whole number binds an integer. Blobs need the typed form in [Value encoding](/docs/reference/value-encoding/).

## Read the result

A result has four fields:

- `columns`: each column's name and declared type, once.
- `rows`: each row as an array in column order. Every value is typed, such as `{"type": "integer", "value": "1"}`. Integers are strings so all 64 bits survive.
- `rows_affected`: rows an `INSERT`, `UPDATE` or `DELETE` changed.
- `last_insert_rowid`: the rowid the statement inserted, as a string, or `"0"`.

To turn rows into plain objects, pipe the answer through `jq`:

```sh
curl -s http://127.0.0.1:4870/v1/databases/app/query \
  -H "Authorization: Bearer $LUMBUNG_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"sql": "SELECT id, email, name FROM users"}' \
  | jq -c '(.columns | map(.name)) as $names | .rows | map([$names, map(.value)] | transpose | map({key: .[0], value: .[1]}) | from_entries)'
```

```json
[{"id":"1","email":"ana@example.com","name":"Ana"},{"id":"2","email":"dewi@example.com","name":"Dewi"},{"id":"3","email":"eko@example.com","name":"Eko"}]
```

## Several statements in one transaction

Each request is one transaction. `POST .../batch` runs a list of `statements` in order, and either all of them take effect or none do. The answer has one result per statement in `results`.

```sh
curl -s http://127.0.0.1:4870/v1/databases/app/batch \
  -H "Authorization: Bearer $LUMBUNG_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"statements": [
        {"sql": "CREATE TABLE rest_tags (id INTEGER PRIMARY KEY, label TEXT NOT NULL)"},
        {"sql": "INSERT INTO rest_tags (label) VALUES (?)", "args": ["first"]}
      ]}'
```

For a schema migration that rebuilds a table, add `"migration": true`. Foreign keys aren't enforced during the batch, so dropping the old table doesn't fire `ON DELETE` actions, and every foreign key is checked once before the commit.

`BEGIN` and `COMMIT` aren't allowed over REST and answer `statement_denied`. For a transaction that stays open across several requests, use the [libSQL protocol](/docs/guides/libsql/).

## Read-only

`"read_only": true` runs the request on a read-only connection, even with a token that can write. A write then fails with `read_only`. It works on `query` and `batch`:

```sh
curl -s http://127.0.0.1:4870/v1/databases/app/query \
  -H "Authorization: Bearer $LUMBUNG_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"sql": "SELECT label FROM rest_tags", "read_only": true}'
```

## Errors

A failed request answers an HTTP error status and an `application/problem+json` body. Inserting an email that's already taken answers 409:

```sh
curl -s http://127.0.0.1:4870/v1/databases/app/query \
  -H "Authorization: Bearer $LUMBUNG_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"sql": "INSERT INTO users (email, name) VALUES (?, ?)", "args": ["ana@example.com", "Ana"]}' \
  || true
```

```text
{"type":"about:blank","title":"constraint failed","status":409,"code":"constraint_violation","detail":"sqlite3: constraint failed: UNIQUE constraint failed: users.email","request_id":"..."}
```

Match on `code`, not on `title` or `detail`. Codes are never renamed, and [Error codes](/docs/reference/error-codes/) lists them all. A `rate_limited` answer carries a `Retry-After` header with the seconds to wait. `busy` means another write held the branch too long, and the same request can be sent again.

## Lists

Endpoints that list things take `limit` (1 to 200, default 50) and `cursor`. They answer `data` and `next_cursor`, which is empty on the last page. Pass `next_cursor` back as `cursor` to get the next page:

```sh
page=$(curl -s "http://127.0.0.1:4870/v1/databases/app/branches?limit=1" \
  -H "Authorization: Bearer $LUMBUNG_TOKEN")
echo "$page" | jq -r '.data[].name'
cursor=$(echo "$page" | jq -r .next_cursor)
if [ -n "$cursor" ]; then
  curl -s "http://127.0.0.1:4870/v1/databases/app/branches?limit=1&cursor=$cursor" \
    -H "Authorization: Bearer $LUMBUNG_TOKEN"
fi
```

## Create things

Create requests take an `Idempotency-Key` header. You choose the key. A retry from the same token with the same key and the same body within 24 hours gets the first answer back instead of making a second branch, so a request lost to a timeout is safe to send again. A key names one create, so a new branch needs a new key: the sample below puts the time in it.

This makes a branch `rest-try`, takes a snapshot of it, and then deletes both, so the page leaves nothing behind:

```sh
curl -s http://127.0.0.1:4870/v1/databases/app/branches \
  -H "Authorization: Bearer $LUMBUNG_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: rest-try-$(date +%s)" \
  -d '{"name": "rest-try"}'

snapshot=$(curl -s http://127.0.0.1:4870/v1/databases/app/branches/rest-try/snapshots \
  -H "Authorization: Bearer $LUMBUNG_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"label": "before-cleanup"}' | jq -r .id)

curl -s -X DELETE "http://127.0.0.1:4870/v1/databases/app/snapshots/$snapshot" \
  -H "Authorization: Bearer $LUMBUNG_TOKEN"
curl -s -X DELETE http://127.0.0.1:4870/v1/databases/app/branches/rest-try \
  -H "Authorization: Bearer $LUMBUNG_TOKEN"
```

A snapshot outlives the branch it was taken from, which is why it's deleted on its own.

## Another workspace

A request acts in the token's workspace. An instance token names another one by putting `/v1/workspaces/{workspace}` in front of the path, as in `/v1/workspaces/default/databases/app/query`. See [Workspaces](/docs/concepts/workspaces/).

## From another language

Any HTTP client works the same way: a `POST` with a JSON body and the `Authorization` header. The engine serves its OpenAPI document at `/v1/openapi.json`, so a client generator can build typed bindings from it. [REST API](/docs/reference/rest-api/) lists every endpoint and field.
