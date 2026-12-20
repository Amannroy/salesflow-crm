import { INestApplication } from '@nestjs/common';
import { getOptionsToken } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types';
import { applyTrustProxy } from '../src/app.setup';
import { createTestApp, resetDatabase } from './utils/test-app';

/**
 * Other e2e files run with a very high limit so they are never throttled.
 * This file swaps in a strict limit to prove the protection works.
 */
const LIMIT = 3;

describe('Auth rate limiting (e2e)', () => {
  let app: INestApplication<App>;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp((builder) =>
      builder.overrideProvider(getOptionsToken()).useValue({
        throttlers: [{ limit: LIMIT, ttl: 60_000 }],
        errorMessage: 'Too many attempts. Please try again later.',
      }),
    );
    await resetDatabase(app);
  });

  afterAll(async () => {
    await app.close();
  });

  const badLogin = () =>
    api()
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'Wrong-Password-1' });

  it(`returns 429 after ${LIMIT} login attempts in the window`, async () => {
    for (let i = 0; i < LIMIT; i++) {
      await badLogin().expect(401);
    }

    const blocked = await badLogin().expect(429);
    expect(blocked.body).toMatchObject({
      statusCode: 429,
      message: 'Too many attempts. Please try again later.',
    });
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('counts register separately from login', async () => {
    const res = await api().post('/api/auth/register').send({
      name: 'Asha',
      email: 'asha@example.com',
      password: 'Correct-Horse-42',
    });
    expect(res.status).toBe(201);
  });

  it('does not throttle routes without the guard', async () => {
    for (let i = 0; i < LIMIT + 2; i++) {
      await api().get('/api/health').expect(200);
      await api().get('/api/auth/me').expect(401); // auth error, not 429
    }
  });
});

/**
 * Behind one trusted proxy (TRUST_PROXY=1), the proxy appends the real
 * client address as the last X-Forwarded-For entry. Here supertest plays
 * the proxy: the header it sends is what the API would receive.
 */
describe('Auth rate limiting behind a proxy (e2e)', () => {
  let app: INestApplication<App>;
  const api = () => request(app.getHttpServer());

  const loginFrom = (forwardedFor: string) =>
    api()
      .post('/api/auth/login')
      .set('X-Forwarded-For', forwardedFor)
      .send({ email: 'nobody@example.com', password: 'Wrong-Password-1' });

  beforeAll(async () => {
    app = await createTestApp((builder) =>
      builder.overrideProvider(getOptionsToken()).useValue({
        throttlers: [{ limit: LIMIT, ttl: 60_000 }],
      }),
    );
    applyTrustProxy(app, 1);
    await resetDatabase(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('ignores client-forged X-Forwarded-For entries', async () => {
    const client = '203.0.113.7';
    for (let i = 0; i < LIMIT; i++) {
      await loginFrom(`10.0.0.${i}, ${client}`).expect(401);
    }
    // A new forged address does not buy a fresh allowance.
    await loginFrom(`10.0.0.99, ${client}`).expect(429);
    await loginFrom(client).expect(429);
  });

  it('gives each real client its own limit', async () => {
    await loginFrom('198.51.100.9').expect(401);
  });
});
