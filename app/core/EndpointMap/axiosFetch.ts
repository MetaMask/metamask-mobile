import type { AxiosRequestConfig } from 'axios';

/**
 * Axios config that sends requests through `globalThis.fetch`, which
 * `NitroFetchSetup` replaces with the endpoint-map-aware fetch. The default
 * XHR adapter bypasses it, so mapped hosts would otherwise go out unrewritten.
 *
 * `Request` and `Response` are disabled so axios calls `fetch(url, init)` with
 * a plain URL and init, instead of building a `Request` the endpoint map fetch
 * would have to unpack. The cost is no upload or download progress events.
 */
export const endpointMapAxiosConfig: Pick<
  AxiosRequestConfig,
  'adapter' | 'env'
> = {
  adapter: 'fetch',
  env: {
    // Read the global at call time: the map fetch is installed after modules load.
    fetch: async (input: RequestInfo | URL, init?: RequestInit) =>
      globalThis.fetch(input, init),
    Request: null,
    Response: null,
  } as unknown as AxiosRequestConfig['env'],
};

/** Axios timeout codes: `ECONNABORTED` from XHR, `ETIMEDOUT` from fetch. */
export const isAxiosTimeoutCode = (code: string | undefined): boolean =>
  code === 'ECONNABORTED' || code === 'ETIMEDOUT';
