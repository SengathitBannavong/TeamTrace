import {
  OAuthCodeRejectedException,
  type GitHubIdentity,
  type IGitHubOAuth,
} from './IGitHubOAuth.js';

// Tests register codes; an unknown code behaves like an expired one.
export class FakeGitHubOAuth implements IGitHubOAuth {
  readonly identities = new Map<string, GitHubIdentity>();

  async identify(code: string): Promise<GitHubIdentity> {
    const identity = this.identities.get(code);
    if (!identity) throw new OAuthCodeRejectedException();
    return identity;
  }
}
