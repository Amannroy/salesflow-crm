import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let controller: HealthController;
  const prisma = { ping: jest.fn<Promise<void>, []>() };

  beforeEach(async () => {
    prisma.ping.mockReset();

    // A fake PrismaService: unit tests must not need a real database.
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: PrismaService, useValue: prisma }],
    }).compile();

    controller = module.get(HealthController);
  });

  it('returns an ok liveness payload without touching the database', () => {
    const result = controller.check();

    expect(result.status).toBe('ok');
    expect(result.service).toBe('salesflow-crm-api');
    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
    expect(typeof result.uptime).toBe('number');
    expect(prisma.ping).not.toHaveBeenCalled();
  });

  it('reports ready when the database answers', async () => {
    prisma.ping.mockResolvedValue(undefined);

    await expect(controller.ready()).resolves.toMatchObject({
      status: 'ok',
      database: 'up',
    });
  });

  it('returns 503 with a generic message when the database is down', async () => {
    prisma.ping.mockRejectedValue(
      new Error('connect ECONNREFUSED 127.0.0.1:5432'),
    );

    const promise = controller.ready();
    await expect(promise).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(promise).rejects.toThrow('Database unavailable');
  });
});
