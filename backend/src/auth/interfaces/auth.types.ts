import type { SafeUser } from '../../users/user.select';

/** Claims we put in an access token. Only the user id: role is read from the database. */
export interface JwtPayload {
  sub: string;
}

/**
 * The user attached to `request.user` by JwtStrategy, loaded fresh from
 * PostgreSQL on every authenticated request. Later record-level checks
 * (e.g. "a SALES_REP may only edit their own leads") will use `id` and `role`.
 */
export type AuthenticatedUser = SafeUser;
