import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import type { MessageRow, TenantRow } from '../src/db/rows';
import {
  createTestContext,
  lessonByTitle,
  pendingParticipant,
  studentById,
  type TestContext,
} from './helpers';

describe('Localization', () => {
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

  async function setTenantLocale(locale: 'en' | 'es'): Promise<TenantRow> {
    const updated = await app.inject({
      method: 'PATCH',
      url: '/settings',
      headers: { cookie },
      payload: { locale },
    });
    expect(updated.statusCode).toBe(200);
    const result = await ctx.db.query<TenantRow>('SELECT * FROM tenants WHERE id=$1', [ctx.tenant.id]);
    return result.rows[0]!;
  }

  it('defaults to English and exposes the locale through settings and auth/me', async () => {
    const settings = await app.inject({ method: 'GET', url: '/settings', headers: { cookie } });
    expect(settings.statusCode).toBe(200);
    expect(settings.json().tenant.locale).toBe('en');
    expect(settings.json().tenant.preset.resourceLabel).toBe('Court');
    expect(settings.json().whatsapp.templates[0]).toMatchObject({
      name: 'lesson_reminder',
      description: 'T-24h lesson confirmation request',
      buttons: ['Confirm', 'Cancel'],
    });

    const me = await app.inject({ method: 'GET', url: '/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json().tenant.locale).toBe('en');
  });

  it('updates the tenant locale via PATCH /settings and rejects unsupported locales', async () => {
    const updated = await app.inject({
      method: 'PATCH',
      url: '/settings',
      headers: { cookie },
      payload: { locale: 'es' },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().tenant.locale).toBe('es');
    expect(updated.json().preset.resourceLabel).toBe('Pista');

    const settings = await app.inject({ method: 'GET', url: '/settings', headers: { cookie } });
    expect(settings.json().tenant.locale).toBe('es');
    expect(settings.json().tenant.preset.resourceLabel).toBe('Pista');
    expect(settings.json().tenant.preset.weatherReason).toBe('Lluvia: pistas impracticables');
    expect(settings.json().whatsapp.templates[0]).toMatchObject({
      name: 'lesson_reminder',
      description: 'Solicitud de confirmación de clase T-24h',
      buttons: ['Confirmar', 'Cancelar'],
    });

    const templates = await app.inject({
      method: 'GET',
      url: '/settings/templates',
      headers: { cookie },
    });
    expect(templates.statusCode).toBe(200);
    expect(templates.json().templates[0].buttons).toEqual(['Confirmar', 'Cancelar']);

    const me = await app.inject({ method: 'GET', url: '/auth/me', headers: { cookie } });
    expect(me.json().tenant.locale).toBe('es');

    const invalid = await app.inject({
      method: 'PATCH',
      url: '/settings',
      headers: { cookie },
      payload: { locale: 'fr' },
    });
    expect(invalid.statusCode).toBe(400);

    const unchanged = await ctx.db.query<{ locale: string }>('SELECT locale FROM tenants WHERE id=$1', [
      ctx.tenant.id,
    ]);
    expect(unchanged.rows[0]?.locale).toBe('es');
  });

  it('sends Spanish reminders and routes Spanish confirmation and cancellation keywords', async () => {
    const tenant = await setTenantLocale('es');
    const first = await pendingParticipant(ctx.db, tenant.id);
    const second = await pendingParticipant(ctx.db, tenant.id, [first.student_id]);

    await ctx.deps.services.lessons.sendReminders(tenant, first.lesson_id, ctx.owner, true);
    const reminder = await ctx.db.query<MessageRow>(
      `SELECT * FROM messages
       WHERE tenant_id=$1 AND student_id=$2 AND template_name='lesson_reminder'
       ORDER BY created_at DESC LIMIT 1`,
      [tenant.id, first.student_id],
    );
    const reminderRow = reminder.rows[0]!;
    expect(reminderRow.body).toContain('confirmación rápida de tu');
    expect((reminderRow.payload as { buttons?: Array<{ title: string }> }).buttons?.map((b) => b.title)).toEqual([
      'Confirmar',
      'Cancelar',
    ]);
    expect((reminderRow.payload as { templateLanguage?: string }).templateLanguage).toBe('es');

    const student = await studentById(ctx.db, tenant.id, first.student_id);
    const confirmed = await ctx.deps.services.webhook.receive({
      tenant,
      student,
      body: 'Confirmar',
      waMessageId: `wamid.es.confirm.${first.participant_id}`,
    });
    expect(confirmed).toMatchObject({ action: 'confirmed', participantId: first.participant_id });
    const ack = await ctx.db.query<{ body: string }>(
      `SELECT body FROM messages
       WHERE student_id=$1 AND direction='outbound' AND body LIKE '¡Confirmado!%'
       ORDER BY created_at DESC LIMIT 1`,
      [first.student_id],
    );
    expect(ack.rows[0]?.body).toContain('Nos vemos allí');

    await ctx.deps.services.lessons.sendReminders(tenant, second.lesson_id, ctx.owner, true);
    const secondStudent = await studentById(ctx.db, tenant.id, second.student_id);
    const cancelled = await ctx.deps.services.webhook.receive({
      tenant,
      student: secondStudent,
      body: 'Cancelar',
      waMessageId: `wamid.es.cancel.${second.participant_id}`,
    });
    expect(cancelled).toMatchObject({ action: 'cancelled', participantId: second.participant_id });
    if (cancelled.action !== 'cancelled') return;
    expect(cancelled.campaignId).toBeTruthy();
    const cancelMessage = await ctx.db.query<{ body: string }>(
      `SELECT body FROM messages
       WHERE student_id=$1 AND direction='outbound' AND body LIKE 'Hola %está cancelada%'
       ORDER BY created_at DESC LIMIT 1`,
      [second.student_id],
    );
    expect(cancelMessage.rows[0]?.body).toContain('está cancelada');

    const offer = await ctx.db.query<{ body: string; payload: { buttons?: Array<{ title: string }>; templateLanguage?: string } }>(
      `SELECT body, payload FROM messages
       WHERE tenant_id=$1 AND template_name='slot_offer' ORDER BY created_at DESC LIMIT 1`,
      [tenant.id],
    );
    expect(offer.rows[0]?.body).toContain('se acaba de abrir una plaza');
    expect(offer.rows[0]?.payload.buttons?.map((b) => b.title)).toEqual(['Aceptar', 'Rechazar']);
    expect(offer.rows[0]?.payload.templateLanguage).toBe('es');
  });

  it('localizes recovery offers, acceptances and weather closures in Spanish', async () => {
    const tenant = await setTenantLocale('es');

    const campaigns = await ctx.deps.services.recovery.pipeline(tenant.id);
    const campaign = campaigns[0]!;
    const offer = campaign.currentOffer!;

    await ctx.deps.services.recovery.declineOffer(tenant, offer.id, ctx.owner, 'dashboard');
    const nextOffer = await ctx.db.query<{ body: string }>(
      `SELECT body FROM messages
       WHERE tenant_id=$1 AND template_name='slot_offer' ORDER BY created_at DESC LIMIT 1`,
      [tenant.id],
    );
    expect(nextOffer.rows[0]?.body).toContain('se acaba de abrir una plaza');

    const refreshed = await ctx.deps.services.recovery.pipeline(tenant.id);
    const activeOffer = refreshed[0]!.currentOffer!;
    await ctx.deps.services.recovery.acceptOffer(tenant, activeOffer.id, ctx.owner, 'dashboard');
    const confirmation = await ctx.db.query<{ body: string }>(
      `SELECT body FROM messages
       WHERE tenant_id=$1 AND template_name='booking_confirmed' ORDER BY created_at DESC LIMIT 1`,
      [tenant.id],
    );
    expect(confirmation.rows[0]?.body).toContain('¡Estás dentro');
    const notification = await ctx.db.query<{ title: string; body: string }>(
      `SELECT title, body FROM notifications
       WHERE tenant_id=$1 AND type='recovery' ORDER BY created_at DESC LIMIT 1`,
      [tenant.id],
    );
    expect(notification.rows[0]?.title).toContain('Plaza recuperada');
    expect(notification.rows[0]?.body).toContain('vuelve a estar completa');

    const lesson = await lessonByTitle(ctx.db, tenant.id, 'Evening doubles · intermediate');
    const closure = await ctx.deps.services.weather.create(tenant, ctx.owner, {
      startsAt: lesson.starts_at.toISOString(),
      endsAt: lesson.ends_at.toISOString(),
    });
    expect(closure.lessonsCancelled).toBe(1);
    expect(closure.reason).toBe('Lluvia: pistas impracticables');
    const weatherMessage = await ctx.db.query<{ body: string; payload: { templateLanguage?: string } }>(
      `SELECT body, payload FROM messages
       WHERE tenant_id=$1 AND template_name='weather_credit' ORDER BY created_at DESC LIMIT 1`,
      [tenant.id],
    );
    expect(weatherMessage.rows[0]?.body).toContain('no está disponible');
    expect(weatherMessage.rows[0]?.body).toContain('se ha cancelado');
    expect(weatherMessage.rows[0]?.payload.templateLanguage).toBe('es');
    const weatherNotification = await ctx.db.query<{ title: string; body: string }>(
      `SELECT title, body FROM notifications
       WHERE tenant_id=$1 AND type='weather' ORDER BY created_at DESC LIMIT 1`,
      [tenant.id],
    );
    expect(weatherNotification.rows[0]?.title).toBe('Mal tiempo: 1 sesiones canceladas');
    expect(weatherNotification.rows[0]?.body).toContain('alumnos avisados');
  });

  it('keeps English outbound copy when the tenant locale is English', async () => {
    const tenant = await setTenantLocale('en');
    const participant = await pendingParticipant(ctx.db, tenant.id);
    await ctx.deps.services.lessons.sendReminders(tenant, participant.lesson_id, ctx.owner, true);
    const reminder = await ctx.db.query<MessageRow>(
      `SELECT * FROM messages
       WHERE tenant_id=$1 AND student_id=$2 AND template_name='lesson_reminder'
       ORDER BY created_at DESC LIMIT 1`,
      [tenant.id, participant.student_id],
    );
    expect(reminder.rows[0]?.body).toContain('quick check for your');
    expect((reminder.rows[0]?.payload as { buttons?: Array<{ title: string }> }).buttons?.map((b) => b.title)).toEqual([
      'Confirm',
      'Cancel',
    ]);
    expect((reminder.rows[0]?.payload as { templateLanguage?: string }).templateLanguage).toBe('en');
  });
});
