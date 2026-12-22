/**
 * Component view tests for PerpsMarketListView.
 * State-driven via Redux (initialStatePerps); no hook/selector mocks.
 * Covers bug regression 7.64: market list renders with default state and shows all categories when data includes them.
 * Run with: yarn jest -c jest.config.view.js PerpsMarketListView.view.test
 */
import '../../../../../../tests/component-view/mocks';
import {
  act,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react-native';
import { renderPerpsMarketListView } from '../../../../../../tests/component-view/renderers/perpsViewRenderer';
import { withLighterBuildEnabled } from '../../../../../../tests/component-view/helpers/perpsViewTestHelpers';
import { perpsTwoExchangeState } from '../../../../../../tests/component-view/presets/perpsTwoExchangePresets';
import { strings } from '../../../../../../locales/i18n';
import {
  PerpsMarketListViewSelectorsIDs,
  getPerpsMarketRowItemSelector,
  PerpsProviderLogosSelectorsIDs,
  PerpsRecentlyViewedRailSelectorsIDs,
} from '../../Perps.testIds';
import { PerpsExchangeFilterSheetSelectorsIDs } from '../../components/PerpsExchangeFilterSheet/PerpsExchangeFilterSheet';
import { PERPS_SHOW_FULL_ASSET_NAMES_FLAG_KEY } from '../../selectors/featureFlags';
import { PerpsMarketData, PerpsProviderType } from '@metamask/perps-controller';

/** Crypto market (no HIP-3): counted in marketCounts.crypto */
const cryptoMarket: PerpsMarketData = {
  symbol: 'BTC',
  name: 'Bitcoin',
  maxLeverage: '50x',
  price: '$50,000',
  change24h: '$0',
  change24hPercent: '0%',
  volume: '$1M',
  openInterest: '$500K',
};

/** Commodity market (HIP-3): counted in marketCounts.commodities so "Commodities" badge appears */
const commodityMarket: PerpsMarketData = {
  symbol: 'XAU',
  name: 'Gold',
  maxLeverage: '25x',
  price: '$2,000',
  change24h: '$0',
  change24hPercent: '0%',
  volume: '$500K',
  openInterest: '$250K',
  marketType: 'commodity',
  isHip3: true,
};

/** Stock market (HIP-3): counted in marketCounts.stocks so "Stocks" badge appears */
const stockMarket: PerpsMarketData = {
  symbol: 'AAPL',
  name: 'Apple',
  maxLeverage: '10x',
  price: '$180',
  change24h: '$0',
  change24hPercent: '0%',
  volume: '$200M',
  openInterest: '$50M',
  marketType: 'stock',
  isHip3: true,
};

/** Forex market (HIP-3): counted in marketCounts.forex so "Forex" badge appears */
const forexMarket: PerpsMarketData = {
  symbol: 'EUR',
  name: 'Euro',
  maxLeverage: '20x',
  price: '$1.09',
  change24h: '$0',
  change24hPercent: '0%',
  volume: '$5B',
  openInterest: '$1B',
  marketType: 'forex',
  isHip3: true,
};

const marketDataWithCategories = [cryptoMarket, commodityMarket];

describe('PerpsMarketListView', () => {
  describe('Bug regression: 25571', () => {
    it('renders market list header and list with default state (no category filtering)', async () => {
      renderPerpsMarketListView();

      expect(await screen.findByText('Markets')).toBeOnTheScreen();
    });

    it('shows Crypto and Commodities category badges when market data includes both types', async () => {
      renderPerpsMarketListView({
        streamOverrides: { marketData: marketDataWithCategories },
      });

      expect(await screen.findByText('Markets')).toBeOnTheScreen();

      const sortFiltersId = PerpsMarketListViewSelectorsIDs.SORT_FILTERS;
      const cryptoBadge = screen.getByTestId(
        `${sortFiltersId}-categories-crypto`,
      );
      const commoditiesBadge = screen.getByTestId(
        `${sortFiltersId}-categories-commodity`,
      );
      expect(cryptoBadge).toBeOnTheScreen();
      expect(commoditiesBadge).toBeOnTheScreen();

      fireEvent.press(cryptoBadge);
      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).toHaveTextContent('BTC');
        expect(
          screen.queryByTestId(getPerpsMarketRowItemSelector.assetLabel('XAU')),
        ).not.toBeOnTheScreen();
      });

      fireEvent.press(commoditiesBadge);
      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('XAU')),
        ).toHaveTextContent('XAU');
        expect(
          screen.queryByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).not.toBeOnTheScreen();
      });
    });

    it('shows the search empty state when search matches nothing and no category filter is active', async () => {
      renderPerpsMarketListView({
        streamOverrides: { marketData: marketDataWithCategories },
      });

      const searchInput = await screen.findByTestId(
        PerpsMarketListViewSelectorsIDs.SEARCH_BAR,
      );
      fireEvent.changeText(searchInput, 'ZZZ-NOT-FOUND');

      await waitFor(() => {
        expect(
          screen.getByText(
            strings('perps.no_tokens_found_description', {
              searchQuery: 'ZZZ-NOT-FOUND',
            }),
          ),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).not.toBeOnTheScreen();
        expect(
          screen.queryByTestId(getPerpsMarketRowItemSelector.assetLabel('XAU')),
        ).not.toBeOnTheScreen();
      });
    });

    it('shows the filter-aware empty state when search matches nothing and a category filter is active', async () => {
      renderPerpsMarketListView({
        streamOverrides: { marketData: marketDataWithCategories },
        initialParams: { defaultMarketTypeFilter: 'commodity' },
      });

      const searchInput = await screen.findByTestId(
        PerpsMarketListViewSelectorsIDs.SEARCH_BAR,
      );
      fireEvent.changeText(searchInput, 'ZZZ-NOT-FOUND');

      await waitFor(() => {
        expect(
          screen.getByText(
            strings('perps.no_markets_search_description', {
              searchQuery: 'ZZZ-NOT-FOUND',
            }),
          ),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).not.toBeOnTheScreen();
        expect(
          screen.queryByTestId(getPerpsMarketRowItemSelector.assetLabel('XAU')),
        ).not.toBeOnTheScreen();
      });
    });

    it('shows empty watchlist state when view starts in watchlist-only mode with no favorites', async () => {
      renderPerpsMarketListView({
        initialParams: { showWatchlistOnly: true },
        streamOverrides: { marketData: marketDataWithCategories },
      });

      expect(
        await screen.findByTestId('perps-watchlist-suggested-section'),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId('perps-watchlist-suggested-header'),
      ).not.toBeOnTheScreen();
    });
  });

  describe('Persisted market category', () => {
    it('persists the selected category to settings', async () => {
      const { store } = renderPerpsMarketListView({
        streamOverrides: { marketData: marketDataWithCategories },
      });

      const cryptoBadge = await screen.findByTestId(
        `${PerpsMarketListViewSelectorsIDs.SORT_FILTERS}-categories-crypto`,
      );
      fireEvent.press(cryptoBadge);

      await waitFor(() => {
        expect(
          store.getState().settings.perpsMarketListPreferences.marketTypeFilter,
        ).toBe('crypto');
      });
    });

    it('restores the last selected category from settings', async () => {
      renderPerpsMarketListView({
        streamOverrides: { marketData: marketDataWithCategories },
        overrides: {
          settings: {
            perpsMarketListPreferences: {
              marketTypeFilter: 'commodity',
              showFavoritesOnly: false,
            },
          },
        },
      });

      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('XAU')),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).not.toBeOnTheScreen();
      });
    });
  });

  describe('Full asset names feature flag', () => {
    it('shows ticker symbols on the asset label by default (flag off)', async () => {
      renderPerpsMarketListView({
        streamOverrides: { marketData: marketDataWithCategories },
      });

      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).toHaveTextContent('BTC');
        expect(
          screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('XAU')),
        ).toHaveTextContent('XAU');
      });
      expect(screen.queryByText('Bitcoin')).not.toBeOnTheScreen();
      expect(screen.queryByText('Gold')).not.toBeOnTheScreen();
    });

    it('shows full asset names on the asset label when perpsShowFullAssetNames is enabled', async () => {
      renderPerpsMarketListView({
        streamOverrides: { marketData: marketDataWithCategories },
        overrides: {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  [PERPS_SHOW_FULL_ASSET_NAMES_FLAG_KEY]: {
                    enabled: true,
                    minimumVersion: '0.0.0',
                  },
                },
              },
            },
          },
        },
      });

      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).toHaveTextContent('Bitcoin');
        expect(
          screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('XAU')),
        ).toHaveTextContent('Gold');
      });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // HIP3 market category filters
  // ─────────────────────────────────────────────────────────────────────────

  describe('HIP3 market category filters', () => {
    it('stock tab shows only stock markets and hides all other categories', async () => {
      // Arrange – seed crypto + stock
      renderPerpsMarketListView({
        streamOverrides: { marketData: [cryptoMarket, stockMarket] },
      });

      await screen.findByText('Markets');

      const sortFiltersId = PerpsMarketListViewSelectorsIDs.SORT_FILTERS;
      const stockBadge = screen.getByTestId(
        `${sortFiltersId}-categories-stock`,
      );
      expect(stockBadge).toBeOnTheScreen();

      // Act – select the stock category
      fireEvent.press(stockBadge);

      // Assert – only AAPL visible; BTC is hidden
      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('AAPL')),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).not.toBeOnTheScreen();
      });
    });

    it('forex tab shows only forex markets and hides all other categories', async () => {
      // Arrange – seed crypto + commodity + forex
      renderPerpsMarketListView({
        streamOverrides: {
          marketData: [cryptoMarket, commodityMarket, forexMarket],
        },
      });

      await screen.findByText('Markets');

      const sortFiltersId = PerpsMarketListViewSelectorsIDs.SORT_FILTERS;
      const forexBadge = screen.getByTestId(
        `${sortFiltersId}-categories-forex`,
      );
      expect(forexBadge).toBeOnTheScreen();

      // Act – select the forex category
      fireEvent.press(forexBadge);

      // Assert – only EUR visible; BTC and XAU are hidden
      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('EUR')),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).not.toBeOnTheScreen();
        expect(
          screen.queryByTestId(getPerpsMarketRowItemSelector.assetLabel('XAU')),
        ).not.toBeOnTheScreen();
      });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Filter + search compound state
  // ─────────────────────────────────────────────────────────────────────────

  describe('Filter + search compound state', () => {
    it('search within an active stock filter scopes results to matching stocks; cross-category search shows filter-aware empty state', async () => {
      // Arrange – seed crypto + stock so the stock badge appears
      renderPerpsMarketListView({
        streamOverrides: { marketData: [cryptoMarket, stockMarket] },
      });

      await screen.findByText('Markets');
      const sortFiltersId = PerpsMarketListViewSelectorsIDs.SORT_FILTERS;

      // Apply the stock filter first
      fireEvent.press(screen.getByTestId(`${sortFiltersId}-categories-stock`));
      await waitFor(() => {
        expect(
          screen.queryByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).not.toBeOnTheScreen();
      });

      const searchInput = screen.getByTestId(
        PerpsMarketListViewSelectorsIDs.SEARCH_BAR,
      );

      // Searching for the stock market name keeps AAPL visible
      fireEvent.changeText(searchInput, 'AAPL');
      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('AAPL')),
        ).toBeOnTheScreen();
      });

      // Searching for a crypto symbol while stock filter is active: BTC is in the data
      // but the stock filter gates it — the filter-aware empty state must appear, not BTC
      fireEvent.changeText(searchInput, 'BTC');
      await waitFor(() => {
        expect(
          screen.getByText(
            strings('perps.no_markets_search_description', {
              searchQuery: 'BTC',
            }),
          ),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).not.toBeOnTheScreen();
      });
    });

    it('filter-only empty state appears when stream removes all markets for the active category; CTA resets filter', async () => {
      // Arrange – start with crypto + stock so the stock badge is visible
      const { stream } = renderPerpsMarketListView({
        streamOverrides: { marketData: [cryptoMarket, stockMarket] },
      });

      await screen.findByText('Markets');
      const sortFiltersId = PerpsMarketListViewSelectorsIDs.SORT_FILTERS;

      // Apply the stock filter and verify AAPL is shown
      fireEvent.press(screen.getByTestId(`${sortFiltersId}-categories-stock`));
      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('AAPL')),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).not.toBeOnTheScreen();
      });

      // Act – stream removes the stock market; only crypto remains
      act(() => {
        stream.emitMarketData([cryptoMarket]);
      });

      // Assert – filter-only empty state container appears (no search term active)
      await waitFor(() => {
        expect(
          screen.getByTestId(PerpsMarketListViewSelectorsIDs.NO_RESULTS_FILTER),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(
            getPerpsMarketRowItemSelector.assetLabel('AAPL'),
          ),
        ).not.toBeOnTheScreen();
      });

      // Act – press the CTA to clear the active filter
      fireEvent.press(
        screen.getByTestId(PerpsMarketListViewSelectorsIDs.EMPTY_STATE_CTA),
      );

      // Assert – filter resets; the crypto market reappears and the empty state is gone
      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(
            PerpsMarketListViewSelectorsIDs.NO_RESULTS_FILTER,
          ),
        ).not.toBeOnTheScreen();
      });
    });

    it('markets added by stream while a category filter is active appear only if they match the active category', async () => {
      // Arrange – start with crypto + one stock market; apply the stock filter
      const { stream } = renderPerpsMarketListView({
        streamOverrides: { marketData: [cryptoMarket, stockMarket] },
      });

      await screen.findByText('Markets');
      const sortFiltersId = PerpsMarketListViewSelectorsIDs.SORT_FILTERS;

      fireEvent.press(
        await screen.findByTestId(`${sortFiltersId}-categories-stock`),
      );
      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('AAPL')),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).not.toBeOnTheScreen();
      });

      // Prepare a second stock market and an extra crypto market
      const tslaMarket: PerpsMarketData = {
        symbol: 'TSLA',
        name: 'Tesla',
        maxLeverage: '10x',
        price: '$220',
        change24h: '$0',
        change24hPercent: '0%',
        volume: '$100M',
        openInterest: '$30M',
        marketType: 'stock',
        isHip3: true,
      };
      const ethMarket: PerpsMarketData = {
        symbol: 'ETH',
        name: 'Ethereum',
        maxLeverage: '50x',
        price: '$2,500',
        change24h: '$0',
        change24hPercent: '0%',
        volume: '$500M',
        openInterest: '$200M',
      };

      // Act – stream delivers additional markets from different categories
      act(() => {
        stream.emitMarketData([
          cryptoMarket,
          stockMarket,
          tslaMarket,
          ethMarket,
        ]);
      });

      // Assert – the new stock market appears; the extra crypto does not
      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('TSLA')),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(getPerpsMarketRowItemSelector.assetLabel('ETH')),
        ).not.toBeOnTheScreen();
      });
      // Original stock market remains visible
      expect(
        screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('AAPL')),
      ).toBeOnTheScreen();
    });
  });
});

