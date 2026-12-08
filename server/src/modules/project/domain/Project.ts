export type ProjectStatus = 'ACTIVE' | 'CLOSED';

export type Project = {
  id: string;
  name: string;
  startDate: Date;
  endDate: Date;
  status: ProjectStatus;
};

export type Group = {
  id: string;
  projectId: string;
  name: string;
};

export type GroupMemberStatus = 'ACTIVE' | 'LEFT';

export type GroupMember = {
  id: string;
  groupId: string;
  userId: string;
  name: string;
  email: string;
  isLeader: boolean;
  status: GroupMemberStatus;
  joinedAt: Date;
};

export type GroupContext = {
  group: Group;
  project: Project;
};

export type UserGroupSummary = {
  groupId: string;
  groupName: string;
  projectId: string;
  projectName: string;
  projectStartDate: Date;
  projectEndDate: Date;
  projectStatus: ProjectStatus;
  isLeader: boolean;
};
