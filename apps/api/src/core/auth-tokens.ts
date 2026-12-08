import { createHmac, timingSafeEqual } from 'node:crypto';

export interface SessionPayload {
  sub: string;
  tenantId: string;
  email: string;
  name: string;
  role: string;
  exp: number;
}

const encode = (value: string | Buffer): string =>
  Buffer.from(value).toString('base64url');

const decode = (value: string): Buffer => Buffer.from(value, 'base64url');

export function signSession(payload: Omit<SessionPayload, 'exp'>, secret: string, ttlSeconds = 60 * 60 * 24 * 7): string {
  const header = encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = encode(
    JSON.stringify({
      ...payload,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    }),
  );
  const signature = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

export function verifySession(token: string | undefined, secret: string): SessionPayload | null {
  if (!token) return null;
  const [header, body, signature] = token.split('.');
  if (!header || !body || !signature) return null;
  const expected = createHmac('sha256', secret).update(`${header}.${body}`).digest();
  const actual = decode(signature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const payload = JSON.parse(decode(body).toString('utf8')) as SessionPayload;
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    if (!payload.sub || !payload.tenantId) return null;
    return payload;
  } catch {
    return null;
  }
}

export function verifyWhatsAppSignature(rawBody: string, signature: string | undefined, appSecret: string | undefined): boolean {
  if (!appSecret) return true;
  if (!signature?.startsWith('sha256=')) return false;
  const expected = createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const actual = signature.slice('sha256='.length);
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'));
}
