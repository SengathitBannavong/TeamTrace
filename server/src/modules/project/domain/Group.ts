export type GroupingState = {
  status: 'ACTIVE' | 'CLOSED';
  groupingLocked: boolean;
};

export type GroupRole = 'LEADER' | 'MEMBER' | 'INSTRUCTOR';

export type GroupAccess = {
  groupId: string;
  projectId: string;
  projectStatus: GroupingState['status'];
  role: GroupRole;
};

export type ActiveMember = {
  memberId: string;
  userId: string;
  name: string;
  isLeader: boolean;
};

export type GroupSummary = { id: string; projectId: string; name: string };

export type ProjectPeriod = { startDate: Date; endDate: Date };

export type CreatedGroup = {
  id: string;
  projectId: string;
  name: string;
  leaderId: string;
};

export class AlreadyInGroupError extends Error {
  constructor() {
    super('The Student is already in a Group of this Project');
  }
}

export class GroupNameTakenError extends Error {
  constructor(readonly name: string) {
    super(`A Group named ${name} already exists in this Project`);
  }
}
