import { HttpError } from '@metamask/controller-utils';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]', '10.0.2.2'];
const REQUEST_TIMEOUT_MS = 15_000;

/** Resolve the configured server before requesting a caller access token. */
export function apiBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Invalid Collectibles API URL');
  }
  const localHttp =
    __DEV__ && url.protocol === 'http:' && LOCAL_HOSTS.includes(url.hostname);
  if (
    (!localHttp && url.protocol !== 'https:') ||
    !url.hostname ||
    url.username ||
    url.password ||
    value.includes('?') ||
    value.includes('#')
  ) {
    throw new Error('Invalid Collectibles API URL');
  }
  return url.href.replace(/\/+$/u, '');
}

interface CollectiblesRequestOptions {
  query?: Record<string, string | number | boolean | undefined>;
  body?: object;
  signal?: AbortSignal;
}

type CollectiblesRequest = <Result>(
  path: string,
  options?: CollectiblesRequestOptions,
) => Promise<Result>;

/**
 * Authenticated HTTP transport shared by the read API and Pack Partner commands.
 * Supplying a JSON body selects POST. Paths are relative to the API's v1 root.
 */
export function createCollectiblesRequest(
  baseUrl: string,
  getAccessToken: () => Promise<string>,
  request: typeof fetch = globalThis.fetch,
): CollectiblesRequest {
  return async <Result>(
    path: string,
    { query = {}, body, signal }: CollectiblesRequestOptions = {},
  ): Promise<Result> => {
    const url = new URL(`${apiBaseUrl(baseUrl)}/v1/${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    signal?.throwIfAborted?.();
    const token = await getAccessToken();
    if (!token) throw new Error('Missing Collectibles API access token');
    const controller = new AbortController();
    const abort = (): void => controller.abort();
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort);
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await request(url.toString(), {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        credentials: 'omit',
        redirect: 'error',
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new HttpError(
          response.status,
          `Collectibles API returned HTTP ${response.status}`,
        );
      }
      return (await response.json()) as Result;
    } catch (error) {
      if (controller.signal.aborted && !signal?.aborted) {
        throw Object.assign(new Error('Collectibles API request timed out'), {
          name: 'TimeoutError',
        });
      }
      throw error;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    }
  };
}
