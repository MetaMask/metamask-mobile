import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import type { CollectiblesOpening } from '#app/components/UI/Collectibles/types/collectibles';
import {
  createOpening,
  createPack,
} from '#app/components/UI/Collectibles/testUtils/packPartnerFixtures';
import { PackDetailHeader } from '#app/components/UI/Collectibles/components/PackDetailHeader';

let mockOpenings: CollectiblesOpening[] = [];

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useCollectiblesPacks',
  () => ({
    useCollectiblesPacks: () => ({ data: mockOpenings }),
  }),
);

const pack = createPack({
  name: 'Lorem ipsum',
  category: 'Pokémon',
  imageUrl: 'https://example.com/pack.png',
  expectedValue: '27500000',
});

const opening = createOpening();
const topOpening: CollectiblesOpening = {
  ...opening,
  card: {
    ...opening.card,
    imageUrl: 'https://example.com/card.png',
    thumbnailUrl: null,
    insuredValue: '360000000',
  },
};

describe('PackDetailHeader', () => {
  beforeEach(() => {
    mockOpenings = [topOpening];
  });

  it('shows the pack name', () => {
    render(<PackDetailHeader pack={pack} />);

    expect(screen.getByText('Lorem ipsum')).toBeOnTheScreen();
  });

  it('shows the category', () => {
    render(<PackDetailHeader pack={pack} />);

    expect(screen.getByText('Pokémon')).toBeOnTheScreen();
  });

  it('shows the buyback rate', () => {
    render(<PackDetailHeader pack={pack} />);

    expect(screen.getByText('85%')).toBeOnTheScreen();
  });

  it('shows the average card value', () => {
    render(<PackDetailHeader pack={pack} />);

    expect(screen.getByText('$27.50')).toBeOnTheScreen();
  });

  it('shows the top card value', () => {
    render(<PackDetailHeader pack={pack} />);

    expect(screen.getByText('$360.00')).toBeOnTheScreen();
  });

  it('shows a dash for each value that is missing', () => {
    mockOpenings = [];
    render(<PackDetailHeader pack={{ ...pack, expectedValue: undefined }} />);

    expect(
      screen.getAllByText(strings('collectibles.pack_detail.no_value')),
    ).toHaveLength(2);
  });

  it('shows the artwork fallback when there is no image', () => {
    render(<PackDetailHeader pack={{ ...pack, imageUrl: null }} />);

    expect(
      screen.getByTestId(collectiblesTestIds.packDetailArtFallback),
    ).toBeOnTheScreen();
  });

  it('shows the artwork fallback when the image fails to load', () => {
    render(<PackDetailHeader pack={pack} />);

    fireEvent(screen.getByTestId(collectiblesTestIds.packDetailArt), 'error');

    expect(
      screen.getByTestId(collectiblesTestIds.packDetailArtFallback),
    ).toBeOnTheScreen();
  });

  it('marks the pack name as a header', () => {
    render(<PackDetailHeader pack={pack} />);

    expect(
      screen.getByRole('header', { name: 'Lorem ipsum' }),
    ).toBeOnTheScreen();
  });
});
