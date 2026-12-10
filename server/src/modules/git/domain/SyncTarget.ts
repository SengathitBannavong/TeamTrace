export type SyncTarget = {
  repo: { gitRepositoryId: string; fullName: string };
  projectId: string;
  groupId: string;
  projectStartDate: Date;
  projectEndDate: Date;
};
