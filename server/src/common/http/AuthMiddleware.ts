import type { CookieOptions, RequestHandler, Response } from 'express';
import type { IAuthService, Role, User } from '../../modules/identity/service/AuthService.js';
import { AppError } from './errors.js';

export const SESSION_COOKIE = 'teamtrace_session';

// spec/07-api.md → Conventions: httpOnly, Secure, SameSite=Lax. Browsers accept Secure on localhost.
export const sessionCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  path: '/',
};

export function authenticate(auth: Pick<IAuthService, 'verifyToken'>): RequestHandler {
  return async (req, res, next) => {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token !== 'string' || !token) {
      throw new AppError('UNAUTHENTICATED', 'Not signed in or session expired');
    }
    res.locals.user = await auth.verifyToken(token);
    res.locals.sessionToken = token;
    next();
  };
}

// NFR-05: role check on the server. Relation checks (Leader of this Group…) belong to services.
export function requireRole(...roles: Role[]): RequestHandler {
  return (_req, res, next) => {
    if (!roles.includes(sessionUser(res).role)) {
      throw new AppError('FORBIDDEN', 'You do not have access to this resource');
    }
    next();
  };
}

export function sessionUser(res: Response): User {
  const user = res.locals.user as User | undefined;
  if (!user) throw new AppError('UNAUTHENTICATED', 'Not signed in or session expired');
  return user;
}

export function sessionToken(res: Response): string {
  sessionUser(res);
  return res.locals.sessionToken as string;
}
