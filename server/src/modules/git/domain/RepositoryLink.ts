export type LinkStatus = 'ACTIVE' | 'ACCESS_LOST' | 'UNLINKED';

export type RepositoryLink = {
  id: string;
  groupId: string;
  githubRepoId: number;
  fullName: string;
  linkStatus: LinkStatus;
};

export type RepositoryStatus = {
  fullName: string;
  linkStatus: LinkStatus;
  lastSyncedAt: Date | null;
  lastRun: { status: string; error: string | null } | null;
  // Computed by GitDataQuery (PR #103); not available yet.
  unattributedRatio: number | null;
};
