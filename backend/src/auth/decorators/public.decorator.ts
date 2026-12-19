import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Every route requires a valid JWT by default (JwtAuthGuard is global).
 * Mark a route or controller @Public() to opt out, e.g. login and health.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
