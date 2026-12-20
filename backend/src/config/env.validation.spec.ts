import { validateEnv } from './env.validation';

const DATABASE_URL = 'postgresql://user:secret@localhost:5432/db?schema=public';
// Test-only value; not used anywhere else.
const JWT_SECRET = 'test-only-jwt-secret-0123456789abcdef0123456789';
const REQUIRED = { DATABASE_URL, JWT_SECRET };

describe('validateEnv', () => {
  it('applies defaults when optional variables are missing', () => {
    expect(validateEnv({ ...REQUIRED })).toMatchObject({
      NODE_ENV: 'development',
      PORT: 4000,
      FRONTEND_ORIGIN: 'http://localhost:3000',
      DATABASE_URL,
      JWT_SECRET,
    });
  });

  it('coerces PORT to a number', () => {
    expect(validateEnv({ ...REQUIRED, PORT: '4100' }).PORT).toBe(4100);
  });

  it('rejects an invalid port', () => {
    expect(() => validateEnv({ ...REQUIRED, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('rejects an invalid frontend origin', () => {
    expect(() =>
      validateEnv({ ...REQUIRED, FRONTEND_ORIGIN: 'not-a-url' }),
    ).toThrow(/FRONTEND_ORIGIN/);
  });

  it('requires DATABASE_URL', () => {
    expect(() => validateEnv({ JWT_SECRET })).toThrow(
      /DATABASE_URL is required/,
    );
  });

  it('rejects a non-PostgreSQL DATABASE_URL', () => {
    expect(() =>
      validateEnv({ JWT_SECRET, DATABASE_URL: 'mysql://u:p@localhost/db' }),
    ).toThrow(/postgresql/);
  });

  it('never includes the database password in error messages', () => {
    expect(() =>
      validateEnv({
        JWT_SECRET,
        DATABASE_URL: 'mysql://u:topsecret@localhost/db',
      }),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('topsecret') as string,
      }) as Error,
    );
  });

  describe('auth rate limit', () => {
    it('defaults to 10 requests per 60 seconds', () => {
      expect(validateEnv({ ...REQUIRED })).toMatchObject({
        AUTH_RATE_LIMIT: 10,
        AUTH_RATE_TTL_SECONDS: 60,
      });
    });

    it('accepts overrides and rejects non-positive values', () => {
      expect(
        validateEnv({ ...REQUIRED, AUTH_RATE_LIMIT: '1000' }).AUTH_RATE_LIMIT,
      ).toBe(1000);
      expect(() => validateEnv({ ...REQUIRED, AUTH_RATE_LIMIT: '0' })).toThrow(
        /AUTH_RATE_LIMIT/,
      );
      expect(() =>
        validateEnv({ ...REQUIRED, AUTH_RATE_TTL_SECONDS: '1.5' }),
      ).toThrow(/AUTH_RATE_TTL_SECONDS/);
    });
  });

  describe('CLIENT_IP_HEADER', () => {
    it('is empty by default and lowercased when set', () => {
      expect(validateEnv({ ...REQUIRED }).CLIENT_IP_HEADER).toBe('');
      expect(
        validateEnv({ ...REQUIRED, CLIENT_IP_HEADER: 'True-Client-IP' })
          .CLIENT_IP_HEADER,
      ).toBe('true-client-ip');
    });

    it('rejects values that are not header names', () => {
      for (const bad of ['true client ip', 'x:y', 'a'.repeat(65)]) {
        expect(() =>
          validateEnv({ ...REQUIRED, CLIENT_IP_HEADER: bad }),
        ).toThrow(/CLIENT_IP_HEADER/);
      }
    });
  });

  describe('SWAGGER_ENABLED', () => {
    it('is on by default outside production and off in production', () => {
      expect(validateEnv({ ...REQUIRED }).SWAGGER_ENABLED).toBe(true);
      expect(
        validateEnv({ ...REQUIRED, NODE_ENV: 'production' }).SWAGGER_ENABLED,
      ).toBe(false);
    });

    it('can be set explicitly and rejects other values', () => {
      expect(
        validateEnv({
          ...REQUIRED,
          NODE_ENV: 'production',
          SWAGGER_ENABLED: 'true',
        }).SWAGGER_ENABLED,
      ).toBe(true);
      expect(
        validateEnv({ ...REQUIRED, SWAGGER_ENABLED: 'false' }).SWAGGER_ENABLED,
      ).toBe(false);
      expect(() =>
        validateEnv({ ...REQUIRED, SWAGGER_ENABLED: 'yes' }),
      ).toThrow(/SWAGGER_ENABLED/);
    });
  });

  describe('JWT_SECRET', () => {
    it('is required', () => {
      expect(() => validateEnv({ DATABASE_URL })).toThrow(
        /JWT_SECRET is required/,
      );
    });

    it('rejects the .env.example placeholder', () => {
      expect(() =>
        validateEnv({
          DATABASE_URL,
          JWT_SECRET: 'replace_with_a_long_random_secret',
        }),
      ).toThrow(/placeholder/);
    });

    it('rejects secrets shorter than 32 characters without echoing them', () => {
      expect(() =>
        validateEnv({ DATABASE_URL, JWT_SECRET: 'short-but-real-ish' }),
      ).toThrow(
        expect.objectContaining({
          message: expect.stringMatching(
            /^(?![\s\S]*short-but-real-ish)[\s\S]*at least 32/,
          ) as string,
        }) as Error,
      );
    });
  });
});
