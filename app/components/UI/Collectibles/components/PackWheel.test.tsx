import React from 'react';
import { screen } from '@testing-library/react-native';
import renderWithProvider from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import { mockPopularPacks } from '#app/components/UI/Collectibles/mocks/popularPacks';
import { selectPopularPacks } from '#app/components/UI/Collectibles/queries/popularPacks';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { PackWheel } from '#app/components/UI/Collectibles/components/PackWheel';

let mockQuery: { data?: unknown };

jest.mock('#app/components/UI/Collectibles/hooks/usePopularPacks', () => ({
  usePopularPacks: () => mockQuery,
}));

describe('PackWheel', () => {
  it('shows the skeleton and a disabled open button while loading', () => {
    mockQuery = { data: undefined };

    renderWithProvider(<PackWheel />);

    expect(
      screen.getByTestId(collectiblesTestIds.wheelSkeleton),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.wheelOpenButton),
    ).toBeDisabled();
    expect(screen.queryByTestId(collectiblesTestIds.wheel)).toBeNull();
  });

  it('shows the skeleton when no pack is available', () => {
    mockQuery = { data: [] };

    renderWithProvider(<PackWheel />);

    expect(
      screen.getByTestId(collectiblesTestIds.wheelSkeleton),
    ).toBeOnTheScreen();
  });

  it('focuses the first pack with its category, tier and price', () => {
    const packs = selectPopularPacks(mockPopularPacks);
    const [first] = packs;
    mockQuery = { data: packs };

    renderWithProvider(<PackWheel />);

    expect(screen.getByTestId(collectiblesTestIds.wheel)).toBeOnTheScreen();
    expect(screen.getByTestId(collectiblesTestIds.wheelName)).toHaveTextContent(
      first.name,
    );
    expect(screen.getByTestId(collectiblesTestIds.wheelMeta)).toHaveTextContent(
      strings('collectibles.wheel.category_tier', {
        category: first.category,
        tier: first.tier,
      }),
    );
    expect(
      screen.getByText(
        strings('collectibles.packs.open_price', {
          price: getFormatters().formatCurrency(first.priceUsd, 'USD'),
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.wheelPack(first.code)),
    ).toBeOnTheScreen();
  });

  it('shows the artwork fallback for a pack without art', () => {
    const packs = selectPopularPacks(mockPopularPacks);
    const [first] = packs;
    mockQuery = { data: packs };

    renderWithProvider(<PackWheel />);

    expect(
      screen.getByTestId(collectiblesTestIds.wheelPackArtFallback(first.code)),
    ).toBeOnTheScreen();
  });
});

describe('selectPopularPacks', () => {
  it('drops closed and unpriced packs and keeps the top 10 in order', () => {
    const codes = selectPopularPacks(mockPopularPacks).map((pack) => pack.code);

    expect(codes).toEqual([
      'lorem-1',
      'lorem-2',
      'lorem-4',
      'lorem-5',
      'lorem-7',
      'lorem-8',
      'lorem-9',
      'lorem-10',
      'lorem-11',
      'lorem-12',
    ]);
  });
});
