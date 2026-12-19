import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { BCRYPT_ROUNDS, PASSWORD_MAX_BYTES } from './auth.constants';

/** The only place in the app that knows passwords are hashed with bcrypt. */
@Injectable()
export class PasswordService {
  private dummyHash?: Promise<string>;

  async hash(password: string): Promise<string> {
    // DTO validation already enforces this; checked again so the service is
    // safe to call from anywhere. bcrypt would silently ignore extra bytes.
    if (Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES) {
      throw new Error(`Password exceeds ${PASSWORD_MAX_BYTES} bytes`);
    }
    return bcrypt.hash(password, BCRYPT_ROUNDS);
  }

  /**
   * Compares a password with a stored hash. When there is no user (hash is
   * null) it still runs a full bcrypt comparison against a dummy hash, so
   * "unknown email" and "wrong password" take about the same time and an
   * attacker cannot use response timing to discover registered emails.
   */
  async verify(password: string, hash: string | null): Promise<boolean> {
    if (Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES) {
      return false;
    }
    if (hash === null) {
      await bcrypt.compare(password, await this.getDummyHash());
      return false;
    }
    return bcrypt.compare(password, hash);
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= bcrypt.hash(
      randomBytes(32).toString('hex'),
      BCRYPT_ROUNDS,
    );
    return this.dummyHash;
  }
}
