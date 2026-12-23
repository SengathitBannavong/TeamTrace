export type GroupingState = {
  status: 'ACTIVE' | 'CLOSED';
  groupingLocked: boolean;
};

export type GroupRole = 'LEADER' | 'MEMBER' | 'INSTRUCTOR';

export type GroupAccess = {
  groupId: string;
  projectId: string;
  projectStatus: GroupingState['status'];
  groupingLocked: boolean;
  role: GroupRole;
};

export type ActiveMember = {
  memberId: string;
  userId: string;
  name: string;
  isLeader: boolean;
};

export type GroupSummary = { id: string; projectId: string; name: string };

/** UC06: what the Group works on; every field is optional. */
export type GroupInfo = {
  topic: string | null;
  description: string | null;
  documentUrl: string | null;
};

export type GroupEdit = Partial<GroupInfo & { name: string }>;

export type ProjectGroup = GroupInfo & {
  id: string;
  name: string;
  leaderId: string;
  /** `memberId` and `studentCode` are filled only for an Instructor of the Project. */
  members: {
    userId: string;
    name: string;
    isLeader: boolean;
    memberId?: string;
    studentCode?: string | null;
  }[];
  /** UC24: the caller's own pending join request to this Group, if any. */
  myRequestId?: string;
};

export type UngroupedStudent = { userId: string; name: string; studentCode?: string | null };

export type ProjectPeriod = { startDate: Date; endDate: Date };

// What the analysis needs from a Project: every member (ACTIVE or LEFT) so Indicators stay cumulative (BR-24).
export type ProjectRoster = {
  status: GroupingState['status'];
  startDate: Date;
  instructorUserIds: string[];
  groups: {
    groupId: string;
    members: { memberId: string; userId: string; status: 'ACTIVE' | 'LEFT' }[];
  }[];
};

// UC17: the names the report shows next to the stored results.
export type ReportRoster = {
  projectId: string;
  projectName: string;
  startDate: Date;
  endDate: Date;
  instructorUserIds: string[];
  groups: {
    groupId: string;
    name: string;
    members: {
      memberId: string;
      userId: string;
      name: string;
      studentCode?: string | null;
      isLeader: boolean;
      status: 'ACTIVE' | 'LEFT';
    }[];
  }[];
};

// BR-06: the report shows when the Student joined this Group.
export type MemberProfile = {
  memberId: string;
  userId: string;
  name: string;
  email: string;
  studentCode?: string | null;
  groupId: string;
  groupName: string;
  projectId: string;
  isLeader: boolean;
  status: 'ACTIVE' | 'LEFT';
  joinedAt: Date;
  leftAt: Date | null;
};

export type CreatedGroup = {
  id: string;
  projectId: string;
  name: string;
  leaderId: string;
};

/** `departure`: the Group the new Leader left, when an Instructor moved them. */
export type GroupCreation = { group: CreatedGroup; departure: Departure | null };

export type GroupLeaderTransferResult = 'TRANSFERRED' | 'NOT_MEMBER' | 'LEADER_CHANGED';

export type GroupingLockResult = 'UPDATED' | 'NOT_FOUND' | 'FORBIDDEN' | 'PROJECT_CLOSED';

/** BR-32: the unfinished Tasks a departing Student passed to the Group Leader. */
export type Departure = {
  groupId: string;
  studentName: string;
  leaderUserId: string | null;
  movedTasks: number;
};

export type StudentAssignmentResult =
  | { departure: Departure | null }
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'PROJECT_CLOSED'
  | 'CROSS_PROJECT'
  | 'SAME_GROUP'
  | 'ALREADY_IN_GROUP'
  | 'LEADER_TRANSFER_REQUIRED';

export type RemoveStudentResult =
  | { departure: Departure }
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'PROJECT_CLOSED'
  | 'LEADER_TRANSFER_REQUIRED';

export type DeleteGroupResult = 'DELETED' | 'NOT_EMPTY';

export type LeaveGroupResult =
  { departure: Departure } | 'NOT_MEMBER' | 'FORBIDDEN' | 'GROUPING_LOCKED' | 'PROJECT_CLOSED';

export class AlreadyInGroupError extends Error {
  constructor() {
    super('The Student is already in a Group of this Project');
  }
}

export class LeaderTransferRequiredError extends Error {
  constructor() {
    super('The Student leads another Group of this Project');
  }
}

export class GroupNameTakenError extends Error {
  constructor(readonly name: string) {
    super(`A Group named ${name} already exists in this Project`);
  }
}

export class GroupLeaderTransferConflictError extends Error {
  constructor() {
    super('The Group Leader transfer could not be completed');
  }
}
