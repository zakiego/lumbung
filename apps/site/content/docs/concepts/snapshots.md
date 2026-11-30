---
title: Snapshots
description: Point-in-time copies of a branch, taken by hand or on a schedule, and restored as a new branch.
---

A snapshot is a copy of one branch at one moment, kept as its own file. Taking one doesn't block writers.

A snapshot lives in the data folder next to the branch, so it's an undo, not a backup. `lumbungd backup` doesn't copy snapshots. See [Back up and restore](/docs/guides/backup-restore/).

```sh
lumbung snapshot create --db app --label "before cleanup"
lumbung snapshot list --db app
```

## By hand

Take a snapshot by hand before anything risky. Manual snapshots are kept until you delete them.

## Schedules

A schedule takes snapshots of a branch on its own, for example every 6 hours. It has retention: keep the newest N scheduled snapshots, drop the ones older than a given age, or both.

```sh
curl -s -X PUT http://127.0.0.1:4870/v1/databases/app/branches/main/snapshot-schedule \
  -H "Authorization: Bearer $LUMBUNG_TOKEN" -H "Content-Type: application/json" \
  -d '{"every_minutes": 360, "keep_count": 28, "keep_days": 7}'
```

Setting a schedule needs admin access. The dashboard has the same on a database's **Snapshots** tab, and the SDK has `snapshots.schedule.set`. The CLI has no command for schedules or for deleting a snapshot yet.

![The Snapshots tab, with one snapshot taken by hand and the schedule](/docs/screenshots/snapshots-light.png)
![The Snapshots tab, with one snapshot taken by hand and the schedule](/docs/screenshots/snapshots-dark.png)

## Restore

Restoring never overwrites a branch. It always makes a new one from the snapshot. Check the new branch, then [promote](/docs/concepts/branches/#operations) it if it should become the default. That second step is always explicit.

```sh
SNAPSHOT=$(lumbung snapshot list --db app --json | jq -r '.[0].id')
lumbung snapshot restore "$SNAPSHOT" --db app --into check-restore
lumbung branch delete check-restore --db app --yes
```

The last line throws the copy away again.

## Snapshots and deleted branches

A snapshot outlives the branch it came from. Snapshots are listed per branch, so note a snapshot's id before you delete its branch: after that, `lumbung snapshot restore <id> --db <db> --into <name>` is the only way to reach it. An admin can also find the id in the audit log, in the `snapshot.create` entry.
