import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.schema.js';

const base = {
  DATABASE_URL: 'postgresql://u:secret-password@host/db',
};

describe('parseEnv', () => {
  it('applies defaults', () => {
    const env = parseEnv({ ...base });
    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.SWAGGER_ENABLED).toBe(false);
    expect(env.CORS_ORIGINS).toEqual([]);
  });

  it('treats empty strings as unset', () => {
    const env = parseEnv({ ...base, REDIS_URL: '', S3_ENDPOINT: '' });
    expect(env.REDIS_URL).toBeUndefined();
    expect(env.S3_ENDPOINT).toBeUndefined();
  });

  it('parses comma-separated CORS origins', () => {
    const env = parseEnv({ ...base, CORS_ORIGINS: 'http://a.test, https://b.test' });
    expect(env.CORS_ORIGINS).toEqual(['http://a.test', 'https://b.test']);
  });

  it('rejects a non-postgres DATABASE_URL without echoing the value', () => {
    expect(() => parseEnv({ DATABASE_URL: 'mysql://u:secret-password@h/db' })).toThrow(
      /DATABASE_URL/,
    );
    try {
      parseEnv({ DATABASE_URL: 'mysql://u:secret-password@h/db' });
    } catch (e) {
      expect(String(e)).not.toContain('secret-password');
    }
  });

  it('refuses Swagger and plain-http origins in production', () => {
    expect(() =>
      parseEnv({
        ...base,
        NODE_ENV: 'production',
        SWAGGER_ENABLED: 'true',
        CORS_ORIGINS: 'http://shop.test',
      }),
    ).toThrow(/SWAGGER_ENABLED[\s\S]*CORS_ORIGINS/);
  });
});
