import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import Routes from '#app/constants/navigation/Routes';
import renderWithProvider from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { collectorCryptUrl } from '#app/components/UI/Collectibles/Collectibles.constants';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import { mockPopularPacks } from '#app/components/UI/Collectibles/mocks/popularPacks';
import { selectPopularPacks } from '#app/components/UI/Collectibles/queries/popularPacks';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { PackCarousel } from '#app/components/UI/Collectibles/components/PackCarousel';

let mockQuery: { data?: unknown };
const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('#app/components/UI/Collectibles/hooks/usePopularPacks', () => ({
  usePopularPacks: () => mockQuery,
}));

jest.mock('#app/hooks/useNetworkTier', () => ({
  useNetworkTier: () => 'WIFI',
}));

jest.mock('#app/util/deviceCapability', () => ({
  getHardwareTier: () => 'LOW',
}));

describe('PackCarousel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders nothing while loading', () => {
    mockQuery = { data: undefined };

    renderWithProvider(<PackCarousel />);

    expect(screen.queryByTestId(collectiblesTestIds.packCarousel)).toBeNull();
  });

  it('renders nothing when no pack is available', () => {
    mockQuery = { data: [] };

    renderWithProvider(<PackCarousel />);

    expect(screen.queryByTestId(collectiblesTestIds.packCarousel)).toBeNull();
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

  it('opens Collector Crypt in SimpleWebview when the provider link is pressed', () => {
    mockQuery = { data: selectPopularPacks(mockPopularPacks) };

    renderWithProvider(<PackCarousel />);

    fireEvent.press(
      screen.getByLabelText(strings('collectibles.carousel.provider')),
    );

    expect(mockNavigate).toHaveBeenCalledWith(Routes.WEBVIEW.MAIN, {
      screen: Routes.WEBVIEW.SIMPLE,
      params: {
        url: collectorCryptUrl,
        title: strings('collectibles.carousel.provider'),
      },
    });
  });
});

describe('selectPopularPacks', () => {
  it('drops closed and unpriced packs and keeps the top 10 in order', () => {
    const codes = selectPopularPacks(mockPopularPacks).map((pack) => pack.code);

    expect(codes).toEqual([
      'pack_partner:pokemon_25',
      'pack_partner:onepiece_50',
      'pack_partner:pokemon_50',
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
