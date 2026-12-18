import { createDeferredPromise } from '@metamask/utils';
import {
  createEndpoints,
  type SocialEndpoints,
  type SocialRequest,
} from './endpoints';
import { SocialApiError, SocialHttpError } from './SocialApiError';

export const SOCIAL_REQUEST_TIMEOUT_MS = 15_000;

export type SocialApiClient = SocialEndpoints;

export interface SocialAttempt {
  operation: string;
  durationMs: number;
  outcome: 'success' | 'http' | SocialApiError['kind'];
  httpStatus?: number;
  retry?: true;
}

export interface SocialHttpDependencies {
  baseUrl: string;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  getBearerToken: () => Promise<string | null | undefined>;
  onAttempt?: (attempt: SocialAttempt) => void;
}

/** Send one HTTP attempt; the data service controls whether to try again. */
export function createSocialHttpRequest({
  baseUrl,
  fetch: fetchResponse,
  getBearerToken,
  onAttempt,
}: SocialHttpDependencies) {
  const root = baseUrl.replace(/\/+$/u, '');

  return async function request<TResult>(
    operation: string,
    path: string,
    options: NonNullable<Parameters<SocialRequest>[2]> = {},
    retry = false,
  ): Promise<TResult> {
    const { signal, auth = 'required', method = 'GET', body } = options;
    const start = Date.now();
    const deadline = Math.min(
      options.deadline ?? Infinity,
      start + SOCIAL_REQUEST_TIMEOUT_MS,
    );
    const controller = new AbortController();
    const interrupted = createDeferredPromise<never>();
    let dispatched = false;
    let httpStatus: number | undefined;
    let outcome: SocialAttempt['outcome'] = 'success';

    // Token providers and response readers need not honor an AbortSignal.
    const stop = (): void => {
      interrupted.reject(
        new SocialApiError(
          signal?.aborted ? 'cancellation' : 'timeout',
          dispatched,
          deadline,
        ),
      );
      controller.abort();
    };
    const timer = setTimeout(stop, deadline - start);
    signal?.addEventListener('abort', stop);

    function checkBudget(): void {
      if (signal?.aborted) {
        throw new SocialApiError('cancellation', dispatched, deadline);
      }
      if (controller.signal.aborted || Date.now() >= deadline) {
        throw new SocialApiError('timeout', dispatched, deadline);
      }
    }

    async function send(): Promise<TResult> {
      checkBudget();
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (auth !== 'none') {
        let token: string | null | undefined;
        try {
          token = await getBearerToken();
        } catch {
          // Only explicitly optional endpoints can continue without a token.
        }
        // An auth lookup can settle after the race has already ended.
        checkBudget();
        if (token?.trim()) {
          headers.Authorization = `Bearer ${token}`;
        } else if (auth === 'required') {
          throw new SocialApiError('auth', false, deadline);
        }
      }

      const payload = JSON.stringify(body);
      if (payload !== undefined) {
        headers['Content-Type'] = 'application/json';
      }
      checkBudget();
      dispatched = true;
      const response = await fetchResponse(`${root}${path}`, {
        method,
        headers,
        body: payload,
        signal: controller.signal,
        credentials: 'omit',
        redirect: 'error',
      });
      httpStatus = response.status;
      checkBudget();
      if (!response.ok) {
        throw new SocialHttpError(response.status, deadline);
      }
      if (options.response === 'void' || response.status === 204) {
        return undefined as TResult;
      }
      return response.json() as Promise<TResult>;
    }

    try {
      const result = await Promise.race([send(), interrupted.promise]);
      checkBudget();
      return result;
    } catch (error) {
      if (error instanceof SocialHttpError || error instanceof SocialApiError) {
        outcome = error.kind;
        throw error;
      }
      outcome = dispatched && httpStatus === undefined ? 'transport' : 'decode';
      throw new SocialApiError(outcome, dispatched, deadline);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      try {
        onAttempt?.({
          operation,
          durationMs: Math.max(0, Date.now() - start),
          outcome,
          ...(httpStatus !== undefined && { httpStatus }),
          ...(retry && { retry: true }),
        });
      } catch {
        // Reporting must never change the result of a request.
      }
    }
  };
}

/** Exercise endpoint contracts on a single attempt without service policy. */
export function createSocialApiClient(
  dependencies: SocialHttpDependencies,
): SocialApiClient {
  return createEndpoints(createSocialHttpRequest(dependencies));
}
