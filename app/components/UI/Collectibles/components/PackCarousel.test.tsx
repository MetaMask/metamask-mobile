import React from 'react';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Carousel } from 'react-native-reanimated-carousel';
import Routes from '#app/constants/navigation/Routes';
import renderWithProvider from '#app/util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { collectorCryptUrl } from '#app/components/UI/Collectibles/Collectibles.constants';
import { collectiblesTestIds } from '#app/components/UI/Collectibles/Collectibles.testIds';
import type { HomePack } from '#app/components/UI/Collectibles/types/packs';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { createPackTypeItem } from '#app/components/UI/Collectibles/testUtils/packPartnerFixtures';
import { homePackFrom } from '#app/components/UI/Collectibles/utils/packTypes';
import { PackCarousel } from '#app/components/UI/Collectibles/components/PackCarousel';
import { collectiblesRoutes } from '#app/components/UI/Collectibles/routeNames';

let mockQuery: { data?: HomePack[] };
const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
  useRoute: () => ({ params: undefined }),
}));

jest.mock('#app/components/UI/Collectibles/hooks/useHomePacks', () => ({
  useHomePacks: () => mockQuery,
}));

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/usePackType',
  () => ({
    usePackType: () => ({ data: undefined, isPending: true }),
  }),
);

jest.mock('#app/hooks/useNetworkTier', () => ({
  useNetworkTier: () => 'WIFI',
}));

jest.mock('#app/util/deviceCapability', () => ({
  getHardwareTier: () => 'LOW',
}));

// react-native-reanimated-carousel 5.2.2 ships worklets compiled by an older
// plugin whose `__closure` is an object, which reanimated 4.7.1 cannot spread
// at runtime. Render the items directly so tests exercise PackCarousel's own
// logic instead of the library's gesture internals.
jest.mock('react-native-reanimated-carousel', () => {
  const ReactMock = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const MockCarousel = ReactMock.forwardRef(
    (props: {
      data?: unknown[];
      renderItem?: (info: {
        item: unknown;
        index: number;
      }) => React.ReactElement | null;
      testID?: string;
    }) =>
      ReactMock.createElement(
        View,
        { testID: props.testID },
        (props.data ?? []).map(
          (item, index) => props.renderItem?.({ item, index }) ?? null,
        ),
      ),
  );
  return { __esModule: true, Carousel: MockCarousel };
});

const mockHomePacks = [
  { packType: 'pokemon-25', name: 'Pokémon 25', price: '25000000' },
  { packType: 'pokemon-50', name: 'Pokémon 50', price: '50000000' },
  { packType: 'one-piece-50', name: 'One Piece 50', price: '50000000' },
].map((pack) =>
  homePackFrom(
    createPackTypeItem({
      ...pack,
      imageUrl: `https://example.com/${pack.packType}.webp`,
    }),
  ),
);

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

  it('focuses the first pack with its category and price', () => {
    const [first] = mockHomePacks;
    mockQuery = { data: mockHomePacks };

    renderWithProvider(<PackCarousel />);

    expect(
      screen.getByTestId(collectiblesTestIds.packCarousel),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(collectiblesTestIds.packCarouselName),
    ).toHaveTextContent(first.name);
    expect(
      screen.getByTestId(collectiblesTestIds.packCarouselMeta),
    ).toHaveTextContent(first.subtitle);
    expect(
      screen.getByText(
        strings('collectibles.packs.open_price', {
          price: getFormatters().formatCurrency(first.priceUsd, 'USD', {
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

  it('renders an artwork fallback for a pack without art', () => {
    const pack = { ...mockHomePacks[0], imageUrl: undefined };
    mockQuery = { data: [pack] };

    renderWithProvider(<PackCarousel />);

    expect(
      screen.getByTestId(
        collectiblesTestIds.packCarouselPackArtFallback(pack.code),
      ),
    ).toBeOnTheScreen();
  });

  it('keeps the selected pack when a refetch reorders the packs', () => {
    const [first, second, third] = mockHomePacks;
    mockQuery = { data: mockHomePacks };
    const { rerender, UNSAFE_getByType } = renderWithProvider(<PackCarousel />);

    act(() => {
      UNSAFE_getByType(Carousel).props.onSnapToItem(1);
    });
    mockQuery = { data: [second, first, third] };
    rerender(<PackCarousel />);

    expect(
      screen.getByTestId(collectiblesTestIds.packCarouselName),
    ).toHaveTextContent(second.name);
    expect(
      screen.getByTestId(collectiblesTestIds.packCarouselPack(second.code)),
    ).toBeSelected();
  });

  it('opens the pack detail when the focused pack is pressed', () => {
    const [first] = mockHomePacks;
    mockQuery = { data: mockHomePacks };

    renderWithProvider(<PackCarousel />);

    fireEvent.press(
      screen.getByTestId(collectiblesTestIds.packCarouselPack(first.code)),
    );

    expect(mockNavigate).toHaveBeenCalledWith(collectiblesRoutes.packDetail, {
      packType: first.code,
    });
  });

  it('opens Collector Crypt in SimpleWebview when the provider link is pressed', () => {
    mockQuery = { data: mockHomePacks };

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
