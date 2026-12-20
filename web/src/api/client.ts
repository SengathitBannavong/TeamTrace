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
    throw new ApiError(res.status, code, errorMessage(code, e.details), e.details);
  }
  return body as T;
}
