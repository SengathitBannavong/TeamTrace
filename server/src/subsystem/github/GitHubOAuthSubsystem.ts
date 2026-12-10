import type { GitHubOAuthController } from './GitHubOAuthController.js';
import type { GitHubIdentity, IGitHubOAuth } from './IGitHubOAuth.js';

export class GitHubOAuthSubsystem implements IGitHubOAuth {
  constructor(private readonly controller: GitHubOAuthController) {}

  identify(code: string): Promise<GitHubIdentity> {
    return this.controller.identify(code);
  }
}
