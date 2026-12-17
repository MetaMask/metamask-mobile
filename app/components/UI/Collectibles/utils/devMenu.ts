import { registerDevMenuItems } from 'expo-dev-client';
import NavigationService from '#app/core/NavigationService';
import ReactQueryService from '#app/core/ReactQueryService/ReactQueryService';
import Logger from '#app/util/Logger';
import { mockRevealedCard } from '#app/components/UI/Collectibles/mocks/revealedCard';
import { collectiblesRoutes } from '#app/components/UI/Collectibles/routeNames';
import { COLLECTIBLES_API_SCOPE } from '#app/components/UI/Collectibles/services/clients/collectiblesApiScope';
import { collectiblesQueryKeys } from '#app/components/UI/Collectibles/services/data-services/collectiblesQueryKeys';

type CollectiblesDevState = 'normal' | 'loading' | 'empty' | 'error';

const readMethods = [
  'getPackTypes',
  'getPackType',
  'getPackTypeStats',
  'getPackTypeCards',
  'getPackCategories',
  'getPacks',
  'getPack',
  'getCard',
  'getCardStats',
  'getBuybackOffer',
  'getWalletCards',
  'getWalletCardsBalance',
  'getWalletPacks',
  'getWalletStats',
  'getWalletLeaderboard',
  'getWalletsPokedex',
  'getWalletsStats',
];

const listMethods = [
  'getPackTypes',
  'getPackTypeCards',
  'getPacks',
  'getWalletCards',
  'getWalletPacks',
];

function getQueryDefaults(state: CollectiblesDevState, method: string) {
  if (state === 'loading') {
    return { queryFn: async () => new Promise<never>(() => undefined) };
  }

  if (state === 'error') {
    return {
      queryFn: async () => {
        throw new Error('Collectibles dev menu error');
      },
      retry: false,
    };
  }

  if (state === 'empty' && listMethods.includes(method)) {
    return {
      queryFn: async () => ({
        items: [],
        nextCursor: null,
        categories: [],
        totalInsuredValue: null,
      }),
    };
  }

  return {};
}

function setCollectiblesState(state: CollectiblesDevState) {
  const { queryClient } = ReactQueryService;

  for (const method of readMethods) {
    queryClient.setQueryDefaults(
      [`CollectiblesApiDataService:${method}`],
      getQueryDefaults(state, method),
    );
  }

  queryClient
    .resetQueries({
      predicate: ({ queryKey }) =>
        String(queryKey[0]).startsWith('CollectiblesApiDataService:'),
    })
    .catch((error) =>
      Logger.error(error, 'Collectibles: dev menu reset failed'),
    );
}

function simulateReveal() {
  const { cardId } = mockRevealedCard;

  ReactQueryService.queryClient.setQueryData(
    [
      ...collectiblesQueryKeys.api('getCard', COLLECTIBLES_API_SCOPE, cardId),
      true,
    ],
    mockRevealedCard,
  );
  NavigationService.navigation.navigate(collectiblesRoutes.root, {
    screen: collectiblesRoutes.card,
    params: { cardId },
  });
}

export function registerCollectiblesDevMenu() {
  registerDevMenuItems([
    {
      name: 'collectibles: normal',
      callback: () => setCollectiblesState('normal'),
    },
    {
      name: 'collectibles: loading',
      callback: () => setCollectiblesState('loading'),
    },
    {
      name: 'collectibles: empty',
      callback: () => setCollectiblesState('empty'),
    },
    {
      name: 'collectibles: error',
      callback: () => setCollectiblesState('error'),
    },
    {
      name: 'collectibles: simulate reveal',
      callback: simulateReveal,
      shouldCollapse: true,
    },
  ]).catch((error) =>
    Logger.error(error, 'Collectibles: dev menu registration failed'),
  );
}
