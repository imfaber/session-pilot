import { createDatabase } from '../runtime';
import { loadConfig } from '../config';
import { migrate } from '../db/migrate';
import { bootstrapWorkspace } from '../db/bootstrap';

async function main(): Promise<void> {
  const config = loadConfig();
  const db = await createDatabase(config);
  try {
    await migrate(db);
    const result = await bootstrapWorkspace(db, config);
    if (result.created) {
      console.log('Workspace bootstrapped.');
      console.log(`  Workspace: ${config.bootstrap.workspaceName} (${config.bootstrap.workspaceSlug})`);
      console.log(`  Owner: ${result.ownerEmail}`);
    } else if (result.reason === 'already-initialized') {
      console.log('Database already contains a workspace — nothing to bootstrap.');
    } else {
      console.log('Set BOOTSTRAP_OWNER_EMAIL and BOOTSTRAP_OWNER_PASSWORD to create the first workspace.');
    }
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
