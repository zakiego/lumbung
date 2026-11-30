---
title: Branches
description: Branches are full copies of a database you can change without touching the default branch. They never merge data back.
---

A branch is its own SQLite file: a full copy of another branch, or of a snapshot, at the moment you create it. Changes on a branch stay on that branch.

:::note

Branches don't merge data back. There is no merge.

:::

The flow Lumbung supports is:

1. Create a branch from the default branch.
2. Run your migration on the branch and test your app against it.
3. Run the same migration on the default branch.
4. Delete the branch.

Use the [schema diff](#schema-diff) between the two branches to confirm the migration did what you expected before step 3. Here is the flow with the CLI, trying an index on a branch of `app`:

```sh
lumbung branch create try-name-index --db app
lumbung query "CREATE INDEX users_name ON users(name)" --db app --branch try-name-index
lumbung branch diff try-name-index --db app
lumbung branch delete try-name-index --db app --yes
```

![The Branches tab with try-name-index picked. Its schema diff against main shows the added index users_name](/docs/screenshots/branches-light.png)
![The Branches tab with try-name-index picked. Its schema diff against main shows the added index users_name](/docs/screenshots/branches-dark.png)

## Creating a branch

A new branch copies its source with SQLite's online backup, inside one read transaction. Writers on the source keep going while the copy runs, and the copy holds exactly the transactions committed when it started: never half of one.

A branch can start from:

- any branch of the same database (the default when you name none), or
- a snapshot, which is how [restore](/docs/concepts/snapshots/#restore) works.

## Operations

| Operation | What it does | How |
|---|---|---|
| Rename | Changes the name. The id stays. | The dashboard, `PATCH` on the branch, or the SDK's `branches.update`. The CLI has no command for it. |
| Reset | Copies what the branch was made from again (its parent branch, or the snapshot it was restored from), throwing away the branch's changes. Fails with `parent_gone` if that branch or snapshot was deleted. | `lumbung branch reset` |
| Promote | Makes the branch the database's default, protects it and clears its expiry. The old default stays as an ordinary branch and keeps its own protection setting (`main` starts protected). | `lumbung branch promote` |
| Delete | Removes the branch and its file. | `lumbung branch delete` |
| Schema diff | Compares tables, columns, indexes, views and triggers with another branch. | `lumbung branch diff` |

A request that names no branch moves to the new default at once. A client that names a branch, such as a libSQL URL ending in `/main/`, keeps reading that branch. A branch that was once the default stays protected: turn that off in the dashboard, or with `PATCH` on the branch and `{"protected": false}`, before you delete it.

## Waiting for maintenance

Reset, delete and import replace or remove the branch's file, and promote changes which branch is the default, so all four wait for requests already running on the branch to finish. While one waits, new requests on that branch queue behind it for at most a few seconds at a time, then go through, so a long download can't take the branch offline. If the requests don't finish within two minutes, the operation fails with `busy` and nothing changes.

## Protected branches

A protected branch can't be deleted or reset. The default branch is always protected. Turn protection on for any branch you want to keep safe: `lumbung branch create --protected` protects a new branch. For an existing one use the dashboard, or `PATCH` on the branch with `{"protected": true}`.

## Expiry

A branch can expire after a number of days, which suits a branch per pull request: `lumbung branch create pr-128 --db app --expires-in-days 7`. An expired branch is deleted automatically unless it is protected.

## Schema diff

The diff reads each branch's schema and reports every table, index, view and trigger that was added, removed or changed. Changed tables list the columns added, removed or altered. Each change carries the DDL from both sides.
