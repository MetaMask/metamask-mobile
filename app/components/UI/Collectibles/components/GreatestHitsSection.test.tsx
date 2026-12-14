import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { collectiblesRoutes } from '#app/components/UI/Collectibles/routeNames';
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
  '#app/components/UI/Collectibles/hooks/collectibles-api/useOpenedPacks',
  () => ({
    useOpenedPacks: () => ({
      data: [{ card }, { card }],
      isLoading: false,
    }),
  }),
);

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

const cardButtonName = strings('collectibles.collection.card_label', {
  name: 'Charizard',
  value: '$12,500.00',
});

describe('GreatestHitsSection', () => {
  it('shows each card once with its value and grade', () => {
    render(<GreatestHitsSection />);

    expect(
      screen.getByText(strings('collectibles.landing.greatest_hits')),
    ).toBeOnTheScreen();
    expect(
      screen.getAllByRole('button', { name: cardButtonName }),
    ).toHaveLength(1);
    expect(screen.getByText('$12,500.00 · 6.5')).toBeOnTheScreen();
  });

  it('opens the card details from the card', () => {
    render(<GreatestHitsSection />);

    fireEvent.press(screen.getByRole('button', { name: cardButtonName }));

    expect(mockNavigate).toHaveBeenCalledWith(collectiblesRoutes.card, {
      cardId: 'card-1',
    });
  });
});
