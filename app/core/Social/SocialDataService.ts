import {
  BaseDataService,
  ConstantBackoff,
  handleWhen,
  type DataServiceActions,
  type DataServiceEvents,
} from '@metamask/base-data-service';
import type { Messenger } from '@metamask/messenger';
import type { Json } from '@metamask/utils';
import {
  createSocialHttpRequest,
  SOCIAL_REQUEST_TIMEOUT_MS,
  type SocialHttpDependencies,
} from './client/SocialApiClient';
import { SocialApiError, SocialHttpError } from './client/SocialApiError';
import { createEndpoints, type SocialEndpoints } from './client/endpoints';
import type { SocialRequest } from './client/endpoints/request';

export const SOCIAL_DATA_SERVICE_NAME = 'SocialDataService';
const READ_BACKOFF_MS = 1_000;

type Name = typeof SOCIAL_DATA_SERVICE_NAME;
export type SocialDataServiceMessenger = Messenger<
  Name,
  DataServiceActions<Name>,
  DataServiceEvents<Name>
>;

const isTransient = (
  error: unknown,
): error is SocialApiError | SocialHttpError =>
  (error instanceof SocialApiError && error.kind === 'transport') ||
  (error instanceof SocialHttpError &&
    [500, 502, 503, 504].includes(error.httpStatus));

/** Mobile-owned Social API operations. Viewer-scoped cache and pagination live
 * in the app query client; this service owns request resilience, not UI data. */
export class SocialDataService extends BaseDataService<
  Name,
  SocialDataServiceMessenger
> {
  readonly endpoints: SocialEndpoints;
  readonly #send: ReturnType<typeof createSocialHttpRequest>;
  #invocation = 0;

  constructor(
    messenger: SocialDataServiceMessenger,
    dependencies: SocialHttpDependencies,
  ) {
    super({
      name: SOCIAL_DATA_SERVICE_NAME,
      messenger,
      queryClientConfig: {
        defaultOptions: {
          queries: { gcTime: 0, staleTime: 0, networkMode: 'always' },
          mutations: { gcTime: 0, networkMode: 'always' },
        },
      },
      policyOptions: {
        maxRetries: 1,
        backoff: new ConstantBackoff(READ_BACKOFF_MS),
        retryFilterPolicy: handleWhen(
          (error) =>
            isTransient(error) && Date.now() + READ_BACKOFF_MS < error.deadline,
        ),
        isServiceFailure: isTransient,
      },
    });
    this.#send = createSocialHttpRequest(dependencies);
    this.endpoints = createEndpoints(this.#request.bind(this));
  }

  async #request<TResult>(
    operation: string,
    path: string,
    options: NonNullable<Parameters<SocialRequest>[2]> = {},
  ): Promise<TResult> {
    const deadline = Math.min(
      options.deadline ?? Infinity,
      Date.now() + SOCIAL_REQUEST_TIMEOUT_MS,
    );
    const { signal } = options;
    if (signal?.aborted) {
      throw new SocialApiError('cancellation', false, deadline);
    }

    // The app already deduplicates reads and scopes them to a viewer. The
    // private key only identifies this invocation for cancellation. Never
    // include a path, viewer, query parameters, or a request body in it.
    const key = [`${this.name}:${operation}`, ++this.#invocation] as const;
    let attempts = 0;
    const send = async (attemptSignal = signal): Promise<Json[]> => {
      if (attemptSignal?.aborted) {
        throw new SocialApiError('cancellation', false, deadline);
      }
      if (Date.now() >= deadline) {
        throw new SocialApiError('timeout', false, deadline);
      }
      const body = await this.#send<Json | undefined>(
        operation,
        path,
        { ...options, signal: attemptSignal, deadline },
        attempts++ > 0,
      );
      // TanStack reads cannot resolve undefined; keep 204/no-body distinct
      // from JSON null at the endpoint boundary.
      return body === undefined ? [] : [body];
    };

    if ((options.method ?? 'GET') !== 'GET') {
      const [result] = await this.executeMutation({
        mutationKey: key,
        mutationFn: async () => send(),
      });
      return result as TResult;
    }

    const cancel = (): void => {
      // Stop waiting during backoff as well as a running HTTP attempt.
      void this.cancelQueries(
        { queryKey: key, exact: true },
        { revert: false },
      );
    };
    signal?.addEventListener('abort', cancel);
    try {
      const [result] = await this.fetchQuery({
        queryKey: key,
        queryFn: async (context) => send(context.signal),
      });
      return result as TResult;
    } catch (error) {
      if (signal?.aborted) {
        throw new SocialApiError('cancellation', false, deadline);
      }
      throw error;
    } finally {
      signal?.removeEventListener('abort', cancel);
    }
  }
}
