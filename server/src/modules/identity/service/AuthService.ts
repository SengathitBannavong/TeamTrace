import { AppError } from '../../../common/http/errors.js';
import { EmailAlreadyRegisteredError, type User } from '../domain/User.js';
import type { IUserRepository } from '../repository/UserRepository.js';
import type { IPasswordHasher } from './PasswordHasher.js';

export type RegisterInput = { name: string; email: string; password: string };

export interface IAuthService {
  register(input: RegisterInput): Promise<User>;
}

const emailTaken = () =>
  new AppError('CONFLICT', 'Email is already registered', { reason: 'EMAIL_TAKEN' });

export class AuthService implements IAuthService {
  constructor(
    private readonly users: IUserRepository,
    private readonly hasher: IPasswordHasher,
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
}
