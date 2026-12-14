import type { DomainEvent } from './DomainEvent.js';

export class InstructorFeedbackSentEvent implements DomainEvent {
  readonly type = 'instructor.feedback.sent';

  constructor(
    readonly feedbackId: string,
    readonly groupId: string,
    readonly recipientUserIds: string[],
  ) {}
}
