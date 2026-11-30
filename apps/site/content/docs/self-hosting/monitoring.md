---
title: Monitoring
description: The health check, per-branch stats, the slow-query log, the audit log and the engine's logs.
---

What to watch on a running instance: health, per-branch stats, the audit log, the engine's logs and free disk.

## Health

`GET /health` needs no token. It answers 200 only when the engine can serve, and 503 otherwise, for example when `meta.db` is newer than the binary.

```sh
curl -s http://127.0.0.1:4870/health
```

Point your uptime checker at it. Under Docker, the image's health check uses the same endpoint. The dashboard has its own check at `/app/api/health`.

## Branch stats

Each branch counts queries, rows read and written, errors and query durations in one-minute buckets, kept for `LUMBUNG_STATS_RETENTION` (48 hours).

```sh
curl -s "http://127.0.0.1:4870/v1/databases/app/branches/main/stats?window=1h" \
  -H "Authorization: Bearer $LUMBUNG_TOKEN"
```

The answer has totals, p50, p95 and p99 durations, a series per minute (per 15 minutes for longer windows), the branch's size on disk, and its slow-query log: the newest 50 queries slower than `LUMBUNG_SLOW_QUERY` (1 second).

## Audit log

Every management action (creating, renaming and deleting databases, branches, snapshots, buckets, tokens and workspaces) is recorded with the token, the dashboard user when there is one, the result and the error code. A workspace's admins read its log:

```sh
curl -s "http://127.0.0.1:4870/v1/audit?limit=20" -H "Authorization: Bearer $LUMBUNG_TOKEN"
```

An instance admin reads every workspace's entries, and the actions that belong to no workspace, at `/v1/instance/audit`. The newest `LUMBUNG_AUDIT_MAX_ROWS` (100,000) entries are kept for each workspace, and for the instance's own actions.

## Logs

lumbungd writes JSON lines to standard error. Errors carry the request id that clients also get in `X-Request-Id` and in every error body, so a user's report leads straight to the log line.

A normal start logs `lumbungd starting` and then `lumbungd listening` with the address. An older binary on a newer `meta.db` logs `refusing to serve`.

Docker keeps container logs in files that grow without a limit unless you cap them. Add a `logging` block to each service in your override file:

```yaml
# compose.override.yaml
services:
  engine:
    logging:
      options:
        max-size: 10m
        max-file: "3"
```

## Disk

When the disk has less than `LUMBUNG_MIN_FREE_DISK` (2 GiB) free, the engine refuses to create databases, branches, snapshots and imports, and refuses object uploads. Past `LUMBUNG_MAX_INSTANCE_BYTES` it stops writes. Alert on free disk well above that threshold.

Also alert when the newest folder in your backups is more than a day old. Nothing else tells you the nightly stopped.
