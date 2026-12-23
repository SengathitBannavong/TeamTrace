import { AppError } from '../../../common/http/errors.js';
import { InstructorFeedbackSentEvent } from '../../../common/event/InstructorFeedbackSentEvent.js';
import type { IGroupService } from '../../project/service/GroupService.js';
import type { GroupSummary } from '../../project/service/GroupService.js';
import type { InstructorFeedback } from '../domain/InstructorFeedback.js';
import type { IFeedbackRepository } from '../repository/FeedbackRepository.js';

export type FeedbackRecipients = GroupSummary & {
  students: { id: string; name: string; studentCode?: string | null }[];
};

export interface IFeedbackService {
  listRecipients(projectId: string, instructorId: string): Promise<FeedbackRecipients[]>;
  send(
    instructorId: string,
    groupId: string,
    content: string,
    studentId?: string,
  ): Promise<InstructorFeedback>;
  listForGroup(groupId: string, userId: string): Promise<InstructorFeedback[]>;
  listMine(userId: string): Promise<InstructorFeedback[]>;
}

export interface IFeedbackEventPublisher {
  publishAsync(event: InstructorFeedbackSentEvent): Promise<void>;
}

export class FeedbackService implements IFeedbackService {
  constructor(
    private readonly feedback: IFeedbackRepository,
    private readonly groups: IGroupService,
    private readonly events: IFeedbackEventPublisher,
  ) {}

  async listRecipients(projectId: string, instructorId: string): Promise<FeedbackRecipients[]> {
    if (!(await this.groups.listGroupsForInstructor(projectId, instructorId))) {
      throw new AppError('FORBIDDEN', 'You are not an Instructor of this Project');
    }
    const groups = (await this.groups.listProjectGroups(projectId, instructorId)) ?? [];
    return groups.map(({ id, name, members }) => ({
      id,
      projectId,
      name,
      students: members.map((m) => ({ id: m.userId, name: m.name, studentCode: m.studentCode })),
    }));
  }

  async send(
    instructorId: string,
    groupId: string,
    content: string,
    studentId?: string,
  ): Promise<InstructorFeedback> {
    const cleanedContent = content.trim();
    if (cleanedContent.length === 0 || cleanedContent.length > 2000) {
      throw new AppError('VALIDATION_ERROR', 'Feedback must contain 1 to 2000 characters');
    }

    const access = await this.groups.getGroupAccess(groupId, instructorId);
    if (!access) throw new AppError('NOT_FOUND', 'Group not found');
    if (access.role !== 'INSTRUCTOR') {
      throw new AppError('FORBIDDEN', 'Only a Project Instructor may send feedback');
    }
    if (access.projectStatus === 'CLOSED') {
      throw new AppError('CONFLICT', 'The Project is closed', { reason: 'PROJECT_CLOSED' });
    }

    const members = await this.groups.listActiveMembers(groupId);
    if (studentId && !members.some((member) => member.userId === studentId)) {
      throw new AppError('VALIDATION_ERROR', 'The selected Student is not an active Group member');
    }

    const feedback = await this.feedback.create({
      groupId,
      studentId: studentId ?? null,
      instructorId,
      content: cleanedContent,
    });
    const recipientUserIds = studentId ? [studentId] : members.map((member) => member.userId);
    await this.events.publishAsync(
      new InstructorFeedbackSentEvent(feedback.id, groupId, recipientUserIds),
    );
    return feedback;
  }

  async listForGroup(groupId: string, userId: string): Promise<InstructorFeedback[]> {
    const access = await this.groups.getGroupAccess(groupId, userId);
    if (!access) throw new AppError('NOT_FOUND', 'Group not found');
    return this.feedback.listForGroup(groupId, access.role === 'INSTRUCTOR' ? null : userId);
  }

  async listMine(userId: string): Promise<InstructorFeedback[]> {
    const groups = await this.groups.listMyGroups(userId);
    return this.feedback.listForGroups(
      groups.map((group) => group.id),
      userId,
    );
  }
}
