import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import walletCards from '#app/components/UI/Collectibles/services/clients/fixtures/walletCards.json';
import type { CollectiblesCard } from '#app/components/UI/Collectibles/types/collectibles';
import { CardTile } from '#app/components/UI/Collectibles/components/CardTile';

const card: CollectiblesCard = {
  ...(walletCards.items[0] as CollectiblesCard),
  imageUrl: null,
  thumbnailUrl: null,
};

describe('CardTile', () => {
  it('shows the artwork fallback when the card has no image', () => {
    render(<CardTile card={card} />);

    expect(
      screen.getByTestId(
        collectiblesTestIds.collectionTileArtFallback(card.cardId),
      ),
    ).toBeOnTheScreen();
  });

  it('shows the artwork fallback when the image fails to load', () => {
    render(
      <CardTile card={{ ...card, imageUrl: 'https://example.com/card.png' }} />,
    );

    fireEvent(
      screen.getByTestId(collectiblesTestIds.collectionTileArt(card.cardId)),
      'error',
    );

    expect(
      screen.getByTestId(
        collectiblesTestIds.collectionTileArtFallback(card.cardId),
      ),
    ).toBeOnTheScreen();
  });
});
