import { createRuntime } from './runtime';

async function main(): Promise<void> {
  const runtime = await createRuntime({ bootstrap: false });
  runtime.scheduler.start(1000);
  console.log(
    JSON.stringify({
      level: 'info',
      message: 'SessionPilot worker started',
      database: runtime.db.kind,
      whatsappMode: runtime.config.whatsappMode,
    }),
  );

  const shutdown = async (signal: string) => {
    console.log(JSON.stringify({ level: 'info', message: 'Worker shutting down', signal }));
    runtime.scheduler.stop();
    await runtime.db.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  setInterval(() => undefined, 1 << 30);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
