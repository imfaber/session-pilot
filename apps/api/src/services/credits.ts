import type { SqlClient } from '../db/database';
import type { CreditLedgerRow, StudentRow } from '../db/rows';
import { num } from '../db/rows';
import { newId } from '../core/crypto';
import { conflict, notFound } from '../core/errors';

export interface CreditChange {
  tenantId: string;
  studentId: string;
  delta: number;
  reason: string;
  referenceType?: string;
  referenceId?: string;
  createdBy?: string | null;
  metadata?: Record<string, unknown>;
}

export async function applyCreditDelta(
  tx: SqlClient,
  change: CreditChange,
): Promise<{ balance: number; ledger: CreditLedgerRow }> {
  const students = await tx.query<Pick<StudentRow, 'id' | 'credit_balance'>>(
    'SELECT id, credit_balance FROM students WHERE id = $1 AND tenant_id = $2 FOR UPDATE',
    [change.studentId, change.tenantId],
  );
  const student = students.rows[0];
  if (!student) throw notFound('Student not found');
  const balance = student.credit_balance + change.delta;
  if (balance < 0) {
    throw conflict('Not enough lesson credits to complete this action');
  }
  await tx.query(
    'UPDATE students SET credit_balance = $1, updated_at = now() WHERE id = $2 AND tenant_id = $3',
    [balance, change.studentId, change.tenantId],
  );
  const id = newId();
  const ledger = await tx.query<CreditLedgerRow>(
    `INSERT INTO credit_ledger
      (id, tenant_id, student_id, delta, balance_after, reason, reference_type, reference_id, created_by, metadata)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING *`,
    [
      id,
      change.tenantId,
      change.studentId,
      change.delta,
      balance,
      change.reason,
      change.referenceType ?? null,
      change.referenceId ?? null,
      change.createdBy ?? null,
      JSON.stringify(change.metadata ?? {}),
    ],
  );
  return { balance, ledger: ledger.rows[0] };
}

export function mapLedger(row: CreditLedgerRow) {
  return {
    id: row.id,
    delta: row.delta,
    balanceAfter: row.balance_after,
    reason: row.reason,
    referenceType: row.reference_type,
    referenceId: row.reference_id,
    createdAt: row.created_at,
  };
}

export function mapStudent(row: StudentRow) {
  const preferredDays = Array.isArray(row.preferred_days)
    ? row.preferred_days
    : typeof row.preferred_days === 'string'
      ? (JSON.parse(row.preferred_days) as number[])
      : [];
  return {
    id: row.id,
    fullName: row.full_name,
    phone: row.phone_e164,
    email: row.email,
    level: num(row.level, 3),
    levelSource: row.level_source,
    yearsPractice: row.years_practice,
    weeklyFrequency: row.weekly_frequency,
    preferredDays,
    preferredTimeStart: row.preferred_time_start,
    preferredTimeEnd: row.preferred_time_end,
    objectives: row.objectives,
    notes: row.notes,
    status: row.status,
    creditBalance: row.credit_balance,
    attendanceRate: num(row.attendance_rate, 0.9),
    optInAt: row.opt_in_at,
    optOutAt: row.opt_out_at,
    consentSource: row.consent_source,
    lastInboundAt: row.last_inbound_at,
    createdAt: row.created_at,
    initials: row.full_name
      .split(' ')
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase(),
  };
}
