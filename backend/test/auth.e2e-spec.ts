import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { App } from 'supertest/types';
import { JWT_AUDIENCE, JWT_ISSUER } from '../src/auth/auth.constants';
import { PasswordService } from '../src/auth/password.service';
import { UserRole } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDatabase } from './utils/test-app';

const PASSWORD = 'Correct-Horse-42';
const SAFE_USER_KEYS = [
  'createdAt',
  'email',
  'id',
  'name',
  'role',
  'updatedAt',
];

interface UserBody {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

interface LoginBody {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  user: UserBody;
}

/** Decodes a JWT segment for assertions (no verification). */
const decodeSegment = (segment: string): Record<string, unknown> =>
  JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as Record<
    string,
    unknown
  >;

describe('Authentication (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const api = () => request(app.getHttpServer());

  const register = (body: Record<string, unknown>) =>
    api().post('/api/auth/register').send(body);

  const login = async (email: string, password = PASSWORD) => {
    const res = await api()
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);
    return res.body as LoginBody;
  };

  /** Creates a user directly (e.g. an ADMIN, which the API never creates). */
  const createUser = async (email: string, role: UserRole) =>
    prisma.user.create({
      data: {
        name: `Test ${role}`,
        email,
        role,
        passwordHash: await app.get(PasswordService).hash(PASSWORD),
      },
    });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('runs against the isolated test database', async () => {
    const [{ db }] = await prisma.$queryRaw<{ db: string }[]>`
      SELECT current_database() AS db`;
    expect(db).toMatch(/_test$/);
  });

