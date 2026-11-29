# Security policy

Lumbung keeps many databases and buckets on one server, so anything that lets one token reach data it wasn't granted matters most.

## Reporting a vulnerability

Please don't open a public issue. Report it privately through GitHub: go to the [Security tab](https://github.com/zakiego/lumbung/security/advisories/new) and choose "Report a vulnerability". Only the maintainer sees the report.

Include what you found, how to reproduce it, and what an attacker could do with it. A proof of concept helps but isn't required. Say which part it affects (engine, dashboard, CLI, SDK).

Test against your own local instance. Don't test against instances you don't run.

You'll get a reply within 7 days. Once a fix ships, the advisory is published with credit to you, unless you'd rather stay anonymous.

## Supported versions

Only the latest release gets security fixes. Until the first release is tagged, that's the latest commit on `main`. `lumbung version` prints the version you run.

## Scope

In scope:

- Anything that lets one token, workspace or database reach data it wasn't granted.
- Bypassing dashboard sign-in or roles.
- Escaping the SQL sandbox to touch other files.
- Exposing secrets.

The isolation rules are described in [Security model](apps/site/src/content/docs/docs/concepts/security-model.md).

Out of scope:

- Denial of service by sending lots of traffic to an instance.
- Issues that need an instance admin token to begin with.
