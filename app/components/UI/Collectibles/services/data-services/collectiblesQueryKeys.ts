import type { Json } from '@metamask/utils';
import type {
  CollectiblesApiClient,
  CollectiblesListFilters,
  PageRequest,
} from '../clients/CollectiblesApi.types';

export interface PackTypeCardsRequest extends PageRequest {
  packType: string;
}

export interface WalletCardsRequest extends CollectiblesListFilters {
  address: string;
}

export interface WalletCardsBalanceRequest {
  address: string;
}

export interface CardRequest {
  cardId: string;
  includeOffer?: boolean;
}

export interface BuybackOfferRequest {
  cardId: string;
}

interface ServiceReadRequests {
  getPackTypeCards: PackTypeCardsRequest;
  getWalletCards: WalletCardsRequest;
  getWalletCardsBalance: WalletCardsBalanceRequest;
  getCard: CardRequest;
  getBuybackOffer: BuybackOfferRequest;
}

type ClientMethod = Exclude<keyof CollectiblesApiClient, 'signingEnabled'>;

type ReadMethod = ClientMethod | keyof ServiceReadRequests;

export type CollectiblesReadRequest<Method extends ReadMethod> =
  Method extends keyof ServiceReadRequests
    ? ServiceReadRequests[Method]
    : Method extends ClientMethod
      ? Parameters<CollectiblesApiClient[Method]>[0]
      : never;

/**
 * Every Collectibles read is keyed `[action, scope, request]`, so the UI query
 * bridge calls `action(scope, request)`. Invalidating with a partial request
 * matches every read that extends it.
 */
export const collectiblesQueryKeys = {
  api<Method extends ReadMethod>(
    method: Method,
    scope: string,
    request: CollectiblesReadRequest<Method>,
  ) {
    return [
      `CollectiblesApiDataService:${method}`,
      scope,
      request as Json,
    ] as const;
  },
};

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
