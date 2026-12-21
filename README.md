# SessionPilot

**WhatsApp-first AI operations assistant for schools, clubs and studios.**

**License:** AGPL-3.0-only — see [License](#license).

SessionPilot runs the unglamorous part of a lesson business: it reminds students 24 hours before class, recovers cancelled slots through a ranked cascade, keeps group levels balanced, closes sessions when the weather turns, and issues lesson credits automatically — then shows the owner exactly how much revenue that saved.

---

## What it does

| Workflow | Behaviour |
| --- | --- |
| **T-24h reminders** | Every booked student receives a WhatsApp template with **Confirm** / **Cancel** buttons. Confirmations update attendance; the worker tracks confirmation rate. |
| **Slot recovery** | A cancellation inside the free-cancellation window opens a recovery campaign. Candidates are ranked by level fit, waitlist status, preferred days/time, attendance and credit balance. One offer is sent at a time with a countdown; decline/expiry cascades to the next candidate. First acceptance wins. |
| **Group leveling** | Levels use a 1.00–5.00 scale. A 3-question WhatsApp assessment places new leads; coach feedback (`too easy` / `just right` / `too hard`) nudges the score continuously. Each group shows a balance score and coaching suggestion. |
| **Weather closures** | Preview a closure window, then cancel every affected session, return one credit per affected booking, notify students on WhatsApp and close any open recovery campaigns. |
| **Credits wallet** | Every balance change is an immutable ledger entry: purchases, refunds, weather credits, late-cancellation forfeits, manual adjustments and recovery bookings. |
| **Operations dashboard** | Slots recovered, protected revenue, recovery rate, average fill time, confirmation rate, utilisation, credits outstanding, admin minutes saved, live cascade desk, WhatsApp inbox and week calendar. |
| **Onboarding** | New WhatsApp contacts are welcomed, asked three calibration questions and matched into groups around their computed level. Opt-out (`STOP`) and opt-in (`START`) are honoured before every outbound send. |
| **Multi-tenant SaaS** | Every query is tenant-scoped. WhatsApp phone-number IDs resolve the workspace before any write. |

---

## Stack

- **API** — Node.js 22, TypeScript, Fastify 5, Zod, raw SQL.
- **Database** — **PostgreSQL 16 in every environment** (SERIALIZABLE transactions with retry). There is no embedded or demo database.
- **Queue / worker** — transactional `jobs` table with `FOR UPDATE SKIP LOCKED`; a separate worker process is supported.
- **Web** — Next.js 15 App Router, React 19, Tailwind CSS 4, SWR, Luxon, custom UI kit.
- **Messaging** — WhatsApp Cloud API adapter plus a simulator gateway selected by `WHATSAPP_MODE`.
- **Auth** — HS256 JWT in an HttpOnly, SameSite=Lax cookie; scrypt password hashes.

---

## Quick start (Docker)

The only local requirement is Docker with Compose.

```bash
cp .env.example .env          # optional: Compose already ships local defaults
docker compose up --build
```

- Web: **http://localhost:3000**
- API: **http://localhost:4000**
- PostgreSQL: `localhost:5432`, persisted in the `pgdata` volume.

On the first boot the API applies migrations and, because the database is empty, creates the workspace and owner from the `BOOTSTRAP_*` variables. With the Compose defaults that is:

| Field | Value |
| --- | --- |
| Workspace | `SessionPilot Studio` |
| Owner email | `owner@sessionpilot.local` |
| Owner password | `changeme123` |

Change `JWT_SECRET`, `BOOTSTRAP_OWNER_EMAIL` and `BOOTSTRAP_OWNER_PASSWORD` before exposing the stack.

```bash
# follow logs
docker compose logs -f api web

# stop / remove containers, keep data
docker compose down

# stop and delete the database volume too
docker compose down -v
```

Migrations, bootstrap and the scheduler are idempotent, so restarting containers is safe.

---

## First workspace (bootstrap)

The old demo seed is gone. A workspace is created only when **all** of these are true:

1. the `tenants` table is empty, and
2. `BOOTSTRAP_OWNER_EMAIL` and `BOOTSTRAP_OWNER_PASSWORD` are set.

It creates the tenant, the owner account, one resource suited to the sector, and an audit entry. Afterwards the variables are ignored, so changing them does not overwrite an existing workspace.

| Variable | Default | Purpose |
| --- | --- | --- |
| `BOOTSTRAP_WORKSPACE_NAME` | `SessionPilot Studio` | Workspace display name |
| `BOOTSTRAP_WORKSPACE_SLUG` | `studio` | Lowercase slug (letters, numbers, dashes) |
| `BOOTSTRAP_SECTOR` | `tennis` | `tennis`, `padel`, `pilates`, `music`, `language` |
| `BOOTSTRAP_TIMEZONE` | `Europe/Rome` | IANA timezone |
| `BOOTSTRAP_CURRENCY` | `EUR` | ISO currency code |
| `BOOTSTRAP_OWNER_NAME` | `Admin` | Owner display name |
| `BOOTSTRAP_OWNER_EMAIL` | — | Owner login email; required to bootstrap |
| `BOOTSTRAP_OWNER_PASSWORD` | — | Owner password; required to bootstrap |

You can rerun it explicitly:

```bash
docker compose exec api node dist/scripts/bootstrap.js
```

If the bootstrap variables are omitted on an empty database, the API still boots and reports `"bootstrap": "not-configured"`; no login exists until you provide credentials.

To fill an existing workspace with sample students for testing:

```bash
npm run seed:students                                  # 100 students
SEED_STUDENT_COUNT=250 npm run seed:students           # custom count (1–1000)
SEED_TENANT_SLUG=studio npm run seed:students          # required if multiple workspaces exist
```

The script is manual only and never runs automatically. It inserts students with unique phone numbers, credit ledger entries for packages, varied levels, schedules, consent and attendance data; it does not delete existing data.

---

## Running the API and web outside Docker

Docker is the supported local path, but both apps are ordinary Node processes. You only need a reachable PostgreSQL instance.

```bash
# PostgreSQL must already be running (for example: docker compose up -d db)
export DATABASE_URL=postgres://sessionpilot:sessionpilot@localhost:5432/sessionpilot
export BOOTSTRAP_OWNER_EMAIL=owner@example.com
export BOOTSTRAP_OWNER_PASSWORD='a-strong-password'

npm install
npm run dev        # API on :4000 + Next dev server on :3000
```

`npm run build && npm start` runs the production builds. The API uses the same schema, services and scheduler as the containers.

---

## Docker Compose services

| Service | Purpose |
| --- | --- |
| `db` | PostgreSQL 16, host port `5432` (override with `POSTGRES_PORT`). Also creates `sessionpilot_test`. |
| `api` | Fastify API, runs migrations + bootstrap, owns the scheduler by default. |
| `web` | Next.js standalone server, proxies `/api/*` to the API. |
| `worker` | Optional scheduler process (`--profile worker`). |
| `test` | Runs the integration suite against `sessionpilot_test` (`--profile test`). |

Scale the scheduler out of the API and into a dedicated worker:

```bash
SCHEDULER=false docker compose --profile worker up --build
```

The worker waits for the API healthcheck, runs with `AUTO_MIGRATE=false`, and drains the transactional job table.

---

## Architecture

```
apps/
  api/                          Fastify modular monolith
    src/domain/                 Pure policies: levels, recovery ranking, cancellation, sectors
    src/services/               Use cases: lessons, recovery, weather, credits, messages, onboarding
    src/http/routes/            HTTP surface (auth, dashboard, students, lessons, recovery, …)
    src/db/                     pg adapter, migrations, environment bootstrap
    src/jobs/scheduler.ts       Transactional outbox worker
    src/messaging/gateway.ts    Cloud API + simulator adapters
  web/                          Next.js dashboard
    app/(app)/overview          KPIs, today's lessons, live cascades, last messages
    app/(app)/calendar          Week grid + lesson drawer
    app/(app)/students          Directory, wallet, level calibration, waitlist
    app/(app)/recovery          Live cascade desk + campaign ledger
    app/(app)/inbox             WhatsApp simulator inbox
    app/(app)/settings          Policies, WhatsApp, team, weather closures
```

### Request and event flow

1. Staff use the dashboard → Next.js proxies `/api/*` to Fastify so the session cookie stays first-party.
2. Fastify validates the JWT, resolves `tenantId` from the session, and calls a domain service.
3. Domain services write the business change **and** enqueue jobs/notifications in the same database transaction.
4. The scheduler claims due jobs with `FOR UPDATE SKIP LOCKED`, sends through the messaging gateway, and reschedules retries with exponential backoff (permanent failures are parked with an error).
5. Inbound WhatsApp webhooks are signature-verified, deduplicated by `wa_message_id`, resolved to a tenant by `phone_number_id`, then routed to the same services the dashboard uses.

Because the queue is written in the same transaction as the business state, a crash cannot leave a confirmed booking without its confirmation message, or a weather closure without its credits.

### Recovery cascade details

- Campaign starts only for a future lesson with a free seat.
- Candidate filters: active, opted in, at least one credit, not already on the lesson, no overlapping booking, level distance within workspace tolerance.
- Ranking score:

```
1.6 × waitlisted
+ 1.2 × preferred day/time match
+ 0.8 × attendance rate
− 1.4 × level distance from group band
− 0.2 × distance from band midpoint
```

- The top candidate receives a WhatsApp offer with a 15-minute TTL (configurable).
- Offers are claimed under `FOR UPDATE` row locks plus a SERIALIZABLE transaction, so concurrent accepts produce exactly one winner.
- Decline, expiry or an unavailable student immediately advances to the next candidate. Exhausting the list leaves the lesson `vacant` and notifies the desk.
- Acceptance writes the participant, decrements the wallet, marks the campaign `filled`, updates the lesson to `recovered`, and sends a booking confirmation.

### Credits and cancellation policy

- Each booking holds one credit (`credit_applied`).
- Cancelling **before** the workspace window (default 12h) returns the credit; cancelling inside it forfeits the credit and opens a recovery campaign.
- Weather closures always return one credit per affected student.
- Recovery acceptance consumes one credit.
- All changes append to `credit_ledger` with the resulting balance, reference type/id and optional actor.

---

## WhatsApp setup

The default `WHATSAPP_MODE=simulator` stores every message in PostgreSQL and never calls Meta. Use **WhatsApp inbox** to type as a student or click reminder/offer buttons. Simulator mode is a transport choice, not demo data: the rest of the product behaves exactly as in production.

For production, set:

```env
WHATSAPP_MODE=cloud
WHATSAPP_TOKEN=...
WHATSAPP_PHONE_NUMBER_ID=...
WHATSAPP_VERIFY_TOKEN=...
WHATSAPP_APP_SECRET=...
```

Then configure the Meta webhook to `https://api.your-domain.com/webhooks/whatsapp` with the same verify token. The API validates `X-Hub-Signature-256` against the app secret before parsing, deduplicates Meta retries, and resolves the tenant from the phone number ID.

### Template catalog

| Template | Purpose | Buttons |
| --- | --- | --- |
| `lesson_reminder` | T-24h reminder | Confirm / Cancel |
| `slot_offer` | Recovered-seat offer with TTL | Accept / Decline |
| `weather_credit` | Closure + automatic credit notice | — |
| `booking_confirmed` | Recovery acceptance confirmation | — |
| `onboarding_welcome` | First-contact welcome | Start assessment |

Cloud API sends use static payloads (`CONFIRM`, `CANCEL`, `ACCEPT`, `DECLINE`, `ONBOARD_START`) because Meta requires approved, reusable button payloads. The simulator uses dynamic IDs (`confirm_<participantId>`, `accept_<token>`) so the demo can target specific bookings. Both paths land in the same routing service.

---

## API surface

All routes except `/health`, `/auth/*` and `/webhooks/whatsapp` require the session cookie.

| Area | Routes |
| --- | --- |
| Auth | `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| Dashboard | `GET /dashboard/summary`, `/dashboard/activity`, `/dashboard/notifications`, `POST /dashboard/notifications/read`, `GET /dashboard/usage` |
| Students | `GET/POST /students`, `GET/PATCH/DELETE /students/:id`, `POST /students/:id/credits`, `/feedback`, `/waitlist`, `/invite`, `/onboarding` |
| Lessons | `GET/POST /lessons`, `GET/DELETE /lessons/:id`, `POST /lessons/:id/participants`, `…/:participantId/cancel`, `…/no-show`, `POST /lessons/:id/reminders`, `/complete`, `/recover` |
| Recovery | `GET /recovery/pipeline`, `/history`, `/metrics`, `POST /recovery/offers/:id/accept`, `/decline`, `POST /recovery/campaigns/:id/retry` |
| Weather | `POST /weather/preview`, `GET/POST /weather/closures` |
| Inbox | `GET /conversations`, `GET /conversations/:studentId/messages`, `POST /conversations/:studentId/read`, `POST /simulator/inbound` |
| Settings | `GET/PATCH /settings`, `GET /settings/templates`, `GET /whatsapp/status`, `GET /team`, `GET /coaches`, `GET /resources` |
| Webhooks | `GET/POST /webhooks/whatsapp` |

Example:

```bash
curl -c jar.txt -H 'Content-Type: application/json' \
  -d '{"email":"owner@sessionpilot.local","password":"changeme123"}' \
  http://localhost:4000/auth/login

curl -b jar.txt http://localhost:4000/dashboard/summary
```

---

## Configuration

Copy `.env.example` to `.env`. The API reads `.env` from the API working directory and the repository root. Compose passes variables directly.

| Variable | Default | Notes |
| --- | --- | --- |
| `DATABASE_URL` | — | **Required.** PostgreSQL connection string. |
| `TEST_DATABASE_URL` | — | Database used by integration tests (truncated between cases). |
| `JWT_SECRET` | dev placeholder | Must be changed in production; boot fails otherwise. |
| `WEB_ORIGIN` | `http://localhost:3000` | CORS allow-list (comma-separated). |
| `SESSION_COOKIE_SECURE` | `auto` | `auto` marks the session cookie `Secure` only for HTTPS requests; `always`/`never` force it. |
| `AUTO_MIGRATE` | `true` | Disable on extra replicas. |
| `SCHEDULER` | `true` | Disable when running a dedicated worker. |
| `WHATSAPP_MODE` | `simulator` | `cloud` requires token + phone number ID. |
| `BOOTSTRAP_*` | see above | First-boot workspace and owner. |
| `POSTGRES_PORT` | `5432` | Host port published by Compose for the db service. |
| `INTERNAL_API_URL` | `http://api:4000` | Next rewrite target for `/api/*` inside Compose. |
| `NEXT_PUBLIC_API_URL` | unset | Leave empty for same-origin proxy; set only for split-domain deployments. |

---

## Security, privacy and tenancy

- HttpOnly cookie sessions, scrypt hashes, timing-safe JWT/HMAC comparisons.
- Every operational table has `tenant_id`; service queries always constrain it. Cross-tenant IDs return `404`, never data.
- Inbound webhook signature verification, verify-token challenge, `wa_message_id` dedupe.
- Opt-out is checked before outbound delivery; `STOP`/`START` are handled end to end.
- Rate limiting (600 req/min), Helmet headers, CORS allow-list, request-body limits and PII redaction in logs.
- Weather and cancellation messages explain the credit outcome; ledger entries support GDPR data access requests.
- Secrets stay in environment variables; production boot refuses the local JWT secret.

---

## Tests

The suite runs against the real PostgreSQL engine. With Docker:

```bash
docker compose --profile test run --rm test
```

Or against your own database:

```bash
export TEST_DATABASE_URL=postgres://sessionpilot:sessionpilot@localhost:5432/sessionpilot_test
npm test
```

16 integration tests run against a fresh schema with the real services:

- recovery acceptance charges a credit once, fills the campaign and rejects a second claim;
- decline and expiry cascade to the next ranked candidate;
- weather preview, cancellation, credit ledger and notification fan-out;
- reminder buttons confirm/cancel, duplicate webhook dedupe, `STOP`/`START` and natural-language quick replies;
- three-question onboarding computes and stores a level;
- tenant isolation across students, recovery, weather, messages and tenant resolution;
- HTTP auth protection, cookie session, Meta challenge and signature rejection/acceptance.

Tests truncate the `TEST_DATABASE_URL` database between cases, so never point it at a database you care about. Vitest runs files sequentially for that reason.

---

## Operational notes

- **Health:** `GET /health` returns `{ status, database, whatsappMode, time }`.
- **Migrations:** applied at boot when `AUTO_MIGRATE=true`; run them exactly once in production and set `AUTO_MIGRATE=false` everywhere else.
- **Bootstrap:** safe to run on every replica; it skips as soon as a workspace exists.
- **Backups:** back up the `pgdata` volume (or your managed PostgreSQL) — credits, recovery history and the message log live there.
- **Worker:** run exactly one writer per job unless you rely on `SKIP LOCKED`, which already makes multiple workers safe.

---

## Known trade-offs

- **Queue:** the spec suggests Redis/BullMQ; this build uses a transactional PostgreSQL outbox (`jobs`) because it is durable and keeps state + events atomic. `JobScheduler` is the seam for a Redis adapter.
- **WhatsApp templates:** Cloud button payloads are static for approval compliance; dynamic routing is used by the simulator and can be embedded in template parameters in a production variant.
- **Billing:** plan limits are stored and displayed, but payment-provider integration (Stripe) is intentionally out of scope.
- **Weather source:** closures are staff-triggered from a preview modal; a weather-provider cron can call the same `WeatherService.create`.
- **Workspace provisioning:** the environment bootstrap creates exactly one workspace. Self-service multi-workspace signup is out of scope.

---

## License

SessionPilot is free software under the **GNU Affero General Public License, version 3 only** — see [`LICENSE`](./LICENSE).

In plain terms: you may use, study, modify and self-host it. If you run a modified version as a network service, you must offer that version's source to the people using it. There is no warranty.

**Commercial licensing.** The same code is available under a separate commercial license for white-label and resale use, or where AGPL-3.0 does not fit an organisation's policy. Contact the project owner.

**Contributions** require a CLA — see [`CONTRIBUTING.md`](./CONTRIBUTING.md) and [`CLA.md`](./CLA.md) for the terms and why they exist.

**Third-party software** bundled with the production images is listed in [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md); regenerate it with `npm run licenses` after changing dependencies.

The name "SessionPilot" and its logo are trademarks. The code license grants no rights to them, and forks must not imply endorsement by the upstream project.
