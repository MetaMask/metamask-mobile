import React from 'react';
import { screen } from '@testing-library/react-native';
import renderWithProvider from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import { mockPopularPacks } from '#app/components/UI/Collectibles/mocks/popularPacks';
import { selectPopularPacks } from '#app/components/UI/Collectibles/queries/popularPacks';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { PackCarousel } from '#app/components/UI/Collectibles/components/PackCarousel';

let mockQuery: { data?: unknown };

jest.mock('#app/components/UI/Collectibles/hooks/usePopularPacks', () => ({
  usePopularPacks: () => mockQuery,
}));

describe('PackCarousel', () => {
  it('shows the skeleton and a disabled open button while loading', () => {
    mockQuery = { data: undefined };

    renderWithProvider(<PackCarousel />);

    expect(
      screen.getByTestId(collectiblesTestIds.packCarouselSkeleton),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.packCarouselOpenButton),
    ).toBeDisabled();
    expect(screen.queryByTestId(collectiblesTestIds.packCarousel)).toBeNull();
  });

  it('shows the skeleton when no pack is available', () => {
    mockQuery = { data: [] };

    renderWithProvider(<PackCarousel />);

    expect(
      screen.getByTestId(collectiblesTestIds.packCarouselSkeleton),
    ).toBeOnTheScreen();
  });

  it('focuses the first pack with its category, tier and price', () => {
    const packs = selectPopularPacks(mockPopularPacks);
    const [first] = packs;
    mockQuery = { data: packs };

    renderWithProvider(<PackCarousel />);

    expect(
      screen.getByTestId(collectiblesTestIds.packCarousel),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.packCarouselName),
    ).toHaveTextContent(first.name);
    expect(
      screen.getByTestId(collectiblesTestIds.packCarouselMeta),
    ).toHaveTextContent(
      strings('collectibles.carousel.category_tier', {
        category: first.category,
        tier: first.tier,
      }),
    );
    expect(
      screen.getByText(
        strings('collectibles.packs.open_price', {
          price: getFormatters().formatCurrency(first.priceUsd, 'USD', {
            minimumFractionDigits: 0,
            maximumFractionDigits: 0,
          }),
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.packCarouselPack(first.code)),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.packCarouselPackArt(first.code)),
    ).toBeOnTheScreen();
  });

  it('does not render an artwork fallback for a pack without art', () => {
    const pack = mockPopularPacks.find(({ code }) => code === 'lorem-12');
    if (!pack) {
      throw new Error('Expected a popular pack without artwork');
    }
    mockQuery = { data: [pack] };

    renderWithProvider(<PackCarousel />);

    expect(
      screen.queryByTestId(
        collectiblesTestIds.packCarouselPackArtFallback(pack.code),
      ),
    ).toBeNull();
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
