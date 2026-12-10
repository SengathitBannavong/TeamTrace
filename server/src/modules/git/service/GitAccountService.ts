import { AppError } from '../../../common/http/errors.js';
import {
  OAuthCodeRejectedException,
  type IGitHubOAuth,
} from '../../../subsystem/github/IGitHubOAuth.js';
import type { LinkedGithubAccount } from '../domain/LinkedGithubAccount.js';
import type { IGitAccountRepository } from '../repository/GitAccountRepository.js';
import { GitHubOAuthState, safeReturnTo, withFlag } from './GitHubOAuthState.js';

export type OAuthOutcome = 'linked' | 'denied' | 'taken' | 'error';
export type OAuthCallbackQuery = { code?: unknown; state?: unknown; error?: unknown };

export interface IGitAccountService {
  buildAuthorizeUrl(userId: string, returnTo?: unknown): string;
  // Returns the relative URL to send the browser back to; never throws for user-caused failures.
  completeCallback(userId: string, query: OAuthCallbackQuery): Promise<string>;
  linkAccount(userId: string, code: string): Promise<LinkedGithubAccount>;
  unlinkAccount(userId: string): Promise<void>;
  getAccount(userId: string): Promise<LinkedGithubAccount>;
}

export type OAuthSettings = { clientId: string; callbackUrl: string };

export class GitAccountService implements IGitAccountService {
  constructor(
    private readonly accounts: IGitAccountRepository,
    private readonly oauth: IGitHubOAuth,
    private readonly state: GitHubOAuthState,
    private readonly settings: OAuthSettings | null,
  ) {}

  buildAuthorizeUrl(userId: string, returnTo?: unknown): string {
    if (!this.settings) {
      throw new AppError('SERVICE_UNAVAILABLE', 'GitHub sign-in is not configured on this server');
    }
    const url = new URL('https://github.com/login/oauth/authorize');
    url.searchParams.set('client_id', this.settings.clientId);
    url.searchParams.set('redirect_uri', this.settings.callbackUrl);
    // No scope: id and login are public, so we ask for the least access GitHub allows.
    url.searchParams.set('state', this.state.sign({ userId, returnTo: safeReturnTo(returnTo) }));
    return url.toString();
  }

  async completeCallback(userId: string, query: OAuthCallbackQuery): Promise<string> {
    const state = this.state.verify(query.state);
    // The state must be ours, unexpired and issued to the signed-in user (stops login-CSRF).
    if (!state || state.userId !== userId) return withFlag('/profile', 'error');

    const done = (outcome: OAuthOutcome) => withFlag(state.returnTo, outcome);
    // AC3: the Student refused on GitHub.
    if (query.error === 'access_denied') return done('denied');
    if (typeof query.code !== 'string' || !query.code) return done('error');
    try {
      await this.linkAccount(userId, query.code);
      return done('linked');
    } catch (error) {
      if (error instanceof AppError && error.details.reason === 'GITHUB_ACCOUNT_ALREADY_LINKED') {
        return done('taken');
      }
      if (!(error instanceof OAuthCodeRejectedException)) console.error(error);
      return done('error');
    }
  }

  async linkAccount(userId: string, code: string): Promise<LinkedGithubAccount> {
    const { githubUserId, login } = await this.oauth.identify(code);
    const current = await this.accounts.findByUser(userId);
    // Linking the same account again changes nothing.
    if (current?.githubUserId === githubUserId && current.githubLogin === login) return current;
    // A different account replaces the old link: one GitHub account per Student and one Student per account.
    return this.accounts.save(userId, githubUserId, login);
  }

  async unlinkAccount(userId: string): Promise<void> {
    if (!(await this.accounts.remove(userId))) throw this.noAccount();
  }

  async getAccount(userId: string): Promise<LinkedGithubAccount> {
    const account = await this.accounts.findByUser(userId);
    if (!account) throw this.noAccount();
    return account;
  }

  private noAccount() {
    return new AppError('NOT_FOUND', 'No GitHub account is linked', {
      reason: 'NO_GITHUB_ACCOUNT',
    });
  }
}
