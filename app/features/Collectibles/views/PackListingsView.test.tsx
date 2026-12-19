import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { fireEvent, screen, within } from '@testing-library/react-native';
import renderWithProvider from '#app/util/test/renderWithProvider';
import { getFormatters } from '#app/components/hooks/useFormatters';
import { strings } from '../../../../locales/i18n';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import { collectiblesRoutes } from '#app/features/Collectibles/navigation';
import { createPackTypeItem } from '#app/features/Collectibles/testUtils/packPartnerFixtures';
import { buildPacksCatalog } from '#app/features/Collectibles/utils/packsCatalog';
import { PackListingsView } from '#app/features/Collectibles/views/PackListingsView';

let mockCatalog: ReturnType<typeof buildPacksCatalog> & {
  isLoading: boolean;
  isError?: boolean;
};
const mockUsePackType = jest.fn();
const mockNavigate = jest.fn();

jest.mock(
  '#app/features/Collectibles/hooks/collectibles-api/usePackType',
  () => ({
    usePackType: (packType: string) => mockUsePackType(packType),
  }),
);

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('#app/features/Collectibles/hooks/usePacksCatalog', () => ({
  usePacksCatalog: () => mockCatalog,
}));

function item(
  packType: string,
  price: string,
  categoryId: string,
  availableCount?: number,
) {
  return createPackTypeItem({
    packType,
    price,
    categoryId,
    availableCount,
    imageUrl: `https://example.com/${packType}.webp`,
  });
}

const items = [
  item('pokemon-25', '25000000', 'pokemon'),
  item('one-piece-25', '25000000', 'one-piece'),
  item('pokemon-50', '50000000', 'pokemon'),
  item('watches-10', '10000000', 'watches'),
  item('pokemon-5', '5000000', 'pokemon'),
  item('riftbound-20', '20000000', 'riftbound', 0),
];

const categories = [
  { id: 'pokemon', name: 'Pokémon', sortOrder: 1 },
  { id: 'one-piece', name: 'One Piece', sortOrder: 2 },
  { id: 'watches', name: 'Watches', sortOrder: 3 },
];

function loadedCatalog() {
  return { ...buildPacksCatalog(items, categories), isLoading: false };
}

function catalogWithoutWatches() {
  return {
    ...buildPacksCatalog(
      items.filter(({ pack }) => pack.categoryId !== 'watches'),
      categories.filter(({ id }) => id !== 'watches'),
    ),
    isLoading: false,
  };
}

function shownPackCodes() {
  const grid = screen.getByTestId(collectiblesTestIds.packsGrid);
  return within(grid)
    .queryAllByTestId(/^collectibles-packs-tile-(?!detail-|buy-|art-)/)
    .map((tile) => tile.props.testID.replace('collectibles-packs-tile-', ''));
}

