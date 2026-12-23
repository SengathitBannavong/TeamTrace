// Error body format: spec/07-api.md → Errors
import { errorMessage } from './errorMessage';

const BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

let sessionEnded: (message: string) => void = () => {};

/** Called when the API refuses a signed-in page: the session expired or the account was locked. */
export function onSessionEnded(listener: (message: string) => void) {
  sessionEnded = listener;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(BASE + path, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init.headers },
  });
  const body = res.status === 204 ? undefined : await res.json().catch(() => undefined);
  if (!res.ok) {
    const e = body?.error ?? {};
    const code = e.code ?? 'INTERNAL';
    const message = errorMessage(code, e.details);
    // The /auth endpoints answer the same codes to someone who is not signed in yet.
    if (!path.startsWith('/auth/') && (code === 'UNAUTHENTICATED' || code === 'ACCOUNT_LOCKED')) {
      sessionEnded(message);
    }
    throw new ApiError(res.status, code, message, e.details);
  }
  return body as T;
}