/**
 * Opens the exchange filter sheet, deselects the given venues and saves. The
 * filter is local to the list and starts on every venue, so this is the only
 * way to narrow it.
 */
const deselectVenues = async (...venues: PerpsProviderType[]) => {
  const sortFiltersId = PerpsMarketListViewSelectorsIDs.SORT_FILTERS;
  const [trigger] = await screen.findAllByTestId(
    `${sortFiltersId}-secondary-exchange-filter`,
  );
  fireEvent.press(trigger);
  for (const venue of venues) {
    fireEvent.press(
      await screen.findByTestId(
        `${PerpsExchangeFilterSheetSelectorsIDs.OPTION}-${venue}`,
      ),
    );
  }
  fireEvent.press(
    screen.getByTestId(PerpsExchangeFilterSheetSelectorsIDs.SAVE_BUTTON),
  );
};

describe('Exchange (venue) filter — TAT-4407', () => {
  describe('with two venues available', () => {
    withLighterBuildEnabled();

    interface VenueFilterCase {
      deselect: PerpsProviderType[];
      label: string;
      listed: string[];
      hidden: string[];
    }

    it.each<VenueFilterCase>([
      {
        deselect: ['lighter'],
        label: '1 exchange',
        listed: ['ETH'],
        hidden: ['BTC'],
      },
      {
        deselect: ['hyperliquid'],
        label: '1 exchange',
        listed: ['BTC'],
        hidden: ['ETH'],
      },
      {
        deselect: [],
        label: '2 exchanges',
        listed: ['ETH', 'BTC'],
        hidden: [],
      },
    ])(
      'renders $label and lists only the selected venues ($listed)',
      async ({ deselect, listed, hidden }) => {
        renderPerpsMarketListView(perpsTwoExchangeState('bothFunded'));

        const sortFiltersId = PerpsMarketListViewSelectorsIDs.SORT_FILTERS;
        // TAT-4511: the count itself is the exchange selector.
        await waitFor(() => {
          expect(
            screen.getAllByTestId(
              `${sortFiltersId}-secondary-exchange-filter-chevron`,
            ),
          ).not.toHaveLength(0);
        });

        if (deselect.length > 0) {
          await deselectVenues(...deselect);
        }

        // The list shows the selected venues' markets only: the preset has
        // ETH on Hyperliquid and BTC on Lighter.
        for (const symbol of listed) {
          await waitFor(() => {
            expect(
              screen.getByTestId(
                getPerpsMarketRowItemSelector.assetLabel(symbol),
              ),
            ).toBeOnTheScreen();
          });
        }
        for (const symbol of hidden) {
          await waitFor(() => {
            expect(
              screen.queryByTestId(
                getPerpsMarketRowItemSelector.assetLabel(symbol),
              ),
            ).not.toBeOnTheScreen();
          });
        }
      },
    );

    it('saves a venue selection from the sheet and drops the deselected venue rows', async () => {
      const twoExchange = perpsTwoExchangeState('bothFunded');
      renderPerpsMarketListView(twoExchange);

      const sortFiltersId = PerpsMarketListViewSelectorsIDs.SORT_FILTERS;

      // Both venues are listed before the filter changes.
      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('ETH')),
        ).toBeOnTheScreen();
        expect(
          screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).toBeOnTheScreen();
      });

      // Act — open the sheet, deselect Lighter, save.
      const [trigger] = screen.getAllByTestId(
        `${sortFiltersId}-secondary-exchange-filter`,
      );
      fireEvent.press(trigger);
      fireEvent.press(
        await screen.findByTestId(
          `${PerpsExchangeFilterSheetSelectorsIDs.OPTION}-lighter`,
        ),
      );
      fireEvent.press(
        screen.getByTestId(PerpsExchangeFilterSheetSelectorsIDs.SAVE_BUTTON),
      );

      // Assert — the count selector reads the saved selection (TAT-4511:
      // only the Hyperliquid mark remains next to the count) and the sheet
      // closes.
      await waitFor(() => {
        expect(
          screen.queryByTestId(
            `${PerpsExchangeFilterSheetSelectorsIDs.OPTION}-lighter`,
          ),
        ).not.toBeOnTheScreen();
      });
      const [countLogos] = screen.getAllByTestId(
        `${sortFiltersId}-secondary-provider-logos`,
      );
      expect(
        within(countLogos).getByTestId(
          PerpsProviderLogosSelectorsIDs.HYPERLIQUID,
        ),
      ).toBeOnTheScreen();
      expect(
        within(countLogos).queryByTestId(
          PerpsProviderLogosSelectorsIDs.LIGHTER,
        ),
      ).not.toBeOnTheScreen();

      // The Lighter-only market left the list; the Hyperliquid one stayed.
      await waitFor(() => {
        expect(
          screen.queryByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).not.toBeOnTheScreen();
      });
      expect(
        screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('ETH')),
      ).toBeOnTheScreen();
    });

    it('does not persist the venue selection: a remount starts on all venues', async () => {
      const twoExchange = perpsTwoExchangeState('bothFunded');
      const first = renderPerpsMarketListView(twoExchange);

      await deselectVenues('lighter');
      await waitFor(() => {
        expect(
          screen.queryByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).not.toBeOnTheScreen();
      });

      first.unmount();
      renderPerpsMarketListView(twoExchange);

      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
        ).toBeOnTheScreen();
      });
    });

    it('disables save when every option is deselected, keeping at least one venue', async () => {
      const twoExchange = perpsTwoExchangeState('bothFunded');
      renderPerpsMarketListView(twoExchange);

      const sortFiltersId = PerpsMarketListViewSelectorsIDs.SORT_FILTERS;
      const [trigger] = await screen.findAllByTestId(
        `${sortFiltersId}-secondary-exchange-filter`,
      );
      fireEvent.press(trigger);

      const saveButton = await screen.findByTestId(
        PerpsExchangeFilterSheetSelectorsIDs.SAVE_BUTTON,
      );
      expect(saveButton).not.toBeDisabled();

      // Act — deselect every option.
      fireEvent.press(
        screen.getByTestId(
          `${PerpsExchangeFilterSheetSelectorsIDs.OPTION}-lighter`,
        ),
      );
      fireEvent.press(
        screen.getByTestId(
          `${PerpsExchangeFilterSheetSelectorsIDs.OPTION}-hyperliquid`,
        ),
      );

      // Assert — the "at least one venue" rule disables the save.
      expect(
        screen.getByTestId(PerpsExchangeFilterSheetSelectorsIDs.SAVE_BUTTON),
      ).toBeDisabled();
    });
  });

  describe('with a single venue available', () => {
    it('hides the exchange filter trigger', async () => {
      renderPerpsMarketListView();

      const sortFiltersId = PerpsMarketListViewSelectorsIDs.SORT_FILTERS;
      await screen.findByText('Markets');
      expect(
        screen.queryByTestId(`${sortFiltersId}-secondary-exchange-filter`),
      ).not.toBeOnTheScreen();
    });
  });
});

