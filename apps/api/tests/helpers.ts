import { PgDatabase } from '../src/db/pg';
import type { Database } from '../src/db/database';
import { migrate, resetDatabase } from '../src/db/migrate';
import { seedFixture } from './fixtures/seed';
import { createContainer, type AppDeps } from '../src/container';
import { FixedClock } from '../src/core/clock';
import { loadConfig } from '../src/config';
import type { Config } from '../src/config';
import { SimulatorGateway } from '../src/messaging/gateway';
import type { StudentRow, TenantRow, UserRow } from '../src/db/rows';

export interface TestContext {
  db: Database;
  deps: AppDeps;
  clock: FixedClock;
  tenant: TenantRow;
  owner: UserRow;
  close: () => Promise<void>;
}

function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      'Integration tests need PostgreSQL. Start it with `docker compose up -d db`, then set TEST_DATABASE_URL ' +
        '(see .env.example) or run `docker compose --profile test run --rm test`.',
    );
  }
  return url;
}

export async function createTestContext(configOverrides: Partial<Config> = {}): Promise<TestContext> {
  const db = await PgDatabase.create(testDatabaseUrl());
  await migrate(db);
  // Tests run sequentially (see vitest.config.ts), so truncating the shared
  // test database before every case gives each one a clean, isolated state.
  await resetDatabase(db);
  const clock = new FixedClock(new Date());
  await seedFixture(db);

  const config = loadConfig({
    nodeEnv: 'test',
    autoMigrate: false,
    scheduler: false,
    databaseUrl: testDatabaseUrl(),
    jwtSecret: 'session-pilot-test-secret',
    whatsappMode: 'simulator',
    ...configOverrides,
  });
  const deps = createContainer(config, db, clock, new SimulatorGateway());

  const tenantResult = await db.query<TenantRow>('SELECT * FROM tenants ORDER BY created_at ASC LIMIT 1');
  const tenant = tenantResult.rows[0];
  if (!tenant) throw new Error('Fixture did not create a tenant');

  const ownerResult = await db.query<UserRow>(
    "SELECT * FROM users WHERE tenant_id=$1 AND role='owner' LIMIT 1",
    [tenant.id],
  );
  const owner = ownerResult.rows[0];
  if (!owner) throw new Error('Fixture did not create an owner');

  return {
    db,
    deps,
    clock,
    tenant,
    owner,
    close: async () => {
      await db.close();
    },
  };
}

export async function studentByName(db: Database, tenantId: string, name: string): Promise<StudentRow> {
  const result = await db.query<StudentRow>(
    'SELECT * FROM students WHERE tenant_id=$1 AND full_name=$2',
    [tenantId, name],
  );
  const student = result.rows[0];
  if (!student) throw new Error(`Student not found: ${name}`);
  return student;
}

export async function studentById(db: Database, tenantId: string, id: string): Promise<StudentRow> {
  const result = await db.query<StudentRow>('SELECT * FROM students WHERE tenant_id=$1 AND id=$2', [
    tenantId,
    id,
  ]);
  const student = result.rows[0];
  if (!student) throw new Error(`Student not found: ${id}`);
  return student;
}

export async function lessonByTitle(db: Database, tenantId: string, title: string) {
  const result = await db.query<{
    id: string;
    title: string;
    starts_at: Date;
    ends_at: Date;
    capacity: number;
    status: string;
    price_cents: number;
  }>(
    `SELECT id, title, starts_at, ends_at, capacity, status, price_cents
     FROM lessons WHERE tenant_id=$1 AND title=$2 AND starts_at > now()
     ORDER BY starts_at ASC LIMIT 1`,
    [tenantId, title],
  );
  const lesson = result.rows[0];
  if (!lesson) throw new Error(`Lesson not found: ${title}`);
  return lesson;
}

export async function pendingParticipant(db: Database, tenantId: string, excludeStudentIds: string[] = []) {
  const result = await db.query<{
    participant_id: string;
    student_id: string;
    lesson_id: string;
    full_name: string;
    opt_in_at: Date | null;
    starts_at: Date;
  }>(
    `SELECT lp.id AS participant_id, lp.student_id, lp.lesson_id, s.full_name, s.opt_in_at, l.starts_at
     FROM lesson_participants lp
     JOIN students s ON s.id=lp.student_id
     JOIN lessons l ON l.id=lp.lesson_id
     WHERE lp.tenant_id=$1 AND lp.status='pending' AND l.starts_at > $2
       AND s.opt_in_at IS NOT NULL AND s.opt_out_at IS NULL
       AND NOT (lp.student_id = ANY($3::uuid[]))
     ORDER BY l.starts_at ASC, lp.created_at ASC
     LIMIT 1`,
    [tenantId, new Date(), excludeStudentIds],
  );
  const participant = result.rows[0];
  if (!participant) throw new Error('No pending participant found');
  return participant;
}

export async function createSecondTenant(db: Database): Promise<TenantRow> {
  const id = `00000000-0000-4000-8000-${Date.now().toString().slice(-12)}`;
  await db.query(
    `INSERT INTO tenants
      (id, name, slug, sector, timezone, currency, plan, whatsapp_phone_number_id,
       whatsapp_display_phone, whatsapp_verify_token)
     VALUES ($1,'Riverside Padel','riverside','padel','Europe/Madrid','EUR','solo',
             'riverside-phone-id','+34 910 000 000','riverside-verify')`,
    [id],
  );
  const created = await db.query<TenantRow>('SELECT * FROM tenants WHERE id=$1', [id]);
  const tenant = created.rows[0];
  if (!tenant) throw new Error('Could not create second tenant');
  return tenant;
}
