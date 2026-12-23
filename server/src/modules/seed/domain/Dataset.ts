import type { Behaviour, GroupKind } from './Behaviour.js';

// Only the raw sources the system reads (Tasks, Git, Peer Review). No analysis_run,
// indicator_value, member_score or contribution_flag: those come from the analysis itself (T24 AC3).
export type SeedUser = {
  id: string;
  name: string;
  email: string;
  role: 'STUDENT' | 'INSTRUCTOR' | 'ADMIN';
  studentCode: string | null;
  githubUserId: number | null;
  githubLogin: string | null;
};

export type SeedProject = {
  id: string;
  name: string;
  term: string;
  courseCode: string;
  classCode: string;
  startDate: Date;
  endDate: Date;
  joinCode: string;
  instructorId: string;
  /** Set for an archived Project: its last analysis ran and it closed at this moment. */
  closedAt: Date | null;
  groupingLocked: boolean;
};

export type SeedGroup = {
  id: string;
  projectId: string;
  name: string;
  kind: GroupKind;
  topic: string;
  description: string;
  documentUrl: string | null;
};

export type SeedMember = {
  id: string;
  groupId: string;
  userId: string;
  isLeader: boolean;
  joinedAt: Date;
  behaviour: Behaviour;
};

/** A Student who joined the Project and is in no Group. */
export type SeedUngrouped = { projectId: string; userId: string; joinedAt: Date };

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';

export type SeedTask = {
  id: string;
  groupId: string;
  assigneeMemberId: string;
  title: string;
  deadline: Date;
  complexityPoints: 1 | 2 | 3 | 5;
  status: TaskStatus;
  doneAt: Date | null;
  createdAt: Date;
};

export type SeedTaskStatusLog = {
  id: string;
  taskId: string;
  fromStatus: TaskStatus;
  toStatus: TaskStatus;
  actorId: string;
  changedAt: Date;
};

export type SeedRepository = {
  id: string;
  groupId: string;
  githubRepoId: number;
  fullName: string;
  syncedAt: Date;
};

export type SeedCommit = {
  id: string;
  repositoryId: string;
  sha: string;
  authorEmail: string;
  authorLogin: string | null;
  authoredAt: Date;
  linesChanged: number;
  isMerge: boolean;
};

export type SeedPullRequest = {
  id: string;
  repositoryId: string;
  number: number;
  authorLogin: string;
  openedAt: Date;
};

export type SeedPrReview = {
  id: string;
  pullRequestId: string;
  githubReviewId: number;
  reviewerLogin: string;
  submittedAt: Date;
};

export type SeedPeerReviewRound = {
  id: string;
  projectId: string;
  openedAt: Date;
  closesAt: Date;
  closedAt: Date;
};

export type SeedPeerReviewSubmission = {
  id: string;
  roundId: string;
  reviewerMemberId: string;
  submittedAt: Date;
};

export type SeedPeerRating = {
  submissionId: string;
  rateeMemberId: string;
  score: number;
  comment: string;
};

/** What an Instructor wrote to a Group, or to one of its Students when `studentId` is set. */
export type SeedFeedback = {
  id: string;
  groupId: string;
  studentId: string | null;
  instructorId: string;
  content: string;
  createdAt: Date;
};

export type Dataset = {
  users: SeedUser[];
  projects: SeedProject[];
  groups: SeedGroup[];
  members: SeedMember[];
  ungrouped: SeedUngrouped[];
  tasks: SeedTask[];
  taskStatusLogs: SeedTaskStatusLog[];
  repositories: SeedRepository[];
  commits: SeedCommit[];
  pullRequests: SeedPullRequest[];
  prReviews: SeedPrReview[];
  peerReviewRounds: SeedPeerReviewRound[];
  peerReviewSubmissions: SeedPeerReviewSubmission[];
  peerRatings: SeedPeerRating[];
  feedback: SeedFeedback[];
};
