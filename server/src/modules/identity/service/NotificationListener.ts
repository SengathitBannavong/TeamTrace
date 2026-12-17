import type { EventBus } from '../../../common/event/EventBus.js';
import type { InstructorFeedbackSentEvent } from '../../../common/event/InstructorFeedbackSentEvent.js';
import type { INotificationRepository } from '../repository/NotificationRepository.js';

export class NotificationListener {
  constructor(private readonly notifications: INotificationRepository) {}

  subscribe(events: Pick<EventBus, 'subscribeAsync'>): void {
    events.subscribeAsync<InstructorFeedbackSentEvent>('instructor.feedback.sent', (event) =>
      this.notifications.createForUsers(
        event.recipientUserIds,
        'INSTRUCTOR_FEEDBACK',
        'Bạn có nhận xét mới từ giảng viên.',
        '/student/feedback',
      ),
    );
  }
}
