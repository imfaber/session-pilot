# Contributing to SessionPilot

Thanks for taking the time to contribute. This document covers the workflow, the
quality gates, and the licensing terms. For the architecture and coding rules,
read [`AGENTS.md`](./AGENTS.md) first — it is the contract every change is
reviewed against.

## Before you start

- **Bugs and small fixes:** open an issue or a pull request directly.
- **Larger changes:** open an issue first so we can agree on the approach. Anything
  that touches the credit ledger, recovery cascade, scheduling math, or tenant
  scoping needs a design discussion before code.
- **Security issues:** do **not** open a public issue. Report privately through
  GitHub Security Advisories on this repository.

## Development setup

Requirements: Node `>= 20.11`, Docker with Compose, and PostgreSQL (there is no
embedded database and no demo mode — the API refuses to boot without
`DATABASE_URL`).

```bash
docker compose up -d db         # PostgreSQL 16 on :5432, creates sessionpilot_test too
export DATABASE_URL=postgres://sessionpilot:sessionpilot@localhost:5432/sessionpilot
npm install
npm run dev                     # API on :4000, Next dev server on :3000
```

If Node is managed by nvm and your shell is non-interactive:

```bash
export PATH="$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node" | tail -1)/bin:$PATH"
```

## Quality gates

Every pull request must pass all four:

```bash
npm run typecheck
npm run build
export TEST_DATABASE_URL=postgres://sessionpilot:sessionpilot@localhost:5432/sessionpilot_test
npm test
docker compose --profile test run --rm test   # same suite, in Docker
```

`npm test` **truncates** `TEST_DATABASE_URL` between cases. Never point it at a
database you care about.

## What a good change looks like

- Route handlers stay thin: validate with Zod, take `authOf(request)`, call a
  service, return a DTO.
- Every tenant-scoped query constrains `tenant_id`. Cross-tenant IDs return `404`.
- Raw SQL is parameterized (`$1`, `$2`).
- Multi-statement business changes run in `db.transaction(...)`; preserve the
  `FOR UPDATE` / SERIALIZABLE behaviour on recovery claims.
- Outbound messages and jobs are enqueued in the same transaction as the state
  change.
- Schema changes are **new numbered migrations** in `apps/api/src/db/migrations`.
  Never rewrite an applied migration.
- Add a test for every bug fix and every new business rule. Test behaviour, not
  implementation.
- No demo surface: PGlite, `DEMO_MODE`, `/demo/*` routes and auto-seeding were
  removed on purpose and will not be merged back.

## Licensing of contributions

SessionPilot is open source under the **GNU Affero General Public License,
version 3 only** (`AGPL-3.0-only`), and is also offered under a separate
commercial license. Keeping those two options available requires that the
project holds sufficient rights in every contribution — that is why we ask for a
CLA.

By submitting a pull request you agree to the [Contributor License Agreement](./CLA.md).

- **Individuals:** add the sign-off block from `CLA.md` to your first pull request
  description (name, GitHub handle, email, date).
- **Contributing for an employer:** the employer must sign as the *Entity* — the
  grant covers work you do within the scope of your employment.
- **Prior art:** if your contribution includes code you did not write, say so in
  the pull request and include its license. We cannot accept contributions that
  we could not relicense.
- **No sign-off, no merge.** This is the one review comment we cannot waive.

## Trademarks

The AGPL covers the source code, not the name. "SessionPilot" and its logo are
trademarks of the project owner; forks and self-hosted deployments must not imply
endorsement by, or affiliation with, the upstream project.

## Third-party dependencies

New dependencies must be license-compatible with AGPL-3.0-only (MIT, ISC,
Apache-2.0, BSD, MPL-2.0 and LGPL are fine in the roles we use them; GPL-incompatible
or "source-available" licenses are not). After changing dependencies, regenerate
the notices file:

```bash
npm run licenses
```

and commit the updated `THIRD_PARTY_NOTICES.md`.
