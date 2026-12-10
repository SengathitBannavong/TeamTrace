import { createHmac } from 'node:crypto';
import jwt from 'jsonwebtoken';

export type OAuthState = { userId: string; returnTo: string };

const TTL_SECONDS = 10 * 60;
const DEFAULT_RETURN_TO = '/profile';

// Open-redirect guard: only same-site relative paths survive; anything else falls back.
export function safeReturnTo(value: unknown): string {
  if (typeof value !== 'string' || value.length > 200) return DEFAULT_RETURN_TO;
  if (
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\') ||
    [...value].some((c) => c.charCodeAt(0) < 32)
  ) {
    return DEFAULT_RETURN_TO;
  }
  const parsed = new URL(value, 'http://site.invalid');
  return parsed.origin === 'http://site.invalid' ? value : DEFAULT_RETURN_TO;
}

export function withFlag(returnTo: string, flag: string): string {
  const url = new URL(safeReturnTo(returnTo), 'http://site.invalid');
  url.searchParams.set('github', flag);
  return url.pathname + url.search + url.hash;
}

// The key is derived from the session secret so a state token can never pass as a session token.
export class GitHubOAuthState {
  private readonly key: Buffer;

  constructor(secret: string) {
    this.key = createHmac('sha256', secret).update('github-oauth-state').digest();
  }

  sign(state: OAuthState): string {
    return jwt.sign(state, this.key, { algorithm: 'HS256', expiresIn: TTL_SECONDS });
  }

  verify(token: unknown): OAuthState | null {
    if (typeof token !== 'string') return null;
    try {
      const p = jwt.verify(token, this.key, { algorithms: ['HS256'] }) as Partial<OAuthState>;
      if (typeof p.userId !== 'string' || typeof p.returnTo !== 'string') return null;
      return { userId: p.userId, returnTo: safeReturnTo(p.returnTo) };
    } catch {
      return null;
    }
  }
}
