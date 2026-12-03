import React from 'react';
import type { RefreshControlProps } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import {
  CollectiblesCardTileTestIds,
  CollectiblesCardsTestIds,
  CollectiblesErrorPanelTestIds,
} from '../../Collectibles.testIds';
import type {
  CollectiblesCard,
  CollectiblesErrorState,
} from '../../types/collectibles';
import {
  createCard,
  createPack,
  renderWithQueryClient,
  servePackCatalogue,
} from '../testUtils';
import CardsTab from './CardsTab';
import { useCollectiblesPortfolioValue } from '../../hooks/presentation/useCollectiblesPortfolioValue';
jest.mock('../../hooks/presentation/useCollectiblesPortfolioValue');

// The isolated DOM renderer is validated by its dedicated browser smoke.
jest.mock('../../components/CollectiblesMotion/ReplitCollectionAmount', () =>
  jest.fn(() => null),
);

const renderCardsTab = ({
  cards = [],
  isLoading = false,
  error,
  balance,
}: {
  cards?: CollectiblesCard[];
  isLoading?: boolean;
  error?: CollectiblesErrorState;
  balance?: number;
} = {}) => {
  jest
    .mocked(useCollectiblesPortfolioValue)
    .mockReturnValue(
      balance === undefined
        ? { status: 'loading' }
        : { status: 'ready', valueUsd: balance },
    );
  const refetch = jest.fn().mockResolvedValue(undefined);
  const onCardPress = jest.fn();
  const onOpenPack = jest.fn();
  renderWithQueryClient(
    <CardsTab
      cardsState={{ cards, isLoading, error, refetch }}
      onCardPress={onCardPress}
      onOpenPack={onOpenPack}
    />,
  );
  return { refetch, onCardPress, onOpenPack };
};

