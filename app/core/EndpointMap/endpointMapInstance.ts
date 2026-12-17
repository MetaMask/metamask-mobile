import {
  buildEndpointMapConfig,
  DEFAULT_ALLOWED_TARGET_DOMAINS,
  EndpointMapService,
  type EndpointMapServiceDeps,
} from '@metamask/config-registry-controller/endpoint-map';
import Logger from '../../util/Logger';
import StorageWrapper from '../../store/storage-wrapper';
import bundledChinaMap from './bundledChinaMap.json';
import {
  CIRRUSWAY_KEY,
  isEndpointMapRemoteStubEnabled,
  PERSISTENCE_KEY,
  REMOTE_CACHE_PERSISTENCE_KEY,
  readEndpointMapEnv,
} from './config';
import { resolveHost } from './dnsResolver';
import {
  requestNativeEndpointMapSync,
  startNativeEndpointMapSync,
} from './nativeSync';
import { wrapProbeFetchWithRemoteStub } from './stubRemoteEndpointMapFetch';
import { isDeviceOnline, subscribeToNetworkTriggers } from './triggers';

type ProbeFetch = EndpointMapServiceDeps['probeFetch'];

// The probe and startup remote-config refresh must bypass the request gate, so
// they use the raw transport registered by NitroFetchSetup. Until then they
// fall back to globalThis.fetch.
let probeTransport: ProbeFetch | undefined;

export function setEndpointMapProbeFetch(probeFetch: ProbeFetch): void {
  probeTransport = probeFetch;
}

const probeFetchWithOptionalRemoteStub = wrapProbeFetchWithRemoteStub(
  async (url, init) => (probeTransport ?? globalThis.fetch)(url, init),
  isEndpointMapRemoteStubEnabled,
);

const endpointMapConfig = buildEndpointMapConfig(readEndpointMapEnv());

/** App-wide endpoint map. Inert until `start()` and when the feature is off. */
export const endpointMapService = new EndpointMapService({
  config: endpointMapConfig,
  cirruswayKey: CIRRUSWAY_KEY,
  bundledRemoteMap: bundledChinaMap,
  resolveHost,
  probeFetch: probeFetchWithOptionalRemoteStub,
  storage: {
    read: () => StorageWrapper.getItemSync(PERSISTENCE_KEY),
    write: (value) => {
      StorageWrapper.setItem(PERSISTENCE_KEY, value, {
        emitEvent: false,
      }).catch(() => undefined);
    },
  },
  remoteCacheStorage: {
    read: () => StorageWrapper.getItemSync(REMOTE_CACHE_PERSISTENCE_KEY),
    write: (value) => {
      StorageWrapper.setItem(REMOTE_CACHE_PERSISTENCE_KEY, value, {
        emitEvent: false,
      }).catch(() => undefined);
      // A remote refresh replaces the China rules without switching maps.
      requestNativeEndpointMapSync();
    },
  },
  subscribe: subscribeToNetworkTriggers,
  isOnline: isDeviceOnline,
  onError: (error, context) => {
    Logger.log(`[EndpointMap] ${context}`, error.message);
  },
});

/**
 * Mirrors the active map to the native image, XHR, and cold-start prefetch
 * transports. Call after `endpointMapService.start()`.
 */
export function startEndpointMapNativeSync(): void {
  startNativeEndpointMapSync(endpointMapService, {
    allowedTargetDomains:
      endpointMapConfig.allowedTargetDomains ?? DEFAULT_ALLOWED_TARGET_DOMAINS,
    cirruswayKey: CIRRUSWAY_KEY,
  });
}
