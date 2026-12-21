import type { Database } from '../db/database';
import type { TenantRow, UserRow } from '../db/rows';
import type { Config } from '../config';
import { unauthorized } from '../core/errors';
import { verifyPassword } from '../core/crypto';
import { signSession, type SessionPayload } from '../core/auth-tokens';
import { sectorPreset } from '../domain/sectors';
import { localizeSectorPreset, normalizeLocale } from '../i18n/messages';
import { audit } from '../services/audit';

export class AuthService {
  constructor(
    private readonly deps: {
      db: Database;
      config: Config;
    },
  ) {}

  async login(email: string, password: string): Promise<{ token: string; user: UserRow; tenant: TenantRow }> {
    const result = await this.deps.db.query<UserRow & { tenant_name: string }>(
      'SELECT * FROM users WHERE lower(email)=lower($1) LIMIT 1',
      [email.trim()],
    );
    const user = result.rows[0];
    if (!user || !user.active || !verifyPassword(password, user.password_hash)) {
      throw unauthorized('Invalid email or password');
    }
    const tenantResult = await this.deps.db.query<TenantRow>('SELECT * FROM tenants WHERE id=$1', [user.tenant_id]);
    const tenant = tenantResult.rows[0];
    if (!tenant) throw unauthorized('Workspace is not available');
    await this.deps.db.query('UPDATE users SET last_login_at=now() WHERE id=$1', [user.id]);
    await audit(this.deps.db, {
      tenantId: tenant.id,
      actorUserId: user.id,
      action: 'auth.login',
      entityType: 'user',
      entityId: user.id,
    });
    const token = signSession(
      {
        sub: user.id,
        tenantId: tenant.id,
        email: user.email,
        name: user.full_name,
        role: user.role,
      },
      this.deps.config.jwtSecret,
    );
    return { token, user, tenant };
  }

  async me(auth: SessionPayload) {
    const result = await this.deps.db.query<UserRow>(
      'SELECT * FROM users WHERE id=$1 AND tenant_id=$2 AND active=true',
      [auth.sub, auth.tenantId],
    );
    const user = result.rows[0];
    if (!user) throw unauthorized('Session is no longer valid');
    const tenantResult = await this.deps.db.query<TenantRow>('SELECT * FROM tenants WHERE id=$1', [auth.tenantId]);
    const tenant = tenantResult.rows[0];
    if (!tenant) throw unauthorized('Workspace is not available');
    const locale = normalizeLocale(tenant.locale);
    return {
      user: {
        id: user.id,
        name: user.full_name,
        email: user.email,
        role: user.role,
        phone: user.phone_e164,
      },
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        sector: tenant.sector,
        plan: tenant.plan,
        timezone: tenant.timezone,
        currency: tenant.currency,
        locale,
        whatsappConnected: Boolean(tenant.whatsapp_phone_number_id),
        whatsappPhone: tenant.whatsapp_display_phone,
        preset: localizeSectorPreset(sectorPreset(tenant.sector), locale),
      },
    };
  }
}
