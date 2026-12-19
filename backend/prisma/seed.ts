/**
 * Demo user seed for local development.
 *
 *   npm run db:seed        (runs `prisma db seed`, configured in prisma7.config.ts)
 *
 * Idempotent: running it any number of times leaves exactly the three demo
 * accounts. Existing accounts are never modified: their passwords and roles
 * are left as they are, and a role mismatch is reported, not "fixed".
 *
 * Passwords come from SEED_ADMIN_PASSWORD / SEED_REP1_PASSWORD /
 * SEED_REP2_PASSWORD and are never printed.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import { existsSync } from 'node:fs';
import {
  BCRYPT_ROUNDS,
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
} from '../src/auth/auth.constants';
import { normalizeEmail } from '../src/common/email';
import { Prisma, PrismaClient, UserRole } from '../src/generated/prisma/client';
import { toPgConnectionOptions } from '../src/prisma/pg-connection';

interface DemoUser {
  name: string;
  email: string;
  role: UserRole;
  passwordEnv: string;
}

const DEMO_USERS: readonly DemoUser[] = [
  {
    name: 'Demo Admin',
    email: 'admin@salesflow.demo',
    role: UserRole.ADMIN,
    passwordEnv: 'SEED_ADMIN_PASSWORD',
  },
  {
    name: 'Demo Sales Rep 1',
    email: 'rep1@salesflow.demo',
    role: UserRole.SALES_REP,
    passwordEnv: 'SEED_REP1_PASSWORD',
  },
  {
    name: 'Demo Sales Rep 2',
    email: 'rep2@salesflow.demo',
    role: UserRole.SALES_REP,
    passwordEnv: 'SEED_REP2_PASSWORD',
  },
];

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/** Refuses to run where demo accounts with known passwords would be dangerous. */
function assertSafeTarget(databaseUrl: string): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed demo users when NODE_ENV=production.');
  }
  const host = new URL(databaseUrl).hostname;
  if (!LOCAL_HOSTS.has(host) && process.env.SEED_ALLOW_REMOTE !== 'true') {
    throw new Error(
      `Refusing to seed a non-local database host ("${host}"). ` +
        'Set SEED_ALLOW_REMOTE=true only if this is a disposable environment.',
    );
  }
}

/** Reads and validates every demo password before touching the database. */
function readPasswords(): Map<string, string> {
  const errors: string[] = [];
  const passwords = new Map<string, string>();
  for (const user of DEMO_USERS) {
    const value = process.env[user.passwordEnv];
    if (!value) {
      errors.push(`${user.passwordEnv} is not set`);
    } else if (value.length < PASSWORD_MIN_LENGTH) {
      errors.push(
        `${user.passwordEnv} must be at least ${PASSWORD_MIN_LENGTH} characters`,
      );
    } else if (Buffer.byteLength(value, 'utf8') > PASSWORD_MAX_BYTES) {
      errors.push(
        `${user.passwordEnv} must not exceed ${PASSWORD_MAX_BYTES} bytes`,
      );
    } else {
      passwords.set(user.passwordEnv, value);
    }
  }
  if (errors.length > 0) {
    // Names of the variables only; never their values.
    throw new Error(`Demo seed configuration error:\n- ${errors.join('\n- ')}`);
  }
  return passwords;
}

type SeedOutcome =
  'created' | 'exists' | 'exists (role differs, left unchanged)';

async function seedUser(
  prisma: PrismaClient,
  user: DemoUser,
  password: string,
): Promise<SeedOutcome> {
  const email = normalizeEmail(user.email);
  const existing = await prisma.user.findUnique({
    where: { email },
    select: { role: true },
  });
  if (existing) {
    return existing.role === user.role
      ? 'exists'
      : 'exists (role differs, left unchanged)';
  }

  try {
    await prisma.user.create({
      data: {
        name: user.name,
        email,
        role: user.role,
        passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
      },
    });
    return 'created';
  } catch (error) {
    // Another seed run created it between our check and insert.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return 'exists';
    }
    throw error;
  }
}

async function main(): Promise<void> {
  // `prisma db seed` already loads .env via prisma7.config.ts; this covers
  // running the file directly. loadEnvFile never overrides variables that
  // are already set, so e.g. DATABASE_URL=... from the shell still wins.
  if (existsSync('.env')) {
    process.loadEnvFile('.env');
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set');
  }

  assertSafeTarget(databaseUrl);
  const passwords = readPasswords();

  const { connectionString, schema } = toPgConnectionOptions(databaseUrl);
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }, { schema }),
  });

  try {
    const [{ db }] = await prisma.$queryRaw<{ db: string }[]>`
      SELECT current_database() AS db`;
    console.log(`Seeding demo users into database "${db}"`);

    for (const user of DEMO_USERS) {
      const outcome = await seedUser(
        prisma,
        user,
        passwords.get(user.passwordEnv)!,
      );
      console.log(
        `  ${user.email.padEnd(24)} ${user.role.padEnd(10)} ${outcome}`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
