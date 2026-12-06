import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import { buildMockCollectionCard } from '#app/components/UI/Collectibles/mocks/collection';
import { CollectionCardTile } from '#app/components/UI/Collectibles/components/CollectionCardTile';

const card = buildMockCollectionCard({
  insuredValue: '42000000',
  buyback: { status: 'unavailable' },
});

describe('CollectionCardTile', () => {
  it('shows the artwork fallback when the card has no image', () => {
    render(<CollectionCardTile card={card} />);

    expect(
      screen.getByTestId(
        collectiblesTestIds.collectionTileArtFallback(card.cardId),
      ),
    ).toBeOnTheScreen();
  });

  it('shows the artwork fallback when the image fails to load', () => {
    render(
      <CollectionCardTile
        card={{ ...card, imageUrl: 'https://example.com/card.png' }}
      />,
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
