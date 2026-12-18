import { Prisma, type PrismaClient } from '../../../generated/prisma/client.js';
import {
  EmailAlreadyRegisteredError,
  type ManagedUser,
  type NewUser,
  type Role,
  type User,
  type UserAccount,
} from '../domain/User.js';

export interface IUserRepository {
  existsByEmail(email: string): Promise<boolean>;
  findAccountByEmail(email: string): Promise<UserAccount | null>;
  findAccountById(id: string): Promise<UserAccount | null>;
  /** @throws EmailAlreadyRegisteredError when the email is taken */
  create(user: NewUser): Promise<User>;
  updateName(id: string, name: string): Promise<User>;
  updatePasswordHash(id: string, passwordHash: string): Promise<void>;
  updateRole(id: string, role: Role): Promise<User>;
  updateLocked(id: string, locked: boolean): Promise<ManagedUser>;
  search(filter: { q?: string; role?: Role }): Promise<ManagedUser[]>;
}

const PUBLIC_FIELDS = { id: true, name: true, email: true, role: true } as const;
const ACCOUNT_FIELDS = { ...PUBLIC_FIELDS, password_hash: true, locked: true } as const;

type AccountRow = Prisma.app_userGetPayload<{ select: typeof ACCOUNT_FIELDS }>;

const toAccount = ({ password_hash, role, ...rest }: AccountRow): UserAccount => ({
  ...rest,
  role: role as Role,
  passwordHash: password_hash,
});

export class PrismaUserRepository implements IUserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async existsByEmail(email: string): Promise<boolean> {
    const found = await this.prisma.app_user.findUnique({ where: { email }, select: { id: true } });
    return found !== null;
  }

  async findAccountByEmail(email: string): Promise<UserAccount | null> {
    const row = await this.prisma.app_user.findUnique({ where: { email }, select: ACCOUNT_FIELDS });
    return row && toAccount(row);
  }

  async findAccountById(id: string): Promise<UserAccount | null> {
    const row = await this.prisma.app_user.findUnique({ where: { id }, select: ACCOUNT_FIELDS });
    return row && toAccount(row);
  }

  async create(user: NewUser): Promise<User> {
    try {
      const row = await this.prisma.app_user.create({
        data: {
          name: user.name,
          email: user.email,
          password_hash: user.passwordHash,
          role: user.role,
        },
        select: PUBLIC_FIELDS,
      });
      return { ...row, role: row.role as Role };
    } catch (err) {
      // Two registrations with the same email can both pass existsByEmail; the UNIQUE index decides.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new EmailAlreadyRegisteredError(user.email);
      }
      throw err;
    }
  }

  async updateName(id: string, name: string): Promise<User> {
    const row = await this.prisma.app_user.update({
      where: { id },
      data: { name },
      select: PUBLIC_FIELDS,
    });
    return { ...row, role: row.role as Role };
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.prisma.app_user.update({ where: { id }, data: { password_hash: passwordHash } });
  }

  async updateRole(id: string, role: Role): Promise<User> {
    const row = await this.prisma.app_user.update({
      where: { id },
      data: { role },
      select: PUBLIC_FIELDS,
    });
    return { ...row, role: row.role as Role };
  }

  async search({ q, role }: { q?: string; role?: Role }): Promise<ManagedUser[]> {
    const rows = await this.prisma.app_user.findMany({
      where: {
        ...(role && { role }),
        ...(q && {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { email: { contains: q, mode: 'insensitive' } },
          ],
        }),
      },
      select: { ...PUBLIC_FIELDS, locked: true },
      orderBy: [{ name: 'asc' }, { email: 'asc' }],
      take: 200,
    });
    return rows.map((row) => ({ ...row, role: row.role as Role }));
  }

  async updateLocked(id: string, locked: boolean): Promise<ManagedUser> {
    const row = await this.prisma.app_user.update({
      where: { id },
      data: { locked },
      select: { ...PUBLIC_FIELDS, locked: true },
    });
    return { ...row, role: row.role as Role };
  }
}
