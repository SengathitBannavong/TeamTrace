import {
  EmailAlreadyRegisteredError,
  type ManagedUser,
  type NewUser,
  type Role,
  type User,
  type UserAccount,
} from '../domain/User.js';
import type { IUserRepository } from '../repository/UserRepository.js';
import type { IPasswordHasher } from '../service/PasswordHasher.js';

const toUser = ({ id, name, email, role }: UserAccount): User => ({ id, name, email, role });

export class InMemoryUserRepository implements IUserRepository {
  readonly rows: UserAccount[] = [];

  async existsByEmail(email: string): Promise<boolean> {
    return this.rows.some((r) => r.email === email);
  }

  async findAccountByEmail(email: string): Promise<UserAccount | null> {
    return this.rows.find((r) => r.email === email) ?? null;
  }

  async findAccountById(id: string): Promise<UserAccount | null> {
    return this.rows.find((r) => r.id === id) ?? null;
  }

  async create(user: NewUser): Promise<User> {
    if (this.rows.some((r) => r.email === user.email)) {
      throw new EmailAlreadyRegisteredError(user.email);
    }
    const row = { ...user, id: `user-${this.rows.length + 1}`, locked: false };
    this.rows.push(row);
    return toUser(row);
  }

  async updateName(id: string, name: string): Promise<User> {
    const row = this.get(id);
    row.name = name;
    return toUser(row);
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    this.get(id).passwordHash = passwordHash;
  }

  async updateRole(id: string, role: Role): Promise<User> {
    const row = this.get(id);
    row.role = role;
    return toUser(row);
  }

  async updateLocked(id: string, locked: boolean): Promise<ManagedUser> {
    const row = this.get(id);
    row.locked = locked;
    return { ...toUser(row), locked };
  }

  async search({ q, role }: { q?: string; role?: Role }): Promise<ManagedUser[]> {
    const needle = q?.toLowerCase();
    return this.rows
      .filter((r) => !role || r.role === role)
      .filter(
        (r) =>
          !needle ||
          r.name.toLowerCase().includes(needle) ||
          r.email.toLowerCase().includes(needle),
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 200)
      .map((r) => ({ ...toUser(r), locked: r.locked }));
  }

  seed(email: string, password: string, role: Role = 'STUDENT', locked = false): UserAccount {
    const row = {
      id: `user-${this.rows.length + 1}`,
      name: email.split('@')[0],
      email,
      role,
      locked,
      passwordHash: `hashed:${password}`,
    };
    this.rows.push(row);
    return row;
  }

  private get(id: string): UserAccount {
    const row = this.rows.find((r) => r.id === id);
    if (!row) throw new Error(`no user ${id}`);
    return row;
  }
}

export class FakeHasher implements IPasswordHasher {
  readonly verified: (string | null)[] = [];
  async hash(plain: string) {
    return `hashed:${plain}`;
  }
  async verify(plain: string, hash: string | null) {
    this.verified.push(hash);
    return hash === `hashed:${plain}`;
  }
}
