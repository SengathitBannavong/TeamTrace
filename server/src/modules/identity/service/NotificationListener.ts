import type { EventBus } from '../../../common/event/EventBus.js';
import type {
  EmailClaimDecidedEvent,
  EmailClaimedEvent,
} from '../../../common/event/EmailClaimEvents.js';
import type { PeerReviewDeadlineEvent } from '../../../common/event/PeerReviewDeadlineEvent.js';
import type { TasksHandedOverEvent } from '../../../common/event/TasksHandedOverEvent.js';
import type { ExplanationRequestedEvent } from '../../../common/event/ExplanationRequestedEvent.js';
import type { ExplanationSubmittedEvent } from '../../../common/event/ExplanationSubmittedEvent.js';
import type { FlagDataChangedEvent } from '../../../common/event/FlagDataChangedEvent.js';
import type { FlagDecidedEvent } from '../../../common/event/FlagDecidedEvent.js';
import type { FlagRaisedEvent } from '../../../common/event/FlagRaisedEvent.js';
import type { InstructorFeedbackSentEvent } from '../../../common/event/InstructorFeedbackSentEvent.js';
import type { JoinRequestCreatedEvent } from '../../../common/event/JoinRequestCreatedEvent.js';
import type { JoinRequestDecidedEvent } from '../../../common/event/JoinRequestDecidedEvent.js';
import type { RepoAccessLostEvent } from '../../../common/event/RepoAccessLostEvent.js';
import type { TaskCommentCreatedEvent } from '../../../common/event/TaskCommentCreatedEvent.js';
import type {
  TaskAssignedEvent,
  TaskReassignedEvent,
  TaskReturnedEvent,
  TaskSubmittedEvent,
} from '../../../common/event/TaskEvents.js';
import type { INotificationRepository } from '../repository/NotificationRepository.js';

// notification.content holds 500 characters; a return reason can be longer. The Task shows it in full.
const preview = (text: string) => (text.length > 120 ? `${text.slice(0, 120)}…` : text);

// NFR-13: Vietnam time, whatever time zone the server runs in.
const deadline = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const taskLink = (event: { groupId: string; taskId: string }) =>
  `/groups/${event.groupId}/tasks?taskId=${event.taskId}`;

export class NotificationListener {
  constructor(private readonly notifications: INotificationRepository) {}

