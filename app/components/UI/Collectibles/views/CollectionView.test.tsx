import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import type { CollectiblesCard } from '#app/components/UI/Collectibles/types/collectibles';
import {
  buildMockCollectionCard,
  buildMockCollectionCards,
} from '#app/components/UI/Collectibles/mocks/collection';
import { CollectionView } from '#app/components/UI/Collectibles/views/CollectionView';

let mockResult: {
  data?: CollectiblesCard[];
  isPending: boolean;
  isError: boolean;
};

jest.mock('#app/components/UI/Collectibles/hooks/useCollectionCards', () => ({
  useCollectionCards: () => mockResult,
}));

const now = 1_000_000_000_000;
const minuteMs = 60 * 1000;

function loaded(data: CollectiblesCard[]) {
  return { data, isPending: false, isError: false };
}

describe('CollectionView', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now });
    mockResult = loaded(buildMockCollectionCards(now));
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
      screen.getByTestId(collectiblesTestIds.collectionSearch),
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

  it('filters the cards by name as the user types', () => {
    render(<CollectionView />);

    fireEvent.changeText(
      screen.getByTestId(collectiblesTestIds.collectionSearch),
      'magna',
    );

    expect(
      screen.getByTestId(collectiblesTestIds.collectionTile('card-5')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(collectiblesTestIds.collectionTile('card-1')),
    ).not.toBeOnTheScreen();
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
      buildMockCollectionCard({
        acquiredAt: new Date(now - 72 * 60 * minuteMs + minuteMs).toISOString(),
        buyback: { status: 'available' },
      }),
    ]);
    render(<CollectionView />);

    act(() => jest.advanceTimersByTime(2 * minuteMs));

    expect(
      screen.queryByTestId(collectiblesTestIds.collectionBuyback('card-1')),
    ).not.toBeOnTheScreen();
  });

  it('shows a skeleton while loading', () => {
    mockResult = { isPending: true, isError: false };
    render(<CollectionView />);

    expect(
      screen.getByTestId(collectiblesTestIds.collectionSkeleton),
    ).toBeOnTheScreen();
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
      screen.getByTestId(collectiblesTestIds.collectionSearch),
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
      data: buildMockCollectionCards(now),
      isPending: false,
      isError: true,
    };
    render(<CollectionView />);

    fireEvent.changeText(
      screen.getByTestId(collectiblesTestIds.collectionSearch),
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
      screen.getByTestId(collectiblesTestIds.collectionSearch),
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
