import React from 'react';
import { Button } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import {
  MutationCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import renderWithProvider from '#app/util/test/renderWithProvider';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { usdcSolanaAsset } from '#app/components/UI/PayWith/constants';
import { strings } from '../../../../locales/i18n';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import {
  collectiblesRoutes,
  type CollectiblesParamList,
} from '#app/features/Collectibles/navigation';
import { mockRevealedCard } from '#app/features/Collectibles/services/clients/fixtures/revealedCard';
import { createPack } from '#app/features/Collectibles/testUtils/packPartnerFixtures';
import { COLLECTIBLES_API_SCOPE as collectiblesApiScope } from '#app/features/Collectibles/services/clients/collectiblesApiScope';
import { CollectiblesLayout } from './Layout';

jest.mock('#app/features/Collectibles/hooks/usePacksCatalog', () => ({
  usePacksCatalog: () => ({ packs: [], categories: [], isLoading: true }),
}));

const mockWalletToken = { ...usdcSolanaAsset, balance: { amount: '10000' } };
const mockPack = {
  code: 'fixture-pack',
  name: 'Fixture pack',
  priceUsd: 25,
  openedCount: 123,
  pullsOverAverage: 0,
  ratio: 1,
  subtitle: '',
};
const mockApiPack = createPack({
  external_id: mockPack.code,
  name: mockPack.name,
  price: String(mockPack.priceUsd * 1e6),
});
let mockHasPack = false;

jest.mock('#app/features/Collectibles/hooks/useHomePacks', () => ({
  useHomePacks: () => ({ data: mockHasPack ? [mockPack] : undefined }),
}));

jest.mock(
  '#app/features/Collectibles/hooks/collectibles-api/usePackType',
  () => ({
    usePackType: () => ({
      data: mockApiPack,
      isPending: false,
    }),
  }),
);

jest.mock('#app/features/Collectibles/hooks/useEpicHuntPacks', () => ({
  useEpicHuntPacks: () => ({ data: [], isLoading: true }),
}));

jest.mock('#app/features/Collectibles/hooks/useJustOpened', () => ({
  useJustOpened: (): { data: undefined } => ({ data: undefined }),
}));

jest.mock(
  '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesPacks',
  () => ({
    useCollectiblesPacks: () => ({ data: undefined, isLoading: true }),
  }),
);

jest.mock('#app/selectors/payTokens', () => ({
  selectWalletPayToken: () => mockWalletToken,
}));

jest.mock('#app/features/Collectibles/hooks/useBuyPacks', () => ({
  useBuyPacks: () => {
    const { useMutation } = jest.requireActual('@tanstack/react-query');
    return useMutation({
      mutationFn: async () => ({ cardId: mockRevealedCard.cardId }),
    });
  },
}));

jest.mock('#app/components/UI/PayWith/PayWithSheet', () => ({
  PayWithSheet: () => null,
}));

jest.mock('#app/features/Collectibles/hooks/useCollectionCards', () => ({
  useCollectionCards: () => ({ data: [], isPending: false, isError: false }),
}));

interface MockPagerProps {
  children?: React.ReactNode;
  onPageSelected?: (e: { nativeEvent: { position: number } }) => void;
}

let mockPagerProps: MockPagerProps | undefined;

jest.mock('react-native-pager-view', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const MockPagerView = ReactActual.forwardRef(
    (props: MockPagerProps, _ref: React.Ref<unknown>) => {
      mockPagerProps = props;
      return <View>{props.children}</View>;
    },
  );
  return { __esModule: true, default: MockPagerView };
});

const Stack = createNativeStackNavigator();

const tabs = [
  [strings('collectibles.tabs.popular'), collectiblesTestIds.popularView],
  [strings('collectibles.tabs.packs'), collectiblesTestIds.packsSkeleton],
  [strings('collectibles.tabs.collection'), collectiblesTestIds.collectionView],
  [strings('collectibles.tabs.marketplace'), undefined],
];

function EntryScreen() {
  const navigation = useNavigation<NavigationProp<CollectiblesParamList>>();

  return (
    <>
      <Button
        title="open"
        onPress={() => navigation.navigate(collectiblesRoutes.root)}
      />
      <Button
        title="open collection"
        onPress={() =>
          navigation.navigate(collectiblesRoutes.root, {
            screen: collectiblesRoutes.home,
            params: { tab: 'collection' },
          })
        }
      />
    </>
  );
}

function openFromEntry(button = 'open', mutationCache?: MutationCache) {
  const queryClient = new QueryClient({
    mutationCache,
    defaultOptions: {
      queries: { gcTime: Infinity },
      mutations: { gcTime: Infinity },
    },
  });
  queryClient.setQueryData(
    [
      'CollectiblesApiDataService:getCard',
      collectiblesApiScope,
      mockRevealedCard.cardId,
      true,
    ],
    mockRevealedCard,
  );
  renderWithProvider(
    <QueryClientProvider client={queryClient}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Entry" component={EntryScreen} />
        <Stack.Screen
          name={collectiblesRoutes.root}
          component={CollectiblesLayout}
        />
      </Stack.Navigator>
    </QueryClientProvider>,
  );
  fireEvent.press(screen.getByText(button));
}

