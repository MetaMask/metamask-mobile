import type { EndpointMapServiceDeps } from '@metamask/config-registry-controller/endpoint-map';
import bundledChinaMap from './bundledChinaMap.json';

type ProbeFetch = EndpointMapServiceDeps['probeFetch'];

/** Path segment used by Client Config API / China bootstrap for regional maps. */
const ENDPOINT_MAP_CONFIG_PATH = '/v1/config/endpoint-map/';

/**
 * Synthetic ETag returned by the local stub so remote refresh still exercises
 * conditional GET / cache persistence without a live Client Config API.
 */
export const STUB_REMOTE_ENDPOINT_MAP_ETAG = '"bundled-china-stub"';

/**
 * True when `url` is a Client Config API (or bootstrap) endpoint-map config
 * fetch — the request the stub replaces while that route is unavailable.
 *
 * @param url - Absolute request URL.
 * @returns Whether this URL should be served from the bundled stub.
 */
export function isEndpointMapConfigUrl(url: string): boolean {
  try {
    return new URL(url).pathname.includes(ENDPOINT_MAP_CONFIG_PATH);
  } catch {
    return url.includes(ENDPOINT_MAP_CONFIG_PATH);
  }
}

/**
 * Builds a fetch-compatible response that returns {@link bundledChinaMap}.
 *
 * @returns A minimal Response-like object for {@link fetchRemoteEndpointMap}.
 */
export function createStubRemoteEndpointMapResponse(): Awaited<
  ReturnType<ProbeFetch>
> {
  return {
    status: 200,
    headers: {
      get(name: string): string | null {
        return name.toLowerCase() === 'etag'
          ? STUB_REMOTE_ENDPOINT_MAP_ETAG
          : null;
      },
    },
    json: async () => bundledChinaMap,
  };
}

/**
 * Wraps the probe/remote transport so endpoint-map config URLs return the
 * bundled China map instead of hitting the network. Other probe URLs pass
 * through unchanged.
 *
 * @param fetchFn - Raw transport (must bypass the endpoint-map gate).
 * @param isEnabled - Whether the stub is active for this build.
 * @returns A probe fetch that stubs remote map loads when enabled.
 */
export function wrapProbeFetchWithRemoteStub(
  fetchFn: ProbeFetch,
  isEnabled: () => boolean,
): ProbeFetch {
  return async (url, init) => {
    if (isEnabled() && isEndpointMapConfigUrl(url)) {
      return createStubRemoteEndpointMapResponse();
    }
    return fetchFn(url, init);
  };
}
