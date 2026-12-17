import type {
  CollectiblesListFilters,
  PageRequest,
  Page,
} from '../clients/CollectiblesApi.types';
import type { ApiCard } from '../clients/CollectiblesApiCard.schema';
import type { CollectiblesApiScope } from '../clients/collectiblesApiScope';

const COLLECTIBLES_INVENTORY_STALE_TIME = 30_000;
const COLLECTIBLES_OWNED_CARDS_STALE_TIME = 30_000;
const COLLECTIBLES_BUYBACK_OFFER_STALE_TIME = 30_000;
const COLLECTIBLES_CARD_STALE_TIME = 30_000;

/** Stop at the end of the pool or a cursor already requested by either query client. */
export const getNextPackTypeCardsCursor = (
  lastPage: Page<ApiCard>,
  _pages: readonly Page<ApiCard>[],
  _lastParam: unknown,
  pageParams: readonly unknown[],
): string | undefined =>
  lastPage.nextCursor && !pageParams.includes(lastPage.nextCursor)
    ? lastPage.nextCursor
    : undefined;

/**
 * One Collectibles read, as addressed by the UI query proxy, the background
 * cache and invalidation. `family` is the params-independent key prefix that
 * a write invalidates.
 */
export interface CollectiblesQueryDescriptor<
  Key extends readonly [string, ...unknown[]],
> {
  queryKey: Key;
  family: readonly [string, ...string[]];
  staleTime: number;
}

/**
 * Descriptors of wallet, inventory and offer reads. Every key is scoped
 * by API instance. The owned-cards key carries the public Solana address the
 * API route requires, never a credential.
 */
export const collectiblesQueryPolicies = {
  getPackTypeCards: (
    apiScope: CollectiblesApiScope,
    packType: string,
    pagination: PageRequest = {},
  ): CollectiblesQueryDescriptor<
    [
      'CollectiblesApiDataService:getPackTypeCards',
      CollectiblesApiScope,
      string,
      Readonly<PageRequest>,
    ]
  > => ({
    queryKey: [
      'CollectiblesApiDataService:getPackTypeCards',
      apiScope,
      packType,
      pagination,
    ],
    family: ['CollectiblesApiDataService:getPackTypeCards', apiScope],
    staleTime: COLLECTIBLES_INVENTORY_STALE_TIME,
  }),
  getWalletCards: (
    apiScope: CollectiblesApiScope,
    address: string,
    filters?: CollectiblesListFilters,
  ): CollectiblesQueryDescriptor<
    | [
        'CollectiblesApiDataService:getWalletCards',
        CollectiblesApiScope,
        string,
      ]
    | [
        'CollectiblesApiDataService:getWalletCards',
        CollectiblesApiScope,
        string,
        Readonly<CollectiblesListFilters>,
      ]
  > => ({
    queryKey:
      filters?.text || filters?.category
        ? [
            'CollectiblesApiDataService:getWalletCards',
            apiScope,
            address,
            { ...filters },
          ]
        : ['CollectiblesApiDataService:getWalletCards', apiScope, address],
    family: ['CollectiblesApiDataService:getWalletCards', apiScope, address],
    staleTime: COLLECTIBLES_OWNED_CARDS_STALE_TIME,
  }),
  getWalletCardsBalance: (
    apiScope: CollectiblesApiScope,
    address: string,
  ): CollectiblesQueryDescriptor<
    [
      'CollectiblesApiDataService:getWalletCardsBalance',
      CollectiblesApiScope,
      string,
    ]
  > => ({
    queryKey: [
      'CollectiblesApiDataService:getWalletCardsBalance',
      apiScope,
      address,
    ],
    family: [
      'CollectiblesApiDataService:getWalletCardsBalance',
      apiScope,
      address,
    ],
    staleTime: COLLECTIBLES_OWNED_CARDS_STALE_TIME,
  }),
  getCard: (
    apiScope: CollectiblesApiScope,
    cardId: string,
    includeOffer = false,
  ): CollectiblesQueryDescriptor<
    [
      'CollectiblesApiDataService:getCard',
      CollectiblesApiScope,
      string,
      boolean,
    ]
  > => ({
    queryKey: [
      'CollectiblesApiDataService:getCard',
      apiScope,
      cardId,
      includeOffer,
    ],
    family: ['CollectiblesApiDataService:getCard', apiScope, cardId],
    staleTime: COLLECTIBLES_CARD_STALE_TIME,
  }),
  getBuybackOffer: (
    apiScope: CollectiblesApiScope,
    cardId: string,
  ): CollectiblesQueryDescriptor<
    ['CollectiblesApiDataService:getBuybackOffer', CollectiblesApiScope, string]
  > => ({
    queryKey: ['CollectiblesApiDataService:getBuybackOffer', apiScope, cardId],
    family: ['CollectiblesApiDataService:getBuybackOffer', apiScope, cardId],
    staleTime: COLLECTIBLES_BUYBACK_OFFER_STALE_TIME,
  }),
};

/**
 * Query families a terminal workflow outcome changes, as key prefixes.
 * Opening a pack adds a card to the wallet; a buyback removes it from the
 * wallet and ends its offer. Public pools only follow their own stale times.
 */
export const collectiblesQueryFamilies = {
  opened: (
    apiScope: CollectiblesApiScope,
    address: string,
  ): (readonly [string, ...string[]])[] => [
    collectiblesQueryPolicies.getWalletCards(apiScope, address).family,
    collectiblesQueryPolicies.getWalletCardsBalance(apiScope, address).family,
  ],
  sold: (
    apiScope: CollectiblesApiScope,
    address: string,
    cardId: string,
  ): (readonly [string, ...string[]])[] => [
    collectiblesQueryPolicies.getWalletCards(apiScope, address).family,
    collectiblesQueryPolicies.getWalletCardsBalance(apiScope, address).family,
    collectiblesQueryPolicies.getBuybackOffer(apiScope, cardId).family,
    collectiblesQueryPolicies.getCard(apiScope, cardId).family,
  ],
  offerChanged: (
    apiScope: CollectiblesApiScope,
    cardId: string,
  ): (readonly [string, ...string[]])[] => [
    collectiblesQueryPolicies.getBuybackOffer(apiScope, cardId).family,
    collectiblesQueryPolicies.getCard(apiScope, cardId).family,
  ],
};