describe('CollectiblesLayout', () => {
  it('shows the header and the four tabs, and opens on Popular', async () => {
    openFromEntry();

    expect(
      await screen.findByText(strings('collectibles.title')),
    ).toBeOnTheScreen();
    tabs.forEach(([label], index) => {
      expect(screen.getByRole('tab', { name: label })).toBeOnTheScreen();
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    });
    expect(
      screen.getByTestId(collectiblesTestIds.popularView),
    ).toBeOnTheScreen();
  });

  it.each([1, 2, 3])('shows tab %i when tapped', async (index) => {
    openFromEntry();

    fireEvent.press(await screen.findByRole('tab', { name: tabs[index][0] }));

    if (tabs[index][1]) {
      expect(await screen.findByTestId(tabs[index][1])).toBeOnTheScreen();
    } else {
      expect(
        await screen.findByText(
          strings('collectibles.marketplace.coming_soon'),
        ),
      ).toBeOnTheScreen();
    }
    expect(screen.getByText(strings('collectibles.title'))).toBeOnTheScreen();
  });

  it('changes tab on swipe', async () => {
    openFromEntry();
    await screen.findByTestId(collectiblesTestIds.popularView);

    act(() =>
      mockPagerProps?.onPageSelected?.({ nativeEvent: { position: 3 } }),
    );

    expect(
      await screen.findByText(strings('collectibles.marketplace.coming_soon')),
    ).toBeOnTheScreen();
  });

  it('opens the tab the entry point asks for', async () => {
    openFromEntry('open collection');

    expect(
      await screen.findByTestId(collectiblesTestIds.collectionView),
    ).toBeOnTheScreen();
  });

  it('reveals a mock pull for a multi-pack purchase with dev mode off, then shows the collection', async () => {
    const devGlobal = globalThis as { __DEV__?: boolean };
    const originalDev = devGlobal.__DEV__;
    devGlobal.__DEV__ = false;
    mockHasPack = true;

    try {
      openFromEntry();
      const { formatCurrency } = getFormatters();
      const buyLink = strings('collectibles.packs.open_price', {
        price: formatCurrency(mockPack.priceUsd, 'USD', {
          maximumFractionDigits: 0,
        }),
      });

      fireEvent.press(await screen.findByRole('button', { name: buyLink }));
      fireEvent.press(await screen.findByRole('button', { name: '5' }));
      const openPack = strings('collectibles.buy_sheet.open_packs', {
        count: 5,
        price: formatCurrency(mockPack.priceUsd * 5, 'USD'),
      });
      await act(async () => fireEvent.press(await screen.findByText(openPack)));
      await screen.findByTestId(collectiblesTestIds.revealedCard);
      fireEvent.press(
        screen.getByRole('button', {
          name: strings('collectibles.revealed_card.keep_card'),
        }),
      );

      expect(
        await screen.findByTestId(collectiblesTestIds.collectionView),
      ).toBeOnTheScreen();
    } finally {
      mockHasPack = false;
      devGlobal.__DEV__ = originalDev;
    }
  });

  it('keeps the buy sheet open when the purchase mutation fails', async () => {
    const mutationCache = new MutationCache({
      onMutate: () => {
        throw new Error('Purchase failed');
      },
    });
    mockHasPack = true;

    try {
      openFromEntry('open', mutationCache);
      const { formatCurrency } = getFormatters();
      const buyLink = strings('collectibles.packs.open_price', {
        price: formatCurrency(mockPack.priceUsd, 'USD', {
          maximumFractionDigits: 0,
        }),
      });

      fireEvent.press(await screen.findByRole('button', { name: buyLink }));
      await act(async () =>
        fireEvent.press(
          await screen.findByText(
            strings('collectibles.buy_sheet.open_packs', {
              count: 1,
              price: formatCurrency(mockPack.priceUsd, 'USD'),
            }),
          ),
        ),
      );

      await waitFor(() =>
        expect(mutationCache.getAll()[0]?.state.status).toBe('error'),
      );
      expect(
        screen.getByLabelText(strings('navigation.close')),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId(collectiblesTestIds.revealedCard)).toBeNull();
    } finally {
      mockHasPack = false;
    }
  });

  it('leaves the experience on back, whatever tabs were visited', async () => {
    openFromEntry();
    fireEvent.press(
      await screen.findByRole('tab', {
        name: strings('collectibles.tabs.packs'),
      }),
    );
    fireEvent.press(
      screen.getByRole('tab', {
        name: strings('collectibles.tabs.marketplace'),
      }),
    );

    fireEvent.press(screen.getByLabelText(strings('navigation.back')));

    expect(await screen.findByText('open')).toBeOnTheScreen();
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
  });
});
