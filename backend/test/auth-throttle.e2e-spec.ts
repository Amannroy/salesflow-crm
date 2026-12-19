import { INestApplication } from '@nestjs/common';
import { getOptionsToken } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types';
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
    const res = await api()
      .post('/api/auth/register')
      .send({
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
