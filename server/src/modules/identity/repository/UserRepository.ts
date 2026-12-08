import { Prisma, type PrismaClient } from '../../../generated/prisma/client.js';
import { EmailAlreadyRegisteredError, type NewUser, type Role, type User } from '../domain/User.js';

export interface IUserRepository {
  existsByEmail(email: string): Promise<boolean>;
  /** @throws EmailAlreadyRegisteredError when the email is taken */
  create(user: NewUser): Promise<User>;
}

const PUBLIC_FIELDS = { id: true, name: true, email: true, role: true } as const;

export class PrismaUserRepository implements IUserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async existsByEmail(email: string): Promise<boolean> {
    const found = await this.prisma.app_user.findUnique({ where: { email }, select: { id: true } });
    return found !== null;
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
}