describe('Market-count exchange logos — TAT-4511', () => {
  describe('with the Lighter flag off', () => {
    it('renders no exchange logo next to the market count', async () => {
      renderPerpsMarketListView();

      const sortFiltersId = PerpsMarketListViewSelectorsIDs.SORT_FILTERS;
      await screen.findByText('Markets');
      expect(
        screen.queryByTestId(`${sortFiltersId}-secondary-provider-logos`),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsProviderLogosSelectorsIDs.HYPERLIQUID),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsProviderLogosSelectorsIDs.LIGHTER),
      ).not.toBeOnTheScreen();
    });
  });

  describe('with the Lighter flag on in aggregated mode', () => {
    withLighterBuildEnabled();

    it('shows both exchange logos overlapped next to the count', async () => {
      const twoExchange = perpsTwoExchangeState('bothFunded');
      renderPerpsMarketListView(twoExchange);

      const sortFiltersId = PerpsMarketListViewSelectorsIDs.SORT_FILTERS;
      // Scoped to the count marks: the balance row renders its own pair,
      // driven by the active provider rather than the venue filter.
      const [countLogos] = await screen.findAllByTestId(
        `${sortFiltersId}-secondary-provider-logos`,
      );
      expect(
        within(countLogos).getByTestId(
          PerpsProviderLogosSelectorsIDs.HYPERLIQUID,
        ),
      ).toBeOnTheScreen();
      expect(
        within(countLogos).getByTestId(PerpsProviderLogosSelectorsIDs.LIGHTER),
      ).toBeOnTheScreen();
    });

    it('shows only the selected venue logo when one venue is selected', async () => {
      renderPerpsMarketListView(perpsTwoExchangeState('bothFunded'));

      await deselectVenues('hyperliquid');

      const sortFiltersId = PerpsMarketListViewSelectorsIDs.SORT_FILTERS;
      const [countLogos] = await screen.findAllByTestId(
        `${sortFiltersId}-secondary-provider-logos`,
      );
      expect(
        within(countLogos).getByTestId(PerpsProviderLogosSelectorsIDs.LIGHTER),
      ).toBeOnTheScreen();
      // The unselected venue's mark must not appear next to the count. The
      // query must be scoped: the balance row keeps both marks (they follow
      // the active provider, not the venue filter).
      expect(
        within(countLogos).queryByTestId(
          PerpsProviderLogosSelectorsIDs.HYPERLIQUID,
        ),
      ).not.toBeOnTheScreen();
    });
  });
});

