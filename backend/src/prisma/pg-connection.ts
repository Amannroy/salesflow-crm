export interface PgConnectionOptions {
  /** Connection string for the `pg` driver, without Prisma-only parameters. */
  connectionString: string;
  /** PostgreSQL schema to use; defaults to `public`. */
  schema: string;
}

/**
 * Splits DATABASE_URL into what the `pg` driver understands and what the
 * Prisma adapter needs separately.
 *
 * `?schema=...` is a Prisma convention, not a PostgreSQL connection
 * parameter, so it is removed from the URL and passed to PrismaPg instead.
 */
export function toPgConnectionOptions(
  databaseUrl: string,
): PgConnectionOptions {
  const url = new URL(databaseUrl);
  const schema = url.searchParams.get('schema') || 'public';
  url.searchParams.delete('schema');

  return { connectionString: url.toString(), schema };
}
