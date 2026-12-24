import type {
  IGitSource,
  GitChanges,
  InstalledRepository,
  RepoRef,
  SyncWindow,
} from './IGitSource.js';
import { GitHubSubsystemController } from './GitHubSubsystemController.js';

export class GitHubSubsystem implements IGitSource {
  constructor(private readonly controller: GitHubSubsystemController) {}

  fetchChanges(repo: RepoRef, window: SyncWindow, knownShas: Set<string>): Promise<GitChanges> {
    return this.controller.fetchChanges(repo, window, knownShas);
  }

  listInstalledRepositories(): Promise<InstalledRepository[]> {
    return this.controller.listInstalledRepositories();
  }

  getInstallUrl(): Promise<string> {
    return this.controller.getInstallUrl();
  }

  canWrite(fullName: string, githubLogin: string): Promise<boolean> {
    return this.controller.canWrite(fullName, githubLogin);
  }

  hasAccess(repo: RepoRef): Promise<boolean> {
    return this.controller.hasAccess(repo);
  }
}
