import bcrypt from 'bcrypt';

export interface IPasswordHasher {
  hash(plain: string): Promise<string>;
}

// NFR-04: bcrypt cost ≥ 10
export const BCRYPT_COST = 10;

export class BcryptPasswordHasher implements IPasswordHasher {
  hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, BCRYPT_COST);
  }
}
