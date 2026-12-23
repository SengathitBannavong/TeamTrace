import { api } from './client';

export type InstructorFeedback = {
  id: string;
  groupId: string;
  groupName: string;
  studentId: string | null;
  studentName: string | null;
  studentCode?: string | null;
  instructorId: string;
  instructorName: string;
  content: string;
  createdAt: string;
};

export type FeedbackRecipientGroup = {
  id: string;
  projectId: string;
  name: string;
  students: { id: string; name: string; studentCode?: string | null }[];
};

export const feedbackApi = {
  listRecipients: (projectId: string) =>
    api<{ groups: FeedbackRecipientGroup[] }>(`/projects/${projectId}/feedback/recipients`),
  send: (groupId: string, content: string, studentId?: string) =>
    api<{ feedback: InstructorFeedback }>(`/groups/${groupId}/feedback`, {
      method: 'POST',
      body: JSON.stringify({ content, ...(studentId ? { studentId } : {}) }),
    }),
  listForGroup: (groupId: string) =>
    api<{ feedback: InstructorFeedback[] }>(`/groups/${groupId}/feedback`),
  listMine: () => api<{ feedback: InstructorFeedback[] }>('/me/feedback'),
};
