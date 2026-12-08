import bcrypt from 'bcrypt';

export interface IPasswordHasher {
  hash(plain: string): Promise<string>;
  /** With hash = null, still spends the time of a real comparison and returns false. */
  verify(plain: string, hash: string | null): Promise<boolean>;
}

// NFR-04: bcrypt cost ≥ 10
export const BCRYPT_COST = 10;

// Compared against when the email is unknown, so a login answers in the same time whether or not
// the account exists (spec/07-api.md: no account enumeration).
const DUMMY_HASH = '$2b$10$zF6HWZDwbeVQ/TcOX4GyhOK/..cx3/s8dAEFuSA0geIVNU5iNp6EG';

export class BcryptPasswordHasher implements IPasswordHasher {
  hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, BCRYPT_COST);
  }

  async verify(plain: string, hash: string | null): Promise<boolean> {
    const match = await bcrypt.compare(plain, hash ?? DUMMY_HASH);
    return hash !== null && match;
  }
}
