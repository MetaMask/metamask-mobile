import Logger from '../../util/Logger';
import StorageWrapper from '../../store/storage-wrapper';
import {
  ENDPOINT_MAP_PUBLIC_KEYS,
  PERSISTENCE_KEY,
  REMOTE_PERSISTENCE_KEY,
  readEndpointMapEnv,
} from './config';
import { resolveHost } from './dnsResolver';
import {
  EndpointMapService,
  type EndpointMapServiceDeps,
} from './EndpointMapService';
import endpointMapSnapshot from './endpointMapSnapshot.json';
import { RemoteEndpointMapLoader } from './remoteEndpointMap';
import {
  isDeviceOnline,
  subscribeToForeground,
  subscribeToNetworkTriggers,
} from './triggers';

type ProbeFetch = EndpointMapServiceDeps['probeFetch'];

// The probe must bypass the gate, so it uses the raw transport. The transport
// is registered by NitroFetchSetup. Until then the probe uses the global fetch.
let probeTransport: ProbeFetch | undefined;

export function setEndpointMapProbeFetch(probeFetch: ProbeFetch): void {
  probeTransport = probeFetch;
}

const rawFetch: ProbeFetch = async (url, init) =>
  (probeTransport ?? globalThis.fetch)(url, init);

const logError = (error: Error, context: string) => {
  Logger.log(`[EndpointMap] ${context}`, error.message);
};

function persistItem(key: string, value: string): void {
  StorageWrapper.setItem(key, value, { emitEvent: false }).catch(
    () => undefined,
  );
}

/** Loads the China map from the registry, with persisted and bundled fallbacks. */
export const endpointMapLoader = new RemoteEndpointMapLoader({
  env: readEndpointMapEnv(),
  bundledSnapshot: endpointMapSnapshot,
  publicKeys: ENDPOINT_MAP_PUBLIC_KEYS,
  fetch: rawFetch,
  storage: {
    read: () => StorageWrapper.getItemSync(REMOTE_PERSISTENCE_KEY),
    write: (value) => persistItem(REMOTE_PERSISTENCE_KEY, value),
  },
  subscribeForeground: subscribeToForeground,
  onError: logError,
});

/** App-wide endpoint map. Inert until `start()` and when the feature is off. */
export const endpointMapService = new EndpointMapService({
  config: endpointMapLoader.buildConfig(),
  resolveHost,
  probeFetch: rawFetch,
  storage: {
    read: () => StorageWrapper.getItemSync(PERSISTENCE_KEY),
    write: (value) => persistItem(PERSISTENCE_KEY, value),
  },
  subscribe: subscribeToNetworkTriggers,
  isOnline: isDeviceOnline,
  onError: logError,
});

/**
 * Starts map detection with the persisted or bundled map, then loads the
 * latest map from the registry in the background.
 */
export function startEndpointMap(): void {
  endpointMapService.start();
  endpointMapLoader.start(endpointMapService);
}