  subscribe(events: Pick<EventBus, 'subscribeAsync'>): void {
    events.subscribeAsync<TaskCommentCreatedEvent>('task.comment.created', (event) =>
      this.notifications.createForUsers(
        event.recipientUserIds,
        'TASK_COMMENT',
        `${event.authorName} đã bình luận trong Task "${event.taskTitle}": ${event.preview}`,
        taskLink(event),
      ),
    );
    // A Leader may assign a Task to themselves: nobody needs telling.
    events.subscribeAsync<TaskAssignedEvent>('task.assigned', async (event) => {
      if (event.assigneeUserId === event.actorUserId) return;
      await this.notifications.createForUsers(
        [event.assigneeUserId],
        'TASK_ASSIGNED',
        `Bạn được giao Task "${event.title}".`,
        taskLink(event),
      );
    });
    events.subscribeAsync<TaskReassignedEvent>('task.reassigned', async (event) => {
      const { newAssigneeUserId, previousAssigneeUserId, actorUserId } = event;
      if (newAssigneeUserId !== actorUserId) {
        await this.notifications.createForUsers(
          [newAssigneeUserId],
          'TASK_ASSIGNED',
          `Bạn được giao Task "${event.title}".`,
          taskLink(event),
        );
      }
      if (previousAssigneeUserId && previousAssigneeUserId !== actorUserId) {
        await this.notifications.createForUsers(
          [previousAssigneeUserId],
          'TASK_REASSIGNED',
          `Task "${event.title}" đã được giao cho người khác.`,
          taskLink(event),
        );
      }
    });
    events.subscribeAsync<TaskSubmittedEvent>('task.submitted', (event) =>
      this.notifications.createForUsers(
        event.confirmerUserIds,
        'TASK_SUBMITTED',
        `Task "${event.title}" đang chờ bạn xác nhận.`,
        taskLink(event),
      ),
    );
    events.subscribeAsync<TaskReturnedEvent>('task.returned', (event) =>
      this.notifications.createForUsers(
        [event.assigneeUserId],
        'TASK_RETURNED',
        `Task "${event.title}" bị trả lại: ${preview(event.reason)}`,
        taskLink(event),
      ),
    );
    events.subscribeAsync<JoinRequestCreatedEvent>('group.join-request.created', (event) =>
      this.notifications.createForUsers(
        [event.leaderUserId],
        'JOIN_REQUESTED',
        `${event.studentName} xin tham gia "${event.groupName}".`,
        `/student/projects/${event.projectId}/groups`,
      ),
    );
    events.subscribeAsync<RepoAccessLostEvent>('git.repository.access-lost', (event) =>
      this.notifications.createForUsers(
        event.leaderUserId ? [event.leaderUserId] : [],
        'REPO_ACCESS_LOST',
        `Hệ thống không còn truy cập được repository ${event.repositoryName}. Hãy kiểm tra liên kết.`,
        `/groups/${event.groupId}/repository`,
      ),
    );
    events.subscribeAsync<TasksHandedOverEvent>('group.tasks.handed-over', (event) =>
      this.notifications.createForUsers(
        [event.leaderUserId],
        'TASKS_HANDED_OVER',
        `${event.studentName} đã rời nhóm. ${event.taskCount} Task chưa xong được chuyển cho bạn, hãy giao lại.`,
        `/groups/${event.groupId}/tasks`,
      ),
    );
    events.subscribeAsync<EmailClaimedEvent>('git.email-claim.created', (event) =>
      this.notifications.createForUsers(
        event.deciderUserIds,
        'EMAIL_CLAIMED',
        `${event.claimantName} nhận các commit của email ${preview(event.email)}. Hãy duyệt yêu cầu.`,
        `/groups/${event.groupId}/repository`,
      ),
    );
    events.subscribeAsync<EmailClaimDecidedEvent>('git.email-claim.decided', (event) =>
      this.notifications.createForUsers(
        [event.claimantUserId],
        'EMAIL_CLAIM_DECIDED',
        event.decision === 'APPROVED'
          ? `Yêu cầu nhận commit của ${preview(event.email)} đã được duyệt. Commit được tính ở lần phân tích sau.`
          : `Yêu cầu nhận commit của ${preview(event.email)} bị từ chối.`,
        `/groups/${event.groupId}/repository`,
      ),
    );
    events.subscribeAsync<JoinRequestDecidedEvent>('group.join-request.decided', (event) =>
      this.notifications.createForUsers(
        [event.studentUserId],
        'JOIN_REQUEST_DECIDED',
        event.decision === 'APPROVED'
          ? `Yêu cầu tham gia "${event.groupName}" đã được chấp nhận.`
          : `Yêu cầu tham gia "${event.groupName}" bị từ chối. Bạn có thể xin vào Group khác.`,
        `/student/projects/${event.projectId}/groups`,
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
    events.subscribeAsync<PeerReviewDeadlineEvent>('peer-review.deadline', (event) => {
      const date = deadline.format(event.closesAt);
      return this.notifications.createForUsers(
        event.studentUserIds,
        event.change === 'OPENED' ? 'PEER_REVIEW_OPENED' : 'PEER_REVIEW_DEADLINE',
        event.change === 'OPENED'
          ? `Đợt Peer Review của "${event.projectName}" đã mở. Hạn nộp ${date}.`
          : `Hạn nộp Peer Review của "${event.projectName}" đổi thành ${date}.`,
        '/student/peer-review',
      );
    });
    events.subscribeAsync<FlagRaisedEvent>('analysis.flag.raised', (event) =>
      this.notifications.createForUsers(
        event.instructorUserIds,
        'FLAG_RAISED',
        `Có ${event.newFlags} cờ đóng góp mới cần xem xét.`,
        `/instructor/projects/${event.projectId}/flags`,
      ),
    );
    events.subscribeAsync<FlagDataChangedEvent>('analysis.flag.data-changed', (event) =>
      this.notifications.createForUsers(
        event.instructorUserIds,
        'FLAG_DATA_CHANGED',
        `Dữ liệu của ${event.changedFlags} cờ đã xác nhận thay đổi đáng kể, hãy xem lại.`,
        `/instructor/projects/${event.projectId}/flags`,
      ),
    );
    events.subscribeAsync<FlagDecidedEvent>('analysis.flag.decided', (event) =>
      this.notifications.createForUsers(
        [event.studentUserId],
        'FLAG_DECIDED',
        event.decision === 'CONFIRMED'
          ? 'Giảng viên đã xác nhận cờ đóng góp của bạn.'
          : 'Giảng viên đã bác bỏ cờ đóng góp của bạn.',
        `/student/flags/${event.flagId}`,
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
