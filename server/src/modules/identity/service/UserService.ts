import { AppError } from '../../../common/http/errors.js';
import {
  StudentCodeTakenError,
  type ManagedUser,
  type ProfileEdit,
  type Role,
  type User,
} from '../domain/User.js';
import type { IUserRepository } from '../repository/UserRepository.js';
import { studentCodeTaken } from './AuthService.js';
import type { IPasswordHasher } from './PasswordHasher.js';

export interface IUserService {
  findByEmail(email: string): Promise<User | null>;
  updateProfile(userId: string, changes: ProfileEdit): Promise<User>;
  changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void>;
  setRole(adminId: string, userId: string, role: GrantableRole): Promise<User>;
  setLocked(adminId: string, userId: string, locked: boolean): Promise<ManagedUser>;
  listUsers(filter: { q?: string; role?: Role }): Promise<ManagedUser[]>;
}

// FR03, AS-04: an Admin grants or revokes the Instructor role; Admin accounts are not managed here.
export type GrantableRole = Extract<Role, 'STUDENT' | 'INSTRUCTOR'>;

export class UserService implements IUserService {
  constructor(
    private readonly users: IUserRepository,
    private readonly hasher: IPasswordHasher,
  ) {}

  async findByEmail(email: string): Promise<User | null> {
    const account = await this.users.findAccountByEmail(email.trim().toLowerCase());
    if (!account) return null;
    const { id, name, email: accountEmail, role } = account;
    return { id, name, email: accountEmail, role };
  }

  async updateProfile(userId: string, changes: ProfileEdit): Promise<User> {
    try {
      return await this.users.updateProfile(userId, changes);
    } catch (err) {
      if (err instanceof StudentCodeTakenError) throw studentCodeTaken();
      throw err;
    }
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

  async setRole(adminId: string, userId: string, role: GrantableRole): Promise<User> {
    // A self-demotion could leave no Admin to manage accounts.
    if (adminId === userId) {
      throw new AppError('FORBIDDEN', 'You cannot change your own role');
    }
    const account = await this.users.findAccountById(userId);
    if (!account) throw new AppError('NOT_FOUND', 'User not found');
    if (account.role === 'ADMIN') {
      throw new AppError('CONFLICT', 'The role of an Admin account cannot be changed', {
        reason: 'ADMIN_ACCOUNT',
      });
    }
    return this.users.updateRole(userId, role);
  }

  listUsers(filter: { q?: string; role?: Role }): Promise<ManagedUser[]> {
    return this.users.search(filter);
  }

  // Applies to open sessions too: AuthService.verifyToken reads `locked` on every request.
  async setLocked(adminId: string, userId: string, locked: boolean): Promise<ManagedUser> {
    if (adminId === userId) {
      throw new AppError('FORBIDDEN', 'You cannot lock or unlock your own account');
    }
    if (!(await this.users.findAccountById(userId))) {
      throw new AppError('NOT_FOUND', 'User not found');
    }
    return this.users.updateLocked(userId, locked);
  }
}
