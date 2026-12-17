import {
  buildEndpointMapConfig,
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

/** App-wide endpoint map. Inert until `start()` and when the feature is off. */
export const endpointMapService = new EndpointMapService({
  config: buildEndpointMapConfig(readEndpointMapEnv()),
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
    },
  },
  subscribe: subscribeToNetworkTriggers,
  isOnline: isDeviceOnline,
  onError: (error, context) => {
    Logger.log(`[EndpointMap] ${context}`, error.message);
  },
});
