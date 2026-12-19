/** Access tokens expire after one hour. There are no refresh tokens yet. */
export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;

/** Pinned so a token can never be verified with a different algorithm. */
export const JWT_ALGORITHM = 'HS256' as const;

/** Checked on verification: tokens issued for other systems are rejected. */
export const JWT_ISSUER = 'salesflow-crm-api';
export const JWT_AUDIENCE = 'salesflow-crm';

/**
 * bcrypt work factor: 2^12 rounds, roughly 200-300 ms per hash on a laptop.
 * Slow enough to hinder offline guessing, fast enough for interactive logins.
 */
export const BCRYPT_ROUNDS = 12;

export const PASSWORD_MIN_LENGTH = 8;

/** bcrypt only uses the first 72 bytes of input; longer passwords are rejected. */
export const PASSWORD_MAX_BYTES = 72;
