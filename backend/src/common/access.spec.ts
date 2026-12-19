import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '../generated/prisma/client';
import type { AuthenticatedUser } from '../auth/interfaces/auth.types';
import { lockRow, resolveAssignee, Tx } from './access';

const user = (role: UserRole, id = 'actor'): AuthenticatedUser => ({
  id,
  role,
  name: 'x',
  email: 'x@example.test',
  createdAt: new Date(),
  updatedAt: new Date(),
});

describe('resolveAssignee', () => {
  const findUnique = jest.fn();
  const tx = { user: { findUnique } } as unknown as Tx;
  beforeEach(() => findUnique.mockReset());

  it('SALES_REP always gets themselves and cannot name anyone else', async () => {
    const rep = user(UserRole.SALES_REP);
    await expect(
      resolveAssignee(tx, rep, undefined, null, 'leads'),
    ).resolves.toBe('actor');
    await expect(
      resolveAssignee(tx, rep, 'actor', null, 'leads'),
    ).resolves.toBe('actor');
    await expect(
      resolveAssignee(tx, rep, 'other', null, 'leads'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('ADMIN may pick a sales rep or themselves, defaulting to the fallback', async () => {
    const admin = user(UserRole.ADMIN);
    await expect(
      resolveAssignee(tx, admin, undefined, 'fallback', 'deals'),
    ).resolves.toBe('fallback');
    await expect(
      resolveAssignee(tx, admin, 'actor', null, 'deals'),
    ).resolves.toBe('actor');
    findUnique.mockResolvedValueOnce({ role: UserRole.SALES_REP });
    await expect(
      resolveAssignee(tx, admin, 'rep', null, 'deals'),
    ).resolves.toBe('rep');
  });

  it('ADMIN cannot assign to a missing user or another admin', async () => {
    const admin = user(UserRole.ADMIN);
    findUnique.mockResolvedValueOnce(null);
    await expect(
      resolveAssignee(tx, admin, 'ghost', null, 'tasks'),
    ).rejects.toBeInstanceOf(BadRequestException);
    findUnique.mockResolvedValueOnce({ role: UserRole.ADMIN });
    await expect(
      resolveAssignee(tx, admin, 'admin2', null, 'tasks'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('lockRow', () => {
  it('only locks whitelisted tables', async () => {
    const tx = { $queryRaw: jest.fn() } as unknown as Tx;
    await expect(
      lockRow(tx, 'users; DROP TABLE x' as never, 'id'),
    ).rejects.toThrow('Invalid table');
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });
});
