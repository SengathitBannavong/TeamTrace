import { Prisma, type PrismaClient } from '../../../generated/prisma/client.js';
import {
  EmailAlreadyRegisteredError,
  type ManagedUser,
  StudentCodeTakenError,
  type NewUser,
  type ProfileEdit,
  type Role,
  type User,
  type UserAccount,
} from '../domain/User.js';

export interface IUserRepository {
  existsByEmail(email: string): Promise<boolean>;
  findAccountByEmail(email: string): Promise<UserAccount | null>;
  findAccountById(id: string): Promise<UserAccount | null>;
  /**
   * @throws EmailAlreadyRegisteredError when the email is taken
   * @throws StudentCodeTakenError when the Student Code is taken
   */
  create(user: NewUser): Promise<User>;
  /** @throws StudentCodeTakenError when the Student Code is taken */
  updateProfile(id: string, edit: ProfileEdit): Promise<User>;
  updatePasswordHash(id: string, passwordHash: string): Promise<void>;
  updateRole(id: string, role: Role): Promise<User>;
  updateLocked(id: string, locked: boolean): Promise<ManagedUser>;
  search(filter: { q?: string; role?: Role }): Promise<ManagedUser[]>;
}

const PUBLIC_FIELDS = {
  id: true,
  name: true,
  email: true,
  role: true,
  student_code: true,
} as const;
const ACCOUNT_FIELDS = { ...PUBLIC_FIELDS, password_hash: true, locked: true } as const;

type PublicRow = Prisma.app_userGetPayload<{ select: typeof PUBLIC_FIELDS }>;
type AccountRow = Prisma.app_userGetPayload<{ select: typeof ACCOUNT_FIELDS }>;

const toUser = ({ id, name, email, role, student_code }: PublicRow): User => ({
  id,
  name,
  email,
  role: role as Role,
  studentCode: student_code,
});
const toAccount = (row: AccountRow): UserAccount => ({
  ...toUser(row),
  passwordHash: row.password_hash,
  locked: row.locked,
});
const toManaged = (row: PublicRow & { locked: boolean }): ManagedUser => ({
  ...toUser(row),
  locked: row.locked,
});
const isDuplicate = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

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
          student_code: user.studentCode,
        },
        select: PUBLIC_FIELDS,
      });
      return toUser(row);
    } catch (err) {
      // Two registrations with the same email can both pass existsByEmail; the UNIQUE index decides.
      if (isDuplicate(err)) {
        if (!(await this.existsByEmail(user.email))) throw new StudentCodeTakenError();
        throw new EmailAlreadyRegisteredError(user.email);
      }
      throw err;
    }
  }

  async updateProfile(id: string, { name, studentCode }: ProfileEdit): Promise<User> {
    try {
      const row = await this.prisma.app_user.update({
        where: { id },
        data: { name, student_code: studentCode },
        select: PUBLIC_FIELDS,
      });
      return toUser(row);
    } catch (err) {
      if (isDuplicate(err)) throw new StudentCodeTakenError();
      throw err;
    }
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
    return toUser(row);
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
    return rows.map(toManaged);
  }

  async updateLocked(id: string, locked: boolean): Promise<ManagedUser> {
    const row = await this.prisma.app_user.update({
      where: { id },
      data: { locked },
      select: { ...PUBLIC_FIELDS, locked: true },
    });
    return toManaged(row);
  }
}
