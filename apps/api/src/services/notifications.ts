import type { Database } from '../db/database';
import type { SqlClient } from '../db/database';
import type { NotificationRow } from '../db/rows';
import { newId } from '../core/crypto';

export async function notify(
  db: Database,
  input: {
    tenantId: string;
    userId?: string | null;
    type?: string;
    title: string;
    body?: string;
    link?: string;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO notifications (id, tenant_id, user_id, type, title, body, link)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [
      newId(),
      input.tenantId,
      input.userId ?? null,
      input.type ?? 'info',
      input.title,
      input.body ?? null,
      input.link ?? null,
    ],
  );
}

export async function notifyTx(
  tx: SqlClient,
  input: {
    tenantId: string;
    userId?: string | null;
    type?: string;
    title: string;
    body?: string;
    link?: string;
  },
): Promise<void> {
  await tx.query(
    `INSERT INTO notifications (id, tenant_id, user_id, type, title, body, link)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [
      newId(),
      input.tenantId,
      input.userId ?? null,
      input.type ?? 'info',
      input.title,
      input.body ?? null,
      input.link ?? null,
    ],
  );
}

export function mapNotification(row: NotificationRow) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    link: row.link,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}
