import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../locales/i18n';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import walletCards from '#app/features/Collectibles/services/clients/fixtures/walletCards.json';
import type { CollectiblesCard } from '#app/features/Collectibles/types/collectibles';
import { collectiblesRoutes } from '#app/features/Collectibles/navigation';
import { CollectionView } from '#app/features/Collectibles/views/CollectionView';
import { priceLimits } from '#app/features/Collectibles/utils/price';

const baseCard = walletCards.items[0] as CollectiblesCard;

function card(overrides: Partial<CollectiblesCard> = {}): CollectiblesCard {
  return {
    ...baseCard,
    cardId: 'card-1',
    external_id: 'card-1',
    ...overrides,
  };
}

const now = 1_000_000_000_000;
const minuteMs = 60 * 1000;

const buildCollectionCards = (timestamp: number): CollectiblesCard[] => [
  card({
    cardId: 'card-1',
    name: 'Lorem ipsum PSA 10',
    insuredValue: '420000000',
    acquiredAt: new Date(timestamp - 2 * 60 * minuteMs).toISOString(),
    buyback: { status: 'available' },
  }),
  card({
    cardId: 'card-2',
    name: 'Dolor sit amet',
    insuredValue: '85000000',
    acquiredAt: new Date(timestamp - 71.5 * 60 * minuteMs).toISOString(),
    buyback: { status: 'available' },
  }),
  card({
    cardId: 'card-3',
    name: 'Consectetur adipiscing',
    insuredValue: '32000000',
    acquiredAt: new Date(timestamp - 5 * 24 * 60 * minuteMs).toISOString(),
    buyback: { status: 'unavailable' },
  }),
  card({
    cardId: 'card-4',
    name: 'Tempor incididunt',
    insuredValue: null,
    acquiredAt: new Date(timestamp - 30 * 60 * minuteMs).toISOString(),
    buyback: { status: 'available' },
  }),
  card({
    cardId: 'card-5',
    name: 'Magna aliqua',
    insuredValue: '150000000',
    acquiredAt: new Date(timestamp - 12 * 24 * 60 * minuteMs).toISOString(),
    buyback: { status: 'unknown' },
  }),
];

let mockResult: {
  data?: CollectiblesCard[];
  categories?: { id: string; name: string; sortOrder: number }[];
  isPending: boolean;
  isError: boolean;
};

jest.mock('#app/features/Collectibles/hooks/useCollectionCards', () => ({
  useCollectionCards: () => mockResult,
}));

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

function loaded(data: CollectiblesCard[]) {
  return { data, isPending: false, isError: false };
}

