export interface EnvironmentVariables {
  NODE_ENV: 'development' | 'production' | 'test';
  PORT: number;
  FRONTEND_ORIGIN: string;
  DATABASE_URL: string;
  JWT_SECRET: string;
  AUTH_RATE_LIMIT: number;
  AUTH_RATE_TTL_SECONDS: number;
  /** Serve Swagger UI and the OpenAPI document. Default: off in production. */
  SWAGGER_ENABLED: boolean;
  /**
   * Request header that the hosting edge overwrites with the real client
   * IP (e.g. `true-client-ip` on Render). Empty = use the socket address.
   */
  CLIENT_IP_HEADER: string;
}

function readPositiveInt(
  config: Record<string, unknown>,
  key: string,
  fallback: number,
  errors: string[],
): number {
  const value = Number(readString(config, key, String(fallback)));
  if (!Number.isInteger(value) || value < 1 || value > 1_000_000) {
    errors.push(`${key} must be an integer between 1 and 1000000`);
  }
  return value;
}

const NODE_ENVS = ['development', 'production', 'test'] as const;

/** HS256 keys should carry at least 256 bits; 32 characters is the floor. */
export const JWT_SECRET_MIN_LENGTH = 32;
const PLACEHOLDER_PREFIXES = [
  'replace_with',
  'change_me',
  'changeme',
  'secret',
];

function readString(
  config: Record<string, unknown>,
  key: string,
  fallback: string,
): string {
  const value = config[key];
  if (typeof value === 'string' && value.trim() !== '') return value.trim();
  if (typeof value === 'number') return String(value);
  return fallback;
}

/**
 * Validates and normalises environment variables at startup so that the
 * application fails fast on misconfiguration instead of at first use.
 */
export function validateEnv(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const errors: string[] = [];

  const nodeEnv = readString(config, 'NODE_ENV', 'development');
  if (!(NODE_ENVS as readonly string[]).includes(nodeEnv)) {
    errors.push(`NODE_ENV must be one of: ${NODE_ENVS.join(', ')}`);
  }

  const port = Number(readString(config, 'PORT', '4000'));
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('PORT must be an integer between 1 and 65535');
  }

  const frontendOrigin = readString(
    config,
    'FRONTEND_ORIGIN',
    'http://localhost:3000',
  );
  for (const origin of frontendOrigin.split(',')) {
    try {
      new URL(origin.trim());
    } catch {
      errors.push(`FRONTEND_ORIGIN contains an invalid URL: "${origin}"`);
    }
  }

  // Required: no sensible default. The value is never echoed because it
  // contains the database password.
  const databaseUrl = readString(config, 'DATABASE_URL', '');
  if (!databaseUrl) {
    errors.push('DATABASE_URL is required');
  } else {
    let protocol = '';
    try {
      protocol = new URL(databaseUrl).protocol;
    } catch {
      errors.push('DATABASE_URL is not a valid URL');
    }
    if (protocol && !['postgresql:', 'postgres:'].includes(protocol)) {
      errors.push('DATABASE_URL must use the postgresql:// scheme');
    }
  }

  // Rate limit for login/register, per client IP.
  const authRateLimit = readPositiveInt(config, 'AUTH_RATE_LIMIT', 10, errors);
  const authRateTtlSeconds = readPositiveInt(
    config,
    'AUTH_RATE_TTL_SECONDS',
    60,
    errors,
  );

  // API docs reveal the full API surface, so production hides them unless
  // explicitly enabled.
  const swaggerRaw = readString(
    config,
    'SWAGGER_ENABLED',
    nodeEnv === 'production' ? 'false' : 'true',
  ).toLowerCase();
  if (!['true', 'false'].includes(swaggerRaw)) {
    errors.push('SWAGGER_ENABLED must be "true" or "false"');
  }

  // Only set this to a header the hosting edge always overwrites; a header
  // the client controls would let it pick its own rate-limit bucket.
  const clientIpHeader = readString(
    config,
    'CLIENT_IP_HEADER',
    '',
  ).toLowerCase();
  if (clientIpHeader && !/^[a-z0-9-]{1,64}$/.test(clientIpHeader)) {
    errors.push('CLIENT_IP_HEADER must be an HTTP header name');
  }

  // Never echo the secret itself in error messages.
  const jwtSecret = readString(config, 'JWT_SECRET', '');
  if (!jwtSecret) {
    errors.push('JWT_SECRET is required');
  } else if (
    PLACEHOLDER_PREFIXES.some((p) => jwtSecret.toLowerCase().startsWith(p))
  ) {
    errors.push('JWT_SECRET is still a placeholder; generate a random value');
  } else if (jwtSecret.length < JWT_SECRET_MIN_LENGTH) {
    errors.push(
      `JWT_SECRET must be at least ${JWT_SECRET_MIN_LENGTH} characters long`,
    );
  }

  if (errors.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n- ${errors.join('\n- ')}`,
    );
  }

  return {
    ...config,
    NODE_ENV: nodeEnv as EnvironmentVariables['NODE_ENV'],
    PORT: port,
    FRONTEND_ORIGIN: frontendOrigin,
    DATABASE_URL: databaseUrl,
    JWT_SECRET: jwtSecret,
    AUTH_RATE_LIMIT: authRateLimit,
    AUTH_RATE_TTL_SECONDS: authRateTtlSeconds,
    SWAGGER_ENABLED: swaggerRaw === 'true',
    CLIENT_IP_HEADER: clientIpHeader,
  };
}
