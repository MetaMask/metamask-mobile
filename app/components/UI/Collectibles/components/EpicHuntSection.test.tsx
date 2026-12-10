import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useRoute } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Text } from '@metamask/design-system-react-native';
import render from '#app/util/test/renderWithProvider';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import type { EpicHuntPack } from '#app/components/UI/Collectibles/types/packs';
import { EpicHuntSection } from '#app/components/UI/Collectibles/components/EpicHuntSection';
import { collectiblesRoutes } from '#app/components/UI/Collectibles/routeNames';

let mockResult: { data: EpicHuntPack[]; isLoading: boolean };

jest.mock('#app/components/UI/Collectibles/hooks/useEpicHuntPacks', () => ({
  useEpicHuntPacks: () => mockResult,
}));

const pack: EpicHuntPack = {
  code: 'pack-1',
  name: 'Lorem ipsum',
  subtitle: 'Epic 1% · 32 pulls since last Epic',
  openedCount: 48210,
  priceUsd: 25,
  pullsOverAverage: -68,
  ratio: 0.32,
};

const gaugeButtonName = strings('collectibles.epic_hunt.gauge_label', {
  value: '-68',
});

const Stack = createNativeStackNavigator();

function BuySheetStub() {
  const { params } = useRoute();
  return <Text>{`buy sheet: ${JSON.stringify(params)}`}</Text>;
}

describe('EpicHuntSection', () => {
  beforeEach(() => {
    mockResult = { data: [pack], isLoading: false };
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

  it('shows the Epic line in place of the social cue', () => {
    render(<EpicHuntSection />);

    expect(
      screen.getByText('Epic 1% · 32 pulls since last Epic'),
    ).toBeOnTheScreen();
  });

  it('opens the buy sheet for the selected pack', async () => {
    render(
      <Stack.Navigator>
        <Stack.Screen name="EpicHunt" component={EpicHuntSection} />
        <Stack.Screen
          name={collectiblesRoutes.buySheet}
          component={BuySheetStub}
        />
      </Stack.Navigator>,
    );

    fireEvent.press(
      screen.getByRole('link', {
        name: strings('collectibles.packs.open_price', {
          price: getFormatters().formatCurrency(pack.priceUsd, 'USD', {
            maximumFractionDigits: 0,
          }),
        }),
      }),
    );

    expect(
      await screen.findByText(
        `buy sheet: ${JSON.stringify({ packType: pack.code })}`,
      ),
    ).toBeOnTheScreen();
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

  it('shows an unsigned zero at the average', () => {
    mockResult = {
      data: [{ ...pack, pullsOverAverage: 0, ratio: 1.0 }],
      isLoading: false,
    };
    render(<EpicHuntSection />);

    expect(screen.getByText('0')).toBeOnTheScreen();
  });

  it('opens the info sheet from the flame gauge', () => {
    render(<EpicHuntSection />);

    fireEvent.press(screen.getByRole('button', { name: gaugeButtonName }));

    expect(
      screen.getByText(strings('collectibles.epic_hunt.info_independent')),
    ).toBeOnTheScreen();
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

  it('closes the info sheet from the Got it button', async () => {
    render(<EpicHuntSection />);
    fireEvent.press(screen.getByRole('button', { name: gaugeButtonName }));

    fireEvent.press(screen.getByText(strings('collectibles.epic_hunt.got_it')));

    await waitFor(() =>
      expect(
        screen.queryByText(strings('collectibles.epic_hunt.info_independent')),
      ).not.toBeOnTheScreen(),
    );
  });

  it('closes the info sheet from its close button', async () => {
    render(<EpicHuntSection />);
    fireEvent.press(screen.getByRole('button', { name: gaugeButtonName }));

    fireEvent.press(screen.getByTestId(collectiblesTestIds.epicHuntInfoClose));

    await waitFor(() =>
      expect(
        screen.queryByText(strings('collectibles.epic_hunt.info_independent')),
      ).not.toBeOnTheScreen(),
    );
  });
});
