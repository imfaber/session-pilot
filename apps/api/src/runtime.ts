import { loadConfig, type Config } from './config';
import { systemClock, type Clock } from './core/clock';
import type { Database } from './db/database';
import { PgDatabase } from './db/pg';
import { migrate } from './db/migrate';
import { bootstrapWorkspace, type BootstrapResult } from './db/bootstrap';
import { createContainer, type AppDeps } from './container';
import type { MessagingGateway } from './messaging/gateway';

export async function createDatabase(config: Config): Promise<Database> {
  if (!config.databaseUrl) {
    throw new Error('DATABASE_URL is required. Point it at a PostgreSQL instance (see docker-compose.yml).');
  }
  return PgDatabase.create(config.databaseUrl);
}

export async function createRuntime(
  options: {
    config?: Config;
    db?: Database;
    clock?: Clock;
    gateway?: MessagingGateway;
    bootstrap?: boolean;
  } = {},
): Promise<AppDeps & { bootstrap: BootstrapResult }> {
  const config = options.config ?? loadConfig();
  const clock = options.clock ?? systemClock;
  const db = options.db ?? (await createDatabase(config));
  if (config.autoMigrate) await migrate(db);
  const bootstrap =
    options.bootstrap === false
      ? ({ created: false, reason: 'not-configured' } as BootstrapResult)
      : await bootstrapWorkspace(db, config);
  const deps = createContainer(config, db, clock, options.gateway);
  return { ...deps, bootstrap };
}
