---
title: Backups
description: Nightly backups with lumbungd backup, keeping copies off the machine, and testing a restore.
sidebar:
  order: 3
---

`lumbungd backup` makes a consistent copy while the engine runs; [Back up and restore](/docs/guides/backup-restore/) explains what it copies and how restore works. This page is about running it every night.

## Under Docker

Write backups to a folder on the host, mounted into the container:

```yaml
# compose.override.yaml
services:
  engine:
    volumes:
      - ./backups:/backups
```

<!-- docs-test: skip runs inside the container -->
```sh
docker compose exec -T engine lumbungd backup --to /backups --keep 14
```

Run that from cron on the host, for example at 03:00:

```text
0 3 * * * cd /srv/lumbung && docker compose exec -T engine lumbungd backup --to /backups --keep 14 >> /var/log/lumbung-backup.log 2>&1
```

The host folder must be writable by uid 65532, the user the image runs as.

## Off the machine

A backup on the same disk doesn't survive the disk. Copy each new backup somewhere else after it's made, with whatever you already use: `rclone`, `restic`, `rsync` to another machine. Backups hold your data, the service token and the key that encrypts S3 access key secrets, so encrypt them in transit and at rest. Object files are hard-linked between backups in one folder; copy tools that follow hard links copy each file once per backup, while `rsync -H` and `restic` keep the space savings.

## The dashboard's data

`lumbungd backup` covers the engine. People, their roles, invites and passkeys live in the dashboard's own volume, in `dashboard.db`. Copy it with the dashboard stopped, so the file is whole. The engine keeps serving:

<!-- docs-test: skip needs Docker Compose -->
```sh
mkdir -p dashboard-backups
docker compose stop dashboard
docker compose cp dashboard:/data ./dashboard-backups/$(date +%F)
docker compose start dashboard
```

Without this copy a restored instance still has every database, bucket and token. The dashboard opens its setup page again, and everyone has to be invited again. Copy this folder off the machine along with the engine's backups.

## Before an upgrade

```sh
lumbungd backup --to ./backups --meta-only
```

copies only `meta.db`, in a second. `meta.db` changes shape when a new version migrates it; a copy lets you roll back. See [Upgrades](/docs/self-hosting/upgrades/).

## Test a restore

A backup you haven't restored is a guess. Once after setting this up, and after big changes, restore the newest backup into a scratch folder and start a second engine on it. This runs on the host, with the `lumbungd` binary (see [Install](/docs/install/#as-a-binary)), against the host folder the backups land in, on a port nothing else uses:

<!-- docs-test: skip restores into a second engine; the Back up and restore page runs the restore itself -->
```sh
lumbungd restore --from ./backups --to /tmp/restore-check
LUMBUNG_DATA_DIR=/tmp/restore-check LUMBUNG_ADDR=127.0.0.1:4879 lumbungd &
curl -s http://127.0.0.1:4879/health
```

Then query a few tables and download a few objects against port 4879, stop that engine and delete the folder. The backup files belong to uid 65532, so run this as a user that can read them.
