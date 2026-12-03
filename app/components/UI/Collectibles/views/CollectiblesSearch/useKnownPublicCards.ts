import { useMemo, useSyncExternalStore } from 'react';
import {
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import {
  COLLECTIBLES_API_SCOPE,
  type CollectiblesApiScope,
} from '../../services/clients/collectiblesApiScope';
import type {
  CollectiblesInventoryCard,
  CollectiblesPackTypeCardsPage,
} from '../../types/collectibles';
import type {
  OpenedPack,
  Page,
} from '../../services/clients/CollectiblesApi.types';
import { collectiblesQueryKeys } from '../../services/data-services/collectiblesQueryKeys';
import { collectiblesQueryScope } from '../../services/data-services/collectiblesQueryScope';
import { collectiblesQueryPolicies } from '../../services/data-services/collectiblesQueryPolicies';

/** Owns snapshot memoization outside React render scope; query data remains in TanStack. */
function createKnownPublicCardsStore(
  queryClient: QueryClient,
  apiScope: CollectiblesApiScope,
) {
  const inventory = collectiblesQueryPolicies.getPackTypeCards(
    apiScope,
    '',
  ).family;
  const hits = collectiblesQueryKeys.api(
    'getPacks',
    collectiblesQueryScope(undefined, apiScope),
    {},
  );
  const matches = (key: readonly unknown[]) =>
    (key[0] === inventory[0] && key[1] === inventory[1]) ||
    (key[0] === hits[0] && key[1] === hits[1]);
  type CachedList =
    | InfiniteData<CollectiblesPackTypeCardsPage>
    | OpenedPack[]
    | Page<OpenedPack>;
  let previous: (CachedList | undefined)[] = [];
  let snapshot: {
    cards: CollectiblesInventoryCard[];
    openingsByCardId: Map<string, OpenedPack>;
  } = { cards: [], openingsByCardId: new Map() };

  return {
    getSnapshot: () => {
      const lists = queryClient
        .getQueriesData<CachedList>({
          predicate: (query) =>
            matches(query.queryKey) && query.state.status === 'success',
        })
        .map(([, data]) => data);
      if (
        lists.length !== previous.length ||
        lists.some((list, i) => list !== previous[i])
      ) {
        previous = lists;
        const openings = lists.flatMap((list) =>
          Array.isArray(list)
            ? list
            : list && 'items' in list
              ? list.items
              : [],
        );
        snapshot = {
          cards: [
            ...openings.map((opening) => opening.card),
            ...lists.flatMap((list) =>
              list && 'pages' in list
                ? list.pages.flatMap((page) => page.items)
                : [],
            ),
          ],
          openingsByCardId: new Map(
            openings.map((opening) => [opening.card.cardId, opening]),
          ),
        };
      }
      return snapshot;
    },
    subscribe: (onChange: () => void) =>
      queryClient.getQueryCache().subscribe((event) => {
        if (
          (event.type === 'added' ||
            event.type === 'removed' ||
            event.type === 'updated') &&
          matches(event.query.queryKey)
        ) {
          onChange();
        }
      }),
  };
}

/**
 * Read-only search projection of public cards already loaded in this apiScope.
 * It neither fetches inventory/rankings nor delays their existing cache GC.
 * Public inventory is shared between accounts; owned cards are read separately,
 * never inferred from this cache.
 */
export function useKnownPublicCards(apiScope = COLLECTIBLES_API_SCOPE) {
  const queryClient = useQueryClient();
  const store = useMemo(
    () => createKnownPublicCardsStore(queryClient, apiScope),
    [apiScope, queryClient],
  );

  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
