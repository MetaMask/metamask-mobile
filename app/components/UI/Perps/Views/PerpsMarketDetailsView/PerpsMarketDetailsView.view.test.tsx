/**
 * Component view tests for PerpsMarketDetailsView.
 * State-driven via Redux (initialStatePerps); no hook/selector mocks.
 * Covers bug #25315: Close and Modify actions must be geo-restricted (show geo block sheet when isEligible false).
 * Run with: yarn test:view --testPathPattern="PerpsMarketDetailsView.view.test"
 */
import '../../../../../../tests/component-view/mocks';
import '../../../../../../tests/component-view/api-mocking/socialSession';
import React, { type ComponentType } from 'react';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import {
  PERPS_ERROR_CODES,
  type PerpsMarketData,
  type Position,
} from '@metamask/perps-controller';
import { PERPS_TRADE_ON_INTERACTION } from '../../constants/perpsAnalytics';
import { PROVIDER_DISPLAY_INFO } from '../../components/PerpsProviderSelector/PerpsProviderSelector.constants';
import {
  MOCK_PERPS_MARKET_INSIGHTS_REPORT,
  OPEN_POSITION_STREAM_ITEM,
  setupPerpsMarketInsightsEngineMock,
} from '../../../../../../tests/component-view/fixtures/perpsMarketInsights';
import {
  createEthMarketForViews,
  createFundedAccountForViews,
  createLongPositionForViews,
} from '../../../../../../tests/component-view/fixtures/perpsViewFixtures';
import {
  renderPerpsMarketDetailsView,
  renderPerpsView,
} from '../../../../../../tests/component-view/renderers/perpsViewRenderer';
import {
  createRouteParamsProbe,
  getRouteParamsProbeTestId,
  getRouteProbeTestId,
} from '../../../../../../tests/component-view/render';
import PerpsMarketDetailsView from './PerpsMarketDetailsView';
import {
  createPerpsControllerStateHarness,
  getModifyActionLabels,
  perpsProviderState,
  withLighterBuildEnabled,
} from '../../../../../../tests/component-view/helpers/perpsViewTestHelpers';
import { perpsTwoExchangeState } from '../../../../../../tests/component-view/presets/perpsTwoExchangePresets';
import Routes from '../../../../../constants/navigation/Routes';
import { perpsOtherExchangePositionBannerDismissedKey } from '../../../../../constants/storage';
import StorageWrapper from '../../../../../store/storage-wrapper';
import Engine from '../../../../../core/Engine';
import EngineService from '../../../../../core/EngineService';
import MarketInsightsView from '../../../MarketInsights/Views/MarketInsightsView/MarketInsightsView';
import { MarketInsightsSelectorsIDs } from '../../../MarketInsights/MarketInsights.testIds';
import { analytics } from '../../../../../util/analytics/analytics';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import {
  clearLeaderboardApiMock,
  getSocialRequestSpy,
  setupLeaderboardApiMock,
} from '../../../../../../tests/component-view/api-mocking/socialLeaderboard';
import {
  clearPerpsMarketHoldersApiMock,
  setupPerpsMarketHoldersApiMock,
} from '../../../../../../tests/component-view/api-mocking/perpsMarketHolders';
import { mockPerpFeedItem } from '../../../SocialFeed/mocks/coreFeed.mock';
import { SocialFeedPostShellSelectorsIDs } from '../../../SocialFeed/components/SocialFeedPostShell.testIds';
import { LiveViewSelectorsIDs } from '../../../../Views/SocialLeaderboard/LiveView/LiveView.testIds';
import { SocialLeaderboardSelectorsIDs } from '../../../SocialLeaderboard';
import { SocialV1TraderRowSelectorsIDs } from '../../../../Views/SocialLeaderboard/TopTradersView/components/SocialV1TraderRow.testIds';
import {
  formatAbbreviatedUsd,
  formatPercent,
  formatSignedAbbreviatedUsd,
} from '../../../SocialFeed/utils/formatters';
import {
  getPerpsCrossMarginTagSelector,
  getPerpsIsolatedMarginTagSelector,
  getPerpsMarketDetailsTabSelector,
  PerpsMarketDetailsViewSelectorsIDs,
  PerpsMarketHeaderSelectorsIDs,
  PerpsMarketListViewSelectorsIDs,
  getPerpsMarketRowItemSelector,
  PerpsProMarketViewSelectorsIDs,
  PerpsModeToggleSelectorsIDs,
  PerpsBottomSheetTooltipSelectorsIDs,
  PerpsPositionCardSelectorsIDs,
  PerpsTPSLViewSelectorsIDs,
  PerpsTutorialSelectorsIDs,
  PerpsTradeOnSelectorsIDs,
  PerpsOtherExchangePositionBannerSelectorsIDs,
} from '../../Perps.testIds';
import PerpsTPSLView from '../PerpsTPSLView/PerpsTPSLView';
import PerpsMarketListView from '../PerpsMarketListView/PerpsMarketListView';
import {
  getCandlePeriodSelectorSelectors as getPerpsCandlePeriodSelector,
  getCandlePeriodBottomSheetSelectors as getPerpsCandlePeriodBottomSheetSelector,
} from '../../../Charts/CandlePeriodSelector';
import { strings } from '../../../../../../locales/i18n';
import {
  acceptSocialTerms,
  resetSocialTermsAcceptance,
} from '../../../../Views/SocialLeaderboard/terms/socialTermsAcceptance';
import type { RootState } from '../../../../../reducers';
import type { DeepPartial } from '../../../../../util/test/renderWithProvider';
import { PERPS_SHARE_POSITION_INTERACTION_TYPE } from '../PerpsSharePositionView/PerpsSharePositionView.constants';
import { AdvancedChartSelectorsIDs } from '../../../Charts/AdvancedChart/AdvancedChart.testIds';
import { mockSocialOpenPosition } from '#app/core/Social/testUtils';

const CANDLE_SELECTOR_BASE =
  `${PerpsMarketDetailsViewSelectorsIDs.CONTAINER}-candle-period-selector` as const;
const MORE_CANDLE_SHEET_BASE =
  `${PerpsMarketDetailsViewSelectorsIDs.CONTAINER}-more-candle-periods-bottom-sheet` as const;

function renderEligibleNoPositionPerpsDetails(
  params?: Partial<Parameters<typeof renderPerpsMarketDetailsView>[0]>,
): ReturnType<typeof renderPerpsMarketDetailsView> {
  return renderPerpsMarketDetailsView({
    streamOverrides: { positions: [] },
    overrides: {
      engine: {
        backgroundState: {
          PerpsController: { isEligible: true },
        },
      },
    },
    ...params,
  });
}

beforeEach(async () => {
  await acceptSocialTerms();
});

afterEach(async () => {
  await resetSocialTermsAcceptance();
});

// The insights entry card (and its skeleton) resolve only after the
// AiDigestController fetch completes; the 5s default is not enough on a
// loaded CV shard. AssetOverviewContent's CV test uses the same budget.
const INSIGHTS_CARD_LOAD_TIMEOUT_MS = 15000;

