import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import type { AuthenticatedUser } from './interfaces/auth.types';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface VerifiedAccessToken {
  user: AuthenticatedUser;
  /** Token expiry as a Unix timestamp in milliseconds. */
  expiresAt: number;
}

/**
 * Verifies an access token outside the HTTP guard (e.g. for Socket.IO):
 * same secret, algorithm, issuer, audience and expiry checks as the REST
 * JwtStrategy, and the user is loaded from PostgreSQL so deleted accounts
 * are rejected.
 */
@Injectable()
export class AccessTokenVerifier {
  constructor(
    private readonly jwt: JwtService,
    private readonly users: UsersService,
  ) {}

  async verify(token: string | undefined): Promise<VerifiedAccessToken> {
    if (!token) throw new UnauthorizedException();
    let payload: { sub?: unknown; exp?: unknown };
    try {
      // JwtModule's verifyOptions (HS256 only, issuer, audience) apply here.
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException();
    }
    if (
      typeof payload.sub !== 'string' ||
      !UUID_PATTERN.test(payload.sub) ||
      typeof payload.exp !== 'number'
    ) {
      throw new UnauthorizedException();
    }
    const user = await this.users.findById(payload.sub);
    if (!user) throw new UnauthorizedException();
    return { user, expiresAt: payload.exp * 1000 };
  }
}
