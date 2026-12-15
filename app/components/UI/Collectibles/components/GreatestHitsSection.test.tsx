import React from 'react';
import { act, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { GreatestHitsSection } from '#app/components/UI/Collectibles/components/GreatestHitsSection';

const card = {
  cardId: 'card-1',
  name: 'Charizard',
  imageUrl: 'https://example.com/card-1.webp',
  thumbnailUrl: null,
  insuredValue: '12500000000',
  rarity: 'epic',
  grade: '6.5',
};

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useCollectiblesPacks',
  () => ({
    useCollectiblesPacks: () => ({
      data: [{ card }, { card }],
      isLoading: false,
    }),
  }),
);

const cardButtonName = strings('collectibles.collection.card_label', {
  name: 'Charizard',
  value: '$12,500.00',
});

describe('GreatestHitsSection', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows the card with its value and grade', async () => {
    jest.useFakeTimers();
    render(<GreatestHitsSection />);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });

    expect(
      screen.getByText(strings('collectibles.landing.greatest_hits')),
    ).toBeOnTheScreen();
    expect(
      screen.getAllByRole('button', { name: cardButtonName }),
    ).toHaveLength(1);
    expect(screen.getByText('$12,500.00 · 6.5')).toBeOnTheScreen();
  });
});