  describe('POST /api/auth/register', () => {
    it('creates a SALES_REP with a normalized email and returns only safe fields', async () => {
      const res = await register({
        name: '  Asha Verma  ',
        email: '  Asha.Verma@Example.COM ',
        password: PASSWORD,
      }).expect(201);

      const body = res.body as UserBody;
      expect(Object.keys(body).sort()).toEqual(SAFE_USER_KEYS);
      expect(body).toMatchObject({
        name: 'Asha Verma',
        email: 'asha.verma@example.com',
        role: 'SALES_REP',
      });
      expect(JSON.stringify(body)).not.toContain(PASSWORD);
    });

    it('stores a bcrypt hash, never the plaintext password', async () => {
      await register({
        name: 'Asha',
        email: 'asha@example.com',
        password: PASSWORD,
      }).expect(201);

      const row = await prisma.user.findUniqueOrThrow({
        where: { email: 'asha@example.com' },
      });
      expect(row.passwordHash).toMatch(/^\$2b\$12\$/);
      expect(row.passwordHash).not.toContain(PASSWORD);
    });

    it('returns 409 for a duplicate email, regardless of case and spaces', async () => {
      await register({
        name: 'First',
        email: 'dup@example.com',
        password: PASSWORD,
      }).expect(201);

      const res = await register({
        name: 'Second',
        email: '  DUP@Example.com ',
        password: PASSWORD,
      }).expect(409);
      expect(res.body).toMatchObject({
        message: 'Email is already registered',
      });
    });

    it('lets exactly one of several concurrent registrations succeed', async () => {
      const attempts = await Promise.all(
        Array.from({ length: 8 }, () =>
          register({
            name: 'Racer',
            email: 'race@example.com',
            password: PASSWORD,
          }),
        ),
      );

      const statuses = attempts.map((r) => r.status).sort();
      expect(statuses).toEqual([201, 409, 409, 409, 409, 409, 409, 409]);
      await expect(
        prisma.user.count({ where: { email: 'race@example.com' } }),
      ).resolves.toBe(1);
    });

    it.each([
      ['an invalid email', { email: 'not-an-email' }, 'email must be an email'],
      [
        'a short password',
        { password: 'short' },
        'password must be longer than or equal to 8 characters',
      ],
      [
        'a password over 72 bytes',
        { password: 'é'.repeat(37) },
        'password must not exceed 72 bytes (UTF-8)',
      ],
      [
        'a blank name',
        { name: '   ' },
        'name must be longer than or equal to 2 characters',
      ],
      ['a non-string name', { name: 42 }, 'name must be a string'],
    ])('rejects %s with 400', async (_case, override, message) => {
      const res = await register({
        name: 'Valid Name',
        email: 'valid@example.com',
        password: PASSWORD,
        ...override,
      }).expect(400);

      expect((res.body as { message: string[] }).message).toContain(message);
      await expect(prisma.user.count()).resolves.toBe(0);
    });

    it.each([
      ['role', { role: 'ADMIN' }],
      ['passwordHash', { passwordHash: '$2b$12$attackerControlledHash' }],
    ])(
      'rejects role escalation via "%s" and creates nothing',
      async (field, extra) => {
        const res = await register({
          name: 'Mallory',
          email: 'mallory@example.com',
          password: PASSWORD,
          ...extra,
        }).expect(400);

        expect((res.body as { message: string[] }).message).toContain(
          `property ${field} should not exist`,
        );
        await expect(prisma.user.count()).resolves.toBe(0);
      },
    );
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => {
      await register({
        name: 'Asha',
        email: 'asha@example.com',
        password: PASSWORD,
      }).expect(201);
    });

    it('returns a one-hour HS256 Bearer token and a safe profile', async () => {
      const body = await login('  ASHA@example.com ');

      expect(body.tokenType).toBe('Bearer');
      expect(body.expiresIn).toBe(3600);
      expect(Object.keys(body.user).sort()).toEqual(SAFE_USER_KEYS);

      const [header, payload] = body.accessToken.split('.');
      expect(decodeSegment(header)).toMatchObject({ alg: 'HS256' });
      const claims = decodeSegment(payload);
      expect(claims).toMatchObject({
        sub: body.user.id,
        iss: JWT_ISSUER,
        aud: JWT_AUDIENCE,
      });
      expect(Number(claims.exp) - Number(claims.iat)).toBe(3600);
      // The role is not trusted from the token, so it is not put in it.
      expect(claims).not.toHaveProperty('role');
    });

    it('gives a wrong password and an unknown email the same generic 401', async () => {
      const wrongPassword = await api()
        .post('/api/auth/login')
        .send({ email: 'asha@example.com', password: 'Wrong-Password-1' })
        .expect(401);
      const unknownEmail = await api()
        .post('/api/auth/login')
        .send({ email: 'nobody@example.com', password: PASSWORD })
        .expect(401);

      expect(wrongPassword.body).toEqual({
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Invalid email or password',
      });
      expect(unknownEmail.body).toEqual(wrongPassword.body);
    });

    it('rejects unexpected fields', async () => {
      await api()
        .post('/api/auth/login')
        .send({ email: 'asha@example.com', password: PASSWORD, role: 'ADMIN' })
        .expect(400);
    });
  });

  describe('JWT protection (GET /api/auth/me)', () => {
    let token: string;
    let userId: string;

    beforeEach(async () => {
      await createUser('rep@example.com', UserRole.SALES_REP);
      const body = await login('rep@example.com');
      token = body.accessToken;
      userId = body.user.id;
    });

    const me = () => api().get('/api/auth/me');

    it('returns the safe profile for a valid token', async () => {
      const res = await me()
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(Object.keys(res.body as object).sort()).toEqual(SAFE_USER_KEYS);
      expect(res.body).toMatchObject({ id: userId, email: 'rep@example.com' });
    });

    it('rejects a missing token', async () => {
      await me().expect(401);
    });

    it('rejects a non-Bearer scheme', async () => {
      await me().set('Authorization', `Token ${token}`).expect(401);
    });

    it('rejects a malformed token', async () => {
      await me().set('Authorization', 'Bearer not.a.jwt').expect(401);
    });

    it('rejects a token whose payload was tampered with', async () => {
      const [header, payload, signature] = token.split('.');
      const forged = Buffer.from(
        JSON.stringify({
          ...decodeSegment(payload),
          sub: '00000000-0000-0000-0000-000000000000',
        }),
      ).toString('base64url');

      await me()
        .set('Authorization', `Bearer ${header}.${forged}.${signature}`)
        .expect(401);
    });

    it('rejects an unsigned "alg: none" token', async () => {
      const header = Buffer.from('{"alg":"none","typ":"JWT"}').toString(
        'base64url',
      );
      const payload = token.split('.')[1];
      await me()
        .set('Authorization', `Bearer ${header}.${payload}.`)
        .expect(401);
    });

    it('rejects a token signed with a different secret', async () => {
      const foreign = new JwtService().sign(
        { sub: userId },
        {
          secret: 'a-completely-different-secret-0123456789abcdef',
          algorithm: 'HS256',
          issuer: JWT_ISSUER,
          audience: JWT_AUDIENCE,
          expiresIn: 3600,
        },
      );
      await me().set('Authorization', `Bearer ${foreign}`).expect(401);
    });

    it('rejects an expired token', async () => {
      // Correctly signed by the app's own JwtService, but already expired.
      const expired = app
        .get(JwtService)
        .sign({ sub: userId }, { expiresIn: -60 });
      await me().set('Authorization', `Bearer ${expired}`).expect(401);
    });
  });

  describe('Role enforcement (GET /api/users/sales-reps)', () => {
    let adminToken: string;
    let repToken: string;
    let repId: string;

    beforeEach(async () => {
      await createUser('admin@example.com', UserRole.ADMIN);
      await createUser('zara@example.com', UserRole.SALES_REP);
      await createUser('bob@example.com', UserRole.SALES_REP);
      adminToken = (await login('admin@example.com')).accessToken;
      const rep = await login('zara@example.com');
      repToken = rep.accessToken;
      repId = rep.user.id;
    });

    const salesReps = (token?: string) => {
      const req = api().get('/api/users/sales-reps');
      return token ? req.set('Authorization', `Bearer ${token}`) : req;
    };

    it('lets an ADMIN list sales reps with assignment fields only', async () => {
      const res = await salesReps(adminToken).expect(200);
      const reps = res.body as Record<string, unknown>[];

      expect(reps.map((r) => r.email)).toEqual([
        'bob@example.com',
        'zara@example.com',
      ]);
      for (const rep of reps) {
        expect(Object.keys(rep).sort()).toEqual(['email', 'id', 'name']);
      }
    });

    it('denies a SALES_REP with 403', async () => {
      const res = await salesReps(repToken).expect(403);
      expect(res.body).toMatchObject({ message: 'Insufficient permissions' });
    });

    it('requires authentication', async () => {
      await salesReps().expect(401);
    });

    it('applies role changes immediately to an existing token', async () => {
      await prisma.user.update({
        where: { id: repId },
        data: { role: UserRole.ADMIN },
      });
      await salesReps(repToken).expect(200);

      await prisma.user.update({
        where: { id: repId },
        data: { role: UserRole.SALES_REP },
      });
      await salesReps(repToken).expect(403);
    });

    it('rejects the token of a user who has been deleted', async () => {
      await prisma.user.delete({ where: { id: repId } });

      await api()
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${repToken}`)
        .expect(401);
    });
  });
});