describe('PackListingsView', () => {
  beforeEach(() => {
    mockCatalog = loadedCatalog();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the packs layout', () => {
    renderWithProvider(<PackListingsView />);

    expect(
      screen.getByLabelText(strings('collectibles.filter_and_sort.title')),
    ).toBeOnTheScreen();
    expect(
      within(
        screen.getByLabelText(strings('collectibles.packs.categories')),
      ).getByRole('button', { name: strings('collectibles.packs.all') }),
    ).toBeOnTheScreen();
    expect(screen.getByTestId(collectiblesTestIds.packsGrid)).toBeOnTheScreen();
  });

  it('opens the buy sheet from a pack price button', async () => {
    mockUsePackType.mockReturnValue({ data: undefined, isPending: true });
    renderWithProvider(<PackListingsView />);

    fireEvent.press(
      within(
        screen.getByTestId(collectiblesTestIds.packsTile('pokemon-25')),
      ).getByRole('button', {
        name: strings('collectibles.packs.open_pack_price', {
          name: 'Elite Pokemon Pack',
          price: getFormatters().formatCurrency(25, 'USD', {
            maximumFractionDigits: 0,
          }),
        }),
      }),
    );

    expect(
      await screen.findByTestId(collectiblesTestIds.buySheetSkeleton),
    ).toBeOnTheScreen();
    expect(mockUsePackType).toHaveBeenCalledWith('pokemon-25');
  });

  it('opens the pack details from a pack tile', () => {
    renderWithProvider(<PackListingsView />);

    fireEvent.press(
      within(
        screen.getByTestId(collectiblesTestIds.packsTile('pokemon-25')),
      ).getByRole('button', { name: /^Elite Pokemon Pack/ }),
    );

    expect(mockNavigate).toHaveBeenCalledWith(collectiblesRoutes.packDetail, {
      packType: 'pokemon-25',
    });
  });

  it('reads pack count and "Lowest price" by default', () => {
    renderWithProvider(<PackListingsView />);

    expect(
      screen.getByText(
        strings('collectibles.packs.filter_sort', {
          filter: strings('collectibles.packs.pack_count', {
            count: mockCatalog.packs.length,
          }),
          sort: strings('collectibles.packs.lowest_price'),
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('selects "All" by default', () => {
    renderWithProvider(<PackListingsView />);

    expect(
      within(
        screen.getByLabelText(strings('collectibles.packs.categories')),
      ).getByRole('button', { name: strings('collectibles.packs.all') }),
    ).toBeSelected();
  });

  it('shows every open pack by default', () => {
    renderWithProvider(<PackListingsView />);

    expect(shownPackCodes()).toEqual(mockCatalog.packs.map(({ code }) => code));
    expect(shownPackCodes()).not.toContain('riftbound-20');
  });

  it('shows only the packs of the tapped category', () => {
    renderWithProvider(<PackListingsView />);

    fireEvent.press(screen.getByRole('button', { name: 'Pokémon' }));

    expect(shownPackCodes()).toEqual(['pokemon-5', 'pokemon-25', 'pokemon-50']);
  });

  it('shows every pack again after tapping "All"', () => {
    renderWithProvider(<PackListingsView />);
    fireEvent.press(screen.getByRole('button', { name: 'Pokémon' }));

    fireEvent.press(
      within(
        screen.getByLabelText(strings('collectibles.packs.categories')),
      ).getByRole('button', { name: strings('collectibles.packs.all') }),
    );

    expect(shownPackCodes()).toHaveLength(mockCatalog.packs.length);
  });

  it('falls back to "All" when the selected category is removed from the API menu', () => {
    const { rerender } = renderWithProvider(<PackListingsView />);
    fireEvent.press(screen.getByRole('button', { name: 'Watches' }));

    mockCatalog = catalogWithoutWatches();
    rerender(<PackListingsView />);

    expect(
      screen.queryByRole('button', { name: 'Watches' }),
    ).not.toBeOnTheScreen();
    expect(
      within(
        screen.getByLabelText(strings('collectibles.packs.categories')),
      ).getByRole('button', { name: strings('collectibles.packs.all') }),
    ).toBeSelected();
    expect(shownPackCodes()).toHaveLength(mockCatalog.packs.length);
  });

  it('keeps the selected category with an empty grid when its last pack sells out and the API menu still includes it', () => {
    const { rerender } = renderWithProvider(<PackListingsView />);
    fireEvent.press(screen.getByRole('button', { name: 'Watches' }));

    mockCatalog = {
      ...buildPacksCatalog(
        items.map((entry) =>
          entry.pack.categoryId === 'watches'
            ? { ...entry, pack: { ...entry.pack, availableCount: 0 } }
            : entry,
        ),
        categories,
      ),
      isLoading: false,
    };
    rerender(<PackListingsView />);

    expect(screen.getByRole('button', { name: 'Watches' })).toBeSelected();
    expect(shownPackCodes()).toEqual([]);
  });

  it('shows skeletons while loading', () => {
    mockCatalog = { packs: [], categories: [], isLoading: true };
    renderWithProvider(<PackListingsView />);

    expect(
      screen.getByTestId(collectiblesTestIds.packsSkeleton),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(collectiblesTestIds.packsGrid),
    ).not.toBeOnTheScreen();
  });

  it('announces the placeholder when no pack is available', () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(jest.fn());
    mockCatalog = { packs: [], categories: [], isLoading: false };
    renderWithProvider(<PackListingsView />);

    expect(announce).toHaveBeenCalledWith(strings('collectibles.packs.empty'));
  });

  it('shows the placeholder when no pack is available', () => {
    jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(jest.fn());
    mockCatalog = { packs: [], categories: [], isLoading: false };
    renderWithProvider(<PackListingsView />);

    expect(
      screen.getByTestId(collectiblesTestIds.packsEmpty),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('collectibles.packs.empty')),
    ).toBeOnTheScreen();
  });

  it('shows the catalogue error message when loading fails', () => {
    mockCatalog = {
      packs: [],
      categories: [],
      isLoading: false,
      isError: true,
    };
    renderWithProvider(<PackListingsView />);

    expect(
      screen.getByText(strings('collectibles.packs.error')),
    ).toBeOnTheScreen();
  });
});
