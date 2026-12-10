import { AppError } from '../../../common/http/errors.js';
import { EmailAlreadyRegisteredError, type Role, type User } from '../domain/User.js';
import type { IUserRepository } from '../repository/UserRepository.js';
import type { IPasswordHasher } from './PasswordHasher.js';
import type { ITokenService } from './TokenService.js';

export type { Role, User };
export type RegisterInput = { name: string; email: string; password: string };
export type AuthToken = { token: string; expiresAt: Date; user: User };

export interface IAuthService {
  register(input: RegisterInput): Promise<User>;
  login(email: string, password: string): Promise<AuthToken>;
  verifyToken(jwt: string): Promise<User>;
  logout(jwt: string): Promise<void>;
}

const emailTaken = () =>
  new AppError('CONFLICT', 'Email is already registered', { reason: 'EMAIL_TAKEN' });
// One message for unknown email and wrong password: no account enumeration (spec/07-api.md).
const badCredentials = () => new AppError('UNAUTHENTICATED', 'Email or password is incorrect');
const noSession = () => new AppError('UNAUTHENTICATED', 'Not signed in or session expired');
const locked = () =>
  new AppError('ACCOUNT_LOCKED', 'This account is locked. Contact an administrator.');

export class AuthService implements IAuthService {
  constructor(
    private readonly users: IUserRepository,
    private readonly hasher: IPasswordHasher,
    private readonly tokens: ITokenService,
  ) {}

  async register({ name, email, password }: RegisterInput): Promise<User> {
    if (await this.users.existsByEmail(email)) throw emailTaken();

    const passwordHash = await this.hasher.hash(password);
    try {
      // AS-04: public sign-up creates Students only; Instructors are granted by an Admin.
      return await this.users.create({ name, email, passwordHash, role: 'STUDENT' });
    } catch (err) {
      if (err instanceof EmailAlreadyRegisteredError) throw emailTaken();
      throw err;
    }
  }

  async login(email: string, password: string): Promise<AuthToken> {
    const account = await this.users.findAccountByEmail(email);
    const valid = await this.hasher.verify(password, account?.passwordHash ?? null);
    if (!account || !valid) throw badCredentials();
    // Checked after the password so the locked state is told only to the account's owner.
    if (account.locked) throw locked();

    const { id, name, role } = account;
    return { ...this.tokens.issue(id), user: { id, name, email: account.email, role } };
  }

  // Reads the account on every request, so a lock or role change applies to open sessions at once.
  async verifyToken(jwt: string): Promise<User> {
    const claims = this.tokens.verify(jwt);
    if (!claims) throw noSession();
    const account = await this.users.findAccountById(claims.userId);
    if (!account) throw noSession();
    if (account.locked) throw locked();
    const { id, name, email, role } = account;
    return { id, name, email, role };
  }

  async logout(jwt: string): Promise<void> {
    const claims = this.tokens.verify(jwt);
    if (claims) this.tokens.revoke(claims);
  }
}
