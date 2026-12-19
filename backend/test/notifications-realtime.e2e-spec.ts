import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { App } from 'supertest/types';
import { UserRole } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  Actor,
  client,
  createActor,
  leadBody,
  MISSING_ID,
} from './utils/actors';
import { closeAll, collect, connect, wait } from './utils/sockets';
import { createTestApp, resetDatabase } from './utils/test-app';

interface Pushed {
  id: string;
  userId: string;
  type: string;
  metadata: Record<string, unknown>;
}

describe('Real-time notifications over Socket.IO (e2e)', () => {
  let app: INestApplication<App>;
  let api: ReturnType<typeof client>;
  let admin: Actor;
  let rep1: Actor;
  let rep2: Actor;

  beforeAll(async () => {
    app = await createTestApp();
    api = client(app);
  });

  beforeEach(async () => {
    await resetDatabase(app);
    admin = await createActor(app, 'admin@example.test', UserRole.ADMIN);
    rep1 = await createActor(app, 'rep1@example.test', UserRole.SALES_REP);
    rep2 = await createActor(app, 'rep2@example.test', UserRole.SALES_REP);
  });

  afterEach(() => closeAll());

  afterAll(async () => {
    await app.close();
  });

  describe('authentication', () => {
    it('accepts a valid token in auth or the Authorization header', async () => {
      await expect(connect(app, { token: rep1.token })).resolves.toBeDefined();
      await expect(
        connect(app, {}, { Authorization: `Bearer ${rep1.token}` }),
      ).resolves.toBeDefined();
    });

    it('rejects missing, malformed, expired, foreign-signed and deleted-user tokens', async () => {
      const jwt = app.get(JwtService);
      const expired = await jwt.signAsync({ sub: rep1.id }, { expiresIn: -10 });
      const foreign = await jwt.signAsync(
        { sub: rep1.id },
        { secret: 'another-secret-that-is-long-enough-123456' },
      );
      const ghost = await jwt.signAsync({ sub: MISSING_ID });
      for (const auth of [
        {},
        { token: 'not-a-jwt' },
        { token: expired },
        { token: foreign },
        { token: ghost },
      ]) {
        await expect(connect(app, auth)).rejects.toThrow('Unauthorized');
      }
    });

    it('rejects browser connections from origins that are not allowed', async () => {
      await expect(
        connect(app, { token: rep1.token }, { Origin: 'https://evil.example' }),
      ).rejects.toThrow();
      await expect(
        connect(
          app,
          { token: rep1.token },
          { Origin: 'http://localhost:3000' },
        ),
      ).resolves.toBeDefined();
    });

    it('disconnects with session_expired when the access token expires', async () => {
      const shortLived = await app
        .get(JwtService)
        .signAsync({ sub: rep1.id }, { expiresIn: 2 });
      const socket = await connect(app, { token: shortLived });
      const expired = new Promise<void>((resolve) =>
        socket.once('session_expired', () => resolve()),
      );
      const disconnected = new Promise<string>((resolve) =>
        socket.once('disconnect', resolve),
      );
      await expired;
      expect(await disconnected).toBe('io server disconnect');
    }, 10_000);
  });

  describe('delivery', () => {
    it('delivers only to the recipient, on every one of their connections', async () => {
      const rep1a = await connect(app, { token: rep1.token });
      const rep1b = await connect(app, { token: rep1.token });
      const rep2s = await connect(app, { token: rep2.token });
      const adminS = await connect(app, { token: admin.token });
      const [a, b, other, adminInbox] = [rep1a, rep1b, rep2s, adminS].map((s) =>
        collect<Pushed>(s, 'notification'),
      );

      // A client cannot choose its room: unknown events are ignored.
      rep2s.emit('join', `user:${rep1.id}`);

      const res = await api
        .post('/leads', leadBody({ assignedUserId: rep1.id }), admin)
        .expect(201);
      await wait(300);

      expect(a).toHaveLength(1);
      expect(b).toHaveLength(1);
      expect(a[0]).toMatchObject({
        userId: rep1.id,
        type: 'LEAD_ASSIGNED',
        metadata: { leadId: (res.body as { id: string }).id },
      });
      expect(other).toHaveLength(0);
      expect(adminInbox).toHaveLength(0);

      // The pushed notification is the stored one.
      const stored = (await api.get('/notifications', rep1).expect(200))
        .body as { data: Pushed[] };
      expect(stored.data[0].id).toBe(a[0].id);
    });

    it('pushes nothing when the transaction rolls back', async () => {
      const deal = (
        await api
          .post(
            '/deals',
            { name: 'D', value: '1', expectedClosingDate: '2027-01-01' },
            rep1,
          )
          .expect(201)
      ).body as { id: string };
      const socket = await connect(app, { token: rep1.token });
      const pushed = collect<Pushed>(socket, 'notification');
      await api
        .patch(
          `/deals/${deal.id}`,
          { stage: 'WON', ownerId: MISSING_ID },
          admin,
        )
        .expect(400);
      await wait(300);
      expect(pushed).toHaveLength(0);
    });

    it('keeps notifications for offline users and serves them after reconnecting', async () => {
      await api
        .post('/leads', leadBody({ assignedUserId: rep2.id }), admin)
        .expect(201); // rep2 offline
      const socket = await connect(app, { token: rep2.token });
      const live = collect<Pushed>(socket, 'notification');
      await wait(200);
      expect(live).toHaveLength(0); // nothing replayed over the socket

      const missed = (
        await api.get('/notifications?isRead=false', rep2).expect(200)
      ).body as { data: Pushed[] };
      expect(missed.data.map((n) => n.type)).toEqual(['LEAD_ASSIGNED']);

      await api
        .post('/leads', leadBody({ assignedUserId: rep2.id }), admin)
        .expect(201);
      await wait(300);
      expect(live).toHaveLength(1);
    });

    it('stored notifications survive even with no listeners at all', async () => {
      await api
        .post('/leads', leadBody({ assignedUserId: rep1.id }), admin)
        .expect(201);
      expect(
        await app
          .get(PrismaService)
          .notification.count({ where: { userId: rep1.id } }),
      ).toBe(1);
    });
  });
});
