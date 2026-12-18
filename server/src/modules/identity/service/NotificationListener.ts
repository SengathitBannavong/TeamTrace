import type { EventBus } from '../../../common/event/EventBus.js';
import type { ExplanationRequestedEvent } from '../../../common/event/ExplanationRequestedEvent.js';
import type { ExplanationSubmittedEvent } from '../../../common/event/ExplanationSubmittedEvent.js';
import type { FlagDataChangedEvent } from '../../../common/event/FlagDataChangedEvent.js';
import type { FlagDecidedEvent } from '../../../common/event/FlagDecidedEvent.js';
import type { FlagRaisedEvent } from '../../../common/event/FlagRaisedEvent.js';
import type { InstructorFeedbackSentEvent } from '../../../common/event/InstructorFeedbackSentEvent.js';
import type { TaskCommentCreatedEvent } from '../../../common/event/TaskCommentCreatedEvent.js';
import type { INotificationRepository } from '../repository/NotificationRepository.js';

export class NotificationListener {
  constructor(private readonly notifications: INotificationRepository) {}

  subscribe(events: Pick<EventBus, 'subscribeAsync'>): void {
    events.subscribeAsync<TaskCommentCreatedEvent>('task.comment.created', (event) =>
      this.notifications.createForUsers(
        event.recipientUserIds,
        'TASK_COMMENT',
        `${event.authorName} đã bình luận trong Task "${event.taskTitle}": ${event.preview}`,
        `/groups/${event.groupId}/tasks?taskId=${event.taskId}`,
      ),
    );
    events.subscribeAsync<InstructorFeedbackSentEvent>('instructor.feedback.sent', (event) =>
      this.notifications.createForUsers(
        event.recipientUserIds,
        'INSTRUCTOR_FEEDBACK',
        'Bạn có nhận xét mới từ giảng viên.',
        '/student/feedback',
      ),
    );
    events.subscribeAsync<FlagRaisedEvent>('analysis.flag.raised', (event) =>
      this.notifications.createForUsers(
        event.instructorUserIds,
        'FLAG_RAISED',
        `Có ${event.newFlags} cờ đóng góp mới cần xem xét.`,
        '/instructor',
      ),
    );
    events.subscribeAsync<FlagDataChangedEvent>('analysis.flag.data-changed', (event) =>
      this.notifications.createForUsers(
        event.instructorUserIds,
        'FLAG_DATA_CHANGED',
        `Dữ liệu của ${event.changedFlags} cờ đã xác nhận thay đổi đáng kể, hãy xem lại.`,
        '/instructor',
      ),
    );
    events.subscribeAsync<FlagDecidedEvent>('analysis.flag.decided', (event) =>
      this.notifications.createForUsers(
        [event.studentUserId],
        'FLAG_DECIDED',
        event.decision === 'CONFIRMED'
          ? 'Giảng viên đã xác nhận cờ đóng góp của bạn.'
          : 'Giảng viên đã bác bỏ cờ đóng góp của bạn.',
        '/student',
      ),
    );
    events.subscribeAsync<ExplanationRequestedEvent>('analysis.explanation.requested', (event) =>
      this.notifications.createForUsers(
        [event.studentUserId],
        'EXPLANATION_REQUESTED',
        'Giảng viên yêu cầu bạn giải trình về cờ đóng góp.',
        `/student/flags/${event.flagId}`,
      ),
    );
    events.subscribeAsync<ExplanationSubmittedEvent>('analysis.explanation.submitted', (event) =>
      this.notifications.createForUsers(
        event.instructorUserIds,
        'EXPLANATION_SUBMITTED',
        `${event.studentName} đã gửi giải trình cho cờ đóng góp.`,
        `/instructor/projects/${event.projectId}/flags/${event.flagId}`,
      ),
    );
  }
}
