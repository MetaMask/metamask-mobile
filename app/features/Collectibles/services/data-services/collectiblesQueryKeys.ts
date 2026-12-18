import type { Json } from '@metamask/type-utils';
import type { QueryKey } from '@metamask/base-data-service';
import type {
  CollectiblesApiClient,
  OpenedPacksRequest,
} from '../clients/CollectiblesApi.types';
import { collectiblesQueryScope } from './collectiblesQueryScope';

/**
 * Shared keys for Collectibles API reads. Wallet, inventory
 * and offer descriptors live in `collectiblesQueryPolicies` because they also
 * declare freshness and workflow invalidation families.
 */
export const collectiblesQueryKeys = {
  api<Method extends Exclude<keyof CollectiblesApiClient, 'signingEnabled'>>(
    method: Method,
    scope: string,
    request: Parameters<CollectiblesApiClient[Method]>[0],
  ) {
    return [
      `CollectiblesApiDataService:${method}`,
      scope,
      request as Json,
    ] as const;
  },
};

/** Endpoint query options shared by the generic observer and the openings feed. */
export function openedPacksQuery(request: OpenedPacksRequest): {
  queryKey: QueryKey;
} {
  return {
    queryKey: collectiblesQueryKeys.api(
      'getPacks',
      collectiblesQueryScope(),
      request,
    ),
  };
}

/** Canonical query-key order for opaque pack identifiers across device locales. */
export function sortedPackTypes(values: string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b, 'en'));
}

/** Stable cache identity for a bounded set of API identifiers. */
export function uniqueBatch(values: string[]): string[] {
  const unique = sortedPackTypes(values);
  if (unique.length > 100) {
    throw new RangeError('A batch supports at most 100 identifiers.');
  }
  return unique;
}
