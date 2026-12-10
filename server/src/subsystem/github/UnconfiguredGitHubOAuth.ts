import { AppError } from '../../common/http/errors.js';
import type { IGitHubOAuth } from './IGitHubOAuth.js';

// Used when GITHUB_OAUTH_* is not set so the server still boots.
export class UnconfiguredGitHubOAuth implements IGitHubOAuth {
  identify(): never {
    throw new AppError('SERVICE_UNAVAILABLE', 'GitHub sign-in is not configured on this server');
  }
}
