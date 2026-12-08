# AGENTS.md

Guidance for AI coding agents (and humans) working in this repository.

## Project

**SessionPilot** — a WhatsApp-first operations assistant for lesson businesses: T-24h reminders, cascaded slot recovery, group leveling, weather closures, credits, and an operations dashboard.

- Monorepo with npm workspaces: **`apps/api`** (Fastify 5, TypeScript) and **`apps/web`** (Next.js 15 App Router, React 19, Tailwind 4).
- **PostgreSQL is mandatory in every environment.** There is no embedded database, demo mode, or demo seed. Do not reintroduce PGlite, `DEMO_MODE`, `/demo/*` routes, or `AUTO_SEED`.
- Local development runs through **Docker Compose**; production uses the same images and the same Postgres engine.

## Commands

Run from the repo root. Node `>= 20.11`, npm workspaces.

```bash
npm install                     # install all workspaces

# Local stack (supported path)
docker compose up --build       # db + api (:4000) + web (:3000)
docker compose logs -f api web
docker compose down             # keep data
docker compose down -v          # wipe Postgres volume

# Host development (needs an existing PostgreSQL)
export DATABASE_URL=postgres://sessionpilot:sessionpilot@localhost:5432/sessionpilot
npm run dev                      # API + Next dev server

# Quality gates
npm run typecheck                # both workspaces
npm run build                    # both workspaces
npm test                         # API integration tests (needs TEST_DATABASE_URL)
docker compose --profile test run --rm test   # tests in Docker

# Workers / bootstrap
docker compose --profile worker up
docker compose exec api node dist/scripts/bootstrap.js
npm run bootstrap                # host, needs DATABASE_URL + BOOTSTRAP_* env
```

If Node is managed by nvm and the shell is non-interactive:

```bash
export PATH="$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node" | tail -1)/bin:$PATH"
```

## Environment

The API reads `process.env`; `dotenv` optionally loads `.env` (repo root or `apps/api`) and never overrides real env vars.

- `DATABASE_URL` — **required**; the API refuses to boot without it.
- First boot only: `BOOTSTRAP_WORKSPACE_NAME`, `BOOTSTRAP_WORKSPACE_SLUG`, `BOOTSTRAP_SECTOR`, `BOOTSTRAP_TIMEZONE`, `BOOTSTRAP_CURRENCY`, `BOOTSTRAP_OWNER_NAME`, `BOOTSTRAP_OWNER_EMAIL`, `BOOTSTRAP_OWNER_PASSWORD`.
  - Bootstrap is idempotent: it runs only while `tenants` is empty, then is ignored.
  - Without owner email/password the app boots empty and reports `"bootstrap": "not-configured"`.
- `JWT_SECRET` — must not start with `session-pilot-local` when `NODE_ENV=production`.
- `WHATSAPP_MODE=simulator|cloud`; cloud requires `WHATSAPP_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID`.
- `AUTO_MIGRATE`, `SCHEDULER` — disable on extra replicas.
- `TEST_DATABASE_URL` — test database; tests **truncate it between cases**. Never point it at real data.

Docker Compose supplies local defaults via `${VAR:-default}`; a `.env` is optional there. See `.env.example`.

## Repository map

```
apps/api/
  src/config.ts              Env schema + Config type
  src/runtime.ts             DB creation, migrations, bootstrap, service wiring
  src/container.ts           Service construction
  src/app.ts                 Fastify app, plugins, route registration
  src/server.ts / worker.ts  HTTP entrypoint / scheduler-only entrypoint
  src/domain/                Pure policies: levels, recovery ranking, cancellation, sectors
  src/services/              Use cases: lessons, recovery, weather, credits, messages, webhook…
  src/http/routes/           Route handlers (thin; delegate to services)
  src/http/helpers.ts        Auth, cookie, validation, error mapping
  src/db/migrations/          Canonical schema and numbered migrations
  src/db/pg.ts               PostgreSQL adapter
  src/db/bootstrap.ts        First-workspace bootstrap
  src/db/rows.ts             Row types
  src/jobs/scheduler.ts      Transactional outbox worker
  src/messaging/             Gateway (Cloud API + simulator) and template catalog
  tests/                     Vitest integration tests + test-only fixture seed

apps/web/
  app/(app)/…                Authenticated pages: overview, calendar, students, recovery, inbox, settings
  app/login/                 Login page
  components/                UI kit, session, toasts, drawers, charts
  lib/api.ts                 Fetch wrapper (same-origin /api)
  lib/types.ts               API response types
  lib/format.ts              Money/date/percent helpers
```

## Backend conventions

