import React from 'react';
import { StackActions } from '@react-navigation/native';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import { mockRevealedCard } from '#app/components/UI/Collectibles/mocks/revealedCard';
import type { RevealedCardParams } from '#app/components/UI/Collectibles/routeNames';
import { SoldCard } from './SoldCard';

const mockGoBack = jest.fn();
const mockDispatch = jest.fn();
const mockRefetch = jest.fn().mockResolvedValue(undefined);
let mockParams: RevealedCardParams;
let mockQuery: {
  data?: typeof mockRevealedCard & { sourcePackType?: string };
  isEnabled: boolean;
  isFetching: boolean;
  isPaused: boolean;
};

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack, dispatch: mockDispatch }),
  useRoute: () => ({ params: mockParams }),
}));

jest.mock('#app/components/UI/Collectibles/hooks/useRevealedCard', () => ({
  useRevealedCard: () => ({ ...mockQuery, refetch: mockRefetch }),
}));

jest.mock('#app/util/deviceCapability', () => ({
  getHardwareTier: () => null,
}));

jest.mock('#app/hooks/useNetworkTier', () => ({
  useNetworkTier: () => null,
}));

jest.mock('#app/components/UI/primitives/Image', () => ({
  Image: jest.requireActual('react-native').View,
}));

describe('SoldCard', () => {
  beforeEach(() => {
    mockParams = { cardId: 'live-card' };
    mockQuery = {
      data: undefined,
      isEnabled: true,
      isFetching: false,
      isPaused: false,
    };
    jest.clearAllMocks();
  });

  it('shows the sold card with its ribbon and the amount received', () => {
    mockParams = { mockPurchase: true };

    render(<SoldCard />);

    expect(screen.getByText(mockRevealedCard.name)).toBeOnTheScreen();
    expect(screen.getAllByTestId(collectiblesTestIds.soldRibbon)).toHaveLength(
      2,
    );
    expect(
      screen.getAllByText(strings('collectibles.sold_card.sold')),
    ).toHaveLength(2);
    expect(
      screen.getAllByTestId(collectiblesTestIds.slabGrayscale, {
        includeHiddenElements: true,
      }),
    ).toHaveLength(2);
    expect(screen.getByText('You received 31.45 USDC')).toBeOnTheScreen();
  });

  it('opens the buy sheet for the same pack', () => {
    mockQuery.data = {
      ...mockRevealedCard,
      cardId: 'live-card',
      imageUrl: 'https://example.com/slab.png',
      sourcePackType: 'pokemon-elite',
    };

    render(<SoldCard />);
    fireEvent.press(screen.getByTestId(collectiblesTestIds.soldCardOpenAgain));

    expect(mockDispatch).toHaveBeenCalledWith(
      StackActions.replace('CollectiblesBuySheet', {
        packType: 'pokemon-elite',
      }),
    );
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('goes back on open again when the pack is unknown', () => {
    mockParams = { mockPurchase: true };

    render(<SoldCard />);
    fireEvent.press(screen.getByTestId(collectiblesTestIds.soldCardOpenAgain));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('closes the screen', () => {
    mockParams = { mockPurchase: true };

    render(<SoldCard />);
    fireEvent.press(screen.getByTestId(collectiblesTestIds.soldCardClose));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('shows a skeleton while the card loads', () => {
    mockQuery.isFetching = true;

    render(<SoldCard />);

    expect(
      screen.getByTestId(collectiblesTestIds.revealedCardSkeleton),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(collectiblesTestIds.soldCardOpenAgain),
    ).toBeNull();
  });

  it('lets the user retry a failed load', () => {
    render(<SoldCard />);

    expect(
      screen.getByTestId(collectiblesTestIds.soldCardError),
    ).toBeOnTheScreen();
    fireEvent.press(
      screen.getByText(strings('collectibles.revealed_card.retry')),
    );

    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });
});
