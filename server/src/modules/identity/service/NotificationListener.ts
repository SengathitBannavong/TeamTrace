import type { EventBus } from '../../../common/event/EventBus.js';
import type { FlagDataChangedEvent } from '../../../common/event/FlagDataChangedEvent.js';
import type { FlagRaisedEvent } from '../../../common/event/FlagRaisedEvent.js';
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
  }
}