describe('Recently viewed rail with one market on both exchanges', () => {
  withLighterBuildEnabled();

  it('shows one tile per exchange for the shared market', async () => {
    const sameMarket = perpsTwoExchangeState('sameMarketOnBoth');
    const viewedAt = Date.now() - 60_000;
    renderPerpsMarketListView({
      ...sameMarket,
      overrides: {
        engine: {
          backgroundState: {
            ...sameMarket.overrides.engine?.backgroundState,
            PerpsController: {
              ...sameMarket.overrides.engine?.backgroundState?.PerpsController,
              recentlyViewedMarkets: {
                testnet: [],
                mainnet: [
                  { symbol: 'venue:lighter:ETH', viewedAt },
                  { symbol: 'venue:hyperliquid:ETH', viewedAt },
                ],
              },
            },
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                ...sameMarket.overrides.engine?.backgroundState
                  ?.RemoteFeatureFlagController?.remoteFeatureFlags,
                perpsRecentlyViewedEnabled: {
                  enabled: true,
                  minimumVersion: '0.0.0',
                },
              },
            },
          },
        },
      },
    });

    const rail = await screen.findByTestId(
      PerpsRecentlyViewedRailSelectorsIDs.RAIL,
    );

    expect(
      within(rail).getAllByTestId('perps-recently-viewed-tile-ETH'),
    ).toHaveLength(2);
  });
});
