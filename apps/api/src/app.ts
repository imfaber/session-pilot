import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import type { AppDeps } from './container';
import { handleError, requireAuth } from './http/helpers';
import { authRoutes } from './http/routes/auth';
import { dashboardRoutes } from './http/routes/dashboard';
import { studentRoutes } from './http/routes/students';
import { lessonRoutes } from './http/routes/lessons';
import { recoveryRoutes } from './http/routes/recovery';
import { weatherRoutes } from './http/routes/weather';
import { settingsRoutes } from './http/routes/settings';
import { messagingRoutes } from './http/routes/messaging';
import { webhookRoutes } from './http/routes/webhooks';

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: deps.config.logLevel,
      redact: ['req.headers.authorization', 'req.headers.cookie', 'password', '*.password', '*.password_hash'],
    },
    trustProxy: true,
    bodyLimit: 2 * 1024 * 1024,
  });

  await app.register(cookie);
  await app.register(cors, {
    origin: deps.config.webOrigin.split(',').map((origin) => origin.trim()),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Hub-Signature-256'],
  });
  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });
  await app.register(rateLimit, {
    global: true,
    max: 600,
    timeWindow: '1 minute',
  });

  app.addContentTypeParser('application/json', { parseAs: 'string' }, (request, body, done) => {
    const raw = typeof body === 'string' ? body : body.toString('utf8');
    request.rawBody = raw;
    if (!raw) return done(null, {});
    try {
      done(null, JSON.parse(raw));
    } catch (error) {
      done(error as Error);
    }
  });

  app.setErrorHandler((error, request, reply) => handleError(error, request, reply));

  app.get('/health', async () => {
    await deps.db.query('SELECT 1');
    return {
      status: 'ok',
      database: deps.db.kind,
      whatsappMode: deps.config.whatsappMode,
      time: deps.clock.now().toISOString(),
    };
  });

  await app.register(authRoutes, deps);
  await app.register(webhookRoutes, deps);

  await app.register(async (protectedApp) => {
    protectedApp.addHook('onRequest', requireAuth(deps.config));
    await protectedApp.register(dashboardRoutes, deps);
    await protectedApp.register(studentRoutes, deps);
    await protectedApp.register(lessonRoutes, deps);
    await protectedApp.register(recoveryRoutes, deps);
    await protectedApp.register(weatherRoutes, deps);
    await protectedApp.register(settingsRoutes, deps);
    await protectedApp.register(messagingRoutes, deps);
  });

  return app;
}
