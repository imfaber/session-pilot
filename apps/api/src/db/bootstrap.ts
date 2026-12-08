import type { Config } from '../config';
import type { Database } from './database';
import { hashPassword, newId } from '../core/crypto';
import { sectorPreset } from '../domain/sectors';

export interface BootstrapResult {
  created: boolean;
  reason?: 'already-initialized' | 'not-configured';
  tenantId?: string;
  ownerEmail?: string;
}

const resourceKind = (sector: string): string => {
  if (sector === 'pilates') return 'studio';
  if (sector === 'music' || sector === 'language') return 'room';
  return 'court';
};

/**
 * Creates the first workspace and owner account on an empty database.
 *
 * This replaces the old demo seed. It is idempotent: as soon as any workspace
 * exists the bootstrap is skipped, so it is safe to run on every boot and in
 * every replica. Credentials come exclusively from BOOTSTRAP_* environment
 * variables; without them the database stays empty and the operator is told.
 */
export async function bootstrapWorkspace(db: Database, config: Config): Promise<BootstrapResult> {
  const existing = await db.query<{ count: number | string }>('SELECT count(*)::int AS count FROM tenants');
  if (Number(existing.rows[0]?.count ?? 0) > 0) {
    return { created: false, reason: 'already-initialized' };
  }

  const { bootstrap } = config;
  if (!bootstrap.ownerEmail || !bootstrap.ownerPassword) {
    return { created: false, reason: 'not-configured' };
  }

  const tenantId = newId();
  const ownerId = newId();
  const resourceId = newId();
  const preset = sectorPreset(bootstrap.sector);
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx.query(
      `INSERT INTO tenants
        (id, name, slug, sector, timezone, currency, plan, whatsapp_verify_token, onboarded_at, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,'club',$7,$8,$8,$8)`,
      [
        tenantId,
        bootstrap.workspaceName,
        bootstrap.workspaceSlug,
        bootstrap.sector,
        bootstrap.timezone,
        bootstrap.currency,
        config.whatsappVerifyToken,
        now,
      ],
    );

    await tx.query(
      `INSERT INTO users (id, tenant_id, email, full_name, role, password_hash, active, created_at)
       VALUES ($1,$2,$3,$4,'owner',$5,true,$6)`,
      [
        ownerId,
        tenantId,
        bootstrap.ownerEmail!.toLowerCase(),
        bootstrap.ownerName ?? 'Admin',
        hashPassword(bootstrap.ownerPassword!),
        now,
      ],
    );

    await tx.query(
      `INSERT INTO resources (id, tenant_id, name, kind, capacity, active, sort_order, created_at)
       VALUES ($1,$2,$3,$4,1,true,0,$5)`,
      [resourceId, tenantId, `${preset.resourceLabel} 1`, resourceKind(bootstrap.sector), now],
    );

    await tx.query(
      `INSERT INTO audit_log (id, tenant_id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
       VALUES ($1,$2,$3,'workspace.bootstrap','tenant',$2,$4,$5)`,
      [newId(), tenantId, ownerId, JSON.stringify({ source: 'environment' }), now],
    );
  });

  return { created: true, tenantId, ownerEmail: bootstrap.ownerEmail.toLowerCase() };
}
