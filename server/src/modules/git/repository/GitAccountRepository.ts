import { AppError } from '../../../common/http/errors.js';
import type { PrismaClient } from '../../../common/persistence/prisma.js';
import type { LinkedGithubAccount } from '../domain/LinkedGithubAccount.js';

export interface IGitAccountRepository {
  findByUser(userId: string): Promise<LinkedGithubAccount | null>;
  // Replaces the Student's current link; throws CONFLICT when the GitHub account belongs to another Student.
  save(userId: string, githubUserId: number, githubLogin: string): Promise<LinkedGithubAccount>;
  remove(userId: string): Promise<boolean>;
}

type Row = { user_id: string; github_user_id: bigint; github_login: string; linked_at: Date };

const toAccount = (row: Row): LinkedGithubAccount => ({
  userId: row.user_id,
  githubUserId: Number(row.github_user_id),
  githubLogin: row.github_login,
  linkedAt: row.linked_at,
});

export const githubAccountTaken = () =>
  new AppError('CONFLICT', 'This GitHub account is already linked to another Student', {
    reason: 'GITHUB_ACCOUNT_ALREADY_LINKED',
  });

export class PrismaGitAccountRepository implements IGitAccountRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findByUser(userId: string): Promise<LinkedGithubAccount | null> {
    const row = await this.prisma.linked_github_account.findUnique({ where: { user_id: userId } });
    return row && toAccount(row);
  }

  async save(userId: string, githubUserId: number, githubLogin: string) {
    const data = {
      github_user_id: BigInt(githubUserId),
      github_login: githubLogin,
      linked_at: new Date(),
    };
    try {
      const row = await this.prisma.linked_github_account.upsert({
        where: { user_id: userId },
        create: { user_id: userId, ...data },
        update: data,
      });
      return toAccount(row);
    } catch (error) {
      // The UNIQUE constraints on github_user_id / github_login are the final guard (AC2).
      if ((error as { code?: unknown }).code === 'P2002') throw githubAccountTaken();
      throw error;
    }
  }

  async remove(userId: string): Promise<boolean> {
    const { count } = await this.prisma.linked_github_account.deleteMany({
      where: { user_id: userId },
    });
    return count > 0;
  }
}
