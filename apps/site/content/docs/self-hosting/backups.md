---
title: Backups
description: Nightly backups with lumbungd backup, keeping copies off the machine, and testing a restore.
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

Make the folder, give it to the user the image runs as, and recreate the engine so it gets the mount. Without the `chown`, Docker makes the folder as root and the backup fails with `permission denied`:

<!-- docs-test: skip needs Docker Compose -->
```sh
mkdir -p backups
sudo chown 65532:65532 backups    # the user the image runs as
docker compose up -d              # recreates the engine with the mount
```

<!-- docs-test: skip runs inside the container -->
```sh
docker compose exec -T engine lumbungd backup --to /backups --keep 14
```

Run that from cron on the host, in the folder you cloned into (here `/srv/lumbung`), for example at 03:00:

```text
0 3 * * * cd /srv/lumbung && docker compose exec -T engine lumbungd backup --to /backups --keep 14 >> /var/log/lumbung-backup.log 2>&1
```

This copies each database's default branch and every object. Other branches are left out unless you add `--all-branches`. Snapshots and databases in the trash are never in a backup, so a restored instance has neither.

## Off the machine

A backup on the same disk doesn't survive the disk. Copy each new backup somewhere else after it's made, with whatever you already use: `rclone`, `restic`, `rsync` to another machine. Backups hold your data, the service token and the key that encrypts S3 access key secrets, so encrypt them in transit and at rest. Object files are hard-linked between backups in one folder; copy tools that follow hard links copy each file once per backup, while `rsync -H` and `restic` keep the space savings.

## The dashboard's data

`lumbungd backup` covers the engine. People, their roles, invites and passkeys live in the dashboard's own volume: `dashboard.db`, and `secrets/auth-secret`, the key that signs sessions. Keep the copy as private as the engine's backups. If you set `LUMBUNG_AUTH_SECRET`, the key isn't in the volume: keep it with your other secrets. Copy the volume with the dashboard stopped, so `dashboard.db` is whole. The engine keeps serving:

<!-- docs-test: skip needs Docker Compose -->
```sh
mkdir -p dashboard-backups
docker compose stop dashboard
docker compose cp dashboard:/data ./dashboard-backups/$(date +%F-%H%M)
docker compose start dashboard
```

Without this copy a restored instance still has every database, bucket and token. The dashboard opens its setup page again, and everyone has to be invited again. Copy this folder off the machine along with the engine's backups.

## Restore on a new machine

Clone the repository, copy your engine backups into `./backups` and your dashboard copy into `./dashboard-backups`, and restore before the first start. A restore only goes into an empty volume, so it has to run before the engine starts on it. The volumes are named `lumbung_data` and `lumbung_dashboard`.

1. Give the backup files to the user the image runs as, and build:

   <!-- docs-test: skip needs Docker Compose -->
   ```sh
   sudo chown -R 65532:65532 backups
   docker compose build
   ```

2. Restore the engine into its volume:

   <!-- docs-test: skip needs Docker Compose -->
   ```sh
   docker compose run --rm -v "$PWD/backups:/backups:ro" engine restore --from /backups --to /data
   ```

3. Put the dashboard's files back. Its image has no shell, so a small helper image does the copy. Use the name of your copy's folder in place of `2026-11-30-0330`:

   <!-- docs-test: skip needs Docker Compose -->
   ```sh
   docker compose create dashboard
   docker run --rm -v lumbung_dashboard:/data -v "$PWD/dashboard-backups/2026-11-30-0330:/src:ro" alpine \
     sh -c 'cp -a /src/. /data/ && chown -R 65532:65532 /data'
   ```

4. Start both:

   <!-- docs-test: skip needs Docker Compose -->
   ```sh
   docker compose up -d
   ```

A generated service token comes back with the engine's restore, so the dashboard finds it again and your saved CLI login still works. The dashboard opens its sign-in page, not setup.

To restore over an instance that already ran, stop it and remove its volumes first, with `docker compose down` and then `docker volume rm lumbung_data lumbung_dashboard`. That deletes the current data, so be sure the backup is the one you want.

## Before an upgrade

```sh
lumbungd backup --to ./backups --meta-only
```

copies `meta.db` and the service token, in a second. `meta.db` changes shape when a new version migrates it; a copy lets you roll back. See [Upgrades](/docs/self-hosting/upgrades/).

## Test a restore

A backup you haven't restored is a guess. Once after setting this up, and after big changes, restore the newest backup into a scratch folder and start a second engine on it. This runs on the host, with the `lumbungd` binary (see [Install](/docs/install/#as-a-binary)), against the host folder the backups land in, on a port nothing else uses:

<!-- docs-test: skip restores into a second engine; the Back up and restore page runs the restore itself -->
```sh
lumbungd restore --from ./backups --to /tmp/restore-check
LUMBUNG_DATA_DIR=/tmp/restore-check LUMBUNG_ADDR=127.0.0.1:4879 lumbungd &
curl -s http://127.0.0.1:4879/health
```

Under Docker you don't need the binary on the host: the engine image you already built does the same. The scratch folder has to belong to uid 65532, the user the image runs as:

<!-- docs-test: skip needs Docker Compose -->
```sh
mkdir /tmp/restore-check && sudo chown 65532:65532 /tmp/restore-check
docker run --rm -v "$PWD/backups:/backups:ro" -v /tmp/restore-check:/data lumbung-engine:latest restore --from /backups --to /data
docker run -d --name restore-check -p 127.0.0.1:4879:4870 -v /tmp/restore-check:/data lumbung-engine:latest
curl -s http://127.0.0.1:4879/health
```

Then query a few tables and download a few objects against port 4879. Your saved CLI login points at your real instance, so give the CLI the second engine's address and token:

<!-- docs-test: skip needs the second engine from above -->
```sh
LUMBUNG_URL=http://127.0.0.1:4879 LUMBUNG_TOKEN=$(docker exec restore-check lumbungd service-token) lumbung db list
```

On a binary install, use `lumbungd service-token` with `LUMBUNG_DATA_DIR=/tmp/restore-check` for the token. When you're done, stop that engine (`docker rm -f restore-check` under Docker) and delete the folder. The backup files belong to uid 65532, so run this as a user that can read them.