describe('CollectionView', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now });
    mockResult = loaded(buildCollectionCards(now));
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  it('shows the collection value', () => {
    render(<CollectionView />);

    expect(
      screen.getByTestId(collectiblesTestIds.collectionValue),
    ).toHaveTextContent('$687.00');
  });

  it('shows the item count and the sort', () => {
    render(<CollectionView />);

    expect(
      screen.getByTestId(collectiblesTestIds.collectionFilterSortLine),
    ).toHaveTextContent(
      strings('collectibles.packs.filter_sort', {
        filter: strings('collectibles.collection.item_count', {
          count: 5,
          formattedCount: '5',
        }),
        sort: strings('collectibles.collection.newest'),
      }),
    );
  });

  it('counts only the cards matching the search', () => {
    render(<CollectionView />);

    fireEvent.changeText(
      screen.getByPlaceholderText(strings('collectibles.collection.search')),
      'magna',
    );

    expect(
      screen.getByTestId(collectiblesTestIds.collectionFilterSortLine),
    ).toHaveTextContent(
      strings('collectibles.packs.filter_sort', {
        filter: strings('collectibles.collection.item_count', {
          count: 1,
          formattedCount: '1',
        }),
        sort: strings('collectibles.collection.newest'),
      }),
    );
  });

  it('shows the search placeholder', () => {
    render(<CollectionView />);

    expect(
      screen.getByPlaceholderText(strings('collectibles.collection.search')),
    ).toBeOnTheScreen();
  });

  it('shows the wallet category menu even when no cards match', () => {
    mockResult = {
      ...loaded([]),
      categories: [{ id: 'pokemon', name: 'Pokémon', sortOrder: 1 }],
    };

    render(<CollectionView />);

    expect(
      screen.getByTestId(collectiblesTestIds.packsCategoryChip('pokemon')),
    ).toBeOnTheScreen();
  });

  it('filters the grid to the selected category', () => {
    mockResult = {
      ...loaded([
        card({
          cardId: 'poke',
          name: 'Pikachu',
          categoryId: 'pokemon',
        }),
        card({
          cardId: 'ball',
          name: 'Jalen Brunson',
          categoryId: 'basketball',
        }),
      ]),
      categories: [
        { id: 'pokemon', name: 'Pokémon', sortOrder: 1 },
        { id: 'basketball', name: 'Basketball', sortOrder: 9 },
      ],
    };
    render(<CollectionView />);

    fireEvent.press(
      screen.getByTestId(collectiblesTestIds.packsCategoryChip('basketball')),
    );

    expect(
      screen.getByTestId(collectiblesTestIds.collectionTile('ball')),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.collectionFilterSortLine),
    ).toHaveTextContent(
      strings('collectibles.packs.filter_sort', {
        filter: strings('collectibles.collection.item_count', {
          count: 1,
          formattedCount: '1',
        }),
        sort: strings('collectibles.collection.newest'),
      }),
    );
    expect(
      screen.getByLabelText(strings('collectibles.filter_and_sort.title')),
    ).toBeOnTheScreen();
  });

  it('filters the cards by name as the user types', () => {
    render(<CollectionView />);

    fireEvent.changeText(
      screen.getByPlaceholderText(strings('collectibles.collection.search')),
      'magna',
    );

    expect(
      screen.getByTestId(collectiblesTestIds.collectionTile('card-5')),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.collectionFilterSortLine),
    ).toHaveTextContent(
      strings('collectibles.packs.filter_sort', {
        filter: strings('collectibles.collection.item_count', {
          count: 1,
          formattedCount: '1',
        }),
        sort: strings('collectibles.collection.newest'),
      }),
    );
  });

  it('applies the Collection price range and sort from the shared sheet', () => {
    render(<CollectionView />);

    fireEvent.press(
      screen.getByLabelText(strings('collectibles.filter_and_sort.title')),
    );
    fireEvent.press(
      screen.getByText(
        strings('collectibles.filter_and_sort.price_range.under', priceLimits),
      ),
    );
    fireEvent.press(
      screen.getByRole('button', {
        name: strings('collectibles.collection.lowest_value'),
      }),
    );
    fireEvent.press(
      screen.getByText(strings('collectibles.filter_and_sort.apply')),
    );

    expect(
      screen.getByLabelText(strings('collectibles.filter_and_sort.title')),
    ).toBeSelected();
    expect(
      screen.getByTestId(collectiblesTestIds.collectionFilterSortLine),
    ).toHaveTextContent(
      strings('collectibles.packs.filter_sort', {
        filter: strings('collectibles.collection.item_count', {
          count: 2,
          formattedCount: '2',
        }),
        sort: strings('collectibles.collection.lowest_value'),
      }),
    );
    expect(
      screen.getByTestId(collectiblesTestIds.collectionTile('card-2')),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.collectionTile('card-3')),
    ).toBeOnTheScreen();
  });

  it('shows the buyback pill while the window is open', () => {
    render(<CollectionView />);

    expect(
      screen.getByText(
        strings('collectibles.collection.buyback_hours', { count: 70 }),
      ),
    ).toBeOnTheScreen();
  });

  it('hides the buyback pill when the window closes', () => {
    mockResult = loaded([
      card({
        acquiredAt: new Date(now - 72 * 60 * minuteMs + minuteMs).toISOString(),
        buyback: { status: 'available' },
      }),
    ]);
    render(<CollectionView />);

    expect(
      screen.getByText(
        strings('collectibles.collection.buyback_minutes', { count: 1 }),
      ),
    ).toBeOnTheScreen();

    act(() => jest.advanceTimersByTime(2 * minuteMs));

    expect(
      screen.getByTestId(collectiblesTestIds.collectionTile('card-1')),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.collectionTile('card-1')),
    ).not.toHaveTextContent(
      strings('collectibles.collection.buyback_minutes', { count: 1 }),
    );
  });

  it('opens the card details when a card is pressed', () => {
    render(<CollectionView />);

    fireEvent.press(
      screen.getByTestId(collectiblesTestIds.collectionTile('card-1')),
    );

    expect(mockNavigate).toHaveBeenCalledWith(collectiblesRoutes.cardDetail, {
      cardId: 'card-1',
    });
  });

  it('shows a skeleton while loading', () => {
    mockResult = { isPending: true, isError: false };
    render(<CollectionView />);

    expect(
      screen.getByTestId(collectiblesTestIds.collectionSkeleton),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.collectionSkeleton),
    ).toHaveProp('accessibilityState', { busy: true });
    expect(
      screen.getByPlaceholderText(strings('collectibles.collection.search')),
    ).toBeOnTheScreen();
    expect(
      screen.getByLabelText(strings('collectibles.filter_and_sort.title')),
    ).toBeOnTheScreen();
  });

  it('keeps search text after cards finish loading', () => {
    mockResult = { isPending: true, isError: false };
    const { rerender } = render(<CollectionView />);

    fireEvent.changeText(
      screen.getByPlaceholderText(strings('collectibles.collection.search')),
      'magna',
    );

    mockResult = loaded(buildCollectionCards(now));
    rerender(<CollectionView />);

    expect(screen.getByDisplayValue('magna')).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.collectionTile('card-5')),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.collectionFilterSortLine),
    ).toHaveTextContent(
      strings('collectibles.packs.filter_sort', {
        filter: strings('collectibles.collection.item_count', {
          count: 1,
          formattedCount: '1',
        }),
        sort: strings('collectibles.collection.newest'),
      }),
    );
  });

  it('opens the Packs tab from the empty state', () => {
    mockResult = loaded([]);
    const jumpTo = jest.fn();
    render(<CollectionView jumpTo={jumpTo} />);

    fireEvent.press(
      screen.getByText(strings('collectibles.collection.browse_packs')),
    );

    expect(jumpTo).toHaveBeenCalledWith('packs');
  });

  it('shows $0.00 without cards', () => {
    mockResult = loaded([]);
    render(<CollectionView />);

    expect(
      screen.getByTestId(collectiblesTestIds.collectionValue),
    ).toHaveTextContent('$0.00');
  });

  it('says no cards were found when the search has no match', () => {
    render(<CollectionView />);

    fireEvent.changeText(
      screen.getByPlaceholderText(strings('collectibles.collection.search')),
      'zzz',
    );

    expect(
      screen.getByText(strings('collectibles.collection.no_results')),
    ).toBeOnTheScreen();
  });

  it('shows "-" and an error when the cards fail to load', () => {
    mockResult = { isPending: false, isError: true };
    render(<CollectionView />);

    expect(
      screen.getByTestId(collectiblesTestIds.collectionValue),
    ).toHaveTextContent('-');
    expect(
      screen.getByText(strings('collectibles.collection.error')),
    ).toBeOnTheScreen();
  });

  it('keeps the cached cards when a refetch fails', () => {
    mockResult = {
      data: buildCollectionCards(now),
      isPending: false,
      isError: true,
    };
    render(<CollectionView />);

    fireEvent.changeText(
      screen.getByPlaceholderText(strings('collectibles.collection.search')),
      'zzz',
    );

    expect(
      screen.getByTestId(collectiblesTestIds.collectionValue),
    ).toHaveTextContent('$687.00');
    expect(
      screen.getByText(strings('collectibles.collection.no_results')),
    ).toBeOnTheScreen();
  });

  it('announces when the search has no match', () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(jest.fn());
    render(<CollectionView />);

    fireEvent.changeText(
      screen.getByPlaceholderText(strings('collectibles.collection.search')),
      'zzz',
    );

    expect(announce).toHaveBeenCalledWith(
      strings('collectibles.collection.no_results'),
    );
  });

  it('announces when the cards fail to load', () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(jest.fn());
    mockResult = { isPending: false, isError: true };
    render(<CollectionView />);

    expect(announce).toHaveBeenCalledWith(
      strings('collectibles.collection.error'),
    );
  });

  it('stays silent while the cards are shown', () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(jest.fn());
    render(<CollectionView />);

    expect(announce).not.toHaveBeenCalled();
  });
});
