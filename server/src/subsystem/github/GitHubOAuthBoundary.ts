import { OAuthApp, Octokit } from 'octokit';
import type { GitHubIdentity } from './IGitHubOAuth.js';
import type { IGitHubOAuthBoundary } from './GitHubOAuthController.js';

export class GitHubOAuthBoundary implements IGitHubOAuthBoundary {
  private readonly app: InstanceType<typeof OAuthApp>;

  constructor(clientId: string, clientSecret: string) {
    this.app = new OAuthApp({ clientId, clientSecret });
  }

  async identify(code: string): Promise<GitHubIdentity> {
    const { authentication } = await this.app.createToken({ code });
    try {
      const { data } = await new Octokit({
        auth: authentication.token,
      }).rest.users.getAuthenticated();
      return { githubUserId: Number(data.id), login: data.login };
    } finally {
      // Least data: the token is only needed to read the id, so revoke it right away.
      await this.app.deleteToken({ token: authentication.token }).catch(() => undefined);
    }
  }
}
