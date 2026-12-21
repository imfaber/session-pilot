import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { hashPassword, newId } from '../src/core/crypto';
import type { StudentRow } from '../src/db/rows';
import { createSecondTenant, createTestContext, studentByName, type TestContext } from './helpers';

describe('Lesson management', () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let cookie: string;

  beforeEach(async () => {
    ctx = await createTestContext({ logLevel: 'error' });
    app = await buildApp(ctx.deps);
    await app.ready();
    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'owner@northside.test', password: 'demo1234' },
    });
    expect(login.statusCode).toBe(200);
    const setCookie = login.headers['set-cookie'];
    const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
    cookie = raw!.split(';')[0]!;
  });

  afterEach(async () => {
    await app.close();
    await ctx.close();
  });

  it('adds a student to a lesson and refunds applied credits when the lesson is deleted', async () => {
    const student = await studentByName(ctx.db, ctx.tenant.id, 'Sofia Rossi');
    const creditBefore = student.credit_balance;
    const startsAt = new Date(ctx.clock.now().getTime() + 9 * 86_400_000);
    const endsAt = new Date(startsAt.getTime() + 3_600_000);

    const created = await app.inject({
      method: 'POST',
      url: '/lessons',
      headers: { cookie },
      payload: {
        title: 'Integration clinic',
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        capacity: 2,
      },
    });
    expect(created.statusCode).toBe(201);
    const lessonId = created.json().id as string;

    const added = await app.inject({
      method: 'POST',
      url: `/lessons/${lessonId}/participants`,
      headers: { cookie },
      payload: { studentId: student.id },
    });
    expect(added.statusCode).toBe(201);

    const afterAdd = await ctx.db.query<StudentRow>('SELECT credit_balance FROM students WHERE id=$1', [student.id]);
    expect(afterAdd.rows[0]?.credit_balance).toBe(creditBefore - 1);

    const jobsBefore = await ctx.db.query<{ count: number | string }>(
      `SELECT count(*)::int AS count FROM jobs
       WHERE tenant_id=$1 AND payload->>'lessonId'=$2 AND status='pending'`,
      [ctx.tenant.id, lessonId],
    );
    expect(Number(jobsBefore.rows[0]?.count)).toBeGreaterThan(0);

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/lessons/${lessonId}`,
      headers: { cookie },
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json()).toEqual({ ok: true, refundedCredits: 1 });

    const lessonGone = await ctx.db.query('SELECT id FROM lessons WHERE id=$1', [lessonId]);
    expect(lessonGone.rows).toHaveLength(0);
    const participantsGone = await ctx.db.query('SELECT id FROM lesson_participants WHERE lesson_id=$1', [lessonId]);
    expect(participantsGone.rows).toHaveLength(0);

    const afterDelete = await ctx.db.query<StudentRow>('SELECT credit_balance FROM students WHERE id=$1', [student.id]);
    expect(afterDelete.rows[0]?.credit_balance).toBe(creditBefore);
    const ledger = await ctx.db.query<{ reason: string; delta: number; reference_id: string }>(
      `SELECT reason, delta, reference_id FROM credit_ledger
       WHERE tenant_id=$1 AND student_id=$2 AND reason='lesson_deleted' ORDER BY created_at DESC LIMIT 1`,
      [ctx.tenant.id, student.id],
    );
    expect(ledger.rows[0]).toMatchObject({ reason: 'lesson_deleted', delta: 1, reference_id: lessonId });

    const jobsAfter = await ctx.db.query<{ count: number | string }>(
      `SELECT count(*)::int AS count FROM jobs
       WHERE tenant_id=$1 AND payload->>'lessonId'=$2 AND status='cancelled'`,
      [ctx.tenant.id, lessonId],
    );
    expect(Number(jobsAfter.rows[0]?.count)).toBe(Number(jobsBefore.rows[0]?.count));
  });

  it('returns 404 when deleting a lesson that belongs to another tenant', async () => {
    const otherTenant = await createSecondTenant(ctx.db);
    const coachId = newId();
    await ctx.db.query(
      `INSERT INTO users (id, tenant_id, email, full_name, role, password_hash, active)
       VALUES ($1,$2,$3,'Other Coach','owner',$4,true)`,
      [coachId, otherTenant.id, `other-${coachId}@example.com`, hashPassword('demo1234')],
    );
    const lessonId = newId();
    const startsAt = new Date(ctx.clock.now().getTime() + 9 * 86_400_000);
    const endsAt = new Date(startsAt.getTime() + 3_600_000);
    await ctx.db.query(
      `INSERT INTO lessons
        (id, tenant_id, coach_id, title, starts_at, ends_at, capacity, status)
       VALUES ($1,$2,$3,'Other tenant clinic',$4,$5,2,'scheduled')`,
      [lessonId, otherTenant.id, coachId, startsAt, endsAt],
    );

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/lessons/${lessonId}`,
      headers: { cookie },
    });
    expect(deleted.statusCode).toBe(404);

    const stillThere = await ctx.db.query('SELECT id FROM lessons WHERE id=$1', [lessonId]);
    expect(stillThere.rows).toHaveLength(1);
  });
});
