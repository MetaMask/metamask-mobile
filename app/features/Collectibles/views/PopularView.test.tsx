import React from 'react';
import { screen } from '@testing-library/react-native';
import renderWithProvider from '#app/util/test/renderWithProvider';
import { strings } from '../../../../locales/i18n';
import { PopularView } from './PopularView';

jest.mock('#app/features/Collectibles/hooks/useHomePacks', () => ({
  useHomePacks: () => ({ data: undefined }),
}));

jest.mock('#app/features/Collectibles/hooks/useEpicHuntPacks', () => ({
  useEpicHuntPacks: () => ({ data: [], isLoading: true }),
}));

jest.mock('#app/features/Collectibles/hooks/useJustOpened', () => ({
  useJustOpened: (): { data: undefined } => ({ data: undefined }),
}));

jest.mock(
  '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesPacks',
  () => ({
    useCollectiblesPacks: () => ({ data: undefined, isLoading: true }),
  }),
);

describe('PopularView', () => {
  it('renders the section headings while packs load', async () => {
    renderWithProvider(<PopularView />);

    expect(
      await screen.findByText(strings('collectibles.landing.epic_hunt')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.landing.just_opened')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.landing.greatest_hits')),
    ).toBeOnTheScreen();
  });
});
