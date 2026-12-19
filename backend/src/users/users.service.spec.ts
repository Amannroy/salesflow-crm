import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma, UserRole } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { safeUserSelect, salesRepSelect } from './user.select';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  const prisma = {
    user: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [UsersService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(UsersService);
  });

  describe('create', () => {
    const data = {
      name: 'Asha',
      email: '  Asha@Example.COM ',
      passwordHash: '$2b$12$hash',
    };

    it('always creates a SALES_REP with a normalized email and a safe select', async () => {
      prisma.user.create.mockResolvedValue({ id: 'u1' });

      await service.create(data);

      expect(prisma.user.create).toHaveBeenCalledWith({
        data: {
          name: 'Asha',
          email: 'asha@example.com',
          passwordHash: '$2b$12$hash',
          role: UserRole.SALES_REP,
        },
        select: safeUserSelect,
      });
      expect(safeUserSelect).not.toHaveProperty('passwordHash');
    });

    it('turns a unique-constraint violation (P2002) into 409 Conflict', async () => {
      prisma.user.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '7.10.1',
        }),
      );

      await expect(service.create(data)).rejects.toThrow(
        new ConflictException('Email is already registered'),
      );
    });

    it('rethrows other database errors unchanged', async () => {
      const other = new Prisma.PrismaClientKnownRequestError('FK failed', {
        code: 'P2003',
        clientVersion: '7.10.1',
      });
      prisma.user.create.mockRejectedValue(other);

      await expect(service.create(data)).rejects.toBe(other);
    });
  });

  it('looks up login users by normalized email, including the hash', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await service.findForAuthentication(' ASHA@example.com ');

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'asha@example.com' },
      select: { ...safeUserSelect, passwordHash: true },
    });
  });

  it('returns only SALES_REP users with minimal fields', async () => {
    prisma.user.findMany.mockResolvedValue([]);

    await service.findSalesReps();

    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { role: UserRole.SALES_REP },
        select: salesRepSelect,
      }),
    );
    expect(salesRepSelect).not.toHaveProperty('passwordHash');
  });
});
