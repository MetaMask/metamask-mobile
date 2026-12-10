import type { QueryKey } from '@metamask/base-data-service';
import type { Page } from '../clients/CollectiblesApi.types';
import type { ApiCard } from '../clients/CollectiblesApiCard.schema';
import type { CollectiblesApiScope } from '../clients/collectiblesApiScope';
import { collectiblesQueryKeys } from './collectiblesQueryKeys';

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
 * Query families a terminal workflow outcome changes, as key prefixes.
 * Opening a pack adds a card to the wallet; a buyback removes it from the
 * wallet and ends its offer. Public pools only follow their own stale times.
 */
export const collectiblesQueryFamilies = {
  opened: (apiScope: CollectiblesApiScope, address: string): QueryKey[] => [
    collectiblesQueryKeys.api('getWalletCards', apiScope, { address }),
    collectiblesQueryKeys.api('getWalletCardsBalance', apiScope, { address }),
  ],
  sold: (
    apiScope: CollectiblesApiScope,
    address: string,
    cardId: string,
  ): QueryKey[] => [
    collectiblesQueryKeys.api('getWalletCards', apiScope, { address }),
    collectiblesQueryKeys.api('getWalletCardsBalance', apiScope, { address }),
    collectiblesQueryKeys.api('getBuybackOffer', apiScope, { cardId }),
    collectiblesQueryKeys.api('getCard', apiScope, { cardId }),
  ],
  offerChanged: (
    apiScope: CollectiblesApiScope,
    cardId: string,
  ): QueryKey[] => [
    collectiblesQueryKeys.api('getBuybackOffer', apiScope, { cardId }),
    collectiblesQueryKeys.api('getCard', apiScope, { cardId }),
  ],
};
