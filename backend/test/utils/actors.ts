import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { UserRole } from '../../src/generated/prisma/client';
import { PrismaService } from '../../src/prisma/prisma.service';

export interface Actor {
  id: string;
  token: string;
}

/**
 * Creates a user directly in the test database and signs a real access
 * token for it (no bcrypt work: login itself is covered by auth.e2e-spec).
 */
export async function createActor(
  app: INestApplication,
  email: string,
  role: UserRole,
): Promise<Actor> {
  const user = await app.get(PrismaService).user.create({
    data: {
      name: email.split('@')[0],
      email,
      role,
      passwordHash: 'not-a-real-hash',
    },
  });
  const token = await app.get(JwtService).signAsync({ sub: user.id });
  return { id: user.id, token };
}

/** Small typed wrapper around supertest with a bearer token. */
export function client(app: INestApplication<App>) {
  const server = app.getHttpServer();
  const auth = (actor?: Actor) => (req: request.Test) =>
    actor ? req.set('Authorization', `Bearer ${actor.token}`) : req;
  return {
    get: (path: string, actor?: Actor) =>
      auth(actor)(request(server).get(`/api${path}`)),
    post: (path: string, body: object, actor?: Actor) =>
      auth(actor)(request(server).post(`/api${path}`).send(body)),
    patch: (path: string, body: object, actor?: Actor) =>
      auth(actor)(request(server).patch(`/api${path}`).send(body)),
    delete: (path: string, actor?: Actor) =>
      auth(actor)(request(server).delete(`/api${path}`)),
  };
}

export const MISSING_ID = '00000000-0000-4000-8000-000000000000';

let counter = 0;
export const leadBody = (overrides: Record<string, unknown> = {}) => ({
  name: `Lead ${++counter}`,
  email: `lead${counter}@example.test`,
  phone: '+91 98765 43210',
  company: `Company ${counter}`,
  source: 'Website',
  ...overrides,
});
