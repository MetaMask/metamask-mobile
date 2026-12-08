import React from 'react';
import { act, fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import type {
  CollectiblesInventoryCard,
  CollectiblesPack,
} from '#app/components/UI/Collectibles/types/collectibles';
import {
  createCard,
  createPack,
} from '#app/components/UI/Collectibles/testUtils/packPartnerFixtures';
import { PackDetailView } from '#app/components/UI/Collectibles/views/PackDetailView';

const mockPackRefetch = jest.fn();
const mockFetchNextPage = jest.fn();
const mockCardsRefetch = jest.fn();

const card: CollectiblesInventoryCard = createCard({
  cardId: 'card-1',
  name: 'Lorem ipsum card',
  imageUrl: 'https://example.com/card.png',
  insuredValue: '420000000',
  rarity: 'epic',
});

const pack: CollectiblesPack = createPack({
  packType: 'pack-1',
  name: 'Lorem ipsum',
  category: 'Pokémon',
  price: '25000000',
  expectedValue: '27500000',
  pulledSinceLastEpic: 18,
  odds: { epic: 0.005, rare: 0.075, uncommon: 0.22, common: 0.7 },
  tierRanges: {
    epic: { start: '100000000', end: '400000000' },
    rare: { start: '37500000', end: '100000000' },
    uncommon: { start: '22500000', end: '37500000' },
    common: { start: '10000000', end: '22500000' },
  },
});

let mockCatalogueResult: {
  data?: { items: CollectiblesPack[] };
  isPending: boolean;
  refetch: jest.Mock;
};

let mockCardsResult: {
  cards: CollectiblesInventoryCard[];
  isPending: boolean;
  isFetching: boolean;
  isFetchingNextPage: boolean;
  isError: boolean;
  isFetchNextPageError: boolean;
  hasNextPage: boolean;
  fetchNextPage: jest.Mock;
  refetch: jest.Mock;
};

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useCollectiblesPackTypes',
  () => ({
    useCollectiblesPackTypes: () => mockCatalogueResult,
  }),
);

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useCollectiblesPackTypeCards',
  () => ({
    useCollectiblesPackTypeCards: () => mockCardsResult,
  }),
);

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useCollectiblesPacks',
  () => ({
    useCollectiblesPacks: () => ({
      data: [],
      isPending: false,
      isError: false,
      refetch: jest.fn(),
    }),
  }),
);

const openLabel = strings('collectibles.packs.open_price', { price: '$25.00' });

