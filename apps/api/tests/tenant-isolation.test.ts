import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSecondTenant, createTestContext, studentByName, type TestContext } from './helpers';

describe('multi-tenant isolation', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('keeps every tenant-scoped read and write inside its own workspace', async () => {
    const other = await createSecondTenant(ctx.db);
    const sofia = await studentByName(ctx.db, ctx.tenant.id, 'Sofia Rossi');
    const campaigns = await ctx.deps.services.recovery.pipeline(ctx.tenant.id);
    const offerId = campaigns[0]?.currentOffer?.id;
    expect(offerId).toBeTruthy();

    const students = await ctx.deps.services.students.list(other.id);
    expect(students).toHaveLength(0);

    await expect(ctx.deps.services.students.get(other.id, sofia.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });

    const pipeline = await ctx.deps.services.recovery.pipeline(other.id);
    expect(pipeline).toHaveLength(0);

    const metrics = await ctx.deps.services.recovery.metrics(other.id);
    expect(metrics).toMatchObject({ filled: 0, total: 0, valueCents: 0, recoveryRate: 0 });

    await expect(
      ctx.deps.services.recovery.acceptOffer(other, offerId!, null, 'dashboard'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });

    expect(await ctx.deps.services.weather.list(other.id)).toHaveLength(0);
    expect(await ctx.deps.services.messages.conversations(other.id)).toHaveLength(0);

    await expect(
      ctx.deps.services.students.create(
        other.id,
        { fullName: 'Isolated Student', phone: '+34 600 111 222', level: 2.5 },
        undefined,
      ),
    ).resolves.toMatchObject({ id: expect.any(String) });

    const own = await ctx.deps.services.students.list(ctx.tenant.id);
    expect(own.map((student) => student.fullName)).not.toContain('Isolated Student');
  });

  it('resolves the workspace from the WhatsApp phone number ID', async () => {
    const other = await createSecondTenant(ctx.db);

    const northside = await ctx.deps.services.webhook.resolveTenantByPhoneNumberId('demo-tenant-phone-id');
    expect(northside?.id).toBe(ctx.tenant.id);

    const riverside = await ctx.deps.services.webhook.resolveTenantByPhoneNumberId('riverside-phone-id');
    expect(riverside?.id).toBe(other.id);

    expect(await ctx.deps.services.webhook.resolveTenantByPhoneNumberId('unknown-phone-id')).toBeNull();

    const verify = await ctx.deps.services.webhook.resolveTenantByVerifyToken('riverside-verify');
    expect(verify?.id).toBe(other.id);
  });
});
