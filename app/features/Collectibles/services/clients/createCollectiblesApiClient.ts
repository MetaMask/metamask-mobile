import type { CollectiblesApiClient } from './CollectiblesApi.types';
import { createCollectiblesApiHttpClient } from './CollectiblesApiClient';
import { MockCollectiblesApiClient } from './MockCollectiblesApiClient';

/** Select the transport once at composition; consumers share the API contract. */
export function createCollectiblesApiClient(
  baseUrl: string | undefined,
  getAccessToken: () => Promise<string>,
): CollectiblesApiClient {
  return baseUrl?.trim()
    ? createCollectiblesApiHttpClient(baseUrl.trim(), getAccessToken)
    : new MockCollectiblesApiClient();
}
