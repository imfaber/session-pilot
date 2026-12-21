import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../../container';
import { authOf, parse } from '../../http/helpers';
import { sectorPreset } from '../../domain/sectors';
import { localizeSectorPreset, normalizeLocale } from '../../i18n/messages';
import { templateCatalog } from '../../messaging/templates';

export async function settingsRoutes(app: FastifyInstance, deps: AppDeps): Promise<void> {
  app.get('/settings', async (request) => {
    const auth = authOf(request);
    const tenant = await deps.services.dashboard.tenant(auth.tenantId);
    const locale = normalizeLocale(tenant.locale);
    const usage = await deps.services.dashboard.usage(auth.tenantId);
    return {
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        sector: tenant.sector,
        timezone: tenant.timezone,
        currency: tenant.currency,
        locale,
        plan: tenant.plan,
        reminderHours: tenant.reminder_hours,
        cancellationWindowHours: tenant.cancellation_window_hours,
        recoveryOfferTtlMinutes: tenant.recovery_offer_ttl_minutes,
        recoveryLevelTolerance: Number(tenant.recovery_level_tolerance),
        autoRecovery: tenant.auto_recovery,
        whatsappPhoneNumberId: tenant.whatsapp_phone_number_id,
        whatsappDisplayPhone: tenant.whatsapp_display_phone,
        preset: localizeSectorPreset(sectorPreset(tenant.sector), locale),
      },
      whatsapp: {
        mode: deps.config.whatsappMode,
        connected: deps.config.whatsappMode === 'cloud' || Boolean(tenant.whatsapp_phone_number_id),
        verifyToken: tenant.whatsapp_verify_token ?? deps.config.whatsappVerifyToken,
        templates: templateCatalog(locale),
      },
      usage,
      team: (
        await deps.db.query<{ id: string; full_name: string; email: string; role: string; phone_e164: string | null }>(
          'SELECT id, full_name, email, role, phone_e164 FROM users WHERE tenant_id=$1 ORDER BY full_name',
          [auth.tenantId],
        )
      ).rows.map((row) => ({
        id: row.id,
        name: row.full_name,
        email: row.email,
        role: row.role,
        phone: row.phone_e164,
      })),
    };
  });

  app.patch('/settings', async (request) => {
    const auth = authOf(request);
    const input = parse(
      z.object({
        name: z.string().min(2).max(120).optional(),
        sector: z.enum(['tennis', 'padel', 'pilates', 'music', 'language']).optional(),
        timezone: z.string().max(60).optional(),
        locale: z.enum(['en', 'es']).optional(),
        plan: z.enum(['solo', 'club', 'school', 'scale']).optional(),
        reminderHours: z.number().int().min(1).max(72).optional(),
        cancellationWindowHours: z.number().int().min(0).max(72).optional(),
        recoveryOfferTtlMinutes: z.number().int().min(1).max(120).optional(),
        recoveryLevelTolerance: z.number().min(0.1).max(3).optional(),
        autoRecovery: z.boolean().optional(),
        whatsappPhoneNumberId: z.string().max(80).nullish(),
        whatsappDisplayPhone: z.string().max(40).nullish(),
      }),
      request.body,
    );
    const updated = await deps.services.dashboard.updateSettings(auth.tenantId, input);
    const updatedLocale = normalizeLocale(updated.locale);
    return {
      tenant: updated,
      preset: localizeSectorPreset(sectorPreset(updated.sector), updatedLocale),
    };
  });

  app.get('/settings/templates', async (request) => {
    const auth = authOf(request);
    const tenant = await deps.services.dashboard.tenant(auth.tenantId);
    return { templates: templateCatalog(normalizeLocale(tenant.locale)), mode: deps.config.whatsappMode };
  });
}
