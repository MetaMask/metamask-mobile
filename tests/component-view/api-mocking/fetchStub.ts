/**
 * Shared fetch stub for component-view API mocks.
 *
 * Nock is still the documented interceptor (`nockHelpers.ts`). Undici
 * `fetch` is not always settled by that interceptor, which leaves React
 * Query `isInitialLoading` true. Feature setup helpers should register the
 * same payload here instead of installing their own `globalThis.fetch` spy.
 *
 * `restoreFetchPath` calls `mockRestore()` on the spy this module installed.
 * It does not restore whatever spy happens to be on `globalThis.fetch`.
 */

import { stressSettleResult } from '../stress';

interface FetchPathStub {
  body: unknown;
  status: number;
  onRequest?: (request: { method: string; body: unknown; url: string }) => void;
}

export interface FetchPathStubOptions {
  /** Scope the stub to one HTTP method; per-method stubs win over the method-agnostic entry for the same target. */
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Observe the requests this stub answers (method + raw body). */
  onRequest?: (request: { method: string; body: unknown; url: string }) => void;
}

type OriginResponder = (request: {
  method: string;
  url: string;
  body: unknown;
}) => Promise<Response> | undefined;

const stubs = new Map<string, FetchPathStub>();
const responders = new Map<string, OriginResponder>();

let installedFetchSpy: {
  mockRestore: () => void;
} | null = null;

const requestUrl = (url: RequestInfo | URL): string => {
  if (typeof url === 'string') {
    return url;
  }
  if (url instanceof URL) {
    return url.toString();
  }
  return url.url;
};

const requestMethod = (url: RequestInfo | URL, init?: RequestInit): string =>
  (init?.method ?? (url instanceof Request ? url.method : 'GET')).toUpperCase();

/**
 * Origin + path, without query or hash. Matching the full target avoids
 * answering a different host that happens to use the same path.
 */
const originAndPath = (href: string): string | null => {
  try {
    const parsed = new URL(href);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return null;
  }
};

const stubKey = (origin: string, path: string, method?: string): string =>
  method ? `${origin}${path}#${method}` : `${origin}${path}`;

const ensureFetchSpy = (): void => {
  if (installedFetchSpy) {
    return;
  }

  const originalFetch = globalThis.fetch.bind(globalThis);
  installedFetchSpy = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation((url, init) => {
      const key = originAndPath(requestUrl(url));
      const method = requestMethod(url, init);
      const stub =
        (key && (stubs.get(`${key}#${method}`) ?? stubs.get(key))) || undefined;
      if (stub) {
        stub.onRequest?.({ method, body: init?.body, url: requestUrl(url) });
        // Under stress the stubbed response settles after a small random
        // delay, like every other component-view mock (stress.ts).
        return stressSettleResult(
          Promise.resolve({
            ok: stub.status >= 200 && stub.status < 300,
            status: stub.status,
            statusText: stub.status === 200 ? 'OK' : 'Error',
            json: () => Promise.resolve(stub.body),
          } as Response),
        );
      }
      if (key && responders.size) {
        const reply = responders.get(new URL(key).origin)?.({
          method,
          url: requestUrl(url),
          body: init?.body,
        });
        if (reply) {
          return stressSettleResult(reply);
        }
      }
      return originalFetch(url, init);
    });
};

/**
 * Answer `global fetch` for `origin + path` (query string ignored).
 * Pass the same body you give to the nock `.reply` for that route.
 * A later call for the same target replaces the body.
 *
 * Without `options.method` the stub answers every method; with it, the stub
 * only answers that method and wins over the method-agnostic entry.
 */
export function stubFetchPath(
  origin: string,
  path: string,
  body: unknown,
  status = 200,
  options?: FetchPathStubOptions,
): void {
  stubs.set(stubKey(origin, path, options?.method), {
    body,
    status,
    onRequest: options?.onRequest,
  });
  ensureFetchSpy();
}

/**
 * Drop one path. When no paths remain, restore only the spy installed here.
 * With `options.method`, drop only that method's stub.
 */
export function restoreFetchPath(
  origin: string,
  path: string,
  options?: Pick<FetchPathStubOptions, 'method'>,
): void {
  if (options?.method) {
    stubs.delete(stubKey(origin, path, options.method));
  } else {
    const prefix = `${origin}${path}`;
    for (const key of Array.from(stubs.keys())) {
      if (key === prefix || key.startsWith(`${prefix}#`)) {
        stubs.delete(key);
      }
    }
  }
  restoreIfUnused();
}

/**
 * For routes whose path or response depends on the request. Exact path
 * stubs win; returning undefined delegates unmatched requests to nock.
 */
export function stubFetchOrigin(
  origin: string,
  respond: OriginResponder,
): () => void {
  const key = new URL(origin).origin;
  responders.set(key, respond);
  ensureFetchSpy();
  return () => {
    if (responders.get(key) === respond) {
      responders.delete(key);
      restoreIfUnused();
    }
  };
}

function restoreIfUnused(): void {
  if (stubs.size > 0 || responders.size > 0 || !installedFetchSpy) {
    return;
  }
  installedFetchSpy.mockRestore();
  installedFetchSpy = null;
}