- Route handlers are **thin**: validate with Zod (`parse(schema, request.body)`), take `authOf(request)`, call a service, return a DTO. Business logic belongs in `src/services`.
- **Every tenant-scoped query must constrain `tenant_id`.** Cross-tenant IDs must return `404`, never data. Never trust a tenant ID from the body; use the session’s `auth.tenantId`.
- Raw SQL only, **parameterized** (`$1`, `$2`). No string interpolation of user input.
- Multi-statement business changes belong in `db.transaction(...)`. Recovery claims additionally use `FOR UPDATE` and the adapter’s SERIALIZABLE behavior — preserve those locks.
- `pg` returns `numeric` as strings. Normalize with the existing row helpers (`num()`) instead of casting blindly.
- Types: DB rows in `src/db/rows.ts`; API shapes are mapped in `src/services/presenters.ts`. Keep snake_case out of HTTP responses.
- Enqueue outbound messages/jobs **inside the same transaction** as the state change. The scheduler relies on this for atomicity.
- Unknown/duplicate webhook messages are deduplicated by `wa_message_id`; keep that unique constraint.
- Never reintroduce the removed demo surface (`DemoService`, `/demo/*`, demo scripts). Weather closures are a real feature under `POST /weather/*`.

### Database

- Migrations live in `src/db/migrations` and are applied by `migrate()`. `001_init.sql` is already applied in existing databases: **add numbered migrations**, do not rewrite applied ones.
- Every operational table has `tenant_id`; new tables must too, with `ON DELETE CASCADE` to `tenants`.
- Credits are append-only in `credit_ledger`; every mutation must write a ledger row with the resulting balance.
- Business times are stored as `timestamptz`; convert with Luxon using the tenant timezone, never the server timezone.

### Security

- Session = HS256 JWT in HttpOnly `sp_session` cookie (SameSite=Lax). Bearer tokens also work for tests/tools.
- WhatsApp webhooks: verify `X-Hub-Signature-256` against the **raw body** before parsing; resolve the tenant from `phone_number_id`.
- Honor `STOP`/`START` opt-in/out before every outbound send.
- Keep secrets in env. Production boot must refuse the local JWT secret.

## Frontend conventions

- Data fetching uses `useSWR<T>('/route')` and the `api` helper from `lib/api.ts`. Default is **same-origin `/api`** so the HttpOnly cookie is first-party; do not call the API cross-origin.
- Reuse the custom UI kit (`components/ui.tsx`) — `Button`, `Badge`, `Modal`, `Field`, `TextInput`, `Segmented`, `Skeleton`, `EmptyState`, `PageHeader`. Do not add a component library.
- Use `useToast()` for user feedback; `useSession()` for the current user/tenant.
- Tailwind 4 utility classes and the existing design tokens/classes (`card`, `eyebrow`, `input`, `label`). Keep the established typography and spacing.
- Types in `lib/types.ts` mirror API DTOs; keep them in sync when changing responses.
- Money via `money(cents, currency)`, percentages via `percent()`, dates via the `lib/format.ts` helpers.
- No demo copy or demo credentials in the UI.

## Testing

- Integration tests use real PostgreSQL (`PgDatabase`). The suite is sequential (`vitest.config.mts`: `fileParallelism: false`) because each case truncates the test database.
- Tests import the fixture seed from `tests/fixtures/seed.ts`. This dataset is **test-only** and must not be exposed as a product seed.
- Test cases should cover behaviour, not implementation: credit ledger effects, cascade order, tenant isolation, webhook signatures/dedupe, opt-out, weather fan-out.
- Add tests for every bug fix and every new business rule.
- Before finishing, run: `npm run typecheck`, `npm run build`, and the integration suite.

## Verification checklist

1. `npm run typecheck`
2. `npm run build`
3. `npm test` (with `TEST_DATABASE_URL`) or `docker compose --profile test run --rm test`
4. For UI changes: run the stack and smoke the affected page; confirm no console errors and no `demo` copy.
5. For Compose changes: `docker compose config --quiet` and a fresh `docker compose up --build`.

## Licensing

- The project is **AGPL-3.0-only**, declared as `"license"` in every `package.json` and in `LICENSE`. The owner also sells commercial licenses; the CLA in `CLA.md` is what makes that possible.
- Do not change license fields, add per-file copyright headers, or vendor code under a different license without the owner's decision.
- After adding or removing dependencies, run `npm run licenses` and commit the regenerated `THIRD_PARTY_NOTICES.md`.

## Gotchas

- Docker healthchecks use `127.0.0.1`, not `localhost`, because the API binds IPv4 inside the container.
- The web image is built as Next `standalone`; `next start` on the host only works after a local `npm run build`.
- `next.config.ts` rewrites `/api/*` to `INTERNAL_API_URL` (default `http://localhost:4000` locally, `http://api:4000` in Compose). `NEXT_PUBLIC_API_URL` is only for split-domain setups.
- PGlite, demo mode, and auto-seeding were deliberately removed. If a task seems to need them, implement it with PostgreSQL and the bootstrap/env model instead.
- There is no git repository initialized in this workspace; do not assume `git` commands will work.
