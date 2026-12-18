export interface EnvironmentVariables {
  NODE_ENV: 'development' | 'production' | 'test';
  PORT: number;
  FRONTEND_ORIGIN: string;
}

const NODE_ENVS = ['development', 'production', 'test'] as const;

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
  };
}
