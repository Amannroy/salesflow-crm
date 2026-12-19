import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedUser } from '../interfaces/auth.types';

/**
 * Injects the authenticated user (or one of its fields) into a handler:
 *   me(@CurrentUser() user: AuthenticatedUser)
 *   create(@CurrentUser('id') userId: string)
 */
export const CurrentUser = createParamDecorator(
  (field: keyof AuthenticatedUser | undefined, ctx: ExecutionContext) => {
    const { user } = ctx
      .switchToHttp()
      .getRequest<{ user?: AuthenticatedUser }>();
    return field ? user?.[field] : user;
  },
);
