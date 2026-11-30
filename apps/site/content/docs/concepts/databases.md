---
title: Databases
description: What a database is in Lumbung, how it's named, and what happens when you delete one.
---

A database is a set of branches that share a name, and each branch is a plain SQLite file in the engine's data folder. The database lives in a [workspace](/docs/concepts/workspaces/), and its name is unique there: two workspaces can each have a database called `notes`. Every database starts with one branch, `main`, which is its default: requests that don't name a branch go there.

```sh
lumbung db create todo
lumbung db list
```

Clients never see file paths. They address a database by its name or its id:

A name is lowercase letters, digits and hyphens, starting with a letter or digit, up to 63 characters (`[a-z0-9][a-z0-9-]{0,62}`). Names can change.

An id is assigned by Lumbung, like `db_k3x9q2m7v4p8w1z6c5n0`. Ids never change.

## The SQL you can run

Statements run on SQLite itself, so the SQL is SQLite's, with JSON functions and FTS5 full-text search built in. `SELECT sqlite_version()` shows the version. A few statements are refused, like `ATTACH`, `VACUUM` and pragmas that aren't on the allowlist: the [Security model](/docs/concepts/security-model/) lists them and says why.

## Deleting and restoring

Deleting a database moves it to the trash. Its branches and snapshots stop answering at once, and its name is free to reuse. Until the trash retention passes (`LUMBUNG_TRASH_RETENTION`, 7 days by default) you can restore it, with its branches and snapshots as they were. If its old name was taken in the meantime, restore it under a new name. After the retention, the files are removed for good.

```sh
lumbung db delete todo --yes
lumbung db trash
lumbung db restore todo
```

```text
Moved todo to the trash. Restore it with `lumbung db restore db_k3x9q2m7v4p8w1z6c5n0` before 2026-12-07 19:56.
NAME  ID                       DELETED           PURGED AFTER
todo  db_k3x9q2m7v4p8w1z6c5n0  2026-11-30 19:56  2026-12-07 19:56
Restored todo (db_k3x9q2m7v4p8w1z6c5n0)
```

## Limits

An instance holds at most `LUMBUNG_MAX_DATABASES` databases (100 by default), counting the ones in the trash. A workspace can have a lower limit of its own. See [Limits](/docs/concepts/limits/).
