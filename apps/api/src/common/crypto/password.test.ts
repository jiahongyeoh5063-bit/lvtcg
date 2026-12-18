import { describe, expect, it } from 'vitest';
import { hashPassword, needsRehash, verifyPassword } from './password.js';

describe('password hashing', () => {
  it('uses argon2id with the configured parameters', async () => {
    const h = await hashPassword('correct horse battery staple');
    expect(h.startsWith('$argon2id$')).toBe(true);
    expect(h).toContain('m=19456,t=2,p=1');
    expect(needsRehash(h)).toBe(false);
  });

  it('verifies correct and rejects wrong passwords', async () => {
    const h = await hashPassword('s3cret-passphrase');
    await expect(verifyPassword(h, 's3cret-passphrase')).resolves.toBe(true);
    await expect(verifyPassword(h, 'S3cret-passphrase')).resolves.toBe(false);
  });

  it('salts every hash', async () => {
    const [a, b] = await Promise.all([hashPassword('same'), hashPassword('same')]);
    expect(a).not.toBe(b);
  });

  it('returns false instead of throwing on a malformed hash', async () => {
    await expect(verifyPassword('not-a-hash', 'x')).resolves.toBe(false);
    expect(needsRehash('not-a-hash')).toBe(true);
  });
});