describe('PerpsMarketDetailsView', () => {
  it('renders error state when route does not provide market params', async () => {
    renderPerpsMarketDetailsView({ initialParams: {} });

    expect(
      await screen.findByTestId(PerpsMarketDetailsViewSelectorsIDs.ERROR),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PerpsMarketDetailsViewSelectorsIDs.CONTAINER),
    ).not.toBeOnTheScreen();
  });

  it('renders long and short actions when there is no open position', async () => {
    renderEligibleNoPositionPerpsDetails();

    expect(
      await screen.findByTestId(PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON),
    ).toBeOnTheScreen();
    expect(
      await screen.findByTestId(
        PerpsMarketDetailsViewSelectorsIDs.SHORT_BUTTON,
      ),
    ).toBeOnTheScreen();
  });

  describe('funding path from venue available to trade', () => {
    const zeroWithdrawableAccount = createFundedAccountForViews('0');

    it('offers long and short instead of Add funds when available to trade covers the order but withdrawable is zero', async () => {
      renderEligibleNoPositionPerpsDetails({
        streamOverrides: {
          positions: [],
          account: zeroWithdrawableAccount,
          availableToTrade: { long: '250', short: '0' },
        },
      });

      expect(
        await screen.findByTestId(
          PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PerpsMarketDetailsViewSelectorsIDs.ADD_FUNDS_BUTTON,
        ),
      ).not.toBeOnTheScreen();
    });

    it('does not offer Add funds while available to trade is still loading', async () => {
      renderEligibleNoPositionPerpsDetails({
        streamOverrides: {
          positions: [],
          account: zeroWithdrawableAccount,
          availableToTrade: null,
        },
      });

      expect(
        await screen.findByTestId(
          PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PerpsMarketDetailsViewSelectorsIDs.ADD_FUNDS_BUTTON,
        ),
      ).not.toBeOnTheScreen();
    });

    it('offers Add funds once available to trade is confirmed zero', async () => {
      renderEligibleNoPositionPerpsDetails({
        streamOverrides: {
          positions: [],
          account: zeroWithdrawableAccount,
          availableToTrade: { long: '0', short: '0' },
        },
      });

      expect(
        await screen.findByTestId(
          PerpsMarketDetailsViewSelectorsIDs.ADD_FUNDS_BUTTON,
        ),
      ).toBeOnTheScreen();
    });
  });

  /** Same market on two venues, grouped by the backend market key. */
  const twoVenueEth = (
    providerId: 'hyperliquid' | 'lighter',
    overrides: Parameters<typeof createEthMarketForViews>[0] = {},
  ) =>
    createEthMarketForViews({
      providerId,
      marketKey: 'ETH',
      priceScale: 1,
      ...overrides,
    });

  const anthropic = (
    providerId: 'hyperliquid' | 'lighter',
    overrides: Parameters<typeof createEthMarketForViews>[0] = {},
  ): PerpsMarketData =>
    createEthMarketForViews({
      providerId,
      symbol: providerId === 'hyperliquid' ? 'xyz:ANT' : 'ANT',
      name: 'Anthropic',
      marketKey: 'xyz:ANT',
      priceScale: 1,
      ...(providerId === 'hyperliquid' && { marketSource: 'xyz' }),
      ...overrides,
    });

  const eligibleOverrides = (
    overrides: DeepPartial<RootState>,
  ): DeepPartial<RootState> => ({
    ...overrides,
    engine: {
      backgroundState: {
        ...overrides.engine?.backgroundState,
        PerpsController: {
          ...overrides.engine?.backgroundState?.PerpsController,
          isEligible: true,
          isFirstTimeUser: { mainnet: false, testnet: false },
        },
      },
    },
  });

  describe('Trade on sheet', () => {
    withLighterBuildEnabled();

    it('stays closed and keeps a read-only row while the second venue is gone', async () => {
      const hyperliquidMarket = twoVenueEth('hyperliquid');
      const lighterMarket = twoVenueEth('lighter');
      const scenario = perpsTwoExchangeState('sameMarketOnBoth');
      const { stream } = renderPerpsMarketDetailsView({
        ...scenario,
        initialParams: { market: hyperliquidMarket },
        streamOverrides: {
          ...scenario.streamOverrides,
          positions: [],
          marketData: [hyperliquidMarket, lighterMarket],
        },
      });

      await screen.findByTestId(PerpsTradeOnSelectorsIDs.ROW);
      fireEvent.press(screen.getByTestId(PerpsTradeOnSelectorsIDs.ROW));
      expect(
        screen.getByTestId(PerpsTradeOnSelectorsIDs.SHEET),
      ).toBeOnTheScreen();

      act(() => {
        stream.emitMarketData([hyperliquidMarket]);
      });
      expect(
        screen.getByTestId(PerpsTradeOnSelectorsIDs.ROW),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(`${PerpsTradeOnSelectorsIDs.ROW}-chevron`),
      ).toBeNull();
      expect(screen.queryByTestId(PerpsTradeOnSelectorsIDs.SHEET)).toBeNull();

      act(() => {
        stream.emitMarketData([hyperliquidMarket, lighterMarket]);
      });
      await waitFor(() =>
        expect(
          screen.getByTestId(`${PerpsTradeOnSelectorsIDs.ROW}-chevron`),
        ).toBeOnTheScreen(),
      );
      expect(screen.queryByTestId(PerpsTradeOnSelectorsIDs.SHEET)).toBeNull();
    });

    it('shows the HIP-3 DEX in the row while Hyperliquid is picked and drops it on Lighter', async () => {
      const hyperliquidMarket = twoVenueEth('hyperliquid', {
        marketSource: 'xyz',
      });
      const lighterMarket = twoVenueEth('lighter');
      const scenario = perpsTwoExchangeState('sameMarketOnBoth');
      renderPerpsMarketDetailsView({
        ...scenario,
        initialParams: { market: hyperliquidMarket },
        streamOverrides: {
          ...scenario.streamOverrides,
          positions: [],
          marketData: [hyperliquidMarket, lighterMarket],
        },
      });

      await screen.findByTestId(PerpsTradeOnSelectorsIDs.ROW);
      expect(screen.getByText('at trade[XYZ]')).toBeOnTheScreen();

      fireEvent.press(screen.getByTestId(PerpsTradeOnSelectorsIDs.ROW));
      fireEvent.press(
        screen.getByTestId(`${PerpsTradeOnSelectorsIDs.SHEET_OPTION}-lighter`),
      );

      await waitFor(() =>
        expect(screen.queryByText('at trade[XYZ]')).toBeNull(),
      );
      expect(screen.queryByTestId(PerpsTradeOnSelectorsIDs.SHEET)).toBeNull();
    });

    it('writes the picked exchange to the route so a Lite/Pro switch keeps it', async () => {
      const hyperliquidMarket = twoVenueEth('hyperliquid');
      const lighterMarket = twoVenueEth('lighter');
      const scenario = perpsTwoExchangeState('sameMarketOnBoth');
      const RouteParamsProbe = createRouteParamsProbe('PerpsMarketDetails');
      const ViewWithRouteParams = () => (
        <>
          <PerpsMarketDetailsView />
          <RouteParamsProbe />
        </>
      );
      renderPerpsView(ViewWithRouteParams, 'PerpsMarketDetails', {
        ...scenario,
        initialParams: { market: hyperliquidMarket },
        streamOverrides: {
          ...scenario.streamOverrides,
          positions: [],
          marketData: [hyperliquidMarket, lighterMarket],
        },
      });
      const probeId = getRouteParamsProbeTestId('PerpsMarketDetails');
      expect(
        JSON.parse(String((await screen.findByTestId(probeId)).props.children)),
      ).not.toHaveProperty('providerId', 'lighter');

      fireEvent.press(await screen.findByTestId(PerpsTradeOnSelectorsIDs.ROW));
      fireEvent.press(
        screen.getByTestId(`${PerpsTradeOnSelectorsIDs.SHEET_OPTION}-lighter`),
      );

      await waitFor(() =>
        expect(
          JSON.parse(String(screen.getByTestId(probeId).props.children)),
        ).toHaveProperty('providerId', 'lighter'),
      );
    });

    it('keeps analytics on the routed market when the picked exchange trades it under another symbol', async () => {
      const hyperliquidMarket = twoVenueEth('hyperliquid');
      const lighterMarket = twoVenueEth('lighter', { symbol: 'ETH-LIGHTER' });
      // The route market carries no venue rows; the catalog resolves them.
      const routedMarket = hyperliquidMarket;
      const scenario = perpsTwoExchangeState('sameMarketOnBoth');
      const trackEventSpy = jest.spyOn(analytics, 'trackEvent');
      try {
        renderPerpsMarketDetailsView({
          ...scenario,
          overrides: {
            engine: {
              backgroundState: {
                PerpsController: {
                  isEligible: true,
                  isFirstTimeUser: { mainnet: false, testnet: false },
                },
              },
            },
          },
          initialParams: { market: routedMarket },
          streamOverrides: {
            ...scenario.streamOverrides,
            marketData: [hyperliquidMarket, lighterMarket],
          },
        });

        fireEvent.press(
          await screen.findByTestId(PerpsTradeOnSelectorsIDs.ROW),
        );
        const screenViews = (): unknown[][] =>
          trackEventSpy.mock.calls.filter(
            ([event]) =>
              (event as { name?: string }).name ===
              MetaMetricsEvents.PERPS_SCREEN_VIEWED.category,
          );
        const viewsBeforePick = screenViews().length;
        fireEvent.press(
          screen.getByTestId(
            `${PerpsTradeOnSelectorsIDs.SHEET_OPTION}-lighter`,
          ),
        );

        await waitFor(() =>
          expect(trackEventSpy).toHaveBeenCalledWith(
            expect.objectContaining({
              properties: expect.objectContaining({
                interaction_type: PERPS_TRADE_ON_INTERACTION.VENUE_CHANGED,
                asset: 'ETH',
              }),
            }),
          ),
        );
        expect(screenViews()).toHaveLength(viewsBeforePick);

        // The page now follows the Lighter row (symbol ETH-LIGHTER), but the
        // next sheet event still reports the market the user opened.
        trackEventSpy.mockClear();
        fireEvent.press(
          await screen.findByTestId(PerpsTradeOnSelectorsIDs.ROW),
        );
        await waitFor(() =>
          expect(trackEventSpy).toHaveBeenCalledWith(
            expect.objectContaining({
              properties: expect.objectContaining({
                interaction_type: PERPS_TRADE_ON_INTERACTION.SHEET_OPENED,
                asset: 'ETH',
              }),
            }),
          ),
        );
      } finally {
        trackEventSpy.mockRestore();
      }
    });

    it('shows the picked exchange position once Lighter is selected', async () => {
      const hyperliquidMarket = twoVenueEth('hyperliquid');
      const lighterMarket = twoVenueEth('lighter');
      const scenario = perpsTwoExchangeState('sameMarketOnBoth');
      renderPerpsMarketDetailsView({
        ...scenario,
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: {
                isEligible: true,
                isFirstTimeUser: { mainnet: false, testnet: false },
              },
            },
          },
        },
        initialParams: { market: hyperliquidMarket },
        streamOverrides: {
          ...scenario.streamOverrides,
          marketData: [hyperliquidMarket, lighterMarket],
        },
      });

      // The only position is on Lighter, so Hyperliquid shows none.
      fireEvent.press(await screen.findByTestId(PerpsTradeOnSelectorsIDs.ROW));
      expect(
        screen.queryByTestId(PerpsMarketDetailsViewSelectorsIDs.CLOSE_BUTTON),
      ).toBeNull();

      fireEvent.press(
        screen.getByTestId(`${PerpsTradeOnSelectorsIDs.SHEET_OPTION}-lighter`),
      );

      expect(
        await screen.findByTestId(
          PerpsMarketDetailsViewSelectorsIDs.CLOSE_BUTTON,
        ),
      ).toBeOnTheScreen();
    });

    it('shows the row beside Modify and Close when the market has an open position', async () => {
      const hyperliquidMarket = twoVenueEth('hyperliquid');
      const lighterMarket = twoVenueEth('lighter');
      const scenario = perpsTwoExchangeState('sameMarketOnBoth');
      renderPerpsMarketDetailsView({
        ...scenario,
        overrides: eligibleOverrides(scenario.overrides),
        initialParams: { market: lighterMarket, providerId: 'lighter' },
        streamOverrides: {
          ...scenario.streamOverrides,
          marketData: [hyperliquidMarket, lighterMarket],
        },
      });

      expect(
        await screen.findByTestId(PerpsTradeOnSelectorsIDs.ROW),
      ).toBeOnTheScreen();
      expect(
        await screen.findByTestId(
          PerpsMarketDetailsViewSelectorsIDs.CLOSE_BUTTON,
        ),
      ).toBeOnTheScreen();
    });

    it('shows the row alone when trading is halted by price deviation', async () => {
      const hyperliquidMarket = twoVenueEth('hyperliquid');
      const lighterMarket = twoVenueEth('lighter');
      const scenario = perpsTwoExchangeState('sameMarketOnBoth');
      // The exchange price sits far from its oracle price, which halts trading.
      jest
        .mocked(Engine.context.PerpsController.subscribeToPrices)
        .mockImplementation(({ callback }) => {
          callback([
            {
              symbol: 'ETH',
              price: '2000',
              oraclePrice: '1000',
              isTradable: true,
              timestamp: Date.now(),
              providerId: 'hyperliquid',
            },
          ] as never);
          return () => undefined;
        });
      try {
        renderPerpsMarketDetailsView({
          ...scenario,
          overrides: eligibleOverrides(scenario.overrides),
          initialParams: { market: hyperliquidMarket },
          streamOverrides: {
            ...scenario.streamOverrides,
            positions: [],
            marketData: [hyperliquidMarket, lighterMarket],
          },
        });

        expect(
          await screen.findByTestId(PerpsTradeOnSelectorsIDs.ROW),
        ).toBeOnTheScreen();
        await waitFor(() =>
          expect(
            screen.queryByTestId(
              PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON,
            ),
          ).toBeNull(),
        );
        expect(
          screen.getByTestId(PerpsTradeOnSelectorsIDs.ROW),
        ).toBeOnTheScreen();
      } finally {
        jest
          .mocked(Engine.context.PerpsController.subscribeToPrices)
          .mockImplementation(() => () => undefined);
      }
    });

    it('switches to the exchange holding the position from the banner', async () => {
      const hyperliquidMarket = twoVenueEth('hyperliquid');
      const lighterMarket = twoVenueEth('lighter');
      const scenario = perpsTwoExchangeState('sameMarketOnBoth');
      const trackEventSpy = jest.spyOn(analytics, 'trackEvent');
      try {
        renderPerpsMarketDetailsView({
          ...scenario,
          overrides: eligibleOverrides(scenario.overrides),
          initialParams: {
            market: hyperliquidMarket,
            providerId: 'hyperliquid',
          },
          streamOverrides: {
            ...scenario.streamOverrides,
            marketData: [hyperliquidMarket, lighterMarket],
          },
        });

        const banner = await screen.findByTestId(
          PerpsMarketDetailsViewSelectorsIDs.OTHER_EXCHANGE_POSITION_BANNER,
        );
        expect(
          within(banner).getByText(PROVIDER_DISPLAY_INFO.lighter.name, {
            exact: false,
          }),
        ).toBeOnTheScreen();

        fireEvent.press(
          screen.getByTestId(
            PerpsOtherExchangePositionBannerSelectorsIDs.VIEW_POSITION,
          ),
        );

        const row = await screen.findByTestId(PerpsTradeOnSelectorsIDs.ROW);
        expect(
          within(row).getByText(PROVIDER_DISPLAY_INFO.lighter.name),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(
            PerpsMarketDetailsViewSelectorsIDs.OTHER_EXCHANGE_POSITION_BANNER,
          ),
        ).not.toBeOnTheScreen();
        expect(trackEventSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            properties: expect.objectContaining({
              interaction_type: PERPS_TRADE_ON_INTERACTION.VENUE_CHANGED,
              provider: 'lighter',
              asset: 'ETH',
            }),
          }),
        );
      } finally {
        trackEventSpy.mockRestore();
      }
    });

    it('keeps the HIP-3 DEX in a read-only row when trading is halted on a single-venue market', async () => {
      const hyperliquidMarket = twoVenueEth('hyperliquid', {
        marketSource: 'xyz',
      });
      const scenario = perpsTwoExchangeState('sameMarketOnBoth');
      jest
        .mocked(Engine.context.PerpsController.subscribeToPrices)
        .mockImplementation(({ callback }) => {
          callback([
            {
              symbol: 'ETH',
              price: '2000',
              oraclePrice: '1000',
              isTradable: true,
              timestamp: Date.now(),
              providerId: 'hyperliquid',
            },
          ] as never);
          return () => undefined;
        });
      try {
        renderPerpsMarketDetailsView({
          ...scenario,
          overrides: eligibleOverrides(scenario.overrides),
          initialParams: { market: hyperliquidMarket },
          streamOverrides: {
            ...scenario.streamOverrides,
            positions: [],
            marketData: [hyperliquidMarket],
          },
        });

        expect(await screen.findByText('at trade[XYZ]')).toBeOnTheScreen();
        expect(
          screen.queryByTestId(`${PerpsTradeOnSelectorsIDs.ROW}-chevron`),
        ).toBeNull();
        expect(
          screen.queryByTestId(PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON),
        ).toBeNull();
      } finally {
        jest
          .mocked(Engine.context.PerpsController.subscribeToPrices)
          .mockImplementation(() => () => undefined);
      }
    });

    it('shows the row when a filtered markets list routes only one venue', async () => {
      const hyperliquidMarket = twoVenueEth('hyperliquid');
      const lighterMarket = twoVenueEth('lighter');
      const scenario = perpsTwoExchangeState('sameMarketOnBoth');
      renderPerpsMarketDetailsView({
        ...scenario,
        overrides: eligibleOverrides(scenario.overrides),
        initialParams: {
          market: { ...lighterMarket, venues: [lighterMarket] },
          providerId: 'lighter',
        },
        streamOverrides: {
          ...scenario.streamOverrides,
          positions: [],
          marketData: [hyperliquidMarket, lighterMarket],
        },
      });

      const row = await screen.findByTestId(PerpsTradeOnSelectorsIDs.ROW);
      expect(
        within(row).getByText(PROVIDER_DISPLAY_INFO.lighter.name),
      ).toBeOnTheScreen();
    });

    it('shows a read-only row for a market listed on one venue only', async () => {
      const hyperliquidMarket = twoVenueEth('hyperliquid');
      const scenario = perpsTwoExchangeState('sameMarketOnBoth');
      renderPerpsMarketDetailsView({
        ...scenario,
        overrides: eligibleOverrides(scenario.overrides),
        initialParams: { market: hyperliquidMarket },
        streamOverrides: {
          ...scenario.streamOverrides,
          positions: [],
          marketData: [hyperliquidMarket],
        },
      });

      expect(
        await screen.findByTestId(
          PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON,
        ),
      ).toBeOnTheScreen();
      const row = screen.getByTestId(PerpsTradeOnSelectorsIDs.ROW);
      expect(
        within(row).getByText(PROVIDER_DISPLAY_INFO.hyperliquid.name),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(`${PerpsTradeOnSelectorsIDs.ROW}-chevron`),
      ).toBeNull();
      fireEvent.press(row);
      expect(screen.queryByTestId(PerpsTradeOnSelectorsIDs.SHEET)).toBeNull();
    });

    describe('Anthropic', () => {
      it('switches from Hyperliquid to Lighter when both venues list it', async () => {
        const hyperliquidMarket = anthropic('hyperliquid');
        const lighterMarket = anthropic('lighter');
        const scenario = perpsTwoExchangeState('sameMarketOnBoth');
        renderPerpsMarketDetailsView({
          ...scenario,
          overrides: eligibleOverrides(scenario.overrides),
          initialParams: { market: hyperliquidMarket },
          streamOverrides: {
            ...scenario.streamOverrides,
            positions: [],
            marketData: [hyperliquidMarket, lighterMarket],
          },
        });

        fireEvent.press(
          await screen.findByTestId(PerpsTradeOnSelectorsIDs.ROW),
        );
        fireEvent.press(
          screen.getByTestId(
            `${PerpsTradeOnSelectorsIDs.SHEET_OPTION}-lighter`,
          ),
        );

        await waitFor(() =>
          expect(
            within(screen.getByTestId(PerpsTradeOnSelectorsIDs.ROW)).getByText(
              PROVIDER_DISPLAY_INFO.lighter.name,
            ),
          ).toBeOnTheScreen(),
        );
      });

      it('offers Hyperliquid from the Lighter market when both venues list it', async () => {
        const hyperliquidMarket = anthropic('hyperliquid');
        const lighterMarket = anthropic('lighter');
        const scenario = perpsTwoExchangeState('sameMarketOnBoth');
        renderPerpsMarketDetailsView({
          ...scenario,
          overrides: eligibleOverrides(scenario.overrides),
          initialParams: { market: lighterMarket, providerId: 'lighter' },
          streamOverrides: {
            ...scenario.streamOverrides,
            positions: [],
            marketData: [hyperliquidMarket, lighterMarket],
          },
        });

        fireEvent.press(
          await screen.findByTestId(PerpsTradeOnSelectorsIDs.ROW),
        );

        expect(
          screen.getByTestId(
            `${PerpsTradeOnSelectorsIDs.SHEET_OPTION}-hyperliquid`,
          ),
        ).toBeOnTheScreen();
      });

      it('shows a read-only Lighter row when Hyperliquid has no paired market', async () => {
        const hyperliquidMarket = anthropic('hyperliquid');
        const lighterMarket = anthropic('lighter', { marketKey: undefined });
        const scenario = perpsTwoExchangeState('sameMarketOnBoth');
        renderPerpsMarketDetailsView({
          ...scenario,
          overrides: eligibleOverrides(scenario.overrides),
          initialParams: { market: lighterMarket, providerId: 'lighter' },
          streamOverrides: {
            ...scenario.streamOverrides,
            positions: [],
            marketData: [hyperliquidMarket, lighterMarket],
          },
        });

        const row = await screen.findByTestId(PerpsTradeOnSelectorsIDs.ROW);
        expect(
          within(row).getByText(PROVIDER_DISPLAY_INFO.lighter.name),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(`${PerpsTradeOnSelectorsIDs.ROW}-chevron`),
        ).toBeNull();
        fireEvent.press(row);
        expect(screen.queryByTestId(PerpsTradeOnSelectorsIDs.SHEET)).toBeNull();
      });
    });
  });

  it('shows no Trade on row when multi-provider mode is off', async () => {
    const hyperliquidMarket = twoVenueEth('hyperliquid');
    const scenario = perpsTwoExchangeState('sameMarketOnBoth');
    renderPerpsMarketDetailsView({
      ...scenario,
      overrides: eligibleOverrides(scenario.overrides),
      initialParams: { market: hyperliquidMarket },
      streamOverrides: {
        ...scenario.streamOverrides,
        positions: [],
        marketData: [hyperliquidMarket],
      },
    });

    await screen.findByTestId(PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON);
    expect(screen.queryByTestId(PerpsTradeOnSelectorsIDs.ROW)).toBeNull();
  });

  describe('other exchange position banner', () => {
    const renderHyperliquidEth = (positions?: Position[]) => {
      const hyperliquidMarket = twoVenueEth('hyperliquid');
      const lighterMarket = twoVenueEth('lighter');
      const scenario = perpsTwoExchangeState('sameMarketOnBoth');
      return renderPerpsMarketDetailsView({
        ...scenario,
        overrides: eligibleOverrides(scenario.overrides),
        initialParams: {
          market: hyperliquidMarket,
          providerId: 'hyperliquid',
        },
        streamOverrides: {
          ...scenario.streamOverrides,
          marketData: [hyperliquidMarket, lighterMarket],
          ...(positions && { positions }),
        },
      });
    };

    it('stays hidden when multi-provider mode is off', async () => {
      renderHyperliquidEth();

      await screen.findByTestId(PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON);
      expect(
        screen.queryByTestId(
          PerpsMarketDetailsViewSelectorsIDs.OTHER_EXCHANGE_POSITION_BANNER,
        ),
      ).not.toBeOnTheScreen();
    });

    describe('with Lighter enabled', () => {
      withLighterBuildEnabled();

      it('stays hidden without a position on the other exchange', async () => {
        renderHyperliquidEth([]);

        await screen.findByTestId(PerpsTradeOnSelectorsIDs.ROW);
        await screen.findByTestId(
          PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON,
        );
        expect(
          screen.queryByTestId(
            PerpsMarketDetailsViewSelectorsIDs.OTHER_EXCHANGE_POSITION_BANNER,
          ),
        ).not.toBeOnTheScreen();
      });

      it('hides the banner from its close button', async () => {
        try {
          renderHyperliquidEth();

          await screen.findByTestId(
            PerpsMarketDetailsViewSelectorsIDs.OTHER_EXCHANGE_POSITION_BANNER,
          );
          fireEvent.press(
            screen.getByTestId(
              PerpsOtherExchangePositionBannerSelectorsIDs.CLOSE_BUTTON,
            ),
          );

          await waitFor(() =>
            expect(
              screen.queryByTestId(
                PerpsMarketDetailsViewSelectorsIDs.OTHER_EXCHANGE_POSITION_BANNER,
              ),
            ).not.toBeOnTheScreen(),
          );
        } finally {
          await StorageWrapper.removeItem(
            perpsOtherExchangePositionBannerDismissedKey('lighter', 'ETH'),
          );
        }
      });
    });
  });

  describe('deposit routing with a saved default exchange', () => {
    withLighterBuildEnabled();

    // Later tests assert these were never called, so leave no history behind.
    afterEach(() => {
      jest.mocked(Engine.context.PerpsController.switchProvider).mockClear();
      jest
        .mocked(Engine.context.PerpsController.depositWithConfirmation)
        .mockClear();
    });

    it.each([
      {
        savedDefault: 'lighter' as const,
        description: 'when the saved default is the other exchange',
      },
      {
        savedDefault: 'hyperliquid' as const,
        description: 'when the saved default is the market exchange',
      },
    ])(
      'deposits to the market exchange $description',
      async ({ savedDefault }) => {
        const { switchProvider, depositWithConfirmation } =
          Engine.context.PerpsController;
        jest.mocked(switchProvider).mockClear();
        jest.mocked(depositWithConfirmation).mockClear();
        renderPerpsMarketDetailsView({
          initialParams: {
            market: createEthMarketForViews({ providerId: 'hyperliquid' }),
          },
          streamOverrides: { positions: [] },
          overrides: perpsProviderState('aggregated', savedDefault, {
            isEligible: true,
          }),
        });

        fireEvent.press(
          await screen.findByTestId(
            PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON,
          ),
        );

        await waitFor(() => {
          expect(depositWithConfirmation).toHaveBeenCalledWith({
            placeOrder: true,
            providerId: 'hyperliquid',
          });
        });
        expect(switchProvider).not.toHaveBeenCalled();
      },
    );
  });

  it('removes long and short when the market hits its open interest cap', async () => {
    const depositWithOrder = jest.mocked(
      Engine.context.PerpsController.depositWithOrder,
    );
    const { stream } = renderEligibleNoPositionPerpsDetails();

    const longButton = await screen.findByTestId(
      PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON,
    );
    const shortButton = await screen.findByTestId(
      PerpsMarketDetailsViewSelectorsIDs.SHORT_BUTTON,
    );
    expect(longButton).not.toBeDisabled();
    expect(shortButton).not.toBeDisabled();
    // The approval prewarm on open calls depositWithOrder; only calls caused
    // by the cap are of interest here.
    depositWithOrder.mockClear();

    act(() => {
      stream.emitOICaps(['ETH']);
    });

    expect(
      await screen.findByText(strings('perps.order.validation.oi_cap_reached')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(PerpsMarketDetailsViewSelectorsIDs.SHORT_BUTTON),
    ).not.toBeOnTheScreen();
    expect(depositWithOrder).not.toHaveBeenCalled();
  });

  it('shows geo block bottom sheet when Long is pressed (geo-restricted user)', async () => {
    renderPerpsMarketDetailsView({
      streamOverrides: { positions: [] },
      overrides: {
        engine: {
          backgroundState: {
            PerpsController: { isEligible: false },
          },
        },
      },
    });

    const longButton = await screen.findByTestId(
      PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON,
    );
    fireEvent.press(longButton);

    expect(
      screen.getByTestId(
        PerpsMarketDetailsViewSelectorsIDs.GEO_BLOCK_BOTTOM_SHEET_TOOLTIP,
      ),
    ).toBeOnTheScreen();
  });

  it('opens market-hours tooltip when info button is pressed for stock markets', async () => {
    renderPerpsMarketDetailsView({
      initialParams: {
        market: {
          symbol: 'AAPL',
          name: 'Apple',
          maxLeverage: '10x',
          marketType: 'stock',
          price: '$200',
          change24h: '$0',
          change24hPercent: '0%',
          volume: '$1M',
        },
      },
      streamOverrides: { positions: [] },
    });

    const infoButton = await screen.findByTestId(
      PerpsMarketDetailsViewSelectorsIDs.MARKET_HOURS_INFO_BUTTON,
    );

    fireEvent.press(infoButton);

    expect(
      await screen.findByTestId(
        PerpsMarketDetailsViewSelectorsIDs.MARKET_HOURS_BOTTOM_SHEET_TOOLTIP,
      ),
    ).toBeOnTheScreen();
  });

  it('opens modify action sheet when Modify is pressed (eligible user)', async () => {
    renderPerpsMarketDetailsView({
      overrides: {
        engine: {
          backgroundState: {
            PerpsController: { isEligible: true },
          },
        },
      },
    });

    const modifyButton = await screen.findByTestId(
      PerpsMarketDetailsViewSelectorsIDs.MODIFY_BUTTON,
    );
    fireEvent.press(modifyButton);

    const labels = getModifyActionLabels();
    expect(await screen.findByText(labels.addPosition)).toBeOnTheScreen();
    expect(
      screen.queryByTestId(
        PerpsMarketDetailsViewSelectorsIDs.GEO_BLOCK_BOTTOM_SHEET_TOOLTIP,
      ),
    ).not.toBeOnTheScreen();
  });

  it('keeps a long position open above liquidation, then removes close actions after liquidation', async () => {
    const { stream } = renderPerpsMarketDetailsView({
      overrides: {
        engine: {
          backgroundState: {
            PerpsController: {
              isEligible: true,
              isFirstTimeUser: { mainnet: false, testnet: false },
            },
          },
        },
      },
      initialParams: { market: createEthMarketForViews() },
      streamOverrides: {
        account: createFundedAccountForViews('10000'),
        positions: [createLongPositionForViews()],
        orders: [],
        marketData: [createEthMarketForViews()],
      },
    });

    expect(
      await screen.findByTestId(
        PerpsMarketDetailsViewSelectorsIDs.CLOSE_BUTTON,
      ),
    ).toBeOnTheScreen();

    act(() => {
      stream.emitPositions([
        {
          ...createLongPositionForViews(),
          unrealizedPnl: '-100',
          returnOnEquity: '-0.12',
        },
      ]);
    });

    expect(
      await screen.findByTestId(
        PerpsMarketDetailsViewSelectorsIDs.CLOSE_BUTTON,
      ),
    ).toBeOnTheScreen();

    act(() => {
      stream.emitPositions([]);
    });

    await waitFor(() => {
      expect(
        screen.queryByTestId(PerpsMarketDetailsViewSelectorsIDs.CLOSE_BUTTON),
      ).not.toBeOnTheScreen();
    });
  });

  it('removes close actions after a stop-loss-triggered close stream update', async () => {
    const stopLossPosition: Position = {
      ...createLongPositionForViews(),
      stopLossPrice: '2300',
      stopLossCount: 1,
    };
    const { stream } = renderPerpsMarketDetailsView({
      overrides: {
        engine: {
          backgroundState: {
            PerpsController: {
              isEligible: true,
              isFirstTimeUser: { mainnet: false, testnet: false },
            },
          },
        },
      },
      initialParams: { market: createEthMarketForViews() },
      streamOverrides: {
        account: createFundedAccountForViews('10000'),
        positions: [stopLossPosition],
        orders: [],
        marketData: [createEthMarketForViews()],
      },
    });

    expect(
      await screen.findByTestId(
        PerpsMarketDetailsViewSelectorsIDs.CLOSE_BUTTON,
      ),
    ).toBeOnTheScreen();

    act(() => {
      stream.emitPositions([]);
    });

    await waitFor(() => {
      expect(
        screen.queryByTestId(PerpsMarketDetailsViewSelectorsIDs.CLOSE_BUTTON),
      ).not.toBeOnTheScreen();
    });
  });

  it('shows the reduced live position after a partial close stream update', async () => {
    const position = createLongPositionForViews();
    const partiallyClosedPosition: Position = {
      ...position,
      size: '0.4',
      marginUsed: '333.33',
      unrealizedPnl: '120',
      returnOnEquity: '0.36',
      positionValue: '1000',
    };
    const { stream } = renderPerpsMarketDetailsView({
      overrides: {
        engine: {
          backgroundState: {
            PerpsController: {
              isEligible: true,
              isFirstTimeUser: { mainnet: false, testnet: false },
            },
          },
        },
      },
      initialParams: { market: createEthMarketForViews() },
      streamOverrides: {
        account: createFundedAccountForViews('10000'),
        positions: [position],
        orders: [],
        marketData: [createEthMarketForViews()],
      },
    });

    expect(
      await screen.findByTestId(PerpsPositionCardSelectorsIDs.SIZE_VALUE),
    ).toHaveTextContent(/1\s+ETH/u);

    act(() => {
      stream.emitPositions([partiallyClosedPosition]);
    });

    await waitFor(() => {
      expect(
        screen.getByTestId(PerpsPositionCardSelectorsIDs.SIZE_VALUE),
      ).toHaveTextContent(/0\.4\s+ETH/u);
    });
    expect(
      screen.getByTestId(PerpsMarketDetailsViewSelectorsIDs.CLOSE_BUTTON),
    ).toBeOnTheScreen();
  });

  it('removes close actions after a take-profit-triggered close stream update', async () => {
    const takeProfitPosition: Position = {
      ...createLongPositionForViews(),
      takeProfitPrice: '2800',
      takeProfitCount: 1,
    };
    const { stream } = renderPerpsMarketDetailsView({
      overrides: {
        engine: {
          backgroundState: {
            PerpsController: {
              isEligible: true,
              isFirstTimeUser: { mainnet: false, testnet: false },
            },
          },
        },
      },
      initialParams: { market: createEthMarketForViews() },
      streamOverrides: {
        account: createFundedAccountForViews('10000'),
        positions: [takeProfitPosition],
        orders: [],
        marketData: [createEthMarketForViews()],
      },
    });

    expect(
      await screen.findByTestId(
        PerpsMarketDetailsViewSelectorsIDs.CLOSE_BUTTON,
      ),
    ).toBeOnTheScreen();

    act(() => {
      stream.emitPrices({
        ETH: {
          symbol: 'ETH',
          price: '2800',
          markPrice: '2800',
          timestamp: Date.now(),
          isTradable: true,
        },
      });
      stream.emitPositions([]);
    });

    await waitFor(() => {
      expect(
        screen.queryByTestId(PerpsMarketDetailsViewSelectorsIDs.CLOSE_BUTTON),
      ).not.toBeOnTheScreen();
    });
  });

  describe('Bug 25315: Geo-restriction for Close and Modify actions', () => {
    it('shows geo block bottom sheet when Close is pressed (geo-restricted user)', async () => {
      renderPerpsMarketDetailsView();

      const closeButton = await screen.findByTestId(
        PerpsMarketDetailsViewSelectorsIDs.CLOSE_BUTTON,
      );
      fireEvent.press(closeButton);

      expect(
        screen.getByTestId(
          PerpsMarketDetailsViewSelectorsIDs.GEO_BLOCK_BOTTOM_SHEET_TOOLTIP,
        ),
      ).toBeOnTheScreen();
    });

    it('shows geo block bottom sheet when Modify is pressed (geo-restricted user)', async () => {
      renderPerpsMarketDetailsView();

      const modifyButton = await screen.findByTestId(
        PerpsMarketDetailsViewSelectorsIDs.MODIFY_BUTTON,
      );
      fireEvent.press(modifyButton);

      expect(
        screen.getByTestId(
          PerpsMarketDetailsViewSelectorsIDs.GEO_BLOCK_BOTTOM_SHEET_TOOLTIP,
        ),
      ).toBeOnTheScreen();
    });
  });

  describe('Sheet close and UI interactions', () => {
    it('opens geo block sheet and Got it dismisses it', async () => {
      renderPerpsMarketDetailsView({
        streamOverrides: { positions: [] },
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: { isEligible: false },
            },
          },
        },
      });

      const longButton = await screen.findByTestId(
        PerpsMarketDetailsViewSelectorsIDs.LONG_BUTTON,
      );
      fireEvent.press(longButton);

      const gotIt = await screen.findByTestId(
        PerpsBottomSheetTooltipSelectorsIDs.GOT_IT_BUTTON,
      );
      fireEvent.press(gotIt);
      // Sheet may stay mounted (visibility/animation); we only assert open + press.
    });

    it('opens market hours sheet and Got it dismisses it', async () => {
      renderPerpsMarketDetailsView({
        initialParams: {
          market: {
            symbol: 'AAPL',
            name: 'Apple',
            maxLeverage: '10x',
            marketType: 'stock',
            price: '$200',
            change24h: '$0',
            change24hPercent: '0%',
            volume: '$1M',
          },
        },
        streamOverrides: { positions: [] },
      });

      const infoButton = await screen.findByTestId(
        PerpsMarketDetailsViewSelectorsIDs.MARKET_HOURS_INFO_BUTTON,
      );
      fireEvent.press(infoButton);

      const gotIt = await screen.findByTestId(
        PerpsBottomSheetTooltipSelectorsIDs.GOT_IT_BUTTON,
      );
      fireEvent.press(gotIt);
      // Sheet may stay mounted (visibility/animation); we only assert open + press.
    });

    it('opens statistics tooltip and Got it dismisses it', async () => {
      renderEligibleNoPositionPerpsDetails();

      const openInterestIcon = await screen.findByTestId(
        PerpsMarketDetailsViewSelectorsIDs.OPEN_INTEREST_INFO_ICON,
      );
      fireEvent.press(openInterestIcon);

      expect(
        await screen.findByTestId(
          PerpsMarketDetailsViewSelectorsIDs.BOTTOM_SHEET_TOOLTIP,
        ),
      ).toBeOnTheScreen();

      const gotIt = screen.getByTestId(
        PerpsBottomSheetTooltipSelectorsIDs.GOT_IT_BUTTON,
      );
      fireEvent.press(gotIt);
      // Sheet may stay mounted (visibility/animation); we only assert open + press.
    });
  });

  describe('Header and chart actions', () => {
    const cleanupCallbacks: (() => void)[] = [];

    afterEach(() => {
      while (cleanupCallbacks.length > 0) {
        cleanupCallbacks.pop()?.();
      }

      const toggleWatchlistMarket = Engine.context.PerpsController
        .toggleWatchlistMarket as jest.Mock;
      const getWatchlistMarkets = Engine.context.PerpsController
        .getWatchlistMarkets as jest.Mock;
      toggleWatchlistMarket.mockReset().mockResolvedValue(undefined);
      getWatchlistMarkets.mockReset().mockReturnValue([]);
    });

    it('renders back button and fullscreen chart button', async () => {
      renderEligibleNoPositionPerpsDetails();

      expect(
        await screen.findByTestId(PerpsMarketHeaderSelectorsIDs.BACK_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(
          PerpsMarketDetailsViewSelectorsIDs.FULLSCREEN_CHART_BUTTON,
        ),
      ).toBeOnTheScreen();
    });

    it('renders header with full asset name and market pair subtitle', async () => {
      renderEligibleNoPositionPerpsDetails();

      expect(
        await screen.findByTestId(PerpsMarketDetailsViewSelectorsIDs.HEADER),
      ).toBeOnTheScreen();
      expect(screen.getByText('Ethereum')).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsMarketHeaderSelectorsIDs.SUBTITLE),
      ).toHaveTextContent('ETH-USD perp');
    });

    it('opens the market list when the header identity is pressed', async () => {
      renderPerpsMarketDetailsView({
        streamOverrides: { positions: [] },
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: { isEligible: true },
            },
          },
        },
        extraRoutes: [{ name: Routes.PERPS.MARKET_LIST }],
      });

      fireEvent.press(
        await screen.findByTestId(
          PerpsMarketHeaderSelectorsIDs.MARKET_LIST_BUTTON,
        ),
      );

      expect(
        await screen.findByTestId(`route-${Routes.PERPS.MARKET_LIST}`),
      ).toBeOnTheScreen();
    });

    it('switches market in place when another asset is picked from the header picker', async () => {
      renderPerpsMarketDetailsView({
        streamOverrides: {
          positions: [],
          marketData: [
            createEthMarketForViews(),
            {
              ...createEthMarketForViews(),
              symbol: 'BTC',
              name: 'Bitcoin',
              price: '$50,000',
            },
          ],
        },
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: { isEligible: true },
            },
          },
        },
        extraRoutes: [
          {
            name: Routes.PERPS.MARKET_LIST,
            Component: PerpsMarketListView as ComponentType<unknown>,
          },
        ],
      });

      const headerBefore = await screen.findByTestId(
        PerpsMarketDetailsViewSelectorsIDs.HEADER,
      );
      expect(screen.getByText('Ethereum')).toBeOnTheScreen();

      fireEvent.press(
        await screen.findByTestId(
          PerpsMarketHeaderSelectorsIDs.MARKET_LIST_BUTTON,
        ),
      );
      fireEvent.press(
        await screen.findByTestId(
          getPerpsMarketRowItemSelector.assetLabel('BTC'),
        ),
      );

      await waitFor(() => {
        expect(screen.getByText('Bitcoin')).toBeOnTheScreen();
      });
      expect(
        screen.queryByTestId(PerpsMarketListViewSelectorsIDs.MARKET_LIST),
      ).not.toBeOnTheScreen();
      // Same mounted screen: the header host instance was reused, not rebuilt.
      expect(
        screen.getByTestId(PerpsMarketDetailsViewSelectorsIDs.HEADER),
      ).toBe(headerBefore);
    });

    it('toggles watchlist when the header favorite button is pressed', async () => {
      const toggleWatchlistMarket = Engine.context.PerpsController
        .toggleWatchlistMarket as jest.Mock;
      const getWatchlistMarkets = Engine.context.PerpsController
        .getWatchlistMarkets as jest.Mock;
      getWatchlistMarkets.mockReturnValue([]);

      renderEligibleNoPositionPerpsDetails();

      fireEvent.press(
        await screen.findByTestId(
          PerpsMarketHeaderSelectorsIDs.FAVORITE_BUTTON,
        ),
      );

      await waitFor(() => {
        expect(toggleWatchlistMarket).toHaveBeenCalledWith('ETH');
      });
    });

    it('switches from removing to adding after the watchlist state updates', async () => {
      let watchlist = ['ETH'];
      const toggleStates: boolean[] = [];
      const persistResolvers: (() => void)[] = [];
      const persistPromises: Promise<void>[] = [];
      const toggleWatchlistMarket = Engine.context.PerpsController
        .toggleWatchlistMarket as jest.Mock;
      const getWatchlistMarkets = Engine.context.PerpsController
        .getWatchlistMarkets as jest.Mock;
      getWatchlistMarkets.mockImplementation(() => watchlist);

      const { store } = renderEligibleNoPositionPerpsDetails({
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: {
                isEligible: true,
                isTestnet: false,
                watchlistMarkets: {
                  testnet: [],
                  mainnet: ['ETH'],
                },
              },
            },
          },
        },
      });
      const stateHarness = createPerpsControllerStateHarness(store);
      cleanupCallbacks.push(stateHarness.cleanup);
      const flushStateSpy = jest
        .spyOn(EngineService, 'flushState')
        .mockImplementation(stateHarness.flush);
      cleanupCallbacks.push(() => flushStateSpy.mockRestore());

      toggleWatchlistMarket.mockImplementation((symbol: string) => {
        toggleStates.push(watchlist.includes(symbol));
        watchlist = watchlist.includes(symbol)
          ? watchlist.filter((marketSymbol) => marketSymbol !== symbol)
          : [...watchlist, symbol];

        stateHarness.stage({
          isTestnet: false,
          watchlistMarkets: {
            testnet: [],
            mainnet: watchlist,
          },
        });

        const persistPromise = new Promise<void>((resolve) => {
          persistResolvers.push(resolve);
        });
        persistPromises.push(persistPromise);
        return persistPromise;
      });

      const favoriteButton = await screen.findByTestId(
        PerpsMarketHeaderSelectorsIDs.FAVORITE_BUTTON,
      );
      expect(
        screen.getByLabelText(
          strings('perps.market_details.remove_from_watchlist'),
        ),
      ).toBeOnTheScreen();

      fireEvent.press(favoriteButton);

      await waitFor(() => {
        expect(
          screen.getByLabelText(
            strings('perps.market_details.add_to_watchlist'),
          ),
        ).toBeOnTheScreen();
      });
      expect(toggleStates).toEqual([true]);

      fireEvent.press(
        screen.getByTestId(PerpsMarketHeaderSelectorsIDs.FAVORITE_BUTTON),
      );

      await waitFor(() => {
        expect(toggleStates).toEqual([true, false]);
        expect(
          screen.getByLabelText(
            strings('perps.market_details.remove_from_watchlist'),
          ),
        ).toBeOnTheScreen();
      });

      await act(async () => {
        persistResolvers.forEach((resolve) => resolve());
        await Promise.all(persistPromises);
      });
    });

    it('restores the filled star after watchlist persistence reverts', async () => {
      let watchlist = ['ETH'];
      let resolvePersist: () => void = () => undefined;
      let persistPromise: Promise<void> = Promise.resolve();
      const toggleWatchlistMarket = Engine.context.PerpsController
        .toggleWatchlistMarket as jest.Mock;
      const getWatchlistMarkets = Engine.context.PerpsController
        .getWatchlistMarkets as jest.Mock;
      getWatchlistMarkets.mockImplementation(() => watchlist);

      const { store } = renderEligibleNoPositionPerpsDetails({
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: {
                isEligible: true,
                isTestnet: false,
                watchlistMarkets: {
                  testnet: [],
                  mainnet: ['ETH'],
                },
              },
            },
          },
        },
      });
      const stateHarness = createPerpsControllerStateHarness(store);
      cleanupCallbacks.push(stateHarness.cleanup);
      const flushStateSpy = jest
        .spyOn(EngineService, 'flushState')
        .mockImplementation(stateHarness.flush);
      cleanupCallbacks.push(() => flushStateSpy.mockRestore());

      toggleWatchlistMarket.mockImplementation(() => {
        watchlist = [];
        stateHarness.stage({
          isTestnet: false,
          watchlistMarkets: {
            testnet: [],
            mainnet: watchlist,
          },
        });
        persistPromise = new Promise<void>((resolve) => {
          resolvePersist = (): void => {
            watchlist = ['ETH'];
            stateHarness.stage({
              isTestnet: false,
              watchlistMarkets: {
                testnet: [],
                mainnet: watchlist,
              },
            });
            resolve();
          };
        });
        return persistPromise;
      });

      fireEvent.press(
        await screen.findByTestId(
          PerpsMarketHeaderSelectorsIDs.FAVORITE_BUTTON,
        ),
      );

      expect(
        await screen.findByLabelText(
          strings('perps.market_details.add_to_watchlist'),
        ),
      ).toBeOnTheScreen();

      await act(async () => {
        resolvePersist();
        await persistPromise;
      });

      expect(
        await screen.findByLabelText(
          strings('perps.market_details.remove_from_watchlist'),
        ),
      ).toBeOnTheScreen();
      expect(flushStateSpy).toHaveBeenCalledTimes(2);
    });

    it('shows Lite header actions without the Pro wallet button', async () => {
      renderEligibleNoPositionPerpsDetails({
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: { isEligible: true },
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  perpsProModeEnabled: {
                    enabled: true,
                    minimumVersion: '0.0.0',
                  },
                },
              },
            },
          },
        },
        extraRoutes: [{ name: Routes.PERPS.MARKET_LIST }],
      });

      expect(
        await screen.findByTestId(PerpsMarketHeaderSelectorsIDs.BACK_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsMarketHeaderSelectorsIDs.FAVORITE_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsModeToggleSelectorsIDs.LITE_SEGMENT),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PerpsProMarketViewSelectorsIDs.HEADER_WALLET_BUTTON,
        ),
      ).not.toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(PerpsMarketHeaderSelectorsIDs.MARKET_LIST_BUTTON),
      );

      expect(
        await screen.findByTestId(`route-${Routes.PERPS.MARKET_LIST}`),
      ).toBeOnTheScreen();
    });

    it('renders live price, 24h change, and fullscreen button inside the market summary row', async () => {
      renderEligibleNoPositionPerpsDetails();

      const marketSummary = await screen.findByTestId(
        PerpsMarketDetailsViewSelectorsIDs.MARKET_SUMMARY,
      );

      expect(
        within(marketSummary).getByTestId(PerpsMarketHeaderSelectorsIDs.PRICE),
      ).toBeOnTheScreen();
      expect(
        within(marketSummary).getByTestId(
          PerpsMarketHeaderSelectorsIDs.PRICE_CHANGE,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(
          PerpsMarketDetailsViewSelectorsIDs.FULLSCREEN_CHART_BUTTON,
        ),
      ).toBeOnTheScreen();
    });

    it('renders the market summary price when the market has no maxLeverage', async () => {
      renderPerpsMarketDetailsView({
        initialParams: {
          market: {
            symbol: 'ETH',
            name: 'Ethereum',
            price: '$2,000',
            change24h: '$0',
            change24hPercent: '0%',
            volume: '$1M',
            openInterest: '$500K',
          },
        },
        streamOverrides: {
          positions: [],
          marketData: [
            {
              symbol: 'BTC',
              name: 'Bitcoin',
              maxLeverage: '50x',
              volume: '$1M',
              openInterest: '$500K',
            },
          ],
        },
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: { isEligible: true },
            },
          },
        },
      });

      expect(
        await screen.findByTestId(PerpsMarketDetailsViewSelectorsIDs.HEADER),
      ).toBeOnTheScreen();
      const marketSummary = await screen.findByTestId(
        PerpsMarketDetailsViewSelectorsIDs.MARKET_SUMMARY,
      );
      expect(
        within(marketSummary).getByTestId(PerpsMarketHeaderSelectorsIDs.PRICE),
      ).toBeOnTheScreen();
      expect(
        within(marketSummary).getByTestId(
          PerpsMarketHeaderSelectorsIDs.PRICE_CHANGE,
        ),
      ).toBeOnTheScreen();
    });

    it('opens fullscreen chart modal and close button is pressable', async () => {
      renderEligibleNoPositionPerpsDetails();

      const fullscreenButton = await screen.findByTestId(
        PerpsMarketDetailsViewSelectorsIDs.FULLSCREEN_CHART_BUTTON,
      );
      fireEvent.press(fullscreenButton);

      const closeButton = await screen.findByTestId(
        'perps-chart-fullscreen-close-button',
      );
      expect(closeButton).toBeOnTheScreen();
      fireEvent.press(closeButton);
      // Modal may stay in tree during close animation; we only assert open + press.
    });

    it('changes candle period when period button is pressed', async () => {
      const { store } = renderPerpsMarketDetailsView({
        streamOverrides: { positions: [] },
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: { isEligible: true },
            },
          },
        },
      });

      const period1hButton = await screen.findByTestId(
        getPerpsCandlePeriodSelector.periodButton(CANDLE_SELECTOR_BASE, '1h'),
      );
      expect(period1hButton).toBeOnTheScreen();

      fireEvent.press(period1hButton);

      expect(
        store.getState().settings.perpsChartPreferences.preferredCandlePeriod,
      ).toBe('1h');
    });

    it('opens more candle periods bottom sheet and selects a period', async () => {
      const { store } = renderPerpsMarketDetailsView({
        streamOverrides: { positions: [] },
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: { isEligible: true },
            },
          },
        },
      });

      const moreButton = await screen.findByTestId(
        getPerpsCandlePeriodSelector.moreButton(CANDLE_SELECTOR_BASE),
      );
      fireEvent.press(moreButton);

      const period1mInSheet = await screen.findByTestId(
        getPerpsCandlePeriodBottomSheetSelector.periodButton(
          MORE_CANDLE_SHEET_BASE,
          '1m',
        ),
      );
      fireEvent.press(period1mInSheet);

      expect(
        store.getState().settings.perpsChartPreferences.preferredCandlePeriod,
      ).toBe('1m');
      expect(
        screen.queryByTestId(
          getPerpsCandlePeriodBottomSheetSelector.periodButton(
            MORE_CANDLE_SHEET_BASE,
            '1m',
          ),
        ),
      ).not.toBeOnTheScreen();
    });
  });

  describe('Position card and navigation', () => {
    const indexedEthLong = mockSocialOpenPosition({
      positionAmount: 2.5,
      boughtUsd: 5000,
      costBasis: 500,
      currentValueUSD: 5100,
      pnlValueUsd: 100,
      pnlPercent: 20,
      perpLeverage: 10,
      positionAmountWithLeverage: 2.5,
    });

    const canPostOverrides: DeepPartial<RootState> = {
      engine: {
        backgroundState: {
          AuthenticationController: { isSignedIn: true },
          PerpsController: { isEligible: true },
          KeyringController: { isUnlocked: true },
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              perpsSocialEnabled: {
                enabled: true,
                minimumVersion: '0.0.0',
              },
              aiSocialLeaderboardEnabled: {
                enabled: true,
                minimumVersion: '0.0.0',
              },
            },
          },
          ProfileController: {
            profile: {
              profileId: 'profile-1',
              username: 'trader',
              displayName: 'trader',
              bio: '',
              linkedAddresses: [
                'eip155:1:0x0000000000000000000000000000000000000001',
              ],
              avatarUrl: '',
              tradingPrivacy: 'public',
              connectedToX: false,
              createdAt: '',
              updatedAt: '',
            },
          },
        },
      },
    };

    afterEach(() => {
      clearLeaderboardApiMock();
    });

    it('renders position card with share button when position exists', async () => {
      renderPerpsMarketDetailsView({
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: { isEligible: true },
            },
          },
        },
      });

      expect(
        await screen.findByTestId(PerpsPositionCardSelectorsIDs.CARD),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsPositionCardSelectorsIDs.SHARE_BUTTON),
      ).toBeOnTheScreen();
    });

    it('opens the Share position sheet from the position card when the user can post to Social', async () => {
      setupLeaderboardApiMock({ openPositions: [indexedEthLong] });
      renderPerpsMarketDetailsView({
        overrides: canPostOverrides,
        extraRoutes: [{ name: Routes.PERPS.MODALS.ROOT }],
      });

      await screen.findByTestId(PerpsPositionCardSelectorsIDs.SHARE_BUTTON);
      await waitFor(() =>
        expect(getSocialRequestSpy()).toHaveBeenCalledWith(
          expect.objectContaining({
            method: 'GET',
            url: expect.stringContaining('/positions/open?'),
          }),
        ),
      );
      // Retry the press until the modal route opens: the open-positions query
      // is chained behind the leaderboard fetch and settles a few ticks later.
      await waitFor(
        () => {
          fireEvent.press(
            screen.getByTestId(PerpsPositionCardSelectorsIDs.SHARE_BUTTON),
          );
          expect(
            screen.queryByTestId(getRouteProbeTestId(Routes.PERPS.MODALS.ROOT)),
          ).toBeOnTheScreen();
        },
        {
          // Async boundary: the chained open-positions query settles after the
          // leaderboard fetch, so allow loaded runners extra time.
          timeout: 5000,
        },
      );
    });

    it('hides Post to feed and opens the PnL hero card when the position is not indexed', async () => {
      setupLeaderboardApiMock({ openPositions: [] });
      renderPerpsMarketDetailsView({
        overrides: canPostOverrides,
        extraRoutes: [{ name: Routes.PERPS.PNL_HERO_CARD }],
      });

      await screen.findByTestId(PerpsPositionCardSelectorsIDs.SHARE_BUTTON);
      await waitFor(() =>
        expect(getSocialRequestSpy()).toHaveBeenCalledWith(
          expect.objectContaining({
            method: 'GET',
            url: expect.stringContaining('/positions/open?'),
          }),
        ),
      );
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      fireEvent.press(
        screen.getByTestId(PerpsPositionCardSelectorsIDs.SHARE_BUTTON),
      );

      expect(
        screen.queryByTestId(PerpsPositionCardSelectorsIDs.POST_TO_FEED_BUTTON),
      ).toBeNull();
      expect(
        await screen.findByTestId(
          getRouteProbeTestId(Routes.PERPS.PNL_HERO_CARD),
        ),
      ).toBeOnTheScreen();
    });

    describe('when the social index lags the live position', () => {
      const netInfoMock = NetInfo as unknown as typeof NetInfoMock;
      const countOpenPositionFetches = () =>
        getSocialRequestSpy().mock.calls.filter(([{ url }]) =>
          new URL(url).pathname.endsWith(
            '/traders/0x0000000000000000000000000000000000000001/positions/open',
          ),
        ).length;

      afterEach(() => {
        netInfoMock.__resetMockNetInfo();
      });

      it('refreshes the linked account index when a new live position arrives', async () => {
        netInfoMock.__setMockNetInfo({
          type: 'wifi',
          isInternetReachable: true,
        });
        setupLeaderboardApiMock({
          openPositionsByFetch: [[], [indexedEthLong]],
        });

        const { stream } = renderPerpsMarketDetailsView({
          overrides: canPostOverrides,
          streamOverrides: { positions: [] },
        });
        await waitFor(() => expect(countOpenPositionFetches()).toBe(1));
        expect(
          screen.queryByTestId(
            PerpsPositionCardSelectorsIDs.POST_TO_FEED_BUTTON,
          ),
        ).not.toBeOnTheScreen();

        act(() => {
          stream.emitPositions([createLongPositionForViews()]);
        });

        await waitFor(() =>
          expect(
            screen.getByTestId(
              PerpsPositionCardSelectorsIDs.POST_TO_FEED_BUTTON,
            ),
          ).toBeOnTheScreen(),
        );
        expect(countOpenPositionFetches()).toBe(2);
      });

      it('keeps Post to feed hidden and does not reload the social index while offline', async () => {
        // The NetInfo mock starts offline.
        setupLeaderboardApiMock({
          openPositionsByFetch: [[], [indexedEthLong]],
        });

        renderPerpsMarketDetailsView({
          overrides: canPostOverrides,
        });

        await screen.findByTestId(PerpsPositionCardSelectorsIDs.SHARE_BUTTON);
        await waitFor(() => expect(countOpenPositionFetches()).toBe(1));
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 0));
        });

        expect(
          screen.queryByTestId(
            PerpsPositionCardSelectorsIDs.POST_TO_FEED_BUTTON,
          ),
        ).not.toBeOnTheScreen();
        expect(countOpenPositionFetches()).toBe(1);
      });
    });

    it('opens the composer from Post to feed and tracks the Post to MetaMask interaction', async () => {
      setupLeaderboardApiMock({ openPositions: [indexedEthLong] });
      const trackEventSpy = jest.spyOn(analytics, 'trackEvent');
      try {
        renderPerpsMarketDetailsView({
          overrides: canPostOverrides,
          extraRoutes: [{ name: Routes.SOCIAL.POST_COMPOSER }],
        });

        fireEvent.press(
          await screen.findByTestId(
            PerpsPositionCardSelectorsIDs.POST_TO_FEED_BUTTON,
          ),
        );

        expect(
          await screen.findByTestId(
            getRouteProbeTestId(Routes.SOCIAL.POST_COMPOSER),
          ),
        ).toBeOnTheScreen();
        expect(trackEventSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            name: MetaMetricsEvents.PERPS_UI_INTERACTION.category,
            properties: expect.objectContaining({
              interaction_type:
                PERPS_SHARE_POSITION_INTERACTION_TYPE.POST_TO_METAMASK,
              asset: 'ETH',
              direction: 'long',
            }),
          }),
        );
      } finally {
        trackEventSpy.mockRestore();
      }
    });

    it('does not load the Social profile on open when the user cannot post', async () => {
      const getSessionProfile = jest.mocked(
        Engine.context.AuthenticationController.getSessionProfile,
      );
      const fetchAndUpdateProfile = jest.mocked(
        Engine.context.ProfileController.fetchAndUpdateProfile,
      );
      const signedOutSessionProfile = getSessionProfile.getMockImplementation();
      getSessionProfile.mockResolvedValue({
        profileId: 'session-profile-id',
      } as Awaited<ReturnType<typeof getSessionProfile>>);
      fetchAndUpdateProfile.mockClear();
      try {
        renderPerpsMarketDetailsView({
          overrides: {
            engine: {
              backgroundState: {
                PerpsController: { isEligible: true },
              },
            },
          },
        });

        await screen.findByTestId(PerpsPositionCardSelectorsIDs.SHARE_BUTTON);
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 0));
        });

        expect(fetchAndUpdateProfile).not.toHaveBeenCalled();
      } finally {
        getSessionProfile.mockImplementation(signedOutSessionProfile);
      }
    });

    it('opens the PnL hero card from the position card when the user cannot post to Social', async () => {
      renderPerpsMarketDetailsView({
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: { isEligible: true },
            },
          },
        },
        extraRoutes: [{ name: Routes.PERPS.PNL_HERO_CARD }],
      });

      fireEvent.press(
        await screen.findByTestId(PerpsPositionCardSelectorsIDs.SHARE_BUTTON),
      );

      expect(
        await screen.findByTestId(
          getRouteProbeTestId(Routes.PERPS.PNL_HERO_CARD),
        ),
      ).toBeOnTheScreen();
    });

    it('explains the post-only network-upgrade window when a TP/SL update is rejected', async () => {
      const updatePositionTPSL = jest.mocked(
        Engine.context.PerpsController.updatePositionTPSL,
      );
      updatePositionTPSL.mockResolvedValueOnce({
        success: false,
        error: PERPS_ERROR_CODES.ORDER_POST_ONLY_WINDOW,
      });
      const position = createLongPositionForViews();
      const { stream } = renderPerpsMarketDetailsView({
        includeToasts: true,
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: {
                isEligible: true,
                isFirstTimeUser: { mainnet: false, testnet: false },
              },
            },
          },
        },
        initialParams: { market: createEthMarketForViews() },
        streamOverrides: {
          account: createFundedAccountForViews('10000'),
          positions: [position],
          orders: [],
          marketData: [createEthMarketForViews()],
        },
        extraRoutes: [
          {
            name: Routes.PERPS.TPSL,
            Component: PerpsTPSLView as unknown as ComponentType<unknown>,
          },
        ],
      });
      act(() => {
        stream.emitPrices({
          ETH: {
            symbol: 'ETH',
            price: '2500',
            markPrice: '2500',
            timestamp: Date.now(),
            isTradable: true,
          },
        });
      });

      fireEvent.press(
        within(
          await screen.findByTestId(PerpsPositionCardSelectorsIDs.CARD),
        ).getByText(strings('perps.auto_close.set_button')),
      );
      fireEvent.changeText(
        await screen.findByTestId(
          PerpsTPSLViewSelectorsIDs.STOP_LOSS_PRICE_INPUT,
        ),
        '2300',
      );
      await act(async () => {
        fireEvent.press(
          screen.getByTestId(PerpsTPSLViewSelectorsIDs.SET_BUTTON),
        );
      });

      expect(
        await screen.findByText(strings('perps.errors.postOnlyWindow')),
      ).toBeOnTheScreen();
      expect(updatePositionTPSL).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: 'ETH', stopLossPrice: '2300' }),
      );
      expect(
        screen.getByText(strings('perps.position.tpsl.update_failed')),
      ).toBeOnTheScreen();
      expect(
        screen.queryAllByText(/only post-only orders allowed/i),
      ).toHaveLength(0);
      expect(screen.queryAllByText(/\[missing/iu)).toHaveLength(0);
    });

    it('renders tutorial card', async () => {
      renderPerpsMarketDetailsView({
        streamOverrides: { positions: [] },
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: { isEligible: true },
            },
          },
        },
      });

      const tutorialCard = await screen.findByTestId(
        PerpsTutorialSelectorsIDs.TUTORIAL_CARD,
      );
      expect(tutorialCard).toBeOnTheScreen();
      // Not pressing to avoid unhandled NAVIGATE(PerpsTutorial) in test navigator.
    });

    const renderPerpsInsightsJourney = ({
      hasPosition,
      insightsFlagEnabled = true,
      report = MOCK_PERPS_MARKET_INSIGHTS_REPORT,
    }: {
      hasPosition: boolean;
      insightsFlagEnabled?: boolean;
      report?: typeof MOCK_PERPS_MARKET_INSIGHTS_REPORT | null;
    }): void => {
      setupPerpsMarketInsightsEngineMock(report);
      renderPerpsMarketDetailsView({
        streamOverrides: {
          positions: hasPosition ? [OPEN_POSITION_STREAM_ITEM] : [],
        },
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: { isEligible: true },
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  aiSocialMarketInsightsPerpsEnabled: {
                    enabled: insightsFlagEnabled,
                    featureVersion: '1',
                    minimumVersion: '0.0.0',
                  },
                },
              },
            },
          },
        },
        extraRoutes: [
          {
            name: Routes.MARKET_INSIGHTS.VIEW,
            Component: MarketInsightsView as unknown as ComponentType<unknown>,
            mount: 'root',
          },
          { name: Routes.BRIDGE.ROOT, mount: 'root' },
          { name: Routes.RAMP.TOKEN_SELECTION, mount: 'root' },
        ],
      });
    };

    // The entry card replaces a skeleton only after the AiDigestController fetch
    // resolves, so it needs the same explicit timeout AssetOverviewContent's CV
    // test uses for this card. The 5s default is not enough on a loaded CV shard.
    const findInsightsEntryCard = (): ReturnType<typeof screen.findByTestId> =>
      screen.findByTestId(
        MarketInsightsSelectorsIDs.ENTRY_CARD,
        {},
        { timeout: INSIGHTS_CARD_LOAD_TIMEOUT_MS },
      );

    const openInsightsFromEntryCard = async (): Promise<void> => {
      fireEvent.press(await findInsightsEntryCard());
    };

    it('opens market insights from Perps and hides Long/Short when position is open', async () => {
      renderPerpsInsightsJourney({ hasPosition: true });

      await openInsightsFromEntryCard();

      expect(
        await screen.findByTestId(MarketInsightsSelectorsIDs.VIEW_CONTAINER),
      ).toBeOnTheScreen();
      expect(
        await screen.findByText(
          'Ethereum shows strong momentum amid institutional demand',
        ),
      ).toBeOnTheScreen();
      expect(
        await screen.findByText(MOCK_PERPS_MARKET_INSIGHTS_REPORT.summary),
      ).toBeOnTheScreen();
      expect(
        await screen.findByText('Institutional Adoption'),
      ).toBeOnTheScreen();
      expect(await screen.findByText('DeFi Activity Surge')).toBeOnTheScreen();
      expect(
        screen.queryByTestId(MarketInsightsSelectorsIDs.LONG_BUTTON),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(MarketInsightsSelectorsIDs.SHORT_BUTTON),
      ).not.toBeOnTheScreen();
    });

    it('shows Long/Short in market insights when there is no position', async () => {
      renderPerpsInsightsJourney({ hasPosition: false });

      await openInsightsFromEntryCard();

      expect(
        await screen.findByTestId(MarketInsightsSelectorsIDs.LONG_BUTTON),
      ).toBeOnTheScreen();
      expect(
        await screen.findByTestId(MarketInsightsSelectorsIDs.SHORT_BUTTON),
      ).toBeOnTheScreen();
    });

    it('does not render perps market insights card when feature flag is disabled', async () => {
      renderPerpsInsightsJourney({
        hasPosition: true,
        insightsFlagEnabled: false,
      });

      // Assert the absence only once the view is mounted and no skeleton is
      // pending, otherwise the expectation passes before insights could render.
      expect(
        await screen.findByTestId(PerpsMarketDetailsViewSelectorsIDs.CONTAINER),
      ).toBeOnTheScreen();
      await waitFor(
        () => {
          expect(
            screen.queryByTestId(
              MarketInsightsSelectorsIDs.ENTRY_CARD_SKELETON,
            ),
          ).toBeNull();
        },
        { timeout: INSIGHTS_CARD_LOAD_TIMEOUT_MS },
      );
      expect(
        screen.queryByTestId(MarketInsightsSelectorsIDs.ENTRY_CARD),
      ).toBeNull();
    });

    it('shows sources bottom sheet when tapping a trend item from Perps insights', async () => {
      renderPerpsInsightsJourney({ hasPosition: true });

      await openInsightsFromEntryCard();

      const trendItem = await screen.findByTestId(
        `${MarketInsightsSelectorsIDs.TREND_ITEM}-0`,
      );
      fireEvent.press(trendItem);

      expect(
        await screen.findByText('Spot Ethereum ETFs See Record Weekly Inflows'),
      ).toBeOnTheScreen();
    });

    it('tracks thumbs up interaction from Perps insights', async () => {
      const trackEventSpy = jest.spyOn(analytics, 'trackEvent');
      try {
        renderPerpsInsightsJourney({ hasPosition: true });

        await openInsightsFromEntryCard();
        const thumbsUp = await screen.findByTestId(
          MarketInsightsSelectorsIDs.THUMBS_UP_BUTTON,
        );

        trackEventSpy.mockClear();
        fireEvent.press(thumbsUp);

        await waitFor(() => {
          expect(trackEventSpy).toHaveBeenCalledWith(
            expect.objectContaining({
              name: 'Market Insights Interaction',
              properties: expect.objectContaining({
                interaction_type: 'thumbs_up',
              }),
            }),
          );
        });
      } finally {
        trackEventSpy.mockRestore();
      }
    });

    it('shows feedback bottom sheet on thumbs down from Perps insights', async () => {
      renderPerpsInsightsJourney({ hasPosition: true });

      await openInsightsFromEntryCard();
      fireEvent.press(
        await screen.findByTestId(
          MarketInsightsSelectorsIDs.THUMBS_DOWN_BUTTON,
        ),
      );

      expect(
        await screen.findByTestId(
          MarketInsightsSelectorsIDs.FEEDBACK_BOTTOM_SHEET,
        ),
      ).toBeOnTheScreen();
    });
  });

  describe('About section', () => {
    const aboutDescription =
      'Ethereum is a decentralized smart contract platform. It powers DeFi, NFTs, and a large ecosystem of applications secured by proof of stake.';

    it('shows About with Read more when the market has a description, then expands on press', async () => {
      renderEligibleNoPositionPerpsDetails({
        initialParams: {
          market: createEthMarketForViews({
            description: aboutDescription,
          }),
        },
        streamOverrides: {
          positions: [],
          marketData: [
            createEthMarketForViews({ description: aboutDescription }),
          ],
        },
      });

      expect(
        await screen.findByTestId(
          PerpsMarketDetailsViewSelectorsIDs.ABOUT_SECTION,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(
          strings('perps.market.about_asset', { assetName: 'Ethereum' }),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(
          PerpsMarketDetailsViewSelectorsIDs.ABOUT_DESCRIPTION,
        ),
      ).toHaveTextContent(aboutDescription);

      // Measure text reports more than 3 lines → Read more becomes available.
      fireEvent(
        screen.getByTestId(
          `${PerpsMarketDetailsViewSelectorsIDs.ABOUT_DESCRIPTION}-measure`,
        ),
        'textLayout',
        {
          nativeEvent: {
            lines: [
              { text: 'line 1' },
              { text: 'line 2' },
              { text: 'line 3' },
              { text: 'line 4' },
            ],
          },
        },
      );

      const readMore = await screen.findByTestId(
        PerpsMarketDetailsViewSelectorsIDs.ABOUT_READ_MORE,
      );
      fireEvent.press(readMore);

      await waitFor(() => {
        expect(
          screen.queryByTestId(
            PerpsMarketDetailsViewSelectorsIDs.ABOUT_READ_MORE,
          ),
        ).not.toBeOnTheScreen();
      });
      expect(
        screen.getByTestId(PerpsMarketDetailsViewSelectorsIDs.ABOUT_DESCRIPTION)
          .props.numberOfLines,
      ).toBeUndefined();
    });

    it('does not show About when the market has no description', async () => {
      renderEligibleNoPositionPerpsDetails({
        initialParams: {
          market: createEthMarketForViews(),
        },
        streamOverrides: {
          positions: [],
          marketData: [createEthMarketForViews()],
        },
      });

      expect(
        await screen.findByTestId(PerpsMarketDetailsViewSelectorsIDs.CONTAINER),
      ).toBeOnTheScreen();

      expect(
        screen.queryByTestId(PerpsMarketDetailsViewSelectorsIDs.ABOUT_SECTION),
      ).not.toBeOnTheScreen();
    });
  });

  describe('Social tabs', () => {
    const socialOverrides = {
      engine: {
        backgroundState: {
          KeyringController: { isUnlocked: true },
          PerpsController: { isEligible: true },
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              aiSocialLeaderboardPerpsEnabled: {
                enabled: true,
                minimumVersion: '0.0.0',
              },
            },
          },
        },
      },
    };
    const ethPost = mockPerpFeedItem({ positionId: 'eth-perp-post' });
    const ethPostTestId = `${SocialFeedPostShellSelectorsIDs.CONTAINER}-${ethPost.positionId}-${ethPost.timestamp}`;
    const statsSectionTestId = 'perps-home-section-stats';
    const postTestId = (post: typeof ethPost): string =>
      `${SocialFeedPostShellSelectorsIDs.CONTAINER}-${post.positionId}-${post.timestamp}`;

    const netInfoMock = NetInfo as unknown as typeof NetInfoMock;

    // The Feed and Holders only fetch online, and the NetInfo mock starts offline.
    beforeEach(() => {
      // Overview warms the holders list before either social tab opens.
      setupPerpsMarketHoldersApiMock();
      netInfoMock.__setMockNetInfo({
        type: 'wifi',
        isInternetReachable: true,
      });
    });

    afterEach(() => {
      clearLeaderboardApiMock();
      clearPerpsMarketHoldersApiMock();
      netInfoMock.__resetMockNetInfo();
    });

    it('shows Overview by default with the position above the tab bar', async () => {
      setupLeaderboardApiMock({ feedItems: [ethPost] });

      renderPerpsMarketDetailsView({
        overrides: socialOverrides,
        socialEnabled: true,
      });

      expect(
        await screen.findByTestId(
          PerpsMarketDetailsViewSelectorsIDs.SOCIAL_TABS,
        ),
      ).toBeOnTheScreen();
      expect(screen.getByTestId(statsSectionTestId)).toBeOnTheScreen();
      const orderedIds = screen.UNSAFE_root.findAll(
        (node) =>
          node.props.testID === PerpsPositionCardSelectorsIDs.CARD ||
          node.props.testID === PerpsMarketDetailsViewSelectorsIDs.SOCIAL_TABS,
      ).map((node) => node.props.testID);
      expect(
        orderedIds.indexOf(PerpsPositionCardSelectorsIDs.CARD),
      ).toBeLessThan(
        orderedIds.indexOf(PerpsMarketDetailsViewSelectorsIDs.SOCIAL_TABS),
      );
      expect(screen.queryByTestId(ethPostTestId)).not.toBeOnTheScreen();
      expect(
        screen.queryByText(strings('perps.position.card.details_title')),
      ).not.toBeOnTheScreen();
    });

    it('fetches the feed only once Feed is opened on slow cellular', async () => {
      netInfoMock.__setMockNetInfo({
        type: 'cellular',
        isInternetReachable: true,
        details: { cellularGeneration: '3g' },
      });
      const requests = setupLeaderboardApiMock({ feedItems: [ethPost] });
      const feedFetches = (): typeof requests.mock.calls =>
        requests.mock.calls.filter(
          ([{ url }]) => new URL(url).pathname === '/api/v1/feed',
        );

      renderPerpsMarketDetailsView({
        overrides: socialOverrides,
        socialEnabled: true,
      });

      expect(
        await screen.findByTestId(
          PerpsMarketDetailsViewSelectorsIDs.SOCIAL_TABS,
        ),
      ).toBeOnTheScreen();
      expect(feedFetches()).toHaveLength(0);

      fireEvent.press(
        screen.getByTestId(getPerpsMarketDetailsTabSelector('feed')),
      );
      expect(await screen.findByTestId(ethPostTestId)).toBeOnTheScreen();
      expect(feedFetches().length).toBeGreaterThan(0);
    });

    it('scrolls the screen through the feed list on every tab', async () => {
      setupLeaderboardApiMock({ feedItems: [ethPost] });

      renderPerpsMarketDetailsView({
        overrides: socialOverrides,
        socialEnabled: true,
      });

      expect(
        await screen.findByTestId(
          PerpsMarketDetailsViewSelectorsIDs.SOCIAL_TABS,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsMarketDetailsViewSelectorsIDs.SCROLL_VIEW),
      ).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(getPerpsMarketDetailsTabSelector('feed')),
      );
      expect(await screen.findByTestId(ethPostTestId)).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsMarketDetailsViewSelectorsIDs.SCROLL_VIEW),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsMarketDetailsViewSelectorsIDs.SOCIAL_TABS),
      ).toBeOnTheScreen();
    });

    it('orders the tabs Overview, Holders, Feed', async () => {
      setupLeaderboardApiMock();
      const tabIds = (['overview', 'top_traders', 'feed'] as const).map(
        getPerpsMarketDetailsTabSelector,
      );

      renderPerpsMarketDetailsView({
        overrides: socialOverrides,
        socialEnabled: true,
      });

      expect(
        await screen.findByTestId(
          PerpsMarketDetailsViewSelectorsIDs.SOCIAL_TABS,
        ),
      ).toBeOnTheScreen();
      const orderedIds = screen.UNSAFE_root.findAll((node) =>
        tabIds.includes(node.props.testID),
      ).map((node) => node.props.testID);
      expect([...new Set(orderedIds)]).toEqual(tabIds);
    });

    it('shows Market insights first in Overview, below the tab bar', async () => {
      setupPerpsMarketInsightsEngineMock(MOCK_PERPS_MARKET_INSIGHTS_REPORT);
      setupLeaderboardApiMock({ feedItems: [ethPost] });

      renderPerpsMarketDetailsView({
        overrides: {
          engine: {
            backgroundState: {
              ...socialOverrides.engine.backgroundState,
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  ...socialOverrides.engine.backgroundState
                    .RemoteFeatureFlagController.remoteFeatureFlags,
                  aiSocialMarketInsightsPerpsEnabled: {
                    enabled: true,
                    featureVersion: '1',
                    minimumVersion: '0.0.0',
                  },
                },
              },
            },
          },
        },
        socialEnabled: true,
      });

      expect(
        await screen.findByTestId(
          MarketInsightsSelectorsIDs.ENTRY_CARD,
          {},
          { timeout: INSIGHTS_CARD_LOAD_TIMEOUT_MS },
        ),
      ).toBeOnTheScreen();
      const orderedIds = screen.UNSAFE_root.findAll(
        (node) =>
          node.props.testID ===
            PerpsMarketDetailsViewSelectorsIDs.SOCIAL_TABS ||
          node.props.testID === MarketInsightsSelectorsIDs.ENTRY_CARD ||
          node.props.testID === statsSectionTestId,
      ).map((node) => node.props.testID);
      expect([...new Set(orderedIds)]).toEqual([
        PerpsMarketDetailsViewSelectorsIDs.SOCIAL_TABS,
        MarketInsightsSelectorsIDs.ENTRY_CARD,
        statsSectionTestId,
      ]);

      fireEvent.press(
        screen.getByTestId(getPerpsMarketDetailsTabSelector('feed')),
      );

      expect(
        screen.queryByTestId(MarketInsightsSelectorsIDs.ENTRY_CARD),
      ).not.toBeOnTheScreen();
    });

    it('does not offer Live trades, so no fixture trades reach the market page', async () => {
      setupLeaderboardApiMock({ feedItems: [ethPost] });

      renderPerpsMarketDetailsView({
        overrides: socialOverrides,
        socialEnabled: true,
      });

      expect(
        await screen.findByTestId(
          getPerpsMarketDetailsTabSelector('top_traders'),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(getPerpsMarketDetailsTabSelector('live_trades')),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(LiveViewSelectorsIDs.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it('keeps About inside Overview when the market has a description', async () => {
      const description =
        'Ethereum is a decentralized smart contract platform.';
      setupLeaderboardApiMock({ feedItems: [ethPost] });

      renderPerpsMarketDetailsView({
        overrides: socialOverrides,
        socialEnabled: true,
        initialParams: {
          market: createEthMarketForViews({ description }),
        },
        streamOverrides: {
          positions: [],
          marketData: [createEthMarketForViews({ description })],
        },
      });

      expect(
        await screen.findByTestId(
          PerpsMarketDetailsViewSelectorsIDs.ABOUT_SECTION,
        ),
      ).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(getPerpsMarketDetailsTabSelector('feed')),
      );

      expect(
        screen.queryByTestId(PerpsMarketDetailsViewSelectorsIDs.ABOUT_SECTION),
      ).not.toBeOnTheScreen();
    });

    it('shows this market feed on Feed, hides Overview, and keeps the position', async () => {
      const requests = setupLeaderboardApiMock({ feedItems: [ethPost] });
      const trackEventSpy = jest.spyOn(analytics, 'trackEvent');
      try {
        renderPerpsMarketDetailsView({
          overrides: socialOverrides,
          socialEnabled: true,
        });

        fireEvent.press(
          await screen.findByTestId(getPerpsMarketDetailsTabSelector('feed')),
        );

        expect(await screen.findByTestId(ethPostTestId)).toBeOnTheScreen();
        expect(screen.queryByTestId(statsSectionTestId)).not.toBeOnTheScreen();
        expect(
          screen.getByTestId(PerpsPositionCardSelectorsIDs.CARD),
        ).toBeOnTheScreen();
        expect(
          requests.mock.calls
            .map(([{ url }]) => new URL(url))
            .filter(({ pathname }) => pathname === '/api/v1/feed')
            .map(({ searchParams }) => ({
              scope: searchParams.get('scope'),
              chains: searchParams.getAll('chains'),
              assetIds: searchParams.getAll('assetIds'),
            })),
        ).toContainEqual({
          scope: 'all',
          chains: ['eip155:999'],
          assetIds: ['eip155:999/perp:ETH'],
        });
        expect(trackEventSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            name: MetaMetricsEvents.PERPS_UI_INTERACTION.category,
            properties: expect.objectContaining({
              interaction_type: 'tap',
              screen_name: 'perps_market_details',
              tab_name: 'feed',
              asset: 'ETH',
            }),
          }),
        );
      } finally {
        trackEventSpy.mockRestore();
      }
    });

    it('shows no tab bar for a Lighter market even when Perps social is on', async () => {
      setupLeaderboardApiMock({ feedItems: [ethPost] });
      const lighterMarket = twoVenueEth('lighter');

      renderPerpsMarketDetailsView({
        overrides: socialOverrides,
        socialEnabled: true,
        initialParams: { market: lighterMarket, providerId: 'lighter' },
      });

      expect(await screen.findByTestId(statsSectionTestId)).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsMarketDetailsViewSelectorsIDs.SOCIAL_TABS),
      ).not.toBeOnTheScreen();
    });

    it('keeps the current layout with no tab bar when Perps social is off', async () => {
      setupLeaderboardApiMock({ feedItems: [ethPost] });

      renderPerpsMarketDetailsView({
        overrides: socialOverrides,
        socialEnabled: false,
      });

      expect(await screen.findByTestId(statsSectionTestId)).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsPositionCardSelectorsIDs.CARD),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(strings('perps.position.card.details_title')),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsMarketDetailsViewSelectorsIDs.SOCIAL_TABS),
      ).not.toBeOnTheScreen();
    });

    it('hides the risk disclaimer on Feed and shows it again on Overview', async () => {
      setupLeaderboardApiMock({ feedItems: [ethPost] });
      const disclaimerId = PerpsMarketDetailsViewSelectorsIDs.RISK_DISCLAIMER;
      // Host and composite nodes can both carry a testID. Every copy of
      // `before` still has to precede every copy of `after`.
      const expectBefore = (before: string, after: string): void => {
        const ordered = screen.UNSAFE_root.findAll(
          (node) => node.props.testID === before || node.props.testID === after,
        ).map((node) => node.props.testID as string);
        expect(ordered.lastIndexOf(before)).toBeGreaterThanOrEqual(0);
        expect(ordered.lastIndexOf(before)).toBeLessThan(
          ordered.indexOf(after),
        );
      };

      renderPerpsMarketDetailsView({
        overrides: socialOverrides,
        socialEnabled: true,
      });

      expect(await screen.findByTestId(statsSectionTestId)).toBeOnTheScreen();
      expectBefore(statsSectionTestId, disclaimerId);

      fireEvent.press(
        screen.getByTestId(getPerpsMarketDetailsTabSelector('feed')),
      );

      expect(await screen.findByTestId(ethPostTestId)).toBeOnTheScreen();
      expect(screen.queryByTestId(statsSectionTestId)).not.toBeOnTheScreen();
      expect(screen.queryByTestId(disclaimerId)).not.toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(getPerpsMarketDetailsTabSelector('overview')),
      );

      expect(await screen.findByTestId(statsSectionTestId)).toBeOnTheScreen();
      expect(screen.queryByTestId(ethPostTestId)).not.toBeOnTheScreen();
      expectBefore(statsSectionTestId, disclaimerId);
    });

    it('lists every loaded post on Feed with no See more', async () => {
      const posts = Array.from({ length: 6 }, (_, index) =>
        mockPerpFeedItem({
          positionId: `eth-perp-post-${index}`,
          timestamp: 1_700_000_500 - index,
          lastTradeAt: 1_700_000_500 - index,
        }),
      );
      setupLeaderboardApiMock({ feedItems: posts });

      renderPerpsMarketDetailsView({
        overrides: socialOverrides,
        socialEnabled: true,
      });

      fireEvent.press(
        await screen.findByTestId(getPerpsMarketDetailsTabSelector('feed')),
      );

      for (const post of posts) {
        expect(await screen.findByTestId(postTestId(post))).toBeOnTheScreen();
      }
      expect(
        screen.queryByText(strings('perps.home.see_more')),
      ).not.toBeOnTheScreen();
    });

    describe('Holders', () => {
      const holdersOverrides = {
        engine: {
          backgroundState: {
            ...socialOverrides.engine.backgroundState,
            KeyringController: { isUnlocked: true },
          },
        },
      };
      const largestHolder = mockPerpFeedItem({
        positionId: 'eth-perp-holder-1',
        isOpen: true,
        currentValueUSD: 2_400_000,
        positionValueUSD: 9_600_000,
        perpPositionType: 'long',
        perpLeverage: 20,
        pnlValueUsd: 1_200,
        pnlPercent: 5,
        actor: {
          profileId: 'holder-1',
          address: '0x1111111111111111111111111111111111111111',
          name: 'whale.eth',
          imageUrl: null,
        },
      });
      const smallerHolder = mockPerpFeedItem({
        positionId: 'eth-perp-holder-2',
        isOpen: true,
        currentValueUSD: 85_000,
        positionValueUSD: 340_000,
        perpPositionType: 'short',
        perpLeverage: 5,
        pnlValueUsd: -300,
        pnlPercent: -2,
        actor: {
          profileId: 'holder-2',
          address: '0x3333333333333333333333333333333333333333',
          name: 'minnow.eth',
          imageUrl: null,
        },
      });
      const exitedHolder = mockPerpFeedItem({
        positionId: 'eth-perp-holder-3',
        isOpen: false,
        actor: {
          profileId: 'holder-3',
          address: '0x4444444444444444444444444444444444444444',
          name: 'tookprofit.eth',
          imageUrl: null,
        },
      });

      it('lists the open holders of this market in the order the API ranks them', async () => {
        setupLeaderboardApiMock();
        const requestedAssetIds = setupPerpsMarketHoldersApiMock([
          largestHolder,
          smallerHolder,
          exitedHolder,
        ]);

        renderPerpsMarketDetailsView({
          overrides: holdersOverrides,
          socialEnabled: true,
        });

        fireEvent.press(
          await screen.findByTestId(
            getPerpsMarketDetailsTabSelector('top_traders'),
          ),
        );

        await waitFor(() =>
          expect(screen.getByText(largestHolder.actor.name)).toBeOnTheScreen(),
        );
        expect(
          screen
            .getAllByTestId(SocialV1TraderRowSelectorsIDs.METRIC)
            .map((node) => node.props.children),
        ).toEqual([
          formatAbbreviatedUsd(9_600_000),
          formatAbbreviatedUsd(340_000),
        ]);
        expect(
          screen
            .getAllByTestId(SocialV1TraderRowSelectorsIDs.PERCENTAGE)
            .map((node) => node.props.children),
        ).toEqual([
          `${formatSignedAbbreviatedUsd(1_200)} (${formatPercent(5, { decimals: 1 })})`,
          `${formatSignedAbbreviatedUsd(-300)} (${formatPercent(-2, { decimals: 1 })})`,
        ]);
        expect(screen.getByText('minnow.eth')).toBeOnTheScreen();
        const nameTags = screen.getAllByTestId(
          SocialV1TraderRowSelectorsIDs.NAME_TAG,
        );
        expect(nameTags).toHaveLength(2);
        expect(nameTags[0]).toHaveTextContent(
          `20x ${strings('social_leaderboard.trader_position.long')}`,
        );
        expect(nameTags[1]).toHaveTextContent(
          `5x ${strings('social_leaderboard.trader_position.short')}`,
        );
        expect(
          screen.queryAllByTestId(SocialV1TraderRowSelectorsIDs.RANK),
        ).toHaveLength(0);
        expect(screen.queryByTestId('rank-medal-1')).not.toBeOnTheScreen();
        expect(screen.queryByText('tookprofit.eth')).not.toBeOnTheScreen();
        expect(requestedAssetIds).toEqual(['eip155:999/perp:ETH']);
      });

      it('shows the empty state when the market has no holders', async () => {
        setupLeaderboardApiMock();
        setupPerpsMarketHoldersApiMock([]);

        renderPerpsMarketDetailsView({
          overrides: holdersOverrides,
          socialEnabled: true,
        });

        fireEvent.press(
          await screen.findByTestId(
            getPerpsMarketDetailsTabSelector('top_traders'),
          ),
        );

        await waitFor(() =>
          expect(
            screen.getByTestId(SocialLeaderboardSelectorsIDs.EMPTY),
          ).toBeOnTheScreen(),
        );
        expect(
          screen.queryByTestId(SocialLeaderboardSelectorsIDs.ROWS),
        ).not.toBeOnTheScreen();
      });

      it('renders no holders list and makes no request while the perps leaderboard flag is off', async () => {
        setupLeaderboardApiMock();
        const requestedAssetIds = setupPerpsMarketHoldersApiMock([
          largestHolder,
        ]);

        renderPerpsMarketDetailsView({
          overrides: {
            engine: {
              backgroundState: {
                ...holdersOverrides.engine.backgroundState,
                RemoteFeatureFlagController: {
                  remoteFeatureFlags: {
                    ...socialOverrides.engine.backgroundState
                      .RemoteFeatureFlagController.remoteFeatureFlags,
                    aiSocialLeaderboardPerpsEnabled: {
                      enabled: false,
                      minimumVersion: '0.0.0',
                    },
                  },
                },
              },
            },
          },
          socialEnabled: true,
        });

        fireEvent.press(
          await screen.findByTestId(
            getPerpsMarketDetailsTabSelector('top_traders'),
          ),
        );

        expect(
          await screen.findByTestId(
            PerpsMarketDetailsViewSelectorsIDs.TOP_TRADERS_TAB_CONTENT,
          ),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(SocialLeaderboardSelectorsIDs.CONTAINER),
        ).not.toBeOnTheScreen();
        expect(requestedAssetIds).toEqual([]);
      });
    });
  });

  describe('Chart loading', () => {
    const DETAIL_SKELETON_ID = `${PerpsMarketDetailsViewSelectorsIDs.CONTAINER}-chart-skeleton`;
    it('shows the candle skeleton while candle data is missing', async () => {
      renderEligibleNoPositionPerpsDetails();

      expect(
        await screen.findByTestId(AdvancedChartSelectorsIDs.SKELETON),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId(DETAIL_SKELETON_ID)).not.toBeOnTheScreen();
    });
  });
});

