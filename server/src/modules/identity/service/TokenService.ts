import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';

export type TokenClaims = { userId: string; tokenId: string; expiresAt: Date };

export interface ITokenService {
  issue(userId: string): { token: string; expiresAt: Date };
  /** @returns null when the token is malformed, tampered with, expired or revoked */
  verify(token: string): TokenClaims | null;
  revoke(claims: TokenClaims): void;
}

export class JwtTokenService implements ITokenService {
  // A JWT stays valid until it expires, so sign-out records its id until then. The backend is a
  // single process (ADR 0004); a restart forgets the list, and the 8 h expiry still bounds it.
  private readonly revoked = new Map<string, number>();

  constructor(
    private readonly secret: string,
    private readonly lifetimeHours: number,
    private readonly now: () => number = Date.now,
  ) {}

  issue(userId: string): { token: string; expiresAt: Date } {
    const exp = Math.floor(this.now() / 1000 + this.lifetimeHours * 3600);
    const token = jwt.sign({ sub: userId, jti: randomUUID(), exp }, this.secret, {
      algorithm: 'HS256',
    });
    return { token, expiresAt: new Date(exp * 1000) };
  }

  verify(token: string): TokenClaims | null {
    let payload: jwt.JwtPayload;
    try {
      payload = jwt.verify(token, this.secret, {
        algorithms: ['HS256'],
        clockTimestamp: Math.floor(this.now() / 1000),
      }) as jwt.JwtPayload;
    } catch {
      return null;
    }
    const { sub, jti, exp } = payload;
    if (!sub || !jti || !exp || this.revoked.has(jti)) return null;
    return { userId: sub, tokenId: jti, expiresAt: new Date(exp * 1000) };
  }

  revoke({ tokenId, expiresAt }: TokenClaims): void {
    const now = this.now();
    for (const [id, until] of this.revoked) if (until <= now) this.revoked.delete(id);
    this.revoked.set(tokenId, expiresAt.getTime());
  }
}