describe('PackDetailView', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockCatalogueResult = {
      data: { items: [pack] },
      isPending: false,
      refetch: mockPackRefetch,
    };
    mockCardsResult = {
      cards: [card],
      isPending: false,
      isFetching: false,
      isFetchingNextPage: false,
      isError: false,
      isFetchNextPageError: false,
      hasNextPage: false,
      fetchNextPage: mockFetchNextPage,
      refetch: mockCardsRefetch,
    };
  });

  it('shows the pack', () => {
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    expect(screen.getByText('Lorem ipsum')).toBeOnTheScreen();
  });

  it('shows a skeleton while the pack loads', () => {
    mockCatalogueResult = {
      ...mockCatalogueResult,
      data: undefined,
      isPending: true,
    };
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    expect(
      screen.getByTestId(collectiblesTestIds.packDetailSkeleton),
    ).toBeOnTheScreen();
  });

  it('disables Open while the pack loads', () => {
    mockCatalogueResult = {
      ...mockCatalogueResult,
      data: undefined,
      isPending: true,
    };
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    expect(
      screen.getByTestId(collectiblesTestIds.packDetailOpen),
    ).toBeDisabled();
  });

  it('shows an error when the pack fails to load', () => {
    mockCatalogueResult = { ...mockCatalogueResult, data: undefined };
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    expect(
      screen.getByText(strings('collectibles.pack_detail.error')),
    ).toBeOnTheScreen();
  });

  it('shows an error when the pack is not in the catalogue', () => {
    mockCatalogueResult = { ...mockCatalogueResult, data: { items: [] } };
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    expect(
      screen.getByText(strings('collectibles.pack_detail.error')),
    ).toBeOnTheScreen();
  });

  it('refetches the pack when retry is pressed', () => {
    mockCatalogueResult = { ...mockCatalogueResult, data: undefined };
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    fireEvent.press(
      screen.getByText(strings('collectibles.pack_detail.retry')),
    );

    expect(mockPackRefetch).toHaveBeenCalled();
  });

  it('shows the price on the Open button', () => {
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    expect(screen.getByText(openLabel)).toBeOnTheScreen();
  });

  it('opens the buy sheet for the pack', () => {
    const onOpenPack = jest.fn();
    render(<PackDetailView packType="pack-1" onOpenPack={onOpenPack} />);

    fireEvent.press(screen.getByTestId(collectiblesTestIds.packDetailOpen));

    expect(onOpenPack).toHaveBeenCalledWith({
      packCode: 'pack-1',
      name: 'Lorem ipsum',
      priceUsd: 25,
    });
  });

  it('says when the pack is unavailable', () => {
    mockCatalogueResult = {
      ...mockCatalogueResult,
      data: { items: [{ ...pack, availableCount: 0 }] },
    };
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    expect(
      screen.getByText(strings('collectibles.pack_detail.unavailable')),
    ).toBeOnTheScreen();
  });

  it('disables Open when the pack is unavailable', () => {
    mockCatalogueResult = {
      ...mockCatalogueResult,
      data: { items: [{ ...pack, availableCount: 0 }] },
    };
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    expect(
      screen.getByTestId(collectiblesTestIds.packDetailOpen),
    ).toBeDisabled();
  });

  it('shows the cards pulled since the last epic', () => {
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    expect(screen.getByText('18')).toBeOnTheScreen();
  });

  it('shows the odds of a rarity', () => {
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    expect(screen.getByText('Rare · 7.5%')).toBeOnTheScreen();
  });

  it('shows the value range of a rarity', () => {
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    expect(screen.getByText('$37.50 – $100.00')).toBeOnTheScreen();
  });

  it('hides the value ranges when the pack has none', () => {
    mockCatalogueResult = {
      ...mockCatalogueResult,
      data: { items: [{ ...pack, tierRanges: undefined }] },
    };
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    expect(screen.queryByText('$37.50 – $100.00')).not.toBeOnTheScreen();
  });

  it('shows the cards in the pack', () => {
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    expect(
      screen.getByTestId(collectiblesTestIds.cardListItem(card.cardId)),
    ).toBeOnTheScreen();
  });

  it('keeps the loaded cards when the next page fails', () => {
    mockCardsResult = {
      ...mockCardsResult,
      isError: true,
      isFetchNextPageError: true,
    };
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    expect(
      screen.getByTestId(collectiblesTestIds.cardListItem(card.cardId)),
    ).toBeOnTheScreen();
  });

  it('retries the next page when it fails', () => {
    mockCardsResult = {
      ...mockCardsResult,
      isError: true,
      isFetchNextPageError: true,
    };
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    fireEvent.press(
      screen.getByText(strings('collectibles.pack_detail.retry')),
    );

    expect(mockFetchNextPage).toHaveBeenCalled();
  });

  it('refetches the cards when the first page fails', () => {
    mockCardsResult = { ...mockCardsResult, cards: [], isError: true };
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    fireEvent.press(
      screen.getByText(strings('collectibles.pack_detail.retry')),
    );

    expect(mockCardsRefetch).toHaveBeenCalled();
  });

  it('shows See more after a few idle seconds', () => {
    jest.useFakeTimers();
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    act(() => {
      jest.advanceTimersByTime(4000);
    });

    expect(
      screen.getByTestId(collectiblesTestIds.packDetailSeeMore),
    ).toBeOnTheScreen();
  });

  it('hides See more when the user scrolls', () => {
    jest.useFakeTimers();
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);
    act(() => {
      jest.advanceTimersByTime(4000);
    });

    fireEvent(
      screen.getByTestId(collectiblesTestIds.packDetailList),
      'scrollBeginDrag',
    );

    expect(
      screen.queryByTestId(collectiblesTestIds.packDetailSeeMore),
    ).not.toBeOnTheScreen();
  });

  it('keeps See more hidden while the user is scrolling', () => {
    jest.useFakeTimers();
    render(<PackDetailView packType="pack-1" onOpenPack={jest.fn()} />);

    fireEvent(
      screen.getByTestId(collectiblesTestIds.packDetailList),
      'scrollBeginDrag',
    );
    act(() => {
      jest.advanceTimersByTime(4000);
    });

    expect(
      screen.queryByTestId(collectiblesTestIds.packDetailSeeMore),
    ).not.toBeOnTheScreen();
  });
});
