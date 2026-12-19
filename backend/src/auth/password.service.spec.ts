import * as bcrypt from 'bcrypt';
import { BCRYPT_ROUNDS } from './auth.constants';
import { PasswordService } from './password.service';

// Uses real bcrypt (cost 12) on purpose: these tests prove the actual hashing.
describe('PasswordService', () => {
  const service = new PasswordService();

  it('hashes with bcrypt at the configured work factor, never storing plaintext', async () => {
    const hash = await service.hash('correct horse battery');

    expect(hash).not.toContain('correct horse battery');
    expect(hash).toMatch(/^\$2[aby]\$12\$/);
    expect(bcrypt.getRounds(hash)).toBe(BCRYPT_ROUNDS);
  });

  it('produces a different hash each time (random salt)', async () => {
    const [a, b] = await Promise.all([
      service.hash('same-password'),
      service.hash('same-password'),
    ]);
    expect(a).not.toBe(b);
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const hash = await service.hash('s3cure-pass');

    await expect(service.verify('s3cure-pass', hash)).resolves.toBe(true);
    await expect(service.verify('S3cure-pass', hash)).resolves.toBe(false);
  });

  it('refuses to hash passwords longer than 72 bytes', async () => {
    // 37 x "é" = 37 characters but 74 bytes.
    await expect(service.hash('é'.repeat(37))).rejects.toThrow(/72 bytes/);
    await expect(service.hash('a'.repeat(72))).resolves.toMatch(/^\$2/);
  });

  it('does not let bcrypt truncation match a longer password at login', async () => {
    const hash = await service.hash('a'.repeat(72));
    await expect(service.verify('a'.repeat(73), hash)).resolves.toBe(false);
  });

  it('still performs a bcrypt comparison when the user does not exist', async () => {
    // Spy on the shared CommonJS module object; each file's `import * as`
    // wrapper reads through to it at call time.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const bcryptModule = require('bcrypt') as typeof bcrypt;
    const compare = jest.spyOn(bcryptModule, 'compare');

    await expect(service.verify('anything', null)).resolves.toBe(false);
    expect(compare).toHaveBeenCalledTimes(1);

    compare.mockRestore();
  });
});
