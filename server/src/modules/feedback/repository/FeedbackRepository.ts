import type { PrismaClient } from '../../../generated/prisma/client.js';
import type { InstructorFeedback } from '../domain/InstructorFeedback.js';

export type NewInstructorFeedback = {
  groupId: string;
  studentId: string | null;
  instructorId: string;
  content: string;
};

export interface IFeedbackRepository {
  create(feedback: NewInstructorFeedback): Promise<InstructorFeedback>;
  listForGroup(groupId: string, studentId: string | null): Promise<InstructorFeedback[]>;
  listForGroups(groupIds: string[], studentId: string): Promise<InstructorFeedback[]>;
}

const relations = {
  student_group: { select: { name: true } },
  app_user_instructor_feedback_instructor_idToapp_user: { select: { name: true } },
  app_user_instructor_feedback_student_idToapp_user: { select: { name: true, student_code: true } },
} as const;

type FeedbackRow = {
  id: string;
  group_id: string;
  student_id: string | null;
  instructor_id: string;
  content: string;
  created_at: Date;
  student_group: { name: string };
  app_user_instructor_feedback_instructor_idToapp_user: { name: string };
  app_user_instructor_feedback_student_idToapp_user: {
    name: string;
    student_code: string | null;
  } | null;
};

const toFeedback = (row: FeedbackRow): InstructorFeedback => ({
  id: row.id,
  groupId: row.group_id,
  groupName: row.student_group.name,
  studentId: row.student_id,
  studentName: row.app_user_instructor_feedback_student_idToapp_user?.name ?? null,
  studentCode: row.app_user_instructor_feedback_student_idToapp_user?.student_code ?? null,
  instructorId: row.instructor_id,
  instructorName: row.app_user_instructor_feedback_instructor_idToapp_user.name,
  content: row.content,
  createdAt: row.created_at,
});

export class PrismaFeedbackRepository implements IFeedbackRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(feedback: NewInstructorFeedback): Promise<InstructorFeedback> {
    const row = await this.prisma.instructor_feedback.create({
      data: {
        group_id: feedback.groupId,
        student_id: feedback.studentId,
        instructor_id: feedback.instructorId,
        content: feedback.content,
      },
      include: relations,
    });
    return toFeedback(row);
  }

  async listForGroup(groupId: string, studentId: string | null): Promise<InstructorFeedback[]> {
    const rows = await this.prisma.instructor_feedback.findMany({
      where: {
        group_id: groupId,
        ...(studentId === null ? {} : { OR: [{ student_id: null }, { student_id: studentId }] }),
      },
      include: relations,
      orderBy: { created_at: 'desc' },
    });
    return rows.map(toFeedback);
  }

  async listForGroups(groupIds: string[], studentId: string): Promise<InstructorFeedback[]> {
    if (groupIds.length === 0) return [];
    const rows = await this.prisma.instructor_feedback.findMany({
      where: {
        group_id: { in: groupIds },
        OR: [{ student_id: null }, { student_id: studentId }],
      },
      include: relations,
      orderBy: { created_at: 'desc' },
    });
    return rows.map(toFeedback);
  }
}
