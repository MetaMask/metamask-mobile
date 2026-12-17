import React from 'react';
import { act, fireEvent, screen } from '@testing-library/react-native';
import renderWithProvider from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import {
  createCard,
  createPack,
  createPackTypeItem,
} from '#app/components/UI/Collectibles/testUtils/packPartnerFixtures';
import type { CataloguePack } from '#app/components/UI/Collectibles/services/clients/CollectiblesApi.types';
import { PackDetail } from '#app/components/UI/Collectibles/routes/PackDetail';

const pack = createPack();
const mockPackTypeItem = createPackTypeItem();
const mockFetchNextPage = jest.fn(async () => undefined);

let mockPackType: { data?: CataloguePack; isError: boolean };
let mockCards: {
  cards: ReturnType<typeof createCard>[];
  isPending: boolean;
  isError: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
};

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: { packType: 'pack_partner:pokemon_50' } }),
  useIsFocused: () => true,
}));

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/usePackTypes',
  () => ({
    usePackTypes: () => ({
      data: { items: [mockPackTypeItem] },
      isLoading: false,
      isError: false,
    }),
  }),
);

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/usePackType',
  () => ({ usePackType: () => mockPackType }),
);

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useCollectiblesPackTypeCards',
  () => ({
    useCollectiblesPackTypeCards: () => ({
      ...mockCards,
      fetchNextPage: mockFetchNextPage,
      refetch: jest.fn(async () => undefined),
    }),
  }),
);

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useCollectiblesPackTypeStats',
  () => ({ useCollectiblesPackTypeStats: () => ({ data: undefined }) }),
);

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useCollectiblesPacks',
  () => ({ useCollectiblesPacks: () => ({ data: undefined }) }),
);

jest.mock(
  '#app/components/UI/Collectibles/hooks/presentation/useJustOpened',
  () => ({
    useJustOpened: () => ({
      data: [],
      isPending: false,
      isRefetching: false,
      isError: false,
      isPaused: false,
      pendingCount: 0,
      pause: jest.fn(),
      resume: jest.fn(),
      refresh: jest.fn(),
    }),
  }),
);

jest.mock('#app/components/UI/Collectibles/routes/BuySheet', () => ({
  BuySheet: () => null,
}));

jest.mock('#app/hooks/useNetworkTier', () => ({
  useNetworkTier: () => 'WIFI',
}));

jest.mock('#app/util/deviceCapability', () => ({
  getHardwareTier: () => 'LOW',
}));

const cards = [
  createCard({ cardId: 'card-1', name: 'Charizard' }),
  createCard({ cardId: 'card-2', name: 'Pikachu' }),
];

async function renderPage() {
  renderWithProvider(<PackDetail />);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0);
  });
}

function openButton() {
  return screen.getByTestId(collectiblesTestIds.packDetailOpenButton);
}

describe('PackDetail', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockPackType = { data: pack, isError: false };
    mockCards = {
      cards,
      isPending: false,
      isError: false,
      hasNextPage: true,
      isFetchingNextPage: false,
    };
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('enables Open once the pack details load', async () => {
    await renderPage();

    expect(openButton()).toBeEnabled();
    expect(
      screen.queryByTestId(collectiblesTestIds.packDetailUnavailable),
    ).toBeNull();
  });

  it('keeps Open disabled while the pack details load', async () => {
    mockPackType = { data: undefined, isError: false };

    await renderPage();

    expect(openButton()).toBeDisabled();
  });

  it('disables Open and says why when the pack is sold out', async () => {
    mockPackType = { data: createPack({ availableCount: 0 }), isError: false };

    await renderPage();

    expect(openButton()).toBeDisabled();
    expect(
      screen.getByText(strings('collectibles.buy_sheet.pack_unavailable')),
    ).toBeOnTheScreen();
  });

  it('disables Open and keeps the cards when the pack details fail', async () => {
    mockPackType = { data: undefined, isError: true };

    await renderPage();

    expect(openButton()).toBeDisabled();
    expect(
      screen.getByTestId(collectiblesTestIds.collectionTile('card-1')),
    ).toBeOnTheScreen();
  });

  it('loads the next page of cards at the end of the list', async () => {
    await renderPage();

    fireEvent(
      screen.getByTestId(collectiblesTestIds.packDetailList),
      'endReached',
    );

    expect(mockFetchNextPage).toHaveBeenCalledTimes(1);
  });

  it('keeps loaded cards and the Open button when loading more fails', async () => {
    mockCards = { ...mockCards, isError: true };

    await renderPage();

    expect(
      screen.getByText(strings('collectibles.pack_detail.cards_more_error')),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.collectionTile('card-1')),
    ).toBeOnTheScreen();
    expect(openButton()).toBeEnabled();

    fireEvent(
      screen.getByTestId(collectiblesTestIds.packDetailList),
      'endReached',
    );
    expect(mockFetchNextPage).not.toHaveBeenCalled();
  });
});
