import React from 'react';
import { screen } from '@testing-library/react-native';
import renderWithProvider from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import { PopularView } from './PopularView';

jest.mock('#app/components/UI/Collectibles/hooks/usePopularPacks', () => ({
  usePopularPacks: () => ({ data: undefined }),
}));

jest.mock('#app/components/UI/Collectibles/hooks/useEpicHuntPacks', () => ({
  useEpicHuntPacks: () => ({ data: [], isPending: true }),
}));

describe('PopularView', () => {
  it('shows the carousel and Epic Hunt section without empty section headings', () => {
    renderWithProvider(<PopularView />);

    expect(
      screen.getByTestId(collectiblesTestIds.landingHero),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.packCarouselSkeleton),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.landingSection('epic-hunt')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.landing.epic_hunt')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByText(strings('collectibles.landing.just_opened')),
    ).toBeNull();
    expect(
      screen.queryByText(strings('collectibles.landing.greatest_hits')),
    ).toBeNull();
  });
});
