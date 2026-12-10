import type { IGitSource, GitChanges, RepoRef, SyncWindow } from './IGitSource.js';
import { GitHubSubsystemController } from './GitHubSubsystemController.js';

export class GitHubSubsystem implements IGitSource {
  constructor(private readonly controller: GitHubSubsystemController) {}

  fetchChanges(repo: RepoRef, window: SyncWindow, knownShas: Set<string>): Promise<GitChanges> {
    return this.controller.fetchChanges(repo, window, knownShas);
  }

  hasAccess(repo: RepoRef): Promise<boolean> {
    return this.controller.hasAccess(repo);
  }
}
