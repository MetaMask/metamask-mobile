import React from 'react';
import { act, screen } from '@testing-library/react-native';
import { useReducedMotion } from 'react-native-reanimated';
import render from '#app/util/test/renderWithProvider';
import { renderShortAddress } from '#app/util/address';
import type { CollectiblesOpening } from '#app/components/UI/Collectibles/types/collectibles';
import { createOpening } from '#app/components/UI/Collectibles/testUtils/packPartnerFixtures';
import { PackActivityLine } from '#app/components/UI/Collectibles/components/PackActivityLine';

jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('react-native-reanimated/mock'),
  useReducedMotion: jest.fn(() => false),
}));

let mockOpenings: CollectiblesOpening[] = [];

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useCollectiblesPacks',
  () => ({
    useCollectiblesPacks: () => ({ data: mockOpenings }),
  }),
);

const mockUseReducedMotion = jest.mocked(useReducedMotion);

const fixture = createOpening();
const epicAddress = '3aN4A1rohy8q4ET9NmFb9fPFNU45H2q4KTnsZq71PE8a';
const rareAddress = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const epicOpening: CollectiblesOpening = {
  ...fixture,
  packId: 'pack-a',
  recipient: { namespace: 'solana', address: epicAddress },
  card: { ...fixture.card, rarity: 'epic' },
};
const rareOpening: CollectiblesOpening = {
  ...fixture,
  packId: 'pack-b',
  recipient: { namespace: 'solana', address: rareAddress },
  card: { ...fixture.card, rarity: 'rare' },
};

const epicLine = `${renderShortAddress(epicAddress)} pulled an Epic card`;
const rareLine = `${renderShortAddress(rareAddress)} pulled a Rare card`;

describe('PackActivityLine', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockUseReducedMotion.mockReturnValue(false);
    mockOpenings = [epicOpening, rareOpening];
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('starts with the latest pull', () => {
    render(<PackActivityLine packType="pack-1" />);

    expect(screen.getByText(epicLine)).toBeOnTheScreen();
  });

  it('rotates to the next pull', () => {
    render(<PackActivityLine packType="pack-1" />);

    act(() => {
      jest.advanceTimersByTime(4500);
    });

    expect(screen.getByText(rareLine)).toBeOnTheScreen();
  });

  it('stays on the first pull when reduce motion is on', () => {
    mockUseReducedMotion.mockReturnValue(true);
    render(<PackActivityLine packType="pack-1" />);

    act(() => {
      jest.advanceTimersByTime(4500);
    });

    expect(screen.getByText(epicLine)).toBeOnTheScreen();
  });

  it('shows nothing when there are no pulls', () => {
    mockOpenings = [];
    render(<PackActivityLine packType="pack-1" />);

    expect(screen.queryByText(/pulled/u)).not.toBeOnTheScreen();
  });
});
