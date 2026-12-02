import Logger from '../../util/Logger';
import StorageWrapper from '../../store/storage-wrapper';
import {
  PERSISTENCE_KEY,
  buildEndpointMapConfig,
  readEndpointMapEnv,
} from './config';
import { resolveHost } from './dnsResolver';
import {
  EndpointMapService,
  type EndpointMapServiceDeps,
} from './EndpointMapService';
import { isDeviceOnline, subscribeToNetworkTriggers } from './triggers';

type ProbeFetch = EndpointMapServiceDeps['probeFetch'];

// The probe must bypass the gate, so it uses the raw transport. The transport
// is registered by NitroFetchSetup. Until then the probe uses the global fetch.
let probeTransport: ProbeFetch | undefined;

export function setEndpointMapProbeFetch(probeFetch: ProbeFetch): void {
  probeTransport = probeFetch;
}

/** App-wide endpoint map. Inert until `start()` and when the feature is off. */
export const endpointMapService = new EndpointMapService({
  config: buildEndpointMapConfig(readEndpointMapEnv()),
  resolveHost,
  probeFetch: async (url, init) =>
    (probeTransport ?? globalThis.fetch)(url, init),
  storage: {
    read: () => StorageWrapper.getItemSync(PERSISTENCE_KEY),
    write: (value) => {
      StorageWrapper.setItem(PERSISTENCE_KEY, value, {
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
