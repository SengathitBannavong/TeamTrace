import { ApiError } from './client';

export type Sourced<T> = { data: T; isMock: boolean };

// MISS-API: using mock this time. Only the server's catch-all 404 ("Route not found") falls back,
// and only in dev, so a real 404 still shows its error and a production build never shows mock data.
export async function withMissingApiMock<T>(
  real: () => Promise<T>,
  mock: () => T,
): Promise<Sourced<T>> {
  try {
    return { data: await real(), isMock: false };
  } catch (err) {
    if (
      import.meta.env.DEV &&
      err instanceof ApiError &&
      err.status === 404 &&
      /route not found/i.test(err.message)
    ) {
      return { data: mock(), isMock: true };
    }
    throw err;
  }
}
