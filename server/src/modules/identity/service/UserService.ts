import { AppError } from '../../../common/http/errors.js';
import type { User } from '../domain/User.js';
import type { IUserRepository } from '../repository/UserRepository.js';
import type { IPasswordHasher } from './PasswordHasher.js';

export interface IUserService {
  updateProfile(userId: string, changes: { name: string }): Promise<User>;
  changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void>;
}

export class UserService implements IUserService {
  constructor(
    private readonly users: IUserRepository,
    private readonly hasher: IPasswordHasher,
  ) {}

  updateProfile(userId: string, { name }: { name: string }): Promise<User> {
    return this.users.updateName(userId, name);
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const account = await this.users.findAccountById(userId);
    if (!account) throw new AppError('UNAUTHENTICATED', 'Not signed in or session expired');

    // A field error, not 401: the session is fine, and a 401 would sign the user out in the web app.
    if (!(await this.hasher.verify(currentPassword, account.passwordHash))) {
      throw new AppError('VALIDATION_ERROR', 'Current password is incorrect', {
        fields: [{ path: ['currentPassword'], message: 'Current password is incorrect' }],
      });
    }
    await this.users.updatePasswordHash(userId, await this.hasher.hash(newPassword));
  }
}
