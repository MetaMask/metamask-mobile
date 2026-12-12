import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import type { EpicHuntPack } from '#app/components/UI/Collectibles/types/packs';
import { collectiblesRoutes } from '#app/components/UI/Collectibles/routeNames';
import { EpicHuntSection } from '#app/components/UI/Collectibles/components/EpicHuntSection';

let mockResult: { data: EpicHuntPack[]; isLoading: boolean };

jest.mock('#app/components/UI/Collectibles/hooks/useEpicHuntPacks', () => ({
  useEpicHuntPacks: () => mockResult,
}));

const mockUsePackType = jest.fn();

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/usePackType',
  () => ({
    usePackType: (packType: string) => mockUsePackType(packType),
  }),
);

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

const pack: EpicHuntPack = {
  code: 'pack-1',
  name: 'Lorem ipsum',
  subtitle: '1% chance at an Epic',
  openedCount: 48210,
  priceUsd: 25,
  pullsOverAverage: -68,
  ratio: 0.32,
};

const gaugeButtonName = strings('collectibles.epic_hunt.gauge_label', {
  value: '-68',
});

describe('EpicHuntSection', () => {
  beforeEach(() => {
    mockResult = { data: [pack], isLoading: false };
    mockUsePackType.mockReturnValue({ data: undefined, isPending: true });
  });

  it('shows skeleton tiles while loading', () => {
    mockResult = { data: [], isLoading: true };
    render(<EpicHuntSection />);

    expect(screen.getByTestId(collectiblesTestIds.skeleton)).toBeOnTheScreen();
  });

  it('shows the empty state when no pack qualifies', () => {
    mockResult = { data: [], isLoading: false };
    render(<EpicHuntSection />);

    expect(
      screen.getByText(strings('collectibles.home.empty')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.home.empty_description')),
    ).toBeOnTheScreen();
  });

  it('shows the chance at an Epic under the pack name', () => {
    render(<EpicHuntSection />);

    expect(screen.getByText('1% chance at an Epic')).toBeOnTheScreen();
  });

  it('opens the pack details from the pack artwork', () => {
    render(<EpicHuntSection />);

    fireEvent.press(screen.getByRole('button', { name: pack.name }));

    expect(mockNavigate).toHaveBeenCalledWith(collectiblesRoutes.packDetail, {
      packType: pack.code,
    });
  });

  it('opens the buy sheet for the selected pack', async () => {
    render(<EpicHuntSection />);

    fireEvent.press(
      screen.getByRole('button', {
        name: strings('collectibles.packs.open_price', {
          price: getFormatters().formatCurrency(pack.priceUsd, 'USD', {
            maximumFractionDigits: 0,
          }),
        }),
      }),
    );

    expect(
      await screen.findByTestId(collectiblesTestIds.buySheetSkeleton),
    ).toBeOnTheScreen();
    expect(mockUsePackType).toHaveBeenCalledWith(pack.code);
  });

  it('shows the gauge in place of the pack counter', () => {
    render(<EpicHuntSection />);

    expect(
      screen.getByTestId(collectiblesTestIds.epicHuntGauge(pack.code)),
    ).toBeOnTheScreen();
    expect(screen.getByText('-68')).toBeOnTheScreen();
    expect(screen.queryByText('48,210')).not.toBeOnTheScreen();
  });

  it('signs a gauge above the average', () => {
    mockResult = {
      data: [{ ...pack, pullsOverAverage: 12, ratio: 1.12 }],
      isLoading: false,
    };
    render(<EpicHuntSection />);

    expect(screen.getByText('+12')).toBeOnTheScreen();
  });

  it('explains the gauge using example values', () => {
    render(<EpicHuntSection />);

    fireEvent.press(screen.getByRole('button', { name: gaugeButtonName }));

    expect(
      screen.getByText(strings('collectibles.epic_hunt.how_it_works')),
    ).toBeOnTheScreen();
    for (const [label, value] of [
      ['below_average', '-6'],
      ['at_average', '0'],
      ['just_past_average', '+1'],
      ['well_past_average', '+6'],
      ['far_past_average', '+50'],
    ]) {
      expect(
        screen.getByText(strings(`collectibles.epic_hunt.${label}`)),
      ).toBeOnTheScreen();
      expect(screen.getByText(value)).toBeOnTheScreen();
    }
  });
});
