import React from 'react';
import { screen, waitFor } from '@testing-library/react-native';
import renderWithProvider from '#app/util/test/renderWithProvider';
import { strings } from '../../../../locales/i18n';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import { PopularView } from './PopularView';

jest.mock('#app/features/Collectibles/hooks/useHomePacks', () => ({
  useHomePacks: () => ({ data: undefined }),
}));

jest.mock('#app/features/Collectibles/hooks/useEpicHuntPacks', () => ({
  useEpicHuntPacks: () => ({ data: [], isLoading: true }),
}));

jest.mock(
  '#app/features/Collectibles/hooks/presentation/useJustOpened',
  () => ({
    useJustOpened: (): { data: undefined } => ({ data: undefined }),
  }),
);

jest.mock(
  '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesPacks',
  () => ({
    useCollectiblesPacks: () => ({ data: undefined, isLoading: true }),
  }),
);

describe('PopularView', () => {
  it('omits the carousel while packs load and shows Epic Hunt without empty headings', async () => {
    renderWithProvider(<PopularView />);

    await waitFor(() =>
      expect(
        screen.getByTestId(collectiblesTestIds.landingHero),
      ).toBeOnTheScreen(),
    );
    expect(screen.queryByTestId(collectiblesTestIds.packCarousel)).toBeNull();
    expect(
      screen.getByTestId(collectiblesTestIds.landingSection('epic-hunt')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.landing.epic_hunt')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.landing.just_opened')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.landing.greatest_hits')),
    ).toBeOnTheScreen();
  });
});