describe('CardsTab', () => {
  it('shows a skeleton grid on first load', () => {
    renderCardsTab({ isLoading: true });

    expect(
      screen.getByTestId(CollectiblesCardsTestIds.SKELETON),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(CollectiblesCardsTestIds.FILTERS),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(CollectiblesCardsTestIds.TOTAL_VALUE),
    ).not.toBeOnTheScreen();
  });

  it('retains cached cards and their total during a background refresh', () => {
    renderCardsTab({
      balance: 25,
      cards: [createCard({ cardId: 'cached', insuredValue: '25000000' })],
      isLoading: true,
    });

    expect(
      screen.queryByTestId(CollectiblesCardsTestIds.SKELETON),
    ).not.toBeOnTheScreen();
    expect(
      screen.getByTestId(CollectiblesCardTileTestIds.TILE('cached')),
    ).toBeOnTheScreen();
    expect(screen.getByTestId(CollectiblesCardsTestIds.TOTAL_VALUE)).toHaveProp(
      'accessibilityLabel',
      '$25.00',
    );
  });

  it('renders the cards in a grid and opens a card', () => {
    const { onCardPress } = renderCardsTab({
      cards: [
        createCard({ cardId: 'MintA' }),
        createCard({ cardId: 'MintB' }),
        createCard({ cardId: 'MintC' }),
      ],
    });

    fireEvent.press(
      screen.getByTestId(CollectiblesCardTileTestIds.TILE('MintC')),
    );

    expect(
      screen.getByTestId(CollectiblesCardTileTestIds.TILE('MintA')),
    ).toBeOnTheScreen();
    expect(onCardPress).toHaveBeenCalledWith('MintC');
  });

  it('shows the empty state with a CTA to the packs', () => {
    const { onOpenPack } = renderCardsTab();

    fireEvent.press(screen.getByTestId(CollectiblesCardsTestIds.EMPTY_CTA));

    expect(
      screen.getByTestId(CollectiblesCardsTestIds.EMPTY),
    ).toBeOnTheScreen();
    expect(onOpenPack).toHaveBeenCalledTimes(1);
  });

  it('displays the API balance even when visible card values are incomplete', () => {
    renderCardsTab({
      balance: 211,
      cards: [
        createCard({
          cardId: 'MintA',
          insuredValue: '160000000',
          listedPrice: '170000000',
        }),
        createCard({
          cardId: 'MintB',
          insuredValue: '40000000',
          listedPrice: '30000000',
        }),
        createCard({ cardId: 'MintC', insuredValue: undefined }),
      ],
    });

    expect(screen.getByTestId(CollectiblesCardsTestIds.TOTAL_VALUE)).toHaveProp(
      'accessibilityLabel',
      '$211.00',
    );
  });

  it('filters sellable cards without changing the collection total', () => {
    renderCardsTab({
      balance: 211,
      cards: [
        createCard({
          cardId: 'available',
          insuredValue: '160000000',
          buyback: { status: 'available' },
        }),
        createCard({ cardId: 'unknown', insuredValue: '20000000' }),
        createCard({
          cardId: 'selling',
          insuredValue: '20000000',
          buyback: { status: 'available' },
          sale: { status: 'pending', amount: '17000000', updatedAt: 1 },
        }),
      ],
    });

    fireEvent(screen.getByRole('switch'), 'valueChange', true);

    expect(
      screen.getByTestId(CollectiblesCardTileTestIds.TILE('available')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(CollectiblesCardTileTestIds.TILE('unknown')),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(CollectiblesCardTileTestIds.TILE('selling')),
    ).not.toBeOnTheScreen();
    expect(screen.getByTestId(CollectiblesCardsTestIds.TOTAL_VALUE)).toHaveProp(
      'accessibilityLabel',
      '$211.00',
    );
    expect(screen.getByRole('switch')).toHaveProp(
      'accessibilityState',
      expect.objectContaining({ checked: true }),
    );

    fireEvent.press(screen.getByTestId(CollectiblesCardsTestIds.CLEAR_FILTERS));

    expect(
      screen.getByTestId(CollectiblesCardTileTestIds.TILE('unknown')),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(CollectiblesCardTileTestIds.TILE('selling')),
    ).toBeOnTheScreen();
  });

  it('explains an empty sell filter without inviting the owner to buy more cards', () => {
    renderCardsTab({ cards: [createCard()] });

    fireEvent(screen.getByRole('switch'), 'valueChange', true);

    expect(
      screen.getByTestId(CollectiblesCardsTestIds.NO_SELL_AVAILABLE),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(CollectiblesCardsTestIds.EMPTY_CTA),
    ).not.toBeOnTheScreen();
  });

  it('combines category and buyback filters', async () => {
    renderCardsTab({
      cards: [
        createCard({
          cardId: 'pokemon',
          category: 'Pokemon',
          categoryId: 'pokemon',
          buyback: { status: 'available' },
        }),
        createCard({
          cardId: 'onepiece',
          category: 'One Piece',
          categoryId: 'one-piece',
          buyback: { status: 'available' },
        }),
        createCard({
          cardId: 'not-eligible',
          category: 'Pokemon',
          categoryId: 'pokemon',
        }),
      ],
    });

    fireEvent.press(screen.getByTestId('collectibles-card-category-filter'));
    fireEvent.press(await screen.findByTestId('collectibles-option-pokemon'));
    await waitFor(() => {
      expect(
        screen.queryByTestId('collectibles-option-pokemon'),
      ).not.toBeOnTheScreen();
    });
    fireEvent(screen.getByRole('switch'), 'valueChange', true);

    expect(
      screen.getByTestId(CollectiblesCardTileTestIds.TILE('pokemon')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(CollectiblesCardTileTestIds.TILE('onepiece')),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(CollectiblesCardTileTestIds.TILE('not-eligible')),
    ).not.toBeOnTheScreen();
  });

  it('shows categories supplied by the catalogue when the wallet owns no cards', async () => {
    servePackCatalogue([
      createPack({ category: 'One Piece', categoryId: 'one-piece' }),
    ]);
    renderCardsTab();

    fireEvent.press(screen.getByTestId('collectibles-card-category-filter'));

    expect(
      await screen.findByTestId('collectibles-option-one-piece'),
    ).toBeOnTheScreen();
    expect(screen.getAllByTestId(/^collectibles-option-/)).toHaveLength(2);
  });

  it('keeps an unowned category selected and lets the user clear it', async () => {
    servePackCatalogue([
      createPack({ category: 'Sports', categoryId: 'sports' }),
    ]);
    renderCardsTab({
      cards: [
        createCard({
          cardId: 'pokemon',
          category: 'Pokemon',
          categoryId: 'pokemon',
        }),
      ],
    });

    fireEvent.press(screen.getByTestId('collectibles-card-category-filter'));
    fireEvent.press(await screen.findByTestId('collectibles-option-sports'));
    await waitFor(() => {
      expect(
        screen.queryByTestId('collectibles-option-sports'),
      ).not.toBeOnTheScreen();
    });

    expect(
      screen.queryByTestId(CollectiblesCardTileTestIds.TILE('pokemon')),
    ).not.toBeOnTheScreen();
    expect(
      screen.getByTestId(CollectiblesCardsTestIds.NO_SELL_AVAILABLE),
    ).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId('collectibles-card-category-filter'));
    expect(await screen.findByTestId('collectibles-option-sports')).toHaveProp(
      'accessibilityState',
      expect.objectContaining({ selected: true }),
    );
    fireEvent.press(screen.getByTestId('collectibles-option-'));

    expect(
      await screen.findByTestId(CollectiblesCardTileTestIds.TILE('pokemon')),
    ).toBeOnTheScreen();
  });

  it('keeps cached cards visible under an inline sync error with retry', () => {
    const { refetch } = renderCardsTab({
      cards: [createCard({ cardId: 'MintA' })],
      error: { code: 'NETWORK_ERROR' },
    });

    fireEvent.press(screen.getByTestId(CollectiblesCardsTestIds.SYNC_RETRY));

    expect(
      screen.getByTestId(CollectiblesCardsTestIds.SYNC_ERROR),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(CollectiblesCardTileTestIds.TILE('MintA')),
    ).toBeOnTheScreen();
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('shows the mapped error without cached cards', () => {
    const { refetch } = renderCardsTab({ error: { code: 'RATE_LIMITED' } });

    fireEvent.press(screen.getByTestId(CollectiblesErrorPanelTestIds.RETRY));

    expect(
      screen.getByText('Too many requests. Wait a moment and try again.'),
    ).toBeOnTheScreen();
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('refetches on pull to refresh', async () => {
    const { refetch } = renderCardsTab({
      cards: [createCard({ cardId: 'MintA' })],
    });

    const refreshControl: React.ReactElement<RefreshControlProps> =
      screen.getByTestId(CollectiblesCardsTestIds.LIST).props.refreshControl;
    await act(async () => {
      refreshControl.props.onRefresh?.();
    });

    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
