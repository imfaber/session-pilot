import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { createTestContext, type TestContext } from './helpers';

const appSecret = 'test-app-secret';

describe('HTTP surface', () => {
  let ctx: TestContext;
  let app: FastifyInstance;

  beforeEach(async () => {
    ctx = await createTestContext({ whatsappAppSecret: appSecret, logLevel: 'error' });
    app = await buildApp(ctx.deps);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    await ctx.close();
  });

  it('exposes health and protects authenticated routes', async () => {
    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toMatchObject({ status: 'ok', database: 'postgres', whatsappMode: 'simulator' });

    const anonymous = await app.inject({ method: 'GET', url: '/dashboard/summary' });
    expect(anonymous.statusCode).toBe(401);
    expect(anonymous.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } });

    const badLogin = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'owner@northside.test', password: 'nope' },
    });
    expect(badLogin.statusCode).toBe(401);

    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'owner@northside.test', password: 'demo1234' },
    });
    expect(login.statusCode).toBe(200);
    const setCookie = login.headers['set-cookie'];
    const cookie = Array.isArray(setCookie) ? setCookie[0] : setCookie;
    expect(cookie).toContain('sp_session=');
    expect(cookie).toContain('HttpOnly');

    const summary = await app.inject({
      method: 'GET',
      url: '/dashboard/summary',
      headers: { cookie: cookie!.split(';')[0] },
    });
    expect(summary.statusCode).toBe(200);
    expect(summary.json()).toMatchObject({
      tenant: { id: ctx.tenant.id },
      kpis: { activeStudents: expect.any(Number) },
    });
  });

  it('only marks the session cookie Secure when the request is HTTPS', async () => {
    const login = async (headers: Record<string, string> = {}) => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers,
        payload: { email: 'owner@northside.test', password: 'demo1234' },
      });
      expect(response.statusCode).toBe(200);
      const setCookie = response.headers['set-cookie'];
      return Array.isArray(setCookie) ? setCookie[0]! : String(setCookie);
    };

    // Plain HTTP (LAN preview, docker compose on a machine IP): a browser would
    // silently drop a Secure cookie, so the session must stay usable.
    const plain = await login();
    expect(plain).toContain('sp_session=');
    expect(plain).toContain('HttpOnly');
    expect(plain).toContain('SameSite=Lax');
    expect(plain).not.toContain('Secure');

    // TLS terminated by a proxy forwards the protocol; keep the cookie Secure.
    expect(await login({ 'x-forwarded-proto': 'https' })).toContain('Secure');

    ctx.deps.config.sessionCookieSecure = 'always';
    expect(await login()).toContain('Secure');

    ctx.deps.config.sessionCookieSecure = 'never';
    expect(await login({ 'x-forwarded-proto': 'https' })).not.toContain('Secure');
  });

  it('verifies the Meta challenge and rejects unsigned webhooks', async () => {
    const challenge = await app.inject({
      method: 'GET',
      url: '/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=session-pilot-verify&hub.challenge=challenge-123',
    });
    expect(challenge.statusCode).toBe(200);
    expect(challenge.body).toBe('challenge-123');

    const wrongToken = await app.inject({
      method: 'GET',
      url: '/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=x',
    });
    expect(wrongToken.statusCode).toBe(403);

    const payload = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [],
    });
    const unsigned = await app.inject({
      method: 'POST',
      url: '/webhooks/whatsapp',
      headers: { 'content-type': 'application/json' },
      payload,
    });
    expect(unsigned.statusCode).toBe(401);
    expect(unsigned.json()).toMatchObject({ error: { code: 'INVALID_SIGNATURE' } });

    const signature = `sha256=${createHmac('sha256', appSecret).update(payload).digest('hex')}`;
    const signed = await app.inject({
      method: 'POST',
      url: '/webhooks/whatsapp',
      headers: { 'content-type': 'application/json', 'x-hub-signature-256': signature },
      payload,
    });
    expect(signed.statusCode).toBe(200);
    expect(signed.json()).toMatchObject({ received: true, processed: 0 });
  });

  it('processes a signed inbound message end to end', async () => {
    const payload = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: 'demo-tenant-phone-id', display_phone_number: '+39 02 5550 1200' },
                contacts: [{ wa_id: '393400001001', profile: { name: 'Sofia Rossi' } }],
                messages: [
                  {
                    from: '393400001001',
                    id: 'wamid.http.1',
                    timestamp: String(Math.floor(Date.now() / 1000)),
                    type: 'text',
                    text: { body: 'CREDITS' },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    const signature = `sha256=${createHmac('sha256', appSecret).update(payload).digest('hex')}`;

    const response = await app.inject({
      method: 'POST',
      url: '/webhooks/whatsapp',
      headers: { 'content-type': 'application/json', 'x-hub-signature-256': signature },
      payload,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ received: true, processed: 1 });

    const inbound = await ctx.db.query<{ body: string }>(
      "SELECT body FROM messages WHERE wa_message_id='wamid.http.1'",
    );
    expect(inbound.rows[0]?.body).toBe('CREDITS');

    const reply = await ctx.db.query<{ body: string }>(
      `SELECT body FROM messages
       WHERE direction='outbound' AND body LIKE 'You have % lesson credit%'
       ORDER BY created_at DESC LIMIT 1`,
    );
    expect(reply.rows[0]?.body).toContain('lesson credit');
  });
});
