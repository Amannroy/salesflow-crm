import { INestApplication } from '@nestjs/common';
import { getOptionsToken } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types';
import { clientIpTracker } from '../src/auth/client-ip';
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
 * Behind Render's edge, the client IP comes from CLIENT_IP_HEADER, which
 * the edge overwrites. X-Forwarded-For, which clients can fill freely,
 * must not influence the limit.
 */
describe('Auth rate limiting with CLIENT_IP_HEADER (e2e)', () => {
  let app: INestApplication<App>;
  const api = () => request(app.getHttpServer());

  const loginFrom = (headers: Record<string, string>) =>
    api()
      .post('/api/auth/login')
      .set(headers)
      .send({ email: 'nobody@example.com', password: 'Wrong-Password-1' });

  beforeAll(async () => {
    app = await createTestApp((builder) =>
      builder.overrideProvider(getOptionsToken()).useValue({
        throttlers: [{ limit: LIMIT, ttl: 60_000 }],
        getTracker: clientIpTracker('true-client-ip'),
      }),
    );
    await resetDatabase(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('ignores X-Forwarded-For entirely', async () => {
    const client = { 'True-Client-IP': '203.0.113.7' };
    for (let i = 0; i < LIMIT; i++) {
      await loginFrom({ ...client, 'X-Forwarded-For': `10.0.0.${i}` }).expect(
        401,
      );
    }
    await loginFrom({ ...client, 'X-Forwarded-For': '10.0.0.99' }).expect(429);
  });

  it('gives each client IP its own limit', async () => {
    await loginFrom({ 'True-Client-IP': '198.51.100.9' }).expect(401);
  });
});
