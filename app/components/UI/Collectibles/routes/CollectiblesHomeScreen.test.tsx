import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import renderWithProvider from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import { CollectiblesHomeScreen } from './CollectiblesHomeScreen';

jest.mock('#app/components/UI/Collectibles/hooks/useHomePacks', () => ({
  useHomePacks: () => ({ data: undefined }),
}));

const mockGoBack = jest.fn();
let mockParams: { tab?: string } | undefined;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack, navigate: jest.fn() }),
  useRoute: () => ({ params: mockParams }),
}));

jest.mock('#app/components/UI/Collectibles/hooks/useEpicHuntPacks', () => ({
  useEpicHuntPacks: () => ({ data: [], isLoading: true }),
}));

jest.mock(
  '#app/components/UI/Collectibles/hooks/presentation/useJustOpened',
  () => ({
    useJustOpened: (): { data: undefined } => ({ data: undefined }),
  }),
);

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useCollectiblesPacks',
  () => ({
    useCollectiblesPacks: () => ({ data: undefined, isLoading: true }),
  }),
);

jest.mock('#app/components/UI/Collectibles/hooks/useCollectionCards', () => ({
  useCollectionCards: () => ({ data: [], isPending: false, isError: false }),
}));

describe('CollectiblesHomeScreen', () => {
  beforeEach(() => {
    mockGoBack.mockClear();
    mockParams = undefined;
  });

  it('shows the Collectibles header, the tabs and the Popular tab', async () => {
    renderWithProvider(<CollectiblesHomeScreen />);

    expect(screen.getByText(strings('collectibles.title'))).toBeOnTheScreen();
    await waitFor(() =>
      expect(
        screen.getByTestId(collectiblesTestIds.landingHero),
      ).toBeOnTheScreen(),
    );
    expect(screen.getByTestId(collectiblesTestIds.tabBar)).toBeOnTheScreen();
  });

  it('opens the tab from the route param', () => {
    mockParams = { tab: 'marketplace' };

    renderWithProvider(<CollectiblesHomeScreen />);

    expect(
      screen.getByTestId(collectiblesTestIds.marketplaceView),
    ).toBeOnTheScreen();
  });

  it('goes back when the back button is pressed', async () => {
    renderWithProvider(<CollectiblesHomeScreen />);

    fireEvent.press(
      await screen.findByTestId(collectiblesTestIds.homeBackButton),
    );

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });
});
