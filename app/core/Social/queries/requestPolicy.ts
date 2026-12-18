import { calculateExponentialRetryDelay } from '#app/util/exponential-retry';
import type { RequestOptions } from '../client/endpoints';
import { SOCIAL_REQUEST_TIMEOUT_MS } from '../client/SocialApiClient';
import { SocialApiError, SocialHttpError } from '../client/SocialApiError';
import { isSocialReady, onSocialSessionReset } from '../session';

// TanStack reuses the signal across retries of a fetch, but not on refetch.
// Keep just its deadline, never a query key, promise, or response.
const deadlines = new WeakMap<AbortSignal, number>();

export function requestOptions(signal: AbortSignal): RequestOptions {
  let deadline = deadlines.get(signal);
  if (deadline === undefined) {
    deadline = Date.now() + SOCIAL_REQUEST_TIMEOUT_MS;
    deadlines.set(signal, deadline);
  } else if (Date.now() >= deadline) {
    // A retry can resume late after TanStack pauses it in the background.
    throw new SocialApiError('timeout', false, deadline);
  }
  return { signal, deadline };
}

const retryDelay = (failureCount: number): number =>
  calculateExponentialRetryDelay(failureCount);

export const socialRequestPolicy = {
  retryDelay,
  retry(failureCount: number, error: unknown): boolean {
    if (failureCount !== 0) {
      return false;
    }
    const transient =
      (error instanceof SocialApiError && error.kind === 'transport') ||
      (error instanceof SocialHttpError &&
        [500, 502, 503, 504].includes(error.httpStatus));
    return transient && Date.now() + retryDelay(failureCount) < error.deadline;
  },
};

export function socialRead<TResult>(
  read: (options: RequestOptions) => Promise<TResult>,
): typeof socialRequestPolicy & {
  queryFn: (context: { signal: AbortSignal }) => Promise<TResult>;
} {
  return {
    ...socialRequestPolicy,
    queryFn: async ({ signal }) => read(requestOptions(signal)),
  };
}

export const socialWritePolicy = {
  retry: false,
  networkMode: 'always',
} as const;

// Uncached writes start immediately (before signing for copy intents), without
// an offline queue or replay. Retiring the viewer cancels the active request.
export async function writeForViewer<TResult>(
  write: (options: RequestOptions) => Promise<TResult>,
  signal?: AbortSignal,
): Promise<TResult> {
  if (!isSocialReady() || signal?.aborted) {
    throw new Error('Social session unavailable');
  }
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  const release = onSocialSessionReset(abort);
  signal?.addEventListener('abort', abort);
  try {
    const result = await write(requestOptions(controller.signal));
    if (controller.signal.aborted || !isSocialReady()) {
      throw new Error('Social session unavailable');
    }
    return result;
  } finally {
    release();
    signal?.removeEventListener('abort', abort);
  }
}
