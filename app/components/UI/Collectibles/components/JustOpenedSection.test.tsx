import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import type { CollectiblesOpening } from '#app/components/UI/Collectibles/types/collectibles';
import { createOpening } from '#app/components/UI/Collectibles/testUtils/packPartnerFixtures';
import { JustOpenedSection } from '#app/components/UI/Collectibles/components/JustOpenedSection';

const mockRefetch = jest.fn();

let mockResult: {
  data?: CollectiblesOpening[] | { items: CollectiblesOpening[] };
  isPending: boolean;
  isError: boolean;
  refetch: jest.Mock;
};

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useCollectiblesPacks',
  () => ({
    useCollectiblesPacks: () => mockResult,
  }),
);

const fixture = createOpening();
const opening: CollectiblesOpening = {
  ...fixture,
  card: {
    ...fixture.card,
    name: 'Lorem ipsum',
    imageUrl: 'https://example.com/card.png',
    thumbnailUrl: null,
  },
};

describe('JustOpenedSection', () => {
  beforeEach(() => {
    mockRefetch.mockClear();
    mockResult = {
      data: [opening],
      isPending: false,
      isError: false,
      refetch: mockRefetch,
    };
  });

  it('shows the section title', () => {
    render(<JustOpenedSection packType="pack-1" />);

    expect(
      screen.getByText(strings('collectibles.pack_detail.just_opened')),
    ).toBeOnTheScreen();
  });

  it('shows the latest pulls', () => {
    render(<JustOpenedSection packType="pack-1" />);

    expect(
      screen.getByTestId(collectiblesTestIds.cardListItem(opening.card.cardId)),
    ).toBeOnTheScreen();
  });

  it('shows the latest pulls from a paginated response', () => {
    mockResult = { ...mockResult, data: { items: [opening] } };
    render(<JustOpenedSection packType="pack-1" />);

    expect(
      screen.getByTestId(collectiblesTestIds.cardListItem(opening.card.cardId)),
    ).toBeOnTheScreen();
  });

  it('shows skeleton tiles while loading', () => {
    mockResult = { ...mockResult, data: undefined, isPending: true };
    render(<JustOpenedSection packType="pack-1" />);

    expect(
      screen.getByTestId(collectiblesTestIds.packDetailJustOpenedSkeleton),
    ).toBeOnTheScreen();
  });

  it('shows the empty message when there are no pulls', () => {
    mockResult = { ...mockResult, data: [] };
    render(<JustOpenedSection packType="pack-1" />);

    expect(
      screen.getByText(strings('collectibles.pack_detail.no_cards')),
    ).toBeOnTheScreen();
  });

  it('shows the error message when pulls fail to load', () => {
    mockResult = { ...mockResult, data: undefined, isError: true };
    render(<JustOpenedSection packType="pack-1" />);

    expect(
      screen.getByText(strings('collectibles.pack_detail.cards_error')),
    ).toBeOnTheScreen();
  });

  it('refetches when retry is pressed', () => {
    mockResult = { ...mockResult, data: undefined, isError: true };
    render(<JustOpenedSection packType="pack-1" />);

    fireEvent.press(
      screen.getByText(strings('collectibles.pack_detail.retry')),
    );

    expect(mockRefetch).toHaveBeenCalled();
  });
});
