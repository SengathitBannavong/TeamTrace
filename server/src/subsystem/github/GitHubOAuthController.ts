import { OAuthCodeRejectedException, type GitHubIdentity } from './IGitHubOAuth.js';

export interface IGitHubOAuthBoundary {
  identify(code: string): Promise<GitHubIdentity>;
}

export class GitHubOAuthController {
  constructor(private readonly boundary: IGitHubOAuthBoundary) {}

  async identify(code: string): Promise<GitHubIdentity> {
    try {
      return await this.boundary.identify(code);
    } catch (error) {
      // An expired or reused code comes back as a 4xx from GitHub; anything else is an outage.
      const status = (error as { status?: unknown }).status;
      if (typeof status === 'number' && status >= 400 && status < 500) {
        throw new OAuthCodeRejectedException();
      }
      throw error;
    }
  }
}
