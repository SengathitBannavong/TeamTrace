import { ApiError } from './client';

export type Sourced<T> = { data: T; isMock: boolean };

export async function withMissingApiMock<T>(
  request: () => Promise<T>,
  mock: () => T | Promise<T>,
): Promise<Sourced<T>> {
  try {
    return { data: await request(), isMock: false };
  } catch (error) {
    if (
      import.meta.env.DEV &&
      error instanceof ApiError &&
      error.status === 404 &&
      error.code === 'NOT_FOUND' &&
      error.message === 'Route not found'
    ) {
      return { data: await mock(), isMock: true };
    }
    throw error;
  }
}
