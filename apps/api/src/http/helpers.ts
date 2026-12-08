import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import type { SessionPayload } from '../core/auth-tokens';
import { verifySession } from '../core/auth-tokens';
import { AppError, badRequest, forbidden, unauthorized } from '../core/errors';
import type { Config } from '../config';

declare module 'fastify' {
  interface FastifyRequest {
    auth: SessionPayload | null;
    rawBody?: string;
  }
}

export const SESSION_COOKIE = 'sp_session';

export function readAuth(request: FastifyRequest, config: Config): SessionPayload | null {
  const header = request.headers.authorization;
  const bearer = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  const cookie = request.cookies?.[SESSION_COOKIE];
  return verifySession(bearer ?? cookie, config.jwtSecret);
}

export function requireAuth(config: Config) {
  return async (request: FastifyRequest): Promise<void> => {
    const auth = readAuth(request, config);
    if (!auth) throw unauthorized();
    request.auth = auth;
  };
}

export function requireRole(...roles: string[]) {
  return async (request: FastifyRequest): Promise<void> => {
    if (!request.auth) throw unauthorized();
    if (!roles.includes(request.auth.role)) throw forbidden('This action requires a different role');
  };
}

export function authOf(request: FastifyRequest): SessionPayload {
  if (!request.auth) throw unauthorized();
  return request.auth;
}

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw badRequest('Validation failed', result.error.issues);
  }
  return result.data;
}

function requestIsHttps(request: FastifyRequest): boolean {
  // `trustProxy` is enabled on the Fastify instance, so `protocol` honours
  // `X-Forwarded-Proto` when a TLS proxy terminates HTTPS in front of the API.
  return request.protocol === 'https';
}

function cookieSecure(config: Config, request: FastifyRequest): boolean {
  if (config.sessionCookieSecure === 'always') return true;
  if (config.sessionCookieSecure === 'never') return false;
  return requestIsHttps(request);
}

export function setSessionCookie(
  reply: FastifyReply,
  token: string,
  config: Config,
  request: FastifyRequest,
): void {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cookieSecure(config, request),
    path: '/',
    maxAge: 7 * 24 * 60 * 60,
  });
}

export function clearSessionCookie(reply: FastifyReply, config: Config, request: FastifyRequest): void {
  reply.clearCookie(SESSION_COOKIE, { path: '/', secure: cookieSecure(config, request) });
}

export function handleError(error: unknown, request: FastifyRequest, reply: FastifyReply): FastifyReply {
  if (error instanceof AppError) {
    return reply.status(error.statusCode).send({
      error: {
        code: error.code,
        message: error.message,
        details: error.details ?? undefined,
      },
    });
  }
  if (error instanceof Error && error.name === 'ZodError') {
    return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: error.message } });
  }
  const code = (error as { code?: string }).code;
  if (code === '23505') {
    return reply.status(409).send({
      error: { code: 'CONFLICT', message: 'This record already exists' },
    });
  }
  if (code === '23503') {
    return reply.status(409).send({
      error: { code: 'CONFLICT', message: 'This record is still referenced by other data' },
    });
  }
  request.log.error({ err: error }, 'Unhandled request error');
  return reply.status(500).send({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong. Please try again.',
    },
  });
}
