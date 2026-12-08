import { createRuntime } from './runtime';
import { buildApp } from './app';

async function main(): Promise<void> {
  const runtime = await createRuntime();
  const app = await buildApp(runtime);
  if (runtime.config.scheduler) runtime.scheduler.start();

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Shutting down');
    runtime.scheduler.stop();
    await app.close();
    await runtime.db.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ port: runtime.config.port, host: runtime.config.host });
  app.log.info(
    {
      database: runtime.db.kind,
      seeded: runtime.bootstrap.created,
      bootstrap: runtime.bootstrap.reason ?? 'created',
      whatsappMode: runtime.config.whatsappMode,
      scheduler: runtime.config.scheduler,
    },
    'SessionPilot API ready',
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
