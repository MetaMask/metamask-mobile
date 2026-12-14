import React from 'react';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Text } from '@metamask/design-system-react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { collectiblesTestIds } from '../../../../UI/Collectibles/Collectibles.testIds';
import { strings } from '../../../../../../locales/i18n';
import { collectiblesRoutes } from '#app/components/UI/Collectibles/routeNames';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { homepageSectionTitleTestId } from '#app/components/Views/Homepage/Homepage.testIds';
import { HomeSectionNames } from '#app/components/Views/Homepage/hooks/useHomeViewedEvent';
import { createPackTypeItem } from '#app/components/UI/Collectibles/testUtils/packPartnerFixtures';
import { homePackFrom } from '#app/components/UI/Collectibles/utils/packTypes';
import { CollectiblesSection } from './CollectiblesSection';

let mockQuery: {
  data?: unknown;
  isPending?: boolean;
  isLoading: boolean;
  isError: boolean;
  refetch: jest.Mock;
};

jest.mock('../../../../UI/Collectibles/hooks/useHomePacks', () => ({
  useHomePacks: () => mockQuery,
}));
jest.mock('../../hooks/useHomeViewedEvent', () => ({
  ...jest.requireActual('../../hooks/useHomeViewedEvent'),
  __esModule: true,
  default: () => ({ onLayout: jest.fn() }),
}));
jest.mock('../../hooks/useSectionPerformance', () => ({
  useSectionPerformance: jest.fn(),
}));

const mockHomePacks = [
  homePackFrom(
    createPackTypeItem({
      packType: 'pokemon-25',
      name: 'Pokémon 25',
      price: '25000000',
      imageUrl: 'https://example.com/pokemon-25.webp',
    }),
  ),
];

const Stack = createNativeStackNavigator();

function HomeScreen() {
  return <CollectiblesSection sectionIndex={0} totalSectionsLoaded={1} />;
}

function CollectiblesStub() {
  return <Text>collectibles landing</Text>;
}

function renderSection() {
  return renderWithProvider(
    <Stack.Navigator>
      <Stack.Screen name="Home" component={HomeScreen} />
      <Stack.Screen
        name={collectiblesRoutes.root}
        component={CollectiblesStub}
      />
    </Stack.Navigator>,
  );
}

describe('CollectiblesSection', () => {
  beforeEach(() => {
    mockQuery = {
      data: mockHomePacks,
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    };
  });

  it('shows skeletons while loading', () => {
    mockQuery = { ...mockQuery, data: undefined, isLoading: true };
    renderSection();
    expect(screen.getByTestId(collectiblesTestIds.skeleton)).toBeOnTheScreen();
  });

  it('shows the error state instead of skeletons when the read is off with no packs', () => {
    mockQuery = {
      ...mockQuery,
      data: undefined,
      isPending: true,
      isLoading: false,
      refetch: jest.fn().mockResolvedValue(undefined),
    };
    renderSection();
    fireEvent.press(
      screen.getByRole('button', { name: strings('collectibles.retry') }),
    );
    expect(
      screen.getByText(strings('collectibles.packs.load_error')),
    ).toBeOnTheScreen();
    expect(mockQuery.refetch).toHaveBeenCalled();
    expect(
      screen.queryByTestId(collectiblesTestIds.skeleton),
    ).not.toBeOnTheScreen();
  });

  it.each([
    ['there are no packs', { data: [] }],
    ['the query fails', { data: [], isError: true }],
  ])('shows the empty placeholder when %s', (_, state) => {
    mockQuery = { ...mockQuery, ...state };
    renderSection();
    expect(screen.getByTestId(collectiblesTestIds.empty)).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.home.empty')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.home.empty_description')),
    ).toBeOnTheScreen();
  });

  it('keeps cached packs when a refetch fails', () => {
    mockQuery = { ...mockQuery, isError: true };
    renderSection();
    expect(
      screen.getByTestId(collectiblesTestIds.tile(mockHomePacks[0].code)),
    ).toBeOnTheScreen();
  });

  it('renders the mock packs', () => {
    renderSection();
    const [firstPack] = mockHomePacks;
    expect(screen.getByText(strings('collectibles.title'))).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.tile(firstPack.code)),
    ).toBeOnTheScreen();
    expect(screen.getByText(firstPack.name)).toBeOnTheScreen();
    const tile = within(
      screen.getByTestId(collectiblesTestIds.tile(firstPack.code)),
    );
    const price = getFormatters().formatCurrency(firstPack.priceUsd, 'USD');
    expect(tile.getByText(price)).toBeOnTheScreen();
    expect(
      tile.queryByText(strings('collectibles.packs.open_price', { price })),
    ).not.toBeOnTheScreen();
  });

  it.each([
    [1, '1 open'],
    [2, '2 opens'],
    [20_000, '20,000 opens, trending'],
  ])('labels a count of %d as "%s"', (openedCount, label) => {
    mockQuery = {
      ...mockQuery,
      data: [{ ...mockHomePacks[0], openedCount }],
    };

    renderSection();

    expect(screen.getByLabelText(label)).toBeOnTheScreen();
    if (openedCount === 20_000) {
      expect(
        screen.getByTestId(collectiblesTestIds.flame(mockHomePacks[0].code)),
      ).toBeOnTheScreen();
    }
  });

  it('shows the formatted opens count', () => {
    mockQuery = {
      ...mockQuery,
      data: [{ ...mockHomePacks[0], openedCount: 1234 }],
    };

    renderSection();

    expect(screen.getByText('1,234')).toBeOnTheScreen();
  });

  it('opens the collectibles landing screen from the header', async () => {
    renderSection();

    fireEvent.press(
      screen.getByTestId(
        homepageSectionTitleTestId(HomeSectionNames.COLLECTIBLES),
      ),
    );

    expect(await screen.findByText('collectibles landing')).toBeOnTheScreen();
  });
});
