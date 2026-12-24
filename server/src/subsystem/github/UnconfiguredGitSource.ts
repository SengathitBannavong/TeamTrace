import { AppError } from '../../common/http/errors.js';
import type { IGitSource } from './IGitSource.js';

// Used when GITHUB_APP_* is not set so the git endpoints still start and answer 503.
const unavailable = () =>
  new AppError('SERVICE_UNAVAILABLE', 'GitHub is not configured on this server');

export class UnconfiguredGitSource implements IGitSource {
  fetchChanges(): never {
    throw unavailable();
  }
  hasAccess(): never {
    throw unavailable();
  }
  getInstallUrl(): never {
    throw unavailable();
  }
  canWrite(): never {
    throw unavailable();
  }
  listInstalledRepositories(): never {
    throw unavailable();
  }
}
