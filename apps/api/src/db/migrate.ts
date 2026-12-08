import fs from 'node:fs/promises';
import path from 'node:path';
import type { Database } from './database';

// Works from both `dist/db` (compiled) and `src/db` (tsx/Vitest) without
// relying on the working directory for production deployments.
async function migrationsDirectory(): Promise<string> {
  const local = path.join(typeof __dirname === 'string' ? __dirname : process.cwd(), 'migrations');
  try {
    await fs.access(local);
    return local;
  } catch {
    return path.resolve(process.cwd(), 'src/db/migrations');
  }
}

export async function migrate(db: Database): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  const migrationsDir = await migrationsDirectory();
  const files = (await fs.readdir(migrationsDir)).filter((file) => file.endsWith('.sql')).sort();
  const applied = await db.query<{ id: string }>('SELECT id FROM schema_migrations');
  const appliedIds = new Set(applied.rows.map((row) => row.id));

  for (const file of files) {
    if (appliedIds.has(file)) continue;
    const sql = await fs.readFile(path.join(migrationsDir, file), 'utf8');
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query('INSERT INTO schema_migrations (id) VALUES ($1)', [file]);
    });
  }
}

export async function resetDatabase(db: Database): Promise<void> {
  await db.exec(`
    TRUNCATE TABLE
      audit_log, notifications, level_feedback, weather_closures,
      whatsapp_sessions, jobs, credit_ledger, messages,
      recovery_offers, recovery_campaigns, lesson_participants,
      lessons, waitlist, students, resources, users, tenants
    RESTART IDENTITY CASCADE;
  `);
}
