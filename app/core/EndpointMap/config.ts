import type { EndpointMapEnv } from '@metamask/config-registry-controller/endpoint-map';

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
