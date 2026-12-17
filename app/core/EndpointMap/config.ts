import type { EndpointMapEnv } from '@metamask/config-registry-controller/endpoint-map';

export const CIRRUSWAY_KEY = process.env.MM_CIRRUSWAY_KEY;
export const PERSISTENCE_KEY = 'MM_ENDPOINT_MAP_CHOICE';
export const REMOTE_CACHE_PERSISTENCE_KEY = 'MM_ENDPOINT_MAP_REMOTE_CACHE';

/**
 * Reads the build-time endpoint map inputs. The literal `process.env.X` reads
 * must stay here so Babel can inline them at bundle time. The config builders
 * live in `@metamask/config-registry-controller/endpoint-map`.
 *
 * @returns The raw endpoint map inputs for this build.
 */
export function readEndpointMapEnv(): EndpointMapEnv {
  return {
    bootstrapUrl: process.env.MM_ENDPOINT_MAP_BOOTSTRAP_URL,
    allowedDomains: process.env.MM_ENDPOINT_MAP_ALLOWED_DOMAINS,
    probeUrl: process.env.MM_ENDPOINT_MAP_PROBE_URL,
    disabled: process.env.MM_ENDPOINT_MAP_DISABLED,
    force: process.env.MM_ENDPOINT_MAP_FORCE,
  };
}

/**
 * When true, remote `/v1/config/endpoint-map/*` fetches return the bundled
 * China map snapshot instead of hitting the Client Config API. Temporary QA
 * aid until that route is live; keep off in production builds.
 *
 * @returns Whether the local remote-map stub is enabled for this build.
 */
export function isEndpointMapRemoteStubEnabled(): boolean {
  return process.env.MM_ENDPOINT_MAP_STUB_REMOTE === 'true';
}
