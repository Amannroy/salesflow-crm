import { UnauthorizedException } from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';
import type { UsersService } from '../users/users.service';
import { AccessTokenVerifier } from './access-token.verifier';

const USER_ID = '6f1c2a54-0b8e-4a4f-9d2b-1f7d3c1e9a10';

describe('AccessTokenVerifier', () => {
  const jwt = { verifyAsync: jest.fn() };
  const users = { findById: jest.fn() };
  const verifier = new AccessTokenVerifier(
    jwt as unknown as JwtService,
    users as unknown as UsersService,
  );
  beforeEach(() => jest.resetAllMocks());

  it('returns the current user and expiry for a valid token', async () => {
    jwt.verifyAsync.mockResolvedValue({ sub: USER_ID, exp: 2_000_000_000 });
    users.findById.mockResolvedValue({ id: USER_ID });
    await expect(verifier.verify('token')).resolves.toEqual({
      user: { id: USER_ID },
      expiresAt: 2_000_000_000_000,
    });
  });

  it.each([
    ['missing token', undefined, null, null],
    ['invalid or expired signature', 'token', new Error('jwt expired'), null],
    ['non-UUID subject', 'token', { sub: 'admin', exp: 1 }, null],
    ['deleted user', 'token', { sub: USER_ID, exp: 1 }, 'deleted'],
  ])('rejects a %s', async (_label, token, verified, user) => {
    if (verified instanceof Error) jwt.verifyAsync.mockRejectedValue(verified);
    else jwt.verifyAsync.mockResolvedValue(verified);
    users.findById.mockResolvedValue(
      user === 'deleted' ? null : { id: USER_ID },
    );
    await expect(verifier.verify(token)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
