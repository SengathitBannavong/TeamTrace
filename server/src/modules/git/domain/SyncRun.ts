export type SyncTrigger = 'SCHEDULED' | 'MANUAL';
export type SyncRunStatus = 'RUNNING' | 'SUCCEEDED' | 'FAILED';

export type SyncRun = {
  id: string;
  gitRepositoryId: string;
  trigger: SyncTrigger;
  status: SyncRunStatus;
  startedAt: Date;
  finishedAt: Date | null;
  error: string | null;
};
