import type { Database, SqlClient } from '../db/database';
import { newId } from '../core/crypto';

export async function audit(
  db: Database | SqlClient,
  input: {
    tenantId: string;
    actorUserId?: string | null;
    action: string;
    entityType?: string;
    entityId?: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO audit_log (id, tenant_id, actor_user_id, action, entity_type, entity_id, metadata)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [
      newId(),
      input.tenantId,
      input.actorUserId ?? null,
      input.action,
      input.entityType ?? null,
      input.entityId ?? null,
      JSON.stringify(input.metadata ?? {}),
    ],
  );
}
