import { Prisma, type PrismaClient } from '../../../generated/prisma/client.js';
import type {
  AddCoInstructorResult,
  CoInstructor,
  RemoveCoInstructorResult,
} from '../domain/co-instructor.js';

export interface ICoInstructorRepository {
  list(projectId: string): Promise<CoInstructor[]>;
  add(projectId: string, userId: string): Promise<AddCoInstructorResult>;
  remove(projectId: string, userId: string): Promise<RemoveCoInstructorResult>;
}

export class PrismaCoInstructorRepository implements ICoInstructorRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async list(projectId: string): Promise<CoInstructor[]> {
    const rows = await this.prisma.project_instructor.findMany({
      where: { project_id: projectId },
      select: { app_user: { select: { id: true, name: true, email: true } } },
      orderBy: { created_at: 'asc' },
    });
    return rows.map((row) => row.app_user);
  }

  async add(projectId: string, userId: string): Promise<AddCoInstructorResult> {
    try {
      await this.prisma.project_instructor.create({
        data: { project_id: projectId, user_id: userId },
      });
      return 'ADDED';
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === 'P2002') return 'ALREADY_ASSIGNED';
        if (err.code === 'P2003') return 'NOT_FOUND';
      }
      throw err;
    }
  }

  remove(projectId: string, userId: string): Promise<RemoveCoInstructorResult> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM project WHERE id = ${projectId}::uuid FOR UPDATE`;

      const assignment = await tx.project_instructor.findUnique({
        where: { project_id_user_id: { project_id: projectId, user_id: userId } },
        select: { user_id: true },
      });
      if (!assignment) return 'NOT_FOUND';

      const instructorCount = await tx.project_instructor.count({
        where: { project_id: projectId },
      });
      if (instructorCount <= 1) return 'LAST_INSTRUCTOR';

      await tx.project_instructor.delete({
        where: { project_id_user_id: { project_id: projectId, user_id: userId } },
      });
      return 'REMOVED';
    });
  }
}
