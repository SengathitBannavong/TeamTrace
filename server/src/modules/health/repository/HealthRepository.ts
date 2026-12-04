import type { PrismaClient } from '../../../common/persistence/prisma.js';

export interface IHealthRepository {
  databaseUp(): Promise<boolean>;
}

// Only the repository layer touches Prisma (AGENTS.md → Architecture rules).
export class PrismaHealthRepository implements IHealthRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async databaseUp(): Promise<boolean> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }
}
