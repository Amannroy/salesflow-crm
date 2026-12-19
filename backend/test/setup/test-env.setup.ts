/**
 * Runs in every e2e test worker before the test file is loaded, so the
 * application reads these values instead of backend/.env (real environment
 * variables take precedence over .env in @nestjs/config).
 */
import { randomBytes } from 'node:crypto';
import { resolveTestDatabaseUrl } from './test-database';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = resolveTestDatabaseUrl();
// A throwaway secret per test file: test tokens are useless anywhere else.
process.env.JWT_SECRET = randomBytes(48).toString('base64url');
// High enough that normal tests are never throttled; the dedicated
// throttling test lowers it explicitly.
process.env.AUTH_RATE_LIMIT = '10000';
process.env.AUTH_RATE_TTL_SECONDS = '60';
