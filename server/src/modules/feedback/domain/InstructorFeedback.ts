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
  createdAt: Date;
};
