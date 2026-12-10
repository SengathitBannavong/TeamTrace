export type GitHubIdentity = { githubUserId: number; login: string };

export interface IGitHubOAuth {
  // UC07: only the identity is returned; the access token never leaves the boundary.
  identify(code: string): Promise<GitHubIdentity>;
}

export class OAuthCodeRejectedException extends Error {
  constructor(message = 'GitHub rejected the authorization code') {
    super(message);
    this.name = 'OAuthCodeRejectedException';
  }
}
