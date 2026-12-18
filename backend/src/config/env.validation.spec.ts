import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  it('applies defaults when variables are missing', () => {
    expect(validateEnv({})).toMatchObject({
      NODE_ENV: 'development',
      PORT: 4000,
      FRONTEND_ORIGIN: 'http://localhost:3000',
    });
  });

  it('coerces PORT to a number', () => {
    expect(validateEnv({ PORT: '4100' }).PORT).toBe(4100);
  });

  it('rejects an invalid port', () => {
    expect(() => validateEnv({ PORT: 'abc' })).toThrow(/PORT/);
  });

  it('rejects an invalid frontend origin', () => {
    expect(() => validateEnv({ FRONTEND_ORIGIN: 'not-a-url' })).toThrow(
      /FRONTEND_ORIGIN/,
    );
  });
});
