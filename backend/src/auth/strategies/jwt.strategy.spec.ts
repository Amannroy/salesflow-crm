import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserRole } from '../../generated/prisma/client';
import type { UsersService } from '../../users/users.service';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy.validate', () => {
  const userId = '6f1c2a54-0b8e-4a4f-9d2b-1f7d3c1e9a10';
  const users = { findById: jest.fn() };
  const config = {
    getOrThrow: () => 'test-only-jwt-secret-0123456789abcdef0123456789',
  } as unknown as ConfigService;
  const strategy = new JwtStrategy(config, users as unknown as UsersService);

  beforeEach(() => users.findById.mockReset());

  it('returns the user as currently stored in the database', async () => {
    // The role comes from the database, not from the token.
    const dbUser = { id: userId, role: UserRole.ADMIN };
    users.findById.mockResolvedValue(dbUser);

    await expect(strategy.validate({ sub: userId })).resolves.toBe(dbUser);
    expect(users.findById).toHaveBeenCalledWith(userId);
  });

  it('rejects a token whose user no longer exists', async () => {
    users.findById.mockResolvedValue(null);

    await expect(strategy.validate({ sub: userId })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects a malformed subject without querying the database', async () => {
    await expect(
      strategy.validate({ sub: 'not-a-uuid' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(users.findById).not.toHaveBeenCalled();
  });
});
