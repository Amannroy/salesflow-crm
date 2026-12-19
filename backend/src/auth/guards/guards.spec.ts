import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../../generated/prisma/client';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';

/** Builds a minimal ExecutionContext with route metadata and request.user. */
function contextWith(
  metadata: Record<string, unknown>,
  user?: { role: UserRole },
): ExecutionContext {
  const handler = () => undefined;
  for (const [key, value] of Object.entries(metadata)) {
    Reflect.defineMetadata(key, value, handler);
  }
  return {
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  it('allows any authenticated user when the route has no @Roles', () => {
    expect(
      guard.canActivate(contextWith({}, { role: UserRole.SALES_REP })),
    ).toBe(true);
  });

  it('allows an ADMIN on an ADMIN-only route', () => {
    const ctx = contextWith(
      { [ROLES_KEY]: [UserRole.ADMIN] },
      { role: UserRole.ADMIN },
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('returns 403 for a SALES_REP on an ADMIN-only route', () => {
    const ctx = contextWith(
      { [ROLES_KEY]: [UserRole.ADMIN] },
      { role: UserRole.SALES_REP },
    );
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('returns 401 when a role is required but no user is authenticated', () => {
    const ctx = contextWith({ [ROLES_KEY]: [UserRole.ADMIN] });
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });
});

describe('JwtAuthGuard', () => {
  it('lets @Public() routes through without checking a token', () => {
    const guard = new JwtAuthGuard(new Reflector());
    expect(guard.canActivate(contextWith({ [IS_PUBLIC_KEY]: true }))).toBe(
      true,
    );
  });
});
