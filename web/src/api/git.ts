import { api } from './client';

export type RepositoryStatus = {
  fullName: string;
  linkStatus: 'ACTIVE' | 'ACCESS_LOST';
  lastSyncedAt: string | null;
  lastRun: { status: 'RUNNING' | 'SUCCEEDED' | 'FAILED'; error: string | null } | null;
  unattributedRatio: number | null;
};

export type CandidateRepository = { githubRepoId: number; fullName: string };

const base = (groupId: string) => `/groups/${groupId}/repository`;

export const gitApi = {
  getRepository: (groupId: string) => api<RepositoryStatus>(base(groupId)),
  listCandidates: (groupId: string) =>
    api<{ repositories: CandidateRepository[] }>(`${base(groupId)}/candidates`),
  link: (groupId: string, githubRepoId: number) =>
    api<{ repository: { fullName: string } }>(base(groupId), {
      method: 'PUT',
      body: JSON.stringify({ githubRepoId }),
    }),
  unlink: (groupId: string) => api<void>(base(groupId), { method: 'DELETE' }),
  syncNow: (groupId: string) =>
    api<{ syncRunId: string; status: 'RUNNING' }>(`${base(groupId)}/sync`, { method: 'POST' }),
};

export type LinkedGithub = { githubLogin: string; linkedAt: string };

// The browser must leave the SPA for GitHub, so start is a URL to navigate to, not a fetch.
export const githubAccountApi = {
  startUrl: (returnTo: string) =>
    `${import.meta.env.VITE_API_BASE_URL ?? '/api/v1'}/github/oauth/start?returnTo=${encodeURIComponent(returnTo)}`,
  get: () => api<LinkedGithub>('/me/github'),
  unlink: () => api<void>('/me/github', { method: 'DELETE' }),
};
