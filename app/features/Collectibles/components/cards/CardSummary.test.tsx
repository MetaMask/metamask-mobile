import React from 'react';
import { screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import { mockRevealedCard } from '#app/features/Collectibles/services/clients/fixtures/revealedCard';
import { CardSummary } from '#app/features/Collectibles/components/cards/CardSummary';

jest.mock('#app/util/deviceCapability', () => ({
  getHardwareTier: () => null,
}));

jest.mock('#app/hooks/useNetworkTier', () => ({
  useNetworkTier: () => null,
}));

jest.mock('#app/components/UI/primitives/Image', () => ({
  Image: jest.requireActual('react-native').View,
}));

const card = { ...mockRevealedCard, imageUrl: 'https://example.com/slab.png' };

describe('CardSummary', () => {
  it('shows the card in color without a sold ribbon', () => {
    render(<CardSummary card={card} />);

    expect(screen.getByText(card.name)).toBeOnTheScreen();
    expect(screen.queryByTestId(collectiblesTestIds.soldRibbon)).toBeNull();
    expect(
      screen.queryByTestId(collectiblesTestIds.slabGrayscale, {
        includeHiddenElements: true,
      }),
    ).toBeNull();
  });

  it('marks a sold card with a ribbon and grayscale slab', () => {
    render(<CardSummary card={card} isSold />);

    expect(screen.getAllByTestId(collectiblesTestIds.soldRibbon)).toHaveLength(
      2,
    );
    expect(
      screen.getAllByTestId(collectiblesTestIds.slabGrayscale, {
        includeHiddenElements: true,
      }),
    ).toHaveLength(2);
  });
});
