import { Messenger } from '@metamask/messenger';
import { createUIQueryClient } from '@metamask/react-data-query';
import { CollectiblesSocialApiDataService } from '../services/data-services/CollectiblesSocialApiDataService';
import type { CollectiblesSocialApiClient } from '../services/clients/CollectiblesSocialApi.types';
import type { QueryClient } from '@tanstack/query-core';

/** REAL: service, messenger and UI cache bridge. MOCKED: unavailable Social backend clients. */
export function buildCollectiblesSocialApiDataHarness(
  client: CollectiblesSocialApiClient,
): {
  service: CollectiblesSocialApiDataService;
  ui: QueryClient;
  client: CollectiblesSocialApiClient;
  track: (unsubscribe: () => void) => void;
  advanceClock: () => void;
  destroy: () => void;
} {
  // Cache hydration compares update timestamps. Advance this clock explicitly
  // before publishing a newer response, without waiting for wall-clock time.
  const previousNow = Date.now;
  let now = previousNow();
  Date.now = (): number => now;
  const messenger = new Messenger({
    namespace: 'CollectiblesSocialApiDataService',
  });
  const service = new CollectiblesSocialApiDataService({ messenger, client });
  const ui = createUIQueryClient(
    ['CollectiblesSocialApiDataService'] as const,
    messenger,
    {
      defaultOptions: { queries: { retry: false } },
    },
  );
  const subscriptions: (() => void)[] = [];
  return {
    service,
    ui,
    client,
    track: (unsubscribe): void => {
      subscriptions.push(unsubscribe);
    },
    advanceClock: (): void => {
      now += 1;
    },
    destroy: (): void => {
      subscriptions.splice(0).forEach((unsubscribe) => unsubscribe());
      ui.clear();
      service.destroy();
      Date.now = previousNow;
    },
  };
}