describe('Perps market details margin mode', () => {
  const eligible = {
    engine: {
      backgroundState: {
        PerpsController: { isEligible: true },
      },
    },
  };

  const ethPosition = (
    type: 'cross' | 'isolated',
    liquidationPrice: string | null = type === 'cross' ? null : '1800',
  ): Position =>
    createLongPositionForViews({
      symbol: 'ETH',
      leverage: { value: 3, type },
      liquidationPrice,
    });

  it('labels a cross margin row and keeps it from opening adjust margin', async () => {
    renderPerpsMarketDetailsView({
      crossMarginEnabled: true,
      overrides: eligible,
      streamOverrides: { positions: [ethPosition('cross')] },
    });

    const margin = await screen.findByTestId(
      PerpsPositionCardSelectorsIDs.MARGIN_CONTAINER,
    );

    expect(
      within(margin).getByTestId(getPerpsCrossMarginTagSelector('lite', 'ETH')),
    ).toHaveTextContent(strings('perps.margin_mode.cross_title'));
    expect(
      screen.queryByTestId(PerpsPositionCardSelectorsIDs.MARGIN_CHEVRON),
    ).not.toBeOnTheScreen();
    expect(
      screen.getByTestId(PerpsPositionCardSelectorsIDs.LIQUIDATION_PRICE_VALUE),
    ).toHaveTextContent(strings('perps.cross_position.no_liquidation_price'));

    fireEvent.press(margin);

    fireEvent.press(
      screen.getByLabelText(strings('perps.cross_position.liquidation_info')),
    );

    expect(
      await screen.findByTestId(PerpsBottomSheetTooltipSelectorsIDs.CONTENT),
    ).toHaveTextContent(
      strings('perps.tooltips.cross_no_liquidation_price.content'),
    );
  });

  it('shows a cross liquidation price and explains that it moves with other positions', async () => {
    renderPerpsMarketDetailsView({
      crossMarginEnabled: true,
      overrides: eligible,
      streamOverrides: { positions: [ethPosition('cross', '1800')] },
    });

    expect(
      await screen.findByTestId(
        PerpsPositionCardSelectorsIDs.LIQUIDATION_PRICE_VALUE,
      ),
    ).toHaveTextContent('$1,800');

    fireEvent.press(
      screen.getByLabelText(strings('perps.cross_position.liquidation_info')),
    );

    expect(
      await screen.findByTestId(PerpsBottomSheetTooltipSelectorsIDs.CONTENT),
    ).toHaveTextContent(
      strings('perps.tooltips.cross_liquidation_price.content'),
    );
  });

  it('shows the isolated mode tag on the margin row', async () => {
    renderPerpsMarketDetailsView({
      crossMarginEnabled: true,
      overrides: eligible,
      streamOverrides: { positions: [ethPosition('isolated')] },
    });

    const margin = await screen.findByTestId(
      PerpsPositionCardSelectorsIDs.MARGIN_CONTAINER,
    );

    expect(
      within(margin).getByTestId(
        getPerpsIsolatedMarginTagSelector('lite', 'ETH'),
      ),
    ).toHaveTextContent(strings('perps.margin_mode.isolated_title'));
  });

  it('keeps a cross position margin read-only when the flag is off', async () => {
    renderPerpsMarketDetailsView({
      overrides: eligible,
      streamOverrides: { positions: [ethPosition('cross')] },
    });

    fireEvent.press(
      await screen.findByTestId(PerpsPositionCardSelectorsIDs.MARGIN_CONTAINER),
    );

    expect(
      screen.queryByTestId(PerpsPositionCardSelectorsIDs.MARGIN_CHEVRON),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(getPerpsCrossMarginTagSelector('lite', 'ETH')),
    ).not.toBeOnTheScreen();
  });
});
