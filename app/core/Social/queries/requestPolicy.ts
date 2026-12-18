import type { RequestOptions } from '../client/endpoints';
import { SOCIAL_REQUEST_TIMEOUT_MS } from '../client/SocialApiClient';
import { SocialApiError } from '../client/SocialApiError';

// TanStack may reuse the signal across pages of an infinite refetch. Keep
// their budget shared without retaining query keys, promises, or responses.
const deadlines = new WeakMap<AbortSignal, number>();

export function requestOptions(signal: AbortSignal): RequestOptions {
  let deadline = deadlines.get(signal);
  if (deadline === undefined) {
    deadline = Date.now() + SOCIAL_REQUEST_TIMEOUT_MS;
    deadlines.set(signal, deadline);
  } else if (Date.now() >= deadline) {
    throw new SocialApiError('timeout', false, deadline);
  }
  return { signal, deadline };
}

// BaseDataService retries the individual HTTP read; the UI must not replay
// it (or the other pages of an infinite query) a second time.
export const socialRequestPolicy = { retry: false } as const;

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
