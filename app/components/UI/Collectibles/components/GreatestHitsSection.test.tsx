import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { strings } from '../../../../../locales/i18n';
import { collectiblesRoutes } from '#app/components/UI/Collectibles/routeNames';
import { GreatestHitsSection } from '#app/components/UI/Collectibles/components/GreatestHitsSection';

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useOpenedPacks',
  () => ({
    useOpenedPacks: () => ({
      data: [
        { packType: 'pack-1', card: { insuredValue: '1200000000' } },
        { packType: 'pack-1', card: { insuredValue: '800000000' } },
      ],
      isLoading: false,
    }),
  }),
);

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/usePackTypes',
  () => ({
    usePackTypes: () => ({
      data: {
        items: [
          {
            pack: {
              packType: 'pack-1',
              name: 'Lorem ipsum',
              price: '25000000',
              imageUrl: 'https://example.com/pack-1.webp',
              category: 'Pokémon',
              availableCount: 10,
            },
            stats: { openedCount: 100 },
          },
        ],
      },
      isLoading: false,
    }),
  }),
);

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

describe('GreatestHitsSection', () => {
  it('shows each pack once with its top card value', () => {
    render(<GreatestHitsSection />);

    expect(
      screen.getByText(strings('collectibles.landing.greatest_hits')),
    ).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: 'Lorem ipsum' })).toHaveLength(
      1,
    );
    expect(
      screen.getByText(
        strings('collectibles.landing.top_card', {
          value: getFormatters().formatCurrency(1200, 'USD'),
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('opens the pack details from the pack artwork', () => {
    render(<GreatestHitsSection />);

    fireEvent.press(screen.getByRole('button', { name: 'Lorem ipsum' }));

    expect(mockNavigate).toHaveBeenCalledWith(collectiblesRoutes.packDetail, {
      packType: 'pack-1',
    });
  });
});
