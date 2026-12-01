import { describe, expect, it } from 'vitest';
import { validateEnv } from '../../src/config/env.validation.js';

describe('validateEnv', () => {
  const validEnv = {
    NODE_ENV: 'development',
    PORT: '4000',
    DATABASE_URL: 'mysql://user:pass@localhost:3306/inventory',
    JWT_SECRET: 'super-secret-jwt-key-123456',
    JWT_REFRESH_SECRET: 'super-secret-refresh-key-123456',
    CIPHER_KEY: '12345678901234567890123456789012',
    REDIS_HOST: 'redis.internal',
    REDIS_PORT: '6380',
    REDIS_DB: '3',
    COOKIE_SECURE: 'true',
  };

  it('coerces port, redis db and boolean flags cleanly', () => {
    const parsed = validateEnv(validEnv);

    expect(parsed.PORT).toBe(4000);
    expect(parsed.REDIS_HOST).toBe('redis.internal');
    expect(parsed.REDIS_PORT).toBe(6380);
    expect(parsed.REDIS_DB).toBe(3);
    expect(parsed.COOKIE_SECURE).toBe(true);
  });

  it('defaults REDIS_DB to 0 when omitted', () => {
    const { REDIS_DB: _, ...withoutDb } = validEnv;
    const parsed = validateEnv(withoutDb);

    expect(parsed.REDIS_DB).toBe(0);
  });

  it('fails fast when required secrets are missing or invalid', () => {
    expect(() =>
      validateEnv({
        ...validEnv,
        DATABASE_URL: '',
        REDIS_DB: '20',
      }),
    ).toThrowError(/Error en la validación de variables de entorno/);
  });
});
