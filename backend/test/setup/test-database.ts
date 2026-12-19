import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

/**
 * Resolves the e2e test database URL and refuses anything that could be the
 * development or a remote database. Used by global setup (to create and
 * migrate the database) and by every test worker (to point the app at it).
 *
 * Source, in order:
 *   1. TEST_DATABASE_URL, if set (e.g. in CI);
 *   2. otherwise DATABASE_URL (environment, then backend/.env) with "_test"
 *      appended to the database name: salesflow_crm -> salesflow_crm_test.
 */
export function resolveTestDatabaseUrl(): string {
  const fileEnv = readBackendEnvFile();
  const devUrl = process.env.DATABASE_URL ?? fileEnv.DATABASE_URL;

  let testUrl = process.env.TEST_DATABASE_URL;
  if (!testUrl) {
    if (!devUrl) {
      throw new Error(
        'Set TEST_DATABASE_URL, or DATABASE_URL in backend/.env, to run e2e tests.',
      );
    }
    const url = new URL(devUrl);
    const devName = url.pathname.slice(1);
    url.pathname = `/${devName.endsWith('_test') ? devName : `${devName}_test`}`;
    testUrl = url.toString();
  }

  assertSafeTestDatabaseUrl(testUrl, fileEnv.DATABASE_URL);
  return testUrl;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function assertSafeTestDatabaseUrl(
  testUrl: string,
  devUrl: string | undefined,
): void {
  const url = new URL(testUrl);
  const name = databaseName(testUrl);

  if (!/^[a-z0-9_]+_test$/.test(name)) {
    throw new Error(
      `Refusing to run e2e tests: database "${name}" does not end with "_test".`,
    );
  }
  if (devUrl && databaseName(devUrl) === name && sameServer(devUrl, testUrl)) {
    throw new Error(
      'Refusing to run e2e tests: test database equals the development database.',
    );
  }
  if (
    !LOCAL_HOSTS.has(url.hostname) &&
    process.env.TEST_DATABASE_ALLOW_REMOTE !== 'true'
  ) {
    throw new Error(
      `Refusing to run e2e tests against non-local host "${url.hostname}". ` +
        'Set TEST_DATABASE_ALLOW_REMOTE=true for a disposable CI database.',
    );
  }
}

export function databaseName(databaseUrl: string): string {
  return decodeURIComponent(new URL(databaseUrl).pathname.slice(1));
}

function sameServer(a: string, b: string): boolean {
  const ua = new URL(a);
  const ub = new URL(b);
  return ua.hostname === ub.hostname && ua.port === ub.port;
}

/** Reads backend/.env without copying it into process.env. */
function readBackendEnvFile(): Record<string, string | undefined> {
  const path = join(__dirname, '..', '..', '.env');
  return existsSync(path) ? parseEnv(readFileSync(path, 'utf8')) : {};
}
