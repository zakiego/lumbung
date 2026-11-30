---
title: Troubleshooting
description: What common errors mean and what to do about them.
---

Every error has a stable `code` (see [Error codes](/docs/reference/error-codes/)) and a `request_id` that matches a line in the engine's log.

| You see | It means | Do this |
|---|---|---|
| `unauthorized` | The token is missing, mistyped, revoked or expired. | Check `Authorization: Bearer <token>`. `lumbung token list` shows expiry and last use. |
| `rate_limited` | Too many requests for this token, too many failed logins from this address, or more than 16 `wait` calls held open on one token. | Wait for `Retry-After`. Behind a proxy, set `LUMBUNG_CLIENT_IP_HEADER` and add the proxy to `LUMBUNG_TRUSTED_PROXIES`, so clients don't share one limit. |
| `forbidden` | The token is valid but its scope doesn't cover this. | Use a token with more access, or a database token instead of a branch token. See [Tokens and scopes](/docs/concepts/tokens/). |
| `database_not_found` for a database that exists | The token is scoped to another database; other databases look like they don't exist. | Use a token for this database. |
| `read_only` | A read token, or `read_only: true`, tried to write. | Use a write token. |
| `statement_denied` | The statement uses something Lumbung blocks: ATTACH, VACUUM, BEGIN/COMMIT, temp tables, a pragma off the allowlist. | Drop it. Each request is already a transaction; use a batch for several statements. See [Security model](/docs/concepts/security-model/). |
| `multiple_statements` | `query` got more than one statement. | Use `batch`, or `lumbung migrate` for a file. |
| `statement_timeout` | The statement ran past `LUMBUNG_STATEMENT_TIMEOUT`. | Add an index or a `LIMIT`; check the branch's slow-query log, in [branch stats](/docs/self-hosting/monitoring/#branch-stats) or on the database's page in the dashboard. |
| `result_too_large` | The result is past the row or byte cap. | Page with `LIMIT` and `OFFSET` or a keyset, or select fewer columns. |
| `branch_size_limit`, `instance_quota_exceeded` | The write would grow past a size limit. | Delete data (freed pages are reused), or raise the limit. |
| `insufficient_disk` | The disk has less free space than `LUMBUNG_MIN_FREE_DISK`. | Free disk space; delete old snapshots or empty the trash. |
| `busy` | The branch stayed locked past the busy timeout, or a reset, delete or import gave up after two minutes of waiting for requests on the branch to finish. | Retry. Long-running writes on the same branch queue behind each other. |
| `unavailable` from `/health` | The engine can't serve, usually because `meta.db` is newer than the binary after a rollback. | Run the newer version, or restore the `meta.db` backup. See [Upgrades](/docs/self-hosting/upgrades/). |
| `branch_protected` | Deleting, resetting or replacing a protected branch. | Unprotect it first, or import into a new branch and promote it. |
| `memory_limit` | A statement needed more memory than `LUMBUNG_CONN_MAX_MEMORY`. | Sort or group smaller values. See [Limits](/docs/concepts/limits/#per-statement). |
| `workspace_quota_exceeded`, `limit_reached` | The workspace is at one of its limits: bytes for `workspace_quota_exceeded`, a count (databases, buckets, tokens, multipart uploads) for `limit_reached`. | Delete something, or have an instance admin raise the limit. See [Workspaces](/docs/concepts/workspaces/#limits). |
| `workspace_not_found` for a workspace that exists | The token belongs to another workspace. | Use a token made in that workspace, or an instance token. |
| `bucket_not_found` for a bucket that exists | The token doesn't reach that bucket. | Use a token for this bucket, or a workspace token. |
| `no_access_key` | The token has no S3 access key. | Make a token with `--access-key`. |
| `parent_gone` | A reset found the branch or snapshot it was made from deleted. | Make a new branch. |
| `transaction_aborted`, `invalid_baton` | A libSQL transaction ended or timed out. | See [Use the libSQL client](/docs/guides/libsql/). |

## Setting up

A first setup fails in other ways, before any API error code. Under Docker, `docker compose logs engine` and `docker compose logs dashboard` show the messages from the engine and the dashboard.

| You see | It means | Do this |
|---|---|---|
| `Invalid origin` on sign-in or setup | The address in the browser isn't `LUMBUNG_DASHBOARD_URL`. | Set it to the address people open, with scheme and port and without `/app`, and restart the dashboard. `localhost` and `127.0.0.1` are different addresses. See [Reverse proxy and TLS](/docs/self-hosting/reverse-proxy/#set-the-public-address-first). |
| `That isn't this engine's service token.` | The token typed into setup isn't the one the engine has. | Print it again with `docker compose exec engine lumbungd service-token`. |
| `No service token. Set LUMBUNG_SERVICE_TOKEN, or LUMBUNG_SERVICE_TOKEN_FILE to the engine's secrets/service-token.` | The dashboard can't read the token file. | Point `LUMBUNG_SERVICE_TOKEN_FILE` at the engine's `secrets/service-token`, and run the engine and the dashboard as the same user. |
| A passkey stopped working | `LUMBUNG_DASHBOARD_URL` changed, and a passkey belongs to its hostname. | Sign in with the password and add the passkey again. |
| 404 from a libSQL client or MCP behind a proxy | The proxy doesn't send those paths to the engine. | Send `/v1`, `/libsql`, `/mcp` and `/health` to the engine. See [Paths](/docs/self-hosting/reverse-proxy/#paths). |
| Presigned URLs start with `http://` | The engine doesn't trust the proxy's `X-Forwarded-Proto`. | Put the proxy's address in `LUMBUNG_TRUSTED_PROXIES`. |
| `the data folder is in use by another lumbungd or restore` | Two processes opened one data folder. | Stop the other one. |
| `restore: ... isn't empty; restore into a new folder` | A full restore only goes into an empty folder. | Restore into a new folder or a new volume. See [Restore on a new machine](/docs/self-hosting/backups/#restore-on-a-new-machine). |
| The engine container keeps restarting and its log says `config: LUMBUNG_...` | A setting has a value the engine can't read. | Fix the value the log names. |
| `permission denied` from `lumbungd backup` under Docker | The host folder isn't writable by uid 65532, the user the image runs as. | Run `sudo chown 65532:65532 backups`. |

## The shell says "jq: command not found"

A few samples read JSON with `jq` (on the Snapshots, Workspaces and Back up and restore pages). Install it with your package manager.

## The CLI says "not logged in"

Run `lumbung login --url <engine URL>`, or set `LUMBUNG_URL` and `LUMBUNG_TOKEN`. If you pass `--url` for a different instance, pass its token too: the saved token only goes to the saved URL.

## The shell says "lumbung: command not found"

`go install` puts `lumbung` in Go's bin folder, which a fresh Go setup doesn't add to your `PATH`. Add it: `export PATH="$PATH:$(go env GOPATH)/bin"`.

## lumbungd says "no service token yet" while the engine is running

`lumbungd service-token` looks in `LUMBUNG_DATA_DIR`, `./data` by default. Run it in the folder the engine was started in, or with the same `LUMBUNG_DATA_DIR`. Under Docker: `docker compose exec engine lumbungd service-token`.

## A migration failed halfway

It didn't: each migration file runs in one transaction, so a failing file changes nothing. Fix the file and run `lumbung migrate apply` again. Files that ran before it stay applied.

## Deleted a database by mistake

It's in the trash until `LUMBUNG_TRASH_RETENTION` (7 days) passes:

```sh
lumbung db trash
```

Then `lumbung db restore <name or id>`.

## Still stuck?

Open an issue at https://github.com/zakiego/lumbung/issues with the `request_id`.
