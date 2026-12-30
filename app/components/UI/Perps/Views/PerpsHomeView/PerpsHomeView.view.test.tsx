/**
 * Component view tests for PerpsHomeView.
 * State-driven via Redux and stream overrides; no hook mocks.
 */
import '../../../../../../tests/component-view/mocks';

import React, { type ComponentType } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { Text, View } from 'react-native';
import {
  act,
  cleanup,
  fireEvent,
  screen,
  userEvent,
  waitFor,
  within,
} from '@testing-library/react-native';
import {
  MarketCategory,
  PERPS_CONSTANTS,
  PERPS_EVENT_VALUE,
  type PerpsMarketData,
} from '@metamask/perps-controller';
import Engine from '../../../../../core/Engine';
import Routes from '../../../../../constants/navigation/Routes';
import { strings } from '../../../../../../locales/i18n';
import {
  formatCrossMarginRatio,
  formatPerpsBalance,
} from '../../utils/formatUtils';
import { createActiveABTestAssignment } from '../../../../../util/analytics/activeABTestAssignments';
import {
  createBtcMarketForViews,
  createCrossMarginAccountForViews,
  createEthMarketForViews,
  createFundedAccountForViews,
  createHomeExploreAssignmentForViews,
  createLongPositionForViews,
} from '../../../../../../tests/component-view/fixtures/perpsViewFixtures';
import type { RootState } from '../../../../../reducers';
import type { DeepPartial } from '../../../../../util/test/renderWithProvider';
import {
  renderPerpsComponent,
  renderPerpsHomeView,
  type PerpsStreamControls,
} from '../../../../../../tests/component-view/renderers/perpsViewRenderer';
import { perpsTwoExchangeState } from '../../../../../../tests/component-view/presets/perpsTwoExchangePresets';
import { buildActivityCvPerpsOverviewOrderFill } from '../../../../../../tests/component-view/presets/activity';
import {
  getPerpsCrossMarginSummaryLabelSelector,
  getPerpsBalanceVenueSelector,
  getPerpsHomePositionCardVenueBadgeSelector,
  getPerpsLiveTradeRowSelector,
  getPerpsMarketRowItemSelector,
  PerpsBalanceBottomSheetSelectorsIDs,
  PerpsHomeViewSelectorsIDs,
  PerpsMarketBalanceActionsSelectorsIDs,
  PerpsProviderLogosSelectorsIDs,
  PerpsTradeSheetSelectorsIDs,
  PerpsWatchlistSelectorsIDs,
} from '../../Perps.testIds';
import PerpsBalanceBottomSheet from '../../components/PerpsBalanceBottomSheet';
import { clearExploreSessionTab } from '../../components/PerpsExploreSection/exploreSessionTab';
import { EXPLORE_WATCHLIST_TAB_ID } from '../../components/PerpsExploreSection/PerpsExploreSection.types';
import {
  PERPS_HOME_EXPLORE_AB_TEST_KEY,
  PERPS_LIVE_TRADES_AB_TEST_KEY,
  PerpsHomeExploreVariant,
  PerpsLiveTradesVariant,
} from '../../abTestConfig';
import { PerpsHomeSectionTestIds } from '../../components/PerpsHomeSection/PerpsHomeSection.testIds';
import { PerpsOutreachBannerSelectorsIDs } from '../../components/PerpsOutreachBanner';
import { HOME_SCREEN_CONFIG } from '../../constants/perpsConfig';
import {
  clearPerpsOutreachApiMocks,
  setupPerpsOutreachApiMock,
  waitForPerpsOutreachQuery,
} from '../../../../../../tests/component-view/api-mocking/perpsOutreach';
import {
  clearLeaderboardApiMock,
  getLeaderboardMessengerSpy,
  mockLeaderboardTraders,
  setupLeaderboardApiMock,
  type MockLeaderboardEntry,
} from '../../../../../../tests/component-view/api-mocking/socialLeaderboard';
import {
  createRouteParamsProbe,
  getRouteParamsProbeTestId,
} from '../../../../../../tests/component-view/render';
import { getTraderRowTestId } from '../../../../Views/Homepage/Sections/TopTraders/components/TraderRow.testIds';
import { mockPerpFeedItem } from '../../../SocialFeed/mocks/coreFeed.mock';
import { SocialFeedPostShellSelectorsIDs } from '../../../SocialFeed/components/SocialFeedPostShell.testIds';
import { SocialLeaderboardSelectorsIDs } from '../../../SocialLeaderboard';
import {
  SOCIAL_FEED_EMPTY_TEST_ID,
  SOCIAL_FEED_ERROR_TEST_ID,
  SOCIAL_FEED_RETRY_TEST_ID,
} from '../../../SocialFeed/components/SocialFeedStates.testIds';
import {
  perpsProviderState,
  wirePerpsControllerForStore,
  withLighterBuildEnabled,
} from '../../../../../../tests/component-view/helpers/perpsViewTestHelpers';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import {
  acceptSocialTerms,
  resetSocialTermsAcceptance,
} from '../../../../Views/SocialLeaderboard/terms/socialTermsAcceptance';

const eligibleOverrides = {
  engine: {
    backgroundState: {
      PerpsController: {
        isEligible: true,
        isFirstTimeUser: { mainnet: false, testnet: false },
      },
    },
  },
};

const ineligibleOverrides = {
  engine: {
    backgroundState: {
      PerpsController: {
        isEligible: false,
        isFirstTimeUser: { mainnet: false, testnet: false },
      },
    },
  },
};

beforeEach(async () => {
  await acceptSocialTerms();
});

afterEach(async () => {
  await resetSocialTermsAcceptance();
});

// Clears call history only for the controller mocks these tests assert on.
// jest.clearAllMocks() would also drop implementations set elsewhere in the file.
const clearPerpsControllerCallHistory = () => {
  jest
    .mocked(Engine.context.PerpsController.depositWithConfirmation)
    .mockClear();
  jest.mocked(Engine.context.PerpsController.toggleWatchlistMarket).mockClear();
};

describe('PerpsHomeView', () => {
  beforeEach(() => {
    clearPerpsControllerCallHistory();
    clearExploreSessionTab();
    setupPerpsOutreachApiMock();
  });

  afterEach(() => {
    cleanup();
    clearExploreSessionTab();
    clearPerpsOutreachApiMocks();
  });

  it('shows and dismisses an eligible Terminal outreach campaign', async () => {
    // The fixture's selected account enables the outreach query on the first
    // render. Leave the session profile unset: a profile that resolves after
    // mount changes the query key, aborts the in-flight request, and makes the
    // banner wait on a second round trip.
    const { queryClient } = renderPerpsHomeView({
      overrides: eligibleOverrides,
    });

    // On CI this case runs first in a fresh worker, where cold post-mount work
    // can outlast any `findBy*` budget. Wait for the answer, not a deadline.
    await act(() => waitForPerpsOutreachQuery(queryClient));

    expect(
      screen.getByTestId(PerpsOutreachBannerSelectorsIDs.BANNER),
    ).toBeOnTheScreen();

    fireEvent.press(
      screen.getByTestId(PerpsOutreachBannerSelectorsIDs.CLOSE_BUTTON),
    );

    await waitFor(() => {
      expect(
        screen.queryByTestId(PerpsOutreachBannerSelectorsIDs.BANNER),
      ).not.toBeOnTheScreen();
    });
  });

  it('opens the perps tutorial from Learn more with the home source', async () => {
    renderPerpsHomeView({
      overrides: eligibleOverrides,
      extraRoutes: [
        {
          name: Routes.PERPS.TUTORIAL,
          Component: createRouteParamsProbe(
            Routes.PERPS.TUTORIAL,
          ) as ComponentType<unknown>,
        },
      ],
    });

    fireEvent.press(
      await screen.findByTestId(PerpsHomeViewSelectorsIDs.LEARN_MORE_BUTTON),
    );

    const probe = await screen.findByTestId(
      getRouteParamsProbeTestId(Routes.PERPS.TUTORIAL),
    );
    expect(JSON.parse(probe.props.children as string)).toEqual({
      source: PERPS_EVENT_VALUE.SOURCE.PERPS_HOME,
    });
  });

  it('opens the Activity screen from the header Activity button', async () => {
    renderPerpsHomeView({
      overrides: eligibleOverrides,
      extraRoutes: [
        {
          name: Routes.PERPS.ACTIVITY,
          Component: createRouteParamsProbe(
            Routes.PERPS.ACTIVITY,
          ) as ComponentType<unknown>,
        },
      ],
    });

    fireEvent.press(
      await screen.findByTestId(PerpsHomeViewSelectorsIDs.ACTIVITY_BUTTON),
    );

    const probe = await screen.findByTestId(
      getRouteParamsProbeTestId(Routes.PERPS.ACTIVITY),
    );
    expect(JSON.parse(probe.props.children as string)).toEqual({
      redirectToPerpsTransactions: true,
      showBackButton: true,
    });
  });

  it('shows Add funds as the next action for a no-funds trader', async () => {
    const depositWithConfirmation = Engine.context.PerpsController
      .depositWithConfirmation as jest.Mock;

    renderPerpsHomeView({
      overrides: eligibleOverrides,
      streamOverrides: {
        account: createFundedAccountForViews('0'),
        positions: [],
        orders: [],
        marketData: [createEthMarketForViews()],
      },
    });

    const addFundsButton = await screen.findByTestId(
      PerpsMarketBalanceActionsSelectorsIDs.ADD_FUNDS_BUTTON,
    );

    expect(
      screen.getByTestId(PerpsMarketBalanceActionsSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
    expect(addFundsButton).toBeOnTheScreen();

    fireEvent.press(addFundsButton);

    await waitFor(() => {
      expect(depositWithConfirmation).toHaveBeenCalledWith({
        amount: undefined,
        placeOrder: false,
      });
    });
  });

  it('retries an order authentication failure and accepts an empty snapshot', async () => {
    const { stream } = renderPerpsHomeView({ overrides: eligibleOverrides });
    await screen.findByTestId(PerpsHomeViewSelectorsIDs.HOME_HEADING);

    act(() => {
      stream.emitOrdersError(new Error('Trading key unavailable'));
    });

    expect(
      await screen.findByTestId(PerpsHomeViewSelectorsIDs.ORDERS_ERROR),
    ).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId(PerpsHomeViewSelectorsIDs.ORDERS_RETRY));
    expect(stream.getOrdersReconnectCount()).toBe(1);
    expect(stream.getFillsReconnectCount()).toBe(1);
    act(() => {
      stream.emitOrders([]);
    });

    await waitFor(() => {
      expect(
        screen.queryByTestId(PerpsHomeViewSelectorsIDs.ORDERS_ERROR),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsHomeViewSelectorsIDs.ORDERS_RETRY),
      ).not.toBeOnTheScreen();
    });
  });

  it('deposits from Add funds and reflects the updated Perps balance from the account stream', async () => {
    const depositWithConfirmation = Engine.context.PerpsController
      .depositWithConfirmation as jest.Mock;

    const { stream } = renderPerpsHomeView({
      overrides: eligibleOverrides,
      streamOverrides: {
        account: createFundedAccountForViews('100'),
        positions: [],
        orders: [],
        marketData: [createEthMarketForViews()],
      },
    });

    expect(
      await screen.findByTestId(
        PerpsMarketBalanceActionsSelectorsIDs.BALANCE_VALUE,
      ),
    ).toHaveTextContent('$100');

    fireEvent.press(
      screen.getByTestId(
        PerpsMarketBalanceActionsSelectorsIDs.ADD_FUNDS_BUTTON,
      ),
    );

    await waitFor(() => {
      expect(depositWithConfirmation).toHaveBeenCalledWith({
        amount: undefined,
        placeOrder: false,
      });
    });

    act(() => {
      stream.emitAccount(createFundedAccountForViews('180'));
    });

    await waitFor(() => {
      expect(
        screen.getByTestId(PerpsMarketBalanceActionsSelectorsIDs.BALANCE_VALUE),
      ).toHaveTextContent('$180');
    });
  });

  it('withholds the portfolio subtotal until all enabled venues report', async () => {
    const { stream } = renderPerpsHomeView({
      overrides: eligibleOverrides,
      streamOverrides: {
        account: {
          ...createFundedAccountForViews('100'),
          aggregate: {
            status: 'partial',
            availableProviders: ['hyperliquid'],
            unavailableProviders: [],
            pendingProviders: ['lighter'],
          },
        },
        positions: [createLongPositionForViews()],
        orders: [],
        marketData: [createEthMarketForViews()],
      },
    });

    const balance = await screen.findByTestId(
      PerpsMarketBalanceActionsSelectorsIDs.BALANCE_VALUE,
    );
    expect(balance).toHaveTextContent('$---');
    expect(
      screen.queryByTestId(
        PerpsMarketBalanceActionsSelectorsIDs.AVAILABLE_BALANCE_TEXT,
      ),
    ).toBeNull();
    expect(
      screen.queryByTestId(PerpsHomeViewSelectorsIDs.POSITIONS_PNL_VALUE),
    ).toBeNull();

    act(() => {
      stream.emitAccount({
        ...createFundedAccountForViews('150'),
        aggregate: {
          status: 'complete',
          availableProviders: ['hyperliquid', 'lighter'],
          unavailableProviders: [],
        },
      });
    });

    await waitFor(() => expect(balance).toHaveTextContent('$150'));
  });

  describe('exchange logos beside the available balance', () => {
    withLighterBuildEnabled();

    const lighterEnabledOverrides = (
      activeProvider: 'hyperliquid' | 'lighter' | 'aggregated',
    ): DeepPartial<RootState> => ({
      engine: {
        backgroundState: {
          PerpsController: {
            isEligible: true,
            isFirstTimeUser: { mainnet: false, testnet: false },
            activeProvider,
          },
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              perpsLighterProviderEnabled: {
                enabled: true,
                minimumVersion: '0.0.0',
              },
            },
          },
        },
      },
    });

    const renderFundedHome = (
      activeProvider: 'hyperliquid' | 'lighter' | 'aggregated',
      balance = '100',
    ): ReturnType<typeof renderPerpsHomeView> =>
      renderPerpsHomeView({
        overrides: lighterEnabledOverrides(activeProvider),
        streamOverrides: {
          account: {
            ...createFundedAccountForViews(balance),
            spendableBalance: '40',
          },
          positions: [],
          orders: [],
          marketData: [createEthMarketForViews()],
        },
      });

    it('keeps the available line free of exchange logos when Lighter is disabled', async () => {
      process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED = 'false';

      renderPerpsHomeView({
        overrides: eligibleOverrides,
        streamOverrides: {
          account: createFundedAccountForViews('100'),
          positions: [],
          orders: [],
          marketData: [createEthMarketForViews()],
        },
      });

      expect(
        await screen.findByTestId(
          PerpsMarketBalanceActionsSelectorsIDs.AVAILABLE_BALANCE_TEXT,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsProviderLogosSelectorsIDs.CONTAINER),
      ).toBeNull();
    });

    it('shows the HyperLiquid logo beside the available balance', async () => {
      renderFundedHome('hyperliquid');

      expect(await screen.findByLabelText('HyperLiquid')).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsProviderLogosSelectorsIDs.LIGHTER),
      ).toBeNull();
      expect(
        screen.getByTestId(
          PerpsMarketBalanceActionsSelectorsIDs.AVAILABLE_BALANCE_ROW,
        ),
      ).toHaveTextContent(
        `${formatPerpsBalance('40')} ${strings('perps.available')}`,
      );
      expect(
        screen.getByTestId(
          PerpsMarketBalanceActionsSelectorsIDs.AVAILABLE_BALANCE_TEXT,
        ),
      ).toHaveTextContent(formatPerpsBalance('40'));
    });

    it('shows the Lighter logo when Lighter is the active provider', async () => {
      renderFundedHome('lighter');

      expect(await screen.findByLabelText('Lighter')).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsProviderLogosSelectorsIDs.HYPERLIQUID),
      ).toBeNull();
    });

    it('shows overlapped Hyperliquid and Lighter logos in aggregated mode', async () => {
      renderFundedHome('aggregated');

      expect(
        await screen.findByLabelText('HyperLiquid, Lighter'),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsProviderLogosSelectorsIDs.HYPERLIQUID),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsProviderLogosSelectorsIDs.LIGHTER),
      ).toBeOnTheScreen();
    });

    it('hides exchange logos when the balance is empty', async () => {
      renderPerpsHomeView({
        overrides: lighterEnabledOverrides('aggregated'),
        streamOverrides: {
          account: createFundedAccountForViews('0'),
          positions: [],
          orders: [],
          marketData: [createEthMarketForViews()],
        },
      });

      expect(
        await screen.findByTestId(
          PerpsMarketBalanceActionsSelectorsIDs.ADD_FUNDS_BUTTON,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsProviderLogosSelectorsIDs.CONTAINER),
      ).toBeNull();
      expect(
        screen.queryByTestId(
          PerpsMarketBalanceActionsSelectorsIDs.AVAILABLE_BALANCE_TEXT,
        ),
      ).toBeNull();
    });

    it('keeps exchange logos visible when privacy mode hides the amount', async () => {
      const hyperliquidOverrides = lighterEnabledOverrides('hyperliquid');

      renderPerpsHomeView({
        overrides: {
          ...hyperliquidOverrides,
          engine: {
            backgroundState: {
              ...hyperliquidOverrides.engine?.backgroundState,
              PreferencesController: {
                privacyMode: true,
              },
            },
          },
        },
        streamOverrides: {
          account: {
            ...createFundedAccountForViews('100'),
            spendableBalance: '40',
          },
          positions: [],
          orders: [],
          marketData: [createEthMarketForViews()],
        },
      });

      expect(await screen.findByLabelText('HyperLiquid')).toBeOnTheScreen();
      expect(screen.queryByText(formatPerpsBalance('40'))).toBeNull();
      expect(screen.queryByText(formatPerpsBalance('100'))).toBeNull();
      expect(screen.getByText(strings('perps.available'))).toBeOnTheScreen();
    });
  });

  describe('per-exchange balance sheet', () => {
    withLighterBuildEnabled();

    const openBreakdown = async () => {
      fireEvent.press(
        await screen.findByTestId(PerpsHomeViewSelectorsIDs.BALANCE_BUTTON),
      );
    };

    it('shows one total, both logos, and a default tag on the default exchange', async () => {
      renderPerpsHomeView(perpsTwoExchangeState('bothFunded'));

      await waitFor(() => {
        expect(
          screen.getByTestId(
            PerpsMarketBalanceActionsSelectorsIDs.BALANCE_VALUE,
          ),
        ).toHaveTextContent(formatPerpsBalance('150'));
      });
      expect(
        screen.getByTestId(PerpsProviderLogosSelectorsIDs.HYPERLIQUID),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsProviderLogosSelectorsIDs.LIGHTER),
      ).toBeOnTheScreen();

      await openBreakdown();

      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsBalanceVenueSelector.row('hyperliquid')),
        ).toBeOnTheScreen();
      });
      expect(
        screen.getByTestId(
          getPerpsBalanceVenueSelector.defaultTag('hyperliquid'),
        ),
      ).toHaveTextContent(strings('perps.trade_on.default_tag'));
      expect(
        screen.getByTestId(getPerpsBalanceVenueSelector.balance('hyperliquid')),
      ).toHaveTextContent(formatPerpsBalance('100'));
      expect(
        screen.getByTestId(getPerpsBalanceVenueSelector.balance('lighter')),
      ).toHaveTextContent(formatPerpsBalance('50'));
      expect(
        screen.getByTestId(getPerpsBalanceVenueSelector.pnl('hyperliquid')),
      ).toBeOnTheScreen();
    });

    it('shows a zero balance for an exchange that loaded empty', async () => {
      renderPerpsHomeView(perpsTwoExchangeState('oneFunded'));
      await openBreakdown();

      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsBalanceVenueSelector.balance('lighter')),
        ).toHaveTextContent(formatPerpsBalance('0'));
      });
      expect(
        screen.queryByTestId(getPerpsBalanceVenueSelector.error('lighter')),
      ).toBeNull();
      expect(
        screen.getByTestId(getPerpsBalanceVenueSelector.pnl('lighter')),
      ).toHaveTextContent(/^-$/);
      expect(
        screen.queryByTestId(
          getPerpsBalanceVenueSelector.metricSelectors('lighter')
            .accountRatioValue,
        ),
      ).toBeNull();
    });

    it('keeps the loaded exchange and shows an error for the one that failed', async () => {
      renderPerpsHomeView(perpsTwoExchangeState('lighterDown'));

      await waitFor(() => {
        expect(
          screen.getByTestId(
            PerpsMarketBalanceActionsSelectorsIDs.BALANCE_VALUE,
          ),
        ).toHaveTextContent(formatPerpsBalance('100'));
      });

      await openBreakdown();

      await waitFor(() => {
        expect(
          screen.getByTestId(
            getPerpsBalanceVenueSelector.balance('hyperliquid'),
          ),
        ).toHaveTextContent(formatPerpsBalance('100'));
      });
      expect(
        screen.getByTestId(getPerpsBalanceVenueSelector.error('lighter')),
      ).toHaveTextContent(
        strings('perps.balance_bottom_sheet.venue_unavailable'),
      );
      expect(
        screen.queryByTestId(getPerpsBalanceVenueSelector.balance('lighter')),
      ).toBeNull();
      expect(
        screen.getByTestId(PerpsBalanceBottomSheetSelectorsIDs.BALANCE_VALUE),
      ).toHaveTextContent(PERPS_CONSTANTS.FallbackPriceDisplay);
      expect(
        screen.getByTestId(PerpsBalanceBottomSheetSelectorsIDs.PNL_VALUE),
      ).toHaveTextContent(
        new RegExp(`^${PERPS_CONSTANTS.FallbackDataDisplay}$`),
      );
    });

    it('opens the empty breakdown from Home when both exchanges reported and neither is funded, and offers Add funds there', async () => {
      const { overrides, streamOverrides } =
        perpsTwoExchangeState('noneFunded');
      renderPerpsHomeView({
        overrides: {
          ...overrides,
          engine: {
            backgroundState: {
              ...overrides.engine?.backgroundState,
              ...eligibleOverrides.engine.backgroundState,
              // The preset seeds a pending confirmation transaction. Clear it
              // so Add funds navigates immediately.
              TransactionController: { transactions: [] },
              PerpsController: {
                ...overrides.engine?.backgroundState?.PerpsController,
                ...eligibleOverrides.engine.backgroundState.PerpsController,
              },
            },
          },
        },
        extraRoutes: [
          {
            name: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
            mount: 'perps-root' as const,
            Component: createRouteParamsProbe(
              Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
            ) as ComponentType<unknown>,
          },
        ],
        streamOverrides,
      });

      // Home keeps its own Add funds action in place.
      expect(
        await screen.findByTestId(
          PerpsMarketBalanceActionsSelectorsIDs.ADD_FUNDS_BUTTON,
        ),
      ).toBeOnTheScreen();

      fireEvent.press(
        await screen.findByTestId(
          PerpsHomeViewSelectorsIDs.AVAILABLE_BALANCE_BUTTON,
        ),
      );

      expect(
        await screen.findByTestId(getPerpsBalanceVenueSelector.row('lighter')),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(getPerpsBalanceVenueSelector.row('hyperliquid')),
      ).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(
          PerpsBalanceBottomSheetSelectorsIDs.ADD_FUNDS_BUTTON,
        ),
      );

      // The sheet's Add funds opens the deposit confirmation.
      expect(
        await screen.findByTestId(
          getRouteParamsProbeTestId(
            Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
          ),
        ),
      ).toBeOnTheScreen();
    });

    it('shows a card per exchange with a total and P&L header when two exchanges report without cross exposure', async () => {
      // Cross margin is off and no venue holds a cross position, so there is
      // no cross margin summary to show next to the exchange cards.
      renderPerpsHomeView(perpsTwoExchangeState('bothFunded'));
      await openBreakdown();

      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsBalanceVenueSelector.row('lighter')),
        ).toBeOnTheScreen();
      });
      expect(
        screen.getByTestId(getPerpsBalanceVenueSelector.row('hyperliquid')),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsBalanceBottomSheetSelectorsIDs.PNL_VALUE),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PerpsBalanceBottomSheetSelectorsIDs.CROSS_MARGIN_SUMMARY,
        ),
      ).toBeNull();
      expect(
        screen.queryByTestId(
          getPerpsBalanceVenueSelector.metricSelectors('hyperliquid')
            .accountRatioValue,
        ),
      ).toBeNull();
      expect(
        screen.queryByTestId(
          PerpsBalanceBottomSheetSelectorsIDs.ADD_FUNDS_BUTTON,
        ),
      ).toBeNull();
      expect(
        screen.queryByTestId(
          PerpsBalanceBottomSheetSelectorsIDs.WITHDRAW_BUTTON,
        ),
      ).toBeNull();
    });

    it('shows per-exchange cross margin metrics on a funded exchange card when cross margin is enabled', async () => {
      renderPerpsHomeView({
        ...perpsTwoExchangeState('crossOnHyperliquid'),
        crossMarginEnabled: true,
      });
      await openBreakdown();

      await waitFor(() => {
        expect(
          screen.getByTestId(
            getPerpsBalanceVenueSelector.metricSelectors('hyperliquid')
              .accountRatioValue,
          ),
        ).toHaveTextContent(formatCrossMarginRatio(0.25));
      });
      expect(
        screen.getByTestId(getPerpsBalanceVenueSelector.row('lighter')),
      ).toBeOnTheScreen();
    });

    it('keeps the full single-pool sheet when only one exchange reports', async () => {
      renderPerpsHomeView({
        ...perpsTwoExchangeState('hyperliquidOnly'),
        // One exchange has no balance button; the sheet opens from the
        // available balance, which Cross margin makes tappable.
        crossMarginEnabled: true,
      });
      fireEvent.press(
        await screen.findByTestId(
          PerpsHomeViewSelectorsIDs.AVAILABLE_BALANCE_BUTTON,
        ),
      );

      await waitFor(() => {
        expect(
          screen.getByTestId(PerpsBalanceBottomSheetSelectorsIDs.PNL_VALUE),
        ).toBeOnTheScreen();
      });
      expect(
        screen.getByTestId(
          PerpsBalanceBottomSheetSelectorsIDs.ADD_FUNDS_BUTTON,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsBalanceBottomSheetSelectorsIDs.WITHDRAW_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(getPerpsBalanceVenueSelector.row('hyperliquid')),
      ).toBeNull();
    });

    it('shows one position row per exchange, including the same market on both', async () => {
      const sameMarket = perpsTwoExchangeState('sameMarketOnBoth');
      renderPerpsHomeView({
        ...sameMarket,
        streamOverrides: {
          ...sameMarket.streamOverrides,
          positions: [
            ...(sameMarket.streamOverrides.positions ?? []),
            createLongPositionForViews({
              providerId: 'hyperliquid',
              size: '0.02',
            }),
          ],
        },
      });

      await waitFor(() => {
        expect(
          screen.getByTestId(getPerpsHomePositionCardVenueBadgeSelector(0)),
        ).toBeOnTheScreen();
      });
      expect(
        screen.getByTestId(getPerpsHomePositionCardVenueBadgeSelector(1)),
      ).toBeOnTheScreen();
    });

    it('keeps today home when Lighter is disabled', async () => {
      process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED = 'false';
      renderPerpsHomeView({
        overrides: eligibleOverrides,
        streamOverrides: {
          account: createFundedAccountForViews('100'),
          positions: [createLongPositionForViews()],
          orders: [],
          marketData: [createEthMarketForViews()],
        },
      });

      await waitFor(() => {
        expect(
          screen.getByTestId(
            PerpsMarketBalanceActionsSelectorsIDs.BALANCE_VALUE,
          ),
        ).toHaveTextContent(formatPerpsBalance('100'));
      });
      expect(
        screen.queryByTestId(PerpsHomeViewSelectorsIDs.BALANCE_BUTTON),
      ).toBeNull();
      expect(
        screen.queryByTestId(PerpsProviderLogosSelectorsIDs.LIGHTER),
      ).toBeNull();
      expect(
        screen.queryByTestId(getPerpsBalanceVenueSelector.row('hyperliquid')),
      ).toBeNull();
      expect(
        screen.queryByTestId(getPerpsHomePositionCardVenueBadgeSelector(0)),
      ).toBeNull();
    });
  });

  describe('default exchange', () => {
    withLighterBuildEnabled();

    // The confirmation and the legacy withdraw screen open as screens nested
    // in the Perps root stack.
    const confirmationProbe = [
      {
        name: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
        mount: 'perps-root' as const,
        Component: createRouteParamsProbe(
          Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
        ) as ComponentType<unknown>,
      },
      { name: Routes.PERPS.WITHDRAW, mount: 'perps-root' as const },
    ];

    const lighterUnavailableOverrides = (): DeepPartial<RootState> => ({
      engine: {
        backgroundState: {
          PerpsController: {
            activeProvider: 'aggregated' as const,
            defaultProvider: 'lighter' as const,
          },
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              perpsLighterProviderEnabled: {
                enabled: false,
                minimumVersion: '0.0.0',
              },
            },
          },
        },
      },
    });

    const renderFunded = (overrides: DeepPartial<RootState>) =>
      renderPerpsHomeView({
        overrides: {
          ...eligibleOverrides,
          engine: {
            backgroundState: {
              ...eligibleOverrides.engine.backgroundState,
              ...overrides.engine?.backgroundState,
              // The preset seeds a pending confirmation transaction. Clear it
              // so the deposit and withdraw navigate immediately.
              TransactionController: { transactions: [] },
              PerpsController: {
                ...eligibleOverrides.engine.backgroundState.PerpsController,
                ...overrides.engine?.backgroundState?.PerpsController,
              },
            },
          },
        },
        extraRoutes: confirmationProbe,
        streamOverrides: {
          account: createFundedAccountForViews('100'),
          positions: [],
          orders: [],
          marketData: [createEthMarketForViews()],
        },
      });

    const readConfirmationParams = async (): Promise<{
      perpsProvider?: string;
    }> =>
      JSON.parse(
        (
          await screen.findByTestId(
            getRouteParamsProbeTestId(
              Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
            ),
          )
        ).props.children as string,
      );

    it('opens the Lighter deposit when Lighter is the saved default exchange', async () => {
      renderFunded(perpsProviderState('aggregated', 'lighter'));

      fireEvent.press(
        await screen.findByTestId(
          PerpsMarketBalanceActionsSelectorsIDs.ADD_FUNDS_BUTTON,
        ),
      );

      const params = await readConfirmationParams();
      expect(params.perpsProvider).toBe('lighter');
    });

    it('withdraws from Lighter when Lighter is the saved default exchange', async () => {
      renderFunded(perpsProviderState('aggregated', 'lighter'));

      fireEvent.press(
        await screen.findByTestId(
          PerpsMarketBalanceActionsSelectorsIDs.WITHDRAW_BUTTON,
        ),
      );

      const params = await readConfirmationParams();
      expect(params.perpsProvider).toBe('lighter');
    });

    it('keeps the controller routing for a deposit when Hyperliquid is the saved default exchange', async () => {
      renderFunded(perpsProviderState('aggregated', 'hyperliquid'));

      fireEvent.press(
        await screen.findByTestId(
          PerpsMarketBalanceActionsSelectorsIDs.ADD_FUNDS_BUTTON,
        ),
      );

      const params = await readConfirmationParams();
      expect(params.perpsProvider).toBeUndefined();
    });

    it('keeps the legacy withdraw screen when Hyperliquid is the saved default exchange', async () => {
      renderFunded(perpsProviderState('aggregated', 'hyperliquid'));

      fireEvent.press(
        await screen.findByTestId(
          PerpsMarketBalanceActionsSelectorsIDs.WITHDRAW_BUTTON,
        ),
      );

      expect(
        await screen.findByTestId(`route-${Routes.PERPS.WITHDRAW}`),
      ).toBeOnTheScreen();
    });

    it('falls back to Hyperliquid for a deposit when the saved Lighter default is unavailable', async () => {
      renderFunded(lighterUnavailableOverrides());

      fireEvent.press(
        await screen.findByTestId(
          PerpsMarketBalanceActionsSelectorsIDs.ADD_FUNDS_BUTTON,
        ),
      );

      const params = await readConfirmationParams();
      expect(params.perpsProvider).toBeUndefined();
    });

    it('falls back to the Hyperliquid withdraw when the saved Lighter default is unavailable', async () => {
      renderFunded(lighterUnavailableOverrides());

      fireEvent.press(
        await screen.findByTestId(
          PerpsMarketBalanceActionsSelectorsIDs.WITHDRAW_BUTTON,
        ),
      );

      expect(
        await screen.findByTestId(`route-${Routes.PERPS.WITHDRAW}`),
      ).toBeOnTheScreen();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Geo-block: ineligible user flows
  // ─────────────────────────────────────────────────────────────────────────

  describe('market sections with one market on both exchanges', () => {
    withLighterBuildEnabled();

    // ETH is listed on both exchanges, newly listed, moving, and watchlisted.
    const renderSharedEthHome = () => {
      const sameMarket = perpsTwoExchangeState('sameMarketOnBoth');
      const listedAt = Date.now() - 60_000;
      const enabled = { enabled: true, minimumVersion: '0.0.0' };
      renderPerpsHomeView({
        ...sameMarket,
        overrides: {
          engine: {
            backgroundState: {
              ...sameMarket.overrides.engine?.backgroundState,
              PerpsController: {
                ...sameMarket.overrides.engine?.backgroundState
                  ?.PerpsController,
                watchlistMarkets: { testnet: [], mainnet: ['ETH'] },
              },
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  ...sameMarket.overrides.engine?.backgroundState
                    ?.RemoteFeatureFlagController?.remoteFeatureFlags,
                  [PERPS_HOME_EXPLORE_AB_TEST_KEY]:
                    PerpsHomeExploreVariant.Control,
                  perpsTopMoversEnabled: enabled,
                  perpsRecentlyAddedEnabled: enabled,
                  perpsWatchlistV2Enabled: enabled,
                },
              },
            },
          },
        },
        streamOverrides: {
          ...sameMarket.streamOverrides,
          marketData: [
            createEthMarketForViews({ providerId: 'hyperliquid', listedAt }),
            createEthMarketForViews({ providerId: 'lighter', listedAt }),
          ],
        },
      });
    };

    it('shows one watchlist row per exchange', async () => {
      renderSharedEthHome();

      const watchlist = await screen.findByTestId(
        PerpsWatchlistSelectorsIDs.SECTION,
      );

      await waitFor(() =>
        expect(
          within(watchlist).getAllByTestId('perps-market-row-item-ETH'),
        ).toHaveLength(2),
      );
    });

    it('shows one top mover per exchange', async () => {
      renderSharedEthHome();

      const topMovers = await screen.findByTestId(
        PerpsHomeViewSelectorsIDs.TOP_MOVERS_LIST,
      );

      await waitFor(() =>
        expect(
          within(topMovers).getAllByTestId('perps-market-tile-card-ETH'),
        ).toHaveLength(2),
      );
    });

    it('shows one recently added tile per exchange', async () => {
      renderSharedEthHome();

      const recentlyAdded = await screen.findByTestId(
        PerpsHomeViewSelectorsIDs.RECENTLY_ADDED_SECTION,
      );

      await waitFor(() =>
        expect(
          within(recentlyAdded).getAllByTestId('perps-recently-added-tile-ETH'),
        ).toHaveLength(2),
      );
    });
  });

  describe('Geo-block: ineligible user flows', () => {
    let originalShowHeaderActionButtons: boolean;

    beforeEach(() => {
      originalShowHeaderActionButtons =
        HOME_SCREEN_CONFIG.ShowHeaderActionButtons;
      Object.assign(HOME_SCREEN_CONFIG, { ShowHeaderActionButtons: false });
    });

    afterEach(() => {
      Object.assign(HOME_SCREEN_CONFIG, {
        ShowHeaderActionButtons: originalShowHeaderActionButtons,
      });
    });

    it('geo-blocked user sees eligibility tooltip when pressing Add Funds on empty balance', async () => {
      // Arrange
      const depositWithConfirmation = Engine.context.PerpsController
        .depositWithConfirmation as jest.Mock;

      renderPerpsHomeView({
        overrides: ineligibleOverrides,
        streamOverrides: {
          account: createFundedAccountForViews('0'),
          positions: [],
          orders: [],
          marketData: [createEthMarketForViews()],
        },
      });

      // Act – press Add Funds from the balance-actions card (empty-balance entry point)
      fireEvent.press(
        await screen.findByTestId(
          PerpsMarketBalanceActionsSelectorsIDs.ADD_FUNDS_BUTTON,
        ),
      );

      // Assert – balance-actions geo-block tooltip appears; deposit never starts
      await waitFor(() => {
        expect(
          screen.getByTestId(
            PerpsMarketBalanceActionsSelectorsIDs.GEO_BLOCK_BOTTOM_SHEET_TOOLTIP,
          ),
        ).toBeOnTheScreen();
      });
      expect(depositWithConfirmation).not.toHaveBeenCalled();
    });

    it('geo-blocked funded-account user sees home-view eligibility tooltip when pressing footer Add Funds', async () => {
      // Arrange
      const depositWithConfirmation = Engine.context.PerpsController
        .depositWithConfirmation as jest.Mock;

      renderPerpsHomeView({
        overrides: ineligibleOverrides,
        streamOverrides: {
          account: createFundedAccountForViews('100'),
          positions: [],
          orders: [],
          marketData: [createEthMarketForViews()],
        },
      });

      // Act – non-empty balance exposes the fixed footer; press its Add Funds button
      fireEvent.press(
        await screen.findByTestId(PerpsHomeViewSelectorsIDs.ADD_FUNDS_BUTTON),
      );

      // Assert – home-view eligibility modal appears (separate from the balance-actions one)
      await waitFor(() => {
        expect(
          screen.getByTestId(PerpsHomeViewSelectorsIDs.GEO_BLOCK_TOOLTIP),
        ).toBeOnTheScreen();
      });
      expect(depositWithConfirmation).not.toHaveBeenCalled();
    });

    it('withdraw is NOT geo-blocked for restricted users — withdrawal must never trigger the eligibility tooltip (TAT-2337)', async () => {
      // Arrange – restricted user with funds; withdraw should bypass the geo-block check
      renderPerpsHomeView({
        overrides: ineligibleOverrides,
        streamOverrides: {
          account: createFundedAccountForViews('100'),
          positions: [],
          orders: [],
          marketData: [createEthMarketForViews()],
        },
      });

      // Act – press the footer Withdraw button (visible because balance is non-empty)
      fireEvent.press(
        await screen.findByTestId(PerpsHomeViewSelectorsIDs.WITHDRAW_BUTTON),
      );

      // Assert – neither geo-block tooltip path may appear; withdrawal proceeds unblocked
      await waitFor(() => {
        expect(
          screen.queryByTestId(PerpsHomeViewSelectorsIDs.GEO_BLOCK_TOOLTIP),
        ).not.toBeOnTheScreen();
        expect(
          screen.queryByTestId(
            PerpsMarketBalanceActionsSelectorsIDs.GEO_BLOCK_BOTTOM_SHEET_TOOLTIP,
          ),
        ).not.toBeOnTheScreen();
      });
    });

    it('geo-blocked Close All triggers the close-all tooltip and NOT the add-funds eligibility modal', async () => {
      // Arrange – restricted user who has an open position
      renderPerpsHomeView({
        overrides: ineligibleOverrides,
        streamOverrides: {
          account: createFundedAccountForViews('100'),
          positions: [createLongPositionForViews()],
          orders: [],
          marketData: [createEthMarketForViews()],
        },
      });

      // Wait for the position card to confirm the positions section rendered
      await screen.findByTestId(`${PerpsHomeViewSelectorsIDs.POSITION_CARD}-0`);

      // Act – press the positions-section "⋯" action button (Close All entry point)
      fireEvent.press(
        screen.getByTestId(PerpsHomeSectionTestIds.ACTION_BUTTON),
      );

      // Assert – the close-all geo-block tooltip appears
      await waitFor(() => {
        expect(
          screen.getByTestId(
            PerpsHomeViewSelectorsIDs.CLOSE_ALL_GEO_BLOCK_TOOLTIP,
          ),
        ).toBeOnTheScreen();
      });

      // The add-funds eligibility tooltip must stay hidden — two distinct geo-block paths
      expect(
        screen.queryByTestId(PerpsHomeViewSelectorsIDs.GEO_BLOCK_TOOLTIP),
      ).not.toBeOnTheScreen();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Live stream updates
  // ─────────────────────────────────────────────────────────────────────────

  describe('Live stream updates', () => {
    let originalShowHeaderActionButtons: boolean;

    beforeEach(() => {
      originalShowHeaderActionButtons =
        HOME_SCREEN_CONFIG.ShowHeaderActionButtons;
      Object.assign(HOME_SCREEN_CONFIG, { ShowHeaderActionButtons: false });
    });

    afterEach(() => {
      Object.assign(HOME_SCREEN_CONFIG, {
        ShowHeaderActionButtons: originalShowHeaderActionButtons,
      });
    });

    it('position section appears when stream delivers first positions to an empty account', async () => {
      // Arrange – start with no positions (section is hidden)
      const { stream } = renderPerpsHomeView({
        overrides: eligibleOverrides,
        streamOverrides: {
          account: createFundedAccountForViews('100'),
          positions: [],
          orders: [],
          marketData: [createEthMarketForViews()],
        },
      });

      // Position card must not be present yet
      expect(
        screen.queryByTestId(`${PerpsHomeViewSelectorsIDs.POSITION_CARD}-0`),
      ).not.toBeOnTheScreen();

      // Act – stream delivers the first position
      act(() => {
        stream.emitPositions([createLongPositionForViews()]);
      });

      // Assert – position card appears
      expect(
        await screen.findByTestId(
          `${PerpsHomeViewSelectorsIDs.POSITION_CARD}-0`,
        ),
      ).toBeOnTheScreen();
    });

    it('positions section PnL subtitle flips sign when account stream delivers negative unrealizedPnl', async () => {
      // Arrange – start with a position and a positive account P&L so the subtitle is visible
      const { stream } = renderPerpsHomeView({
        overrides: eligibleOverrides,
        streamOverrides: {
          account: {
            ...createFundedAccountForViews('100'),
            unrealizedPnl: '50',
          },
          positions: [createLongPositionForViews()],
          orders: [],
          marketData: [createEthMarketForViews()],
        },
      });

      // Wait for the position card, then verify the subtitle is shown with a positive value
      await screen.findByTestId(`${PerpsHomeViewSelectorsIDs.POSITION_CARD}-0`);
      const pnlLabel = screen.getByTestId(
        PerpsHomeViewSelectorsIDs.POSITIONS_PNL_VALUE,
      );
      expect(pnlLabel).toHaveTextContent(/^\+/);

      // Act – account stream delivers an updated unrealizedPnl that is now negative
      act(() => {
        stream.emitAccount({
          ...createFundedAccountForViews('100'),
          unrealizedPnl: '-200',
        });
      });

      // Assert – the subtitle updates to reflect the loss
      await waitFor(() => {
        expect(
          screen.getByTestId(PerpsHomeViewSelectorsIDs.POSITIONS_PNL_VALUE),
        ).toHaveTextContent(/^-/);
      });
    });

    it('positions section PnL subtitle shows the placeholder while the account is unknown', async () => {
      // Arrange – positions are known, the account is not
      const { stream } = renderPerpsHomeView({
        overrides: eligibleOverrides,
        streamOverrides: {
          positions: [createLongPositionForViews()],
          orders: [],
          marketData: [createEthMarketForViews()],
        },
      });
      await screen.findByTestId(`${PerpsHomeViewSelectorsIDs.POSITION_CARD}-0`);

      // Act
      act(() => {
        stream.emitAccount(null);
      });

      // Assert – not a settled "+$0.00 (+0.0%)"
      await waitFor(() => {
        expect(
          screen.getByTestId(PerpsHomeViewSelectorsIDs.POSITIONS_PNL_VALUE),
        ).toHaveTextContent('$--- (--%)');
      });
    });

    it('balance display updates in real time when the account stream delivers a new total balance', async () => {
      // Arrange
      const { stream } = renderPerpsHomeView({
        overrides: eligibleOverrides,
        streamOverrides: {
          account: createFundedAccountForViews('100'),
          positions: [],
          orders: [],
          marketData: [createEthMarketForViews()],
        },
      });

      // Wait for initial balance
      expect(
        await screen.findByTestId(
          PerpsMarketBalanceActionsSelectorsIDs.BALANCE_VALUE,
        ),
      ).toHaveTextContent('$100');

      // Act – stream delivers updated account with a different balance
      act(() => {
        stream.emitAccount(createFundedAccountForViews('350'));
      });

      // Assert – balance display reflects the new value
      await waitFor(() => {
        expect(
          screen.getByTestId(
            PerpsMarketBalanceActionsSelectorsIDs.BALANCE_VALUE,
          ),
        ).toHaveTextContent('$350');
      });
    });

    it('fixed footer disappears and re-appears as balance crosses zero threshold', async () => {
      // Arrange – start funded so the fixed footer (Withdraw / Add Funds) is visible
      const { stream } = renderPerpsHomeView({
        overrides: eligibleOverrides,
        streamOverrides: {
          account: createFundedAccountForViews('100'),
          positions: [],
          orders: [],
          marketData: [createEthMarketForViews()],
        },
      });

      expect(
        await screen.findByTestId(PerpsHomeViewSelectorsIDs.FIXED_FOOTER),
      ).toBeOnTheScreen();

      // Act – account balance drops to zero (all funds withdrawn)
      act(() => {
        stream.emitAccount(createFundedAccountForViews('0'));
      });

      // Assert – fixed footer is hidden because balance is empty
      await waitFor(() => {
        expect(
          screen.queryByTestId(PerpsHomeViewSelectorsIDs.FIXED_FOOTER),
        ).not.toBeOnTheScreen();
      });

      // Act – funds arrive again
      act(() => {
        stream.emitAccount(createFundedAccountForViews('75'));
      });

      // Assert – fixed footer re-appears
      await waitFor(() => {
        expect(
          screen.getByTestId(PerpsHomeViewSelectorsIDs.FIXED_FOOTER),
        ).toBeOnTheScreen();
      });
    });
  });

  describe('Social feed section', () => {
    const socialOverrides = {
      engine: {
        backgroundState: {
          ...eligibleOverrides.engine.backgroundState,
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              aiSocialLeaderboardEnabled: {
                enabled: true,
                minimumVersion: '0.0.0',
              },
              aiSocialLeaderboardPerpsEnabled: {
                enabled: true,
                minimumVersion: '0.0.0',
              },
            },
          },
        },
      },
    };
    const buildPerpsTrader = (
      index: number,
      pnl7d: number,
    ): MockLeaderboardEntry => ({
      ...mockLeaderboardTraders[2],
      profileId: `trader-${index}`,
      addresses: [`0x${String(index).padStart(40, '0')}`],
      rank: index,
      name: `trader${index}.eth`,
      pnl7d,
    });
    const perpsTraders = [
      ...mockLeaderboardTraders,
      buildPerpsTrader(4, 300_000),
      buildPerpsTrader(5, 200_000),
      buildPerpsTrader(6, 1_000),
    ];
    const topFiveIds = [
      'trader-1',
      'trader-2',
      'trader-3',
      'trader-4',
      'trader-5',
    ];
    const feedItems = ['a', 'b', 'c', 'd'].map((id, index) =>
      mockPerpFeedItem({
        positionId: `perp-post-${id}`,
        timestamp: 1_700_000_500 - index,
        lastTradeAt: 1_700_000_500 - index,
      }),
    );

    const trendingPostIds = feedItems.map(
      (item) => `${item.positionId}-${item.timestamp}`,
    );

    const findSection = () =>
      screen.findByTestId(PerpsHomeViewSelectorsIDs.SOCIAL_FEED_SECTION);

    const openTopTraders = async () => {
      await findSection();
      fireEvent.press(
        screen.getByTestId(
          PerpsHomeViewSelectorsIDs.SOCIAL_FEED_TOP_TRADERS_PILL,
        ),
      );
    };

    const netInfoMock = NetInfo as unknown as typeof NetInfoMock;

    beforeEach(() => {
      netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    });

    afterEach(() => {
      clearLeaderboardApiMock();
      netInfoMock.__resetMockNetInfo();
    });

    it('shows 3 perps Trending posts by default when Perps social is on', async () => {
      setupLeaderboardApiMock({ perpsTraders, feedItems });

      renderPerpsHomeView({
        overrides: socialOverrides,
        socialEnabled: true,
      });

      await findSection();
      for (const id of trendingPostIds.slice(0, 3)) {
        expect(
          await screen.findByTestId(
            `${SocialFeedPostShellSelectorsIDs.CONTAINER}-${id}`,
          ),
        ).toBeOnTheScreen();
      }
      expect(
        screen.queryByTestId(
          `${SocialFeedPostShellSelectorsIDs.CONTAINER}-${trendingPostIds[3]}`,
        ),
      ).not.toBeOnTheScreen();
      expect(getLeaderboardMessengerSpy()).toHaveBeenCalledWith(
        'SocialService:fetchFeed',
        expect.objectContaining({
          scope: 'trending',
          chains: ['eip155:999'],
          limit: 3,
        }),
      );
      expect(getLeaderboardMessengerSpy()).not.toHaveBeenCalledWith(
        'SocialService:fetchLeaderboard',
        expect.anything(),
      );
    });

    it('does not offer Live trades outside the Live trades test', async () => {
      setupLeaderboardApiMock({ perpsTraders, feedItems });

      renderPerpsHomeView({
        overrides: socialOverrides,
        socialEnabled: true,
      });

      await findSection();
      expect(
        screen.queryByTestId(
          PerpsHomeViewSelectorsIDs.SOCIAL_FEED_LIVE_TRADES_PILL,
        ),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsHomeViewSelectorsIDs.LIVE_TRADES_LIST),
      ).not.toBeOnTheScreen();
    });

    describe('Live trades test', () => {
      const liveTradesOverrides = {
        engine: {
          backgroundState: {
            ...socialOverrides.engine.backgroundState,
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                ...socialOverrides.engine.backgroundState
                  .RemoteFeatureFlagController.remoteFeatureFlags,
                [PERPS_LIVE_TRADES_AB_TEST_KEY]:
                  PerpsLiveTradesVariant.Treatment,
              },
            },
          },
        },
      };
      const buildLiveTrade = (id: string, name: string, winRate30d: number) =>
        mockPerpFeedItem({
          positionId: `live-${id}`,
          timestamp: 1_700_000_600,
          lastTradeAt: 1_700_000_600,
          actor: {
            profileId: `live-trader-${id}`,
            address: '0x3333333333333333333333333333333333333333',
            name,
            imageUrl: null,
            winRate30d,
          },
        });
      const highWinRateTrade = buildLiveTrade('high', 'MoonMochi', 0.72);
      const lowWinRateTrade = buildLiveTrade('low', 'LowRate', 0.4);
      const rowIdOf = (item: typeof highWinRateTrade) =>
        getPerpsLiveTradeRowSelector(`${item.positionId}-${item.timestamp}`);

      it('shows Live trades first and selected, with perp trades from traders above 50% win rate', async () => {
        setupLeaderboardApiMock({
          perpsTraders,
          feedItems: [highWinRateTrade, lowWinRateTrade],
        });

        renderPerpsHomeView({
          overrides: liveTradesOverrides,
          socialEnabled: true,
        });

        const highRow = await screen.findByTestId(rowIdOf(highWinRateTrade));
        expect(within(highRow).getByText('MoonMochi')).toBeOnTheScreen();
        expect(within(highRow).getByText('72%')).toBeOnTheScreen();
        expect(
          within(highRow).getByText(strings('perps.home.win_rate')),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(rowIdOf(lowWinRateTrade)),
        ).not.toBeOnTheScreen();
        expect(
          screen.getByText(strings('perps.home.live_trades_subtitle')),
        ).toBeOnTheScreen();

        const pillIds = [
          PerpsHomeViewSelectorsIDs.SOCIAL_FEED_LIVE_TRADES_PILL,
          PerpsHomeViewSelectorsIDs.SOCIAL_FEED_TRENDING_PILL,
          PerpsHomeViewSelectorsIDs.SOCIAL_FEED_TOP_TRADERS_PILL,
        ];
        const orderedPillIds = screen.UNSAFE_root.findAll((node) =>
          pillIds.includes(node.props.testID),
        ).map((node) => node.props.testID);
        expect([...new Set(orderedPillIds)]).toEqual(pillIds);

        expect(getLeaderboardMessengerSpy()).toHaveBeenCalledWith(
          'SocialService:fetchFeed',
          expect.objectContaining({
            scope: 'all',
            chains: ['eip155:999'],
          }),
        );
      });

      it('opens the position sheet when a Live trades row is pressed', async () => {
        setupLeaderboardApiMock({
          perpsTraders,
          feedItems: [highWinRateTrade],
        });

        renderPerpsHomeView({
          overrides: liveTradesOverrides,
          socialEnabled: true,
          extraRoutes: [
            {
              name: Routes.SOCIAL.POSITION_SHEET,
              Component: createRouteParamsProbe(
                Routes.SOCIAL.POSITION_SHEET,
              ) as ComponentType<unknown>,
            },
          ],
        });

        fireEvent.press(await screen.findByTestId(rowIdOf(highWinRateTrade)));
        const sheetProbe = await screen.findByTestId(
          getRouteParamsProbeTestId(Routes.SOCIAL.POSITION_SHEET),
        );
        expect(JSON.parse(sheetProbe.props.children as string)).toEqual(
          expect.objectContaining({
            positionId: highWinRateTrade.positionId,
            analyticsSource: 'perps_home',
          }),
        );
      });

      it('shows the error state and recovers on retry', async () => {
        setupLeaderboardApiMock({
          perpsTraders,
          feedItems: [highWinRateTrade],
          feedFailuresBeforeSuccess: 1,
        });

        renderPerpsHomeView({
          overrides: liveTradesOverrides,
          socialEnabled: true,
        });

        fireEvent.press(await screen.findByTestId(SOCIAL_FEED_RETRY_TEST_ID));

        expect(
          await screen.findByTestId(rowIdOf(highWinRateTrade)),
        ).toBeOnTheScreen();
      });

      it('shows the empty state when no trader is above the win rate threshold', async () => {
        setupLeaderboardApiMock({
          perpsTraders,
          feedItems: [lowWinRateTrade],
        });

        renderPerpsHomeView({
          overrides: liveTradesOverrides,
          socialEnabled: true,
        });

        expect(
          await screen.findByTestId(SOCIAL_FEED_EMPTY_TEST_ID),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(PerpsHomeViewSelectorsIDs.LIVE_TRADES_LIST),
        ).not.toBeOnTheScreen();
      });

      it('does not request Live trades or show the empty state while Wi-Fi has no internet', async () => {
        netInfoMock.__setMockNetInfo({
          type: 'wifi',
          isInternetReachable: false,
        });
        setupLeaderboardApiMock({
          perpsTraders,
          feedItems: [highWinRateTrade],
        });

        renderPerpsHomeView({
          overrides: liveTradesOverrides,
          socialEnabled: true,
        });

        expect(
          await screen.findByTestId(
            PerpsHomeViewSelectorsIDs.SOCIAL_FEED_LIVE_TRADES_PILL,
          ),
        ).toBeOnTheScreen();
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 0));
        });
        expect(getLeaderboardMessengerSpy()).not.toHaveBeenCalledWith(
          'SocialService:fetchFeed',
          expect.objectContaining({ scope: 'all' }),
        );
        expect(
          screen.queryByTestId(SOCIAL_FEED_EMPTY_TEST_ID),
        ).not.toBeOnTheScreen();
        expect(
          screen.queryByTestId(SOCIAL_FEED_RETRY_TEST_ID),
        ).not.toBeOnTheScreen();
      });

      it('switches from Live trades to Trending', async () => {
        setupLeaderboardApiMock({
          perpsTraders,
          feedItems: [highWinRateTrade, ...feedItems],
        });

        renderPerpsHomeView({
          overrides: liveTradesOverrides,
          socialEnabled: true,
        });

        await screen.findByTestId(PerpsHomeViewSelectorsIDs.LIVE_TRADES_LIST);
        fireEvent.press(
          screen.getByTestId(
            PerpsHomeViewSelectorsIDs.SOCIAL_FEED_TRENDING_PILL,
          ),
        );

        expect(
          screen.queryByTestId(PerpsHomeViewSelectorsIDs.LIVE_TRADES_LIST),
        ).not.toBeOnTheScreen();
        expect(
          await screen.findByTestId(
            `${SocialFeedPostShellSelectorsIDs.CONTAINER}-${trendingPostIds[0]}`,
          ),
        ).toBeOnTheScreen();
      });
    });

    it('shows the top 5 perps traders after switching to Top traders', async () => {
      setupLeaderboardApiMock({ perpsTraders, feedItems });

      renderPerpsHomeView({
        overrides: socialOverrides,
        socialEnabled: true,
      });
      const firstPostId = `${SocialFeedPostShellSelectorsIDs.CONTAINER}-${trendingPostIds[0]}`;
      expect(await screen.findByTestId(firstPostId)).toBeOnTheScreen();
      await openTopTraders();

      for (const id of topFiveIds) {
        expect(
          await screen.findByTestId(getTraderRowTestId(id)),
        ).toBeOnTheScreen();
      }
      expect(
        screen.queryByTestId(getTraderRowTestId('trader-6')),
      ).not.toBeOnTheScreen();
      expect(screen.queryByTestId(firstPostId)).not.toBeOnTheScreen();
      expect(getLeaderboardMessengerSpy()).toHaveBeenCalledWith(
        'SocialService:fetchLeaderboard',
        { limit: 50, chains: ['hyperliquid'], sort: 'pnl' },
      );
    });

    it('switches to the Social tab on Leaderboard from Top traders See more with the perps_home source', async () => {
      setupLeaderboardApiMock({ perpsTraders, feedItems });

      const { store } = renderPerpsHomeView({
        overrides: {
          engine: {
            backgroundState: {
              ...socialOverrides.engine.backgroundState,
              ProfileController: {
                profile: {
                  profileId: 'profile-1',
                  linkedAddresses: [],
                },
              },
            },
          },
        },
        socialEnabled: true,
        extraRoutes: [
          {
            name: Routes.HOME_TABS,
            Component: createRouteParamsProbe(
              Routes.HOME_TABS,
            ) as ComponentType<unknown>,
          },
        ],
      });
      // navigateToSocialLeaderboard (via isSocialV1Treatment) reads ReduxService.store directly.
      const unwire = wirePerpsControllerForStore(store);
      try {
        await openTopTraders();
        await screen.findByTestId(getTraderRowTestId(topFiveIds[0]));

        fireEvent.press(
          screen.getByTestId(PerpsHomeViewSelectorsIDs.SOCIAL_FEED_SEE_MORE),
        );

        const probe = await screen.findByTestId(
          getRouteParamsProbeTestId(Routes.HOME_TABS),
        );
        expect(JSON.parse(probe.props.children as string)).toEqual({
          screen: Routes.SOCIAL.TAB,
          params: { source: 'perps_home', initialTab: 'leaderboard' },
        });
      } finally {
        unwire();
      }
    });

    it('does not fetch or show the Social feed when Perps social is off', async () => {
      setupLeaderboardApiMock({ perpsTraders, feedItems });

      renderPerpsHomeView({
        overrides: eligibleOverrides,
        socialEnabled: false,
      });

      expect(
        await screen.findByTestId(
          PerpsMarketBalanceActionsSelectorsIDs.CONTAINER,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsHomeViewSelectorsIDs.SOCIAL_FEED_SECTION),
      ).not.toBeOnTheScreen();
      expect(getLeaderboardMessengerSpy()).not.toHaveBeenCalledWith(
        'SocialService:fetchFeed',
        expect.anything(),
      );
    });

    it('shows the Top traders error state and recovers on retry', async () => {
      setupLeaderboardApiMock({
        perpsTraders,
        feedItems,
        leaderboardFailuresBeforeSuccess: 1,
      });

      renderPerpsHomeView({
        overrides: socialOverrides,
        socialEnabled: true,
      });
      await openTopTraders();

      expect(
        await screen.findByTestId(SocialLeaderboardSelectorsIDs.ERROR),
      ).toBeOnTheScreen();
      fireEvent.press(screen.getByTestId(SocialLeaderboardSelectorsIDs.RETRY));

      // Retry refetches the leaderboard and the viewer profile together, and the
      // error message stays up until the leaderboard rows arrive.
      expect(
        await screen.findByTestId(getTraderRowTestId(topFiveIds[0])),
      ).toBeOnTheScreen();
    });

    it('shows the Trending feed error state and recovers on retry', async () => {
      setupLeaderboardApiMock({
        perpsTraders,
        feedItems,
        feedFailuresBeforeSuccess: 1,
      });

      renderPerpsHomeView({
        overrides: socialOverrides,
        socialEnabled: true,
      });

      expect(
        await screen.findByTestId(SOCIAL_FEED_ERROR_TEST_ID),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(SOCIAL_FEED_EMPTY_TEST_ID),
      ).not.toBeOnTheScreen();

      fireEvent.press(screen.getByTestId(SOCIAL_FEED_RETRY_TEST_ID));

      expect(
        await screen.findByTestId(
          `${SocialFeedPostShellSelectorsIDs.CONTAINER}-${trendingPostIds[0]}`,
        ),
      ).toBeOnTheScreen();
      expect(
        getLeaderboardMessengerSpy().mock.calls.filter(
          ([action]) => action === 'SocialService:fetchFeed',
        ),
      ).toHaveLength(2);
    });

    it('places the Social feed section above Explore crypto', async () => {
      setupLeaderboardApiMock({ perpsTraders, feedItems });

      renderPerpsHomeView({
        overrides: socialOverrides,
        socialEnabled: true,
        streamOverrides: { marketData: [createEthMarketForViews()] },
      });
      await findSection();
      await screen.findByTestId(
        PerpsHomeViewSelectorsIDs.EXPLORE_CRYPTO_SECTION,
      );

      const orderedIds = screen.UNSAFE_root.findAll(
        (node) =>
          node.props.testID === PerpsHomeViewSelectorsIDs.SOCIAL_FEED_SECTION ||
          node.props.testID ===
            PerpsHomeViewSelectorsIDs.EXPLORE_CRYPTO_SECTION,
      ).map((node) => node.props.testID);
      expect(
        orderedIds.indexOf(PerpsHomeViewSelectorsIDs.SOCIAL_FEED_SECTION),
      ).toBeLessThan(
        orderedIds.indexOf(PerpsHomeViewSelectorsIDs.EXPLORE_CRYPTO_SECTION),
      );
    });

    it('opens the author profile from a Trending post', async () => {
      setupLeaderboardApiMock({ perpsTraders, feedItems });

      renderPerpsHomeView({
        overrides: socialOverrides,
        socialEnabled: true,
        extraRoutes: [
          {
            name: Routes.SOCIAL.V1_PROFILE,
            Component: createRouteParamsProbe(
              Routes.SOCIAL.V1_PROFILE,
            ) as ComponentType<unknown>,
          },
        ],
      });
      const [postId] = trendingPostIds;

      fireEvent.press(
        await screen.findByTestId(
          `${SocialFeedPostShellSelectorsIDs.IDENTITY_PRESS}-${postId}`,
        ),
      );
      const profileProbe = await screen.findByTestId(
        getRouteParamsProbeTestId(Routes.SOCIAL.V1_PROFILE),
      );
      expect(JSON.parse(profileProbe.props.children as string)).toEqual(
        expect.objectContaining({
          traderId: feedItems[0].actor.profileId,
          source: 'perps_home',
        }),
      );
    });

    it('opens the owner profile from a Trending post when the viewer profile ID matches the author', async () => {
      setupLeaderboardApiMock({ perpsTraders, feedItems });

      renderPerpsHomeView({
        overrides: {
          engine: {
            backgroundState: {
              ...socialOverrides.engine.backgroundState,
              ProfileController: {
                profile: {
                  profileId: feedItems[0].actor.profileId,
                  username: 'viewer',
                  displayName: 'Viewer',
                  bio: '',
                  linkedAddresses: [
                    'eip155:1:0x9999999999999999999999999999999999999999',
                  ],
                  avatarUrl: '',
                  tradingPrivacy: 'private',
                  connectedToX: false,
                  createdAt: '2026-01-01T00:00:00Z',
                  updatedAt: '2026-01-01T00:00:00Z',
                },
              },
            },
          },
        },
        socialEnabled: true,
        extraRoutes: [
          {
            name: Routes.SOCIAL.V1_PROFILE,
            Component: createRouteParamsProbe(
              Routes.SOCIAL.V1_PROFILE,
            ) as ComponentType<unknown>,
          },
        ],
      });
      const [postId] = trendingPostIds;

      fireEvent.press(
        await screen.findByTestId(
          `${SocialFeedPostShellSelectorsIDs.IDENTITY_PRESS}-${postId}`,
        ),
      );
      const profileProbe = await screen.findByTestId(
        getRouteParamsProbeTestId(Routes.SOCIAL.V1_PROFILE),
      );
      expect(profileProbe.props.children).toBeUndefined();
    });

    it('opens the owner profile from a Trending post when the viewer address matches the author', async () => {
      setupLeaderboardApiMock({ perpsTraders, feedItems });

      renderPerpsHomeView({
        overrides: {
          engine: {
            backgroundState: {
              ...socialOverrides.engine.backgroundState,
              ProfileController: {
                profile: {
                  profileId: 'some-other-profile',
                  username: 'viewer',
                  displayName: 'Viewer',
                  bio: '',
                  linkedAddresses: [`eip155:1:${feedItems[0].actor.address}`],
                  avatarUrl: '',
                  tradingPrivacy: 'private',
                  connectedToX: false,
                  createdAt: '2026-01-01T00:00:00Z',
                  updatedAt: '2026-01-01T00:00:00Z',
                },
              },
            },
          },
        },
        socialEnabled: true,
        extraRoutes: [
          {
            name: Routes.SOCIAL.V1_PROFILE,
            Component: createRouteParamsProbe(
              Routes.SOCIAL.V1_PROFILE,
            ) as ComponentType<unknown>,
          },
        ],
      });
      const [postId] = trendingPostIds;

      fireEvent.press(
        await screen.findByTestId(
          `${SocialFeedPostShellSelectorsIDs.IDENTITY_PRESS}-${postId}`,
        ),
      );
      const profileProbe = await screen.findByTestId(
        getRouteParamsProbeTestId(Routes.SOCIAL.V1_PROFILE),
      );
      expect(profileProbe.props.children).toBeUndefined();
    });

    it('opens the position sheet from a Trending post trade card', async () => {
      setupLeaderboardApiMock({ perpsTraders, feedItems });

      renderPerpsHomeView({
        overrides: socialOverrides,
        socialEnabled: true,
        extraRoutes: [
          {
            name: Routes.SOCIAL.POSITION_SHEET,
            Component: createRouteParamsProbe(
              Routes.SOCIAL.POSITION_SHEET,
            ) as ComponentType<unknown>,
          },
        ],
      });
      const [postId] = trendingPostIds;

      fireEvent.press(
        await screen.findByTestId(
          `${SocialFeedPostShellSelectorsIDs.POSITION_PRESS}-${postId}`,
        ),
      );
      const sheetProbe = await screen.findByTestId(
        getRouteParamsProbeTestId(Routes.SOCIAL.POSITION_SHEET),
      );
      expect(JSON.parse(sheetProbe.props.children as string)).toEqual(
        expect.objectContaining({
          positionId: feedItems[0].positionId,
          isClosed: true,
          shareSource: 'perps_home',
        }),
      );
    });

    it('opens the position sheet with isClosed false for an open Trending post trade card', async () => {
      const openFeedItem = mockPerpFeedItem({
        positionId: 'perp-post-open',
        timestamp: 1_700_000_600,
        lastTradeAt: 1_700_000_600,
        isOpen: true,
        currentValueUSD: 60000,
        trades: [
          {
            direction: 'buy',
            intent: 'enter',
            action: 'opened',
            tokenAmount: 5,
            usdCost: 50600,
            timestamp: 1_700_000_600,
            transactionHash: '0xopenhash',
            classification: 'perp',
            perpPositionType: 'long',
            perpLeverage: 8,
          },
        ],
      });
      setupLeaderboardApiMock({
        perpsTraders,
        feedItems: [openFeedItem, ...feedItems],
      });

      renderPerpsHomeView({
        overrides: socialOverrides,
        socialEnabled: true,
        extraRoutes: [
          {
            name: Routes.SOCIAL.POSITION_SHEET,
            Component: createRouteParamsProbe(
              Routes.SOCIAL.POSITION_SHEET,
            ) as ComponentType<unknown>,
          },
        ],
      });
      const openPostId = `${openFeedItem.positionId}-${openFeedItem.timestamp}`;

      fireEvent.press(
        await screen.findByTestId(
          `${SocialFeedPostShellSelectorsIDs.POSITION_PRESS}-${openPostId}`,
        ),
      );
      const sheetProbe = await screen.findByTestId(
        getRouteParamsProbeTestId(Routes.SOCIAL.POSITION_SHEET),
      );
      expect(JSON.parse(sheetProbe.props.children as string)).toEqual(
        expect.objectContaining({
          positionId: openFeedItem.positionId,
          isClosed: false,
        }),
      );
    });

    it('opens the Social V1 trader profile when a trader row is pressed', async () => {
      setupLeaderboardApiMock({ perpsTraders, feedItems });

      renderPerpsHomeView({
        overrides: socialOverrides,
        socialEnabled: true,
        extraRoutes: [
          {
            name: Routes.SOCIAL.V1_PROFILE,
            Component: createRouteParamsProbe(
              Routes.SOCIAL.V1_PROFILE,
            ) as ComponentType<unknown>,
          },
        ],
      });
      await openTopTraders();

      const [alpha] = mockLeaderboardTraders;
      fireEvent.press(
        await screen.findByTestId(getTraderRowTestId(alpha.profileId)),
      );

      const probe = await screen.findByTestId(
        getRouteParamsProbeTestId(Routes.SOCIAL.V1_PROFILE),
      );
      expect(JSON.parse(probe.props.children as string)).toEqual({
        traderId: alpha.profileId,
        traderName: alpha.name,
        traderAddress: alpha.addresses[0],
        traderAvatarUri: alpha.imageUrl,
        source: 'leaderboard',
        traderRank: 1,
      });
    });

    it('opens the owner profile from a trader row when the viewer profile ID matches the trader', async () => {
      setupLeaderboardApiMock({ perpsTraders, feedItems });
      const [alpha] = mockLeaderboardTraders;

      renderPerpsHomeView({
        overrides: {
          engine: {
            backgroundState: {
              ...socialOverrides.engine.backgroundState,
              ProfileController: {
                profile: {
                  profileId: alpha.profileId,
                  username: 'viewer',
                  displayName: 'Viewer',
                  bio: '',
                  linkedAddresses: [
                    'eip155:1:0x8888888888888888888888888888888888888888',
                  ],
                  avatarUrl: '',
                  tradingPrivacy: 'private',
                  connectedToX: false,
                  createdAt: '2026-01-01T00:00:00Z',
                  updatedAt: '2026-01-01T00:00:00Z',
                },
              },
            },
          },
        },
        socialEnabled: true,
        extraRoutes: [
          {
            name: Routes.SOCIAL.V1_PROFILE,
            Component: createRouteParamsProbe(
              Routes.SOCIAL.V1_PROFILE,
            ) as ComponentType<unknown>,
          },
        ],
      });
      await openTopTraders();

      fireEvent.press(
        await screen.findByTestId(getTraderRowTestId(alpha.profileId)),
      );

      const probe = await screen.findByTestId(
        getRouteParamsProbeTestId(Routes.SOCIAL.V1_PROFILE),
      );
      expect(probe.props.children).toBeUndefined();
    });

    it('opens the owner profile from a trader row when the viewer address matches the trader', async () => {
      setupLeaderboardApiMock({ perpsTraders, feedItems });
      const [alpha] = mockLeaderboardTraders;

      renderPerpsHomeView({
        overrides: {
          engine: {
            backgroundState: {
              ...socialOverrides.engine.backgroundState,
              ProfileController: {
                profile: {
                  profileId: 'some-other-trader',
                  username: 'viewer',
                  displayName: 'Viewer',
                  bio: '',
                  linkedAddresses: [`eip155:1:${alpha.addresses[0]}`],
                  avatarUrl: '',
                  tradingPrivacy: 'private',
                  connectedToX: false,
                  createdAt: '2026-01-01T00:00:00Z',
                  updatedAt: '2026-01-01T00:00:00Z',
                },
              },
            },
          },
        },
        socialEnabled: true,
        extraRoutes: [
          {
            name: Routes.SOCIAL.V1_PROFILE,
            Component: createRouteParamsProbe(
              Routes.SOCIAL.V1_PROFILE,
            ) as ComponentType<unknown>,
          },
        ],
      });
      await openTopTraders();

      fireEvent.press(
        await screen.findByTestId(getTraderRowTestId(alpha.profileId)),
      );

      const probe = await screen.findByTestId(
        getRouteParamsProbeTestId(Routes.SOCIAL.V1_PROFILE),
      );
      expect(probe.props.children).toBeUndefined();
    });
  });

  describe('home Explore table experiment', () => {
    const DAY_MS = 24 * 60 * 60 * 1000;
    const WATCHLIST_ONLY_LABEL = 'showWatchlistOnly';
    const CRYPTO_TAB_ID = 'crypto';
    const STOCK_TAB_ID = 'stock';
    const PRE_IPO_TAB_ID = 'pre-ipo';
    const NEW_TAB_ID = 'new';

    const transactionActiveAbTests = [
      createActiveABTestAssignment(
        PERPS_HOME_EXPLORE_AB_TEST_KEY,
        PerpsHomeExploreVariant.Treatment,
      ),
    ];

    const btcMarket = createBtcMarketForViews();
    const appleMarket = createEthMarketForViews({
      symbol: 'AAPL',
      name: 'Apple',
      isHip3: true,
      marketType: MarketCategory.Stock,
      volume: '$1B',
      price: '$180.00',
    });
    const goldMarket = createEthMarketForViews({
      symbol: 'GOLD',
      name: 'Gold',
      isHip3: true,
      marketType: MarketCategory.Commodity,
      volume: '$800M',
      price: '$2,300.00',
    });
    const euroMarket = createEthMarketForViews({
      symbol: 'EUR',
      name: 'Euro',
      isHip3: true,
      marketType: MarketCategory.Forex,
      volume: '$600M',
      price: '$1.08',
    });
    const preIpoMarket = createEthMarketForViews({
      symbol: 'PRE',
      name: 'Pre IPO',
      isHip3: true,
      marketType: MarketCategory.PreIpo,
      volume: '$50M',
      price: '$20.00',
    });
    const stackedMarkets = [btcMarket, appleMarket, goldMarket, euroMarket];

    const exploreTab = (tabId: string) =>
      `${PerpsHomeViewSelectorsIDs.EXPLORE_SECTION}-tab-${tabId}`;
    const exploreListEmpty = `${PerpsHomeViewSelectorsIDs.EXPLORE_SECTION}-list-empty`;
    const stackedSectionIds = [
      PerpsHomeViewSelectorsIDs.EXPLORE_CRYPTO_SECTION,
      PerpsHomeViewSelectorsIDs.EXPLORE_STOCKS_SECTION,
      PerpsHomeViewSelectorsIDs.EXPLORE_COMMODITIES_SECTION,
      PerpsHomeViewSelectorsIDs.EXPLORE_FOREX_SECTION,
      PerpsWatchlistSelectorsIDs.SECTION,
      PerpsHomeViewSelectorsIDs.PRODUCTS_SECTION,
    ];

    const enabledFlag = (enabled: boolean) => ({
      enabled,
      minimumVersion: '0.0.0',
    });

    interface ExploreListRouteParams {
      defaultMarketTypeFilter?: string;
      showWatchlistOnly?: boolean;
      source?: string;
      transactionActiveAbTests?: { key: string; value: string }[];
    }

    interface ExploreDetailsRouteParams {
      market?: { symbol?: string };
      source?: string;
      source_section?: string;
      transactionActiveAbTests?: { key: string; value: string }[];
    }

    const ExploreMarketListProbe = (props: unknown) => {
      const params = (props as { route?: { params?: ExploreListRouteParams } })
        .route?.params;

      return (
        <View>
          <Text testID={`route-${Routes.PERPS.MARKET_LIST}`}>
            {params?.defaultMarketTypeFilter ?? ''}
          </Text>
          <Text>
            {params?.showWatchlistOnly ? WATCHLIST_ONLY_LABEL : 'browse-all'}
          </Text>
          <Text>{params?.source ?? ''}</Text>
          <Text>{JSON.stringify(params?.transactionActiveAbTests ?? [])}</Text>
        </View>
      );
    };

    const ExploreMarketDetailsProbe = (props: unknown) => {
      const params = (
        props as { route?: { params?: ExploreDetailsRouteParams } }
      ).route?.params;

      return (
        <View>
          <Text testID={`route-${Routes.PERPS.MARKET_DETAILS}`}>
            {params?.market?.symbol ?? ''}
          </Text>
          <Text>{params?.source ?? ''}</Text>
          <Text>{params?.source_section ?? ''}</Text>
          <Text>{JSON.stringify(params?.transactionActiveAbTests ?? [])}</Text>
        </View>
      );
    };

    const renderExploreHome = ({
      variant,
      markets,
      watchlistSymbols = [],
      productsEnabled = false,
      watchlistEnabled = true,
      deferMarkets = false,
      withRoutes = false,
      forwardAbTests = false,
    }: {
      variant: PerpsHomeExploreVariant;
      markets: PerpsMarketData[];
      watchlistSymbols?: string[];
      productsEnabled?: boolean;
      watchlistEnabled?: boolean;
      deferMarkets?: boolean;
      withRoutes?: boolean;
      forwardAbTests?: boolean;
    }) =>
      renderPerpsHomeView({
        initialParams: forwardAbTests
          ? { transactionActiveAbTests }
          : undefined,
        overrides: {
          engine: {
            backgroundState: {
              ...eligibleOverrides.engine.backgroundState,
              PerpsController: {
                ...eligibleOverrides.engine.backgroundState.PerpsController,
                watchlistMarkets: { testnet: [], mainnet: watchlistSymbols },
              },
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  ...createHomeExploreAssignmentForViews(variant).engine
                    .backgroundState.RemoteFeatureFlagController
                    .remoteFeatureFlags,
                  perpsProductsEnabled: enabledFlag(productsEnabled),
                  perpsWatchlistV2Enabled: enabledFlag(watchlistEnabled),
                },
              },
            },
          },
        },
        streamOverrides: {
          account: createFundedAccountForViews('100'),
          positions: [],
          orders: [],
          marketData: deferMarkets ? null : markets,
        },
        extraRoutes: withRoutes
          ? [
              {
                name: Routes.PERPS.MARKET_LIST,
                Component: ExploreMarketListProbe,
                mount: 'perps-root' as const,
              },
              {
                name: Routes.PERPS.MARKET_DETAILS,
                Component: ExploreMarketDetailsProbe,
                mount: 'perps-root' as const,
              },
            ]
          : undefined,
      });

    const expectTabSelected = (tabId: string, selected: boolean) => {
      expect(
        screen.getByTestId(exploreTab(tabId)).props.accessibilityState,
      ).toMatchObject({ selected });
    };

    it('keeps the stacked sections when the assignment is control', async () => {
      renderExploreHome({
        variant: PerpsHomeExploreVariant.Control,
        markets: stackedMarkets,
        watchlistSymbols: [btcMarket.symbol],
        productsEnabled: true,
      });

      expect(
        await screen.findByTestId(
          PerpsHomeViewSelectorsIDs.EXPLORE_CRYPTO_SECTION,
        ),
      ).toBeOnTheScreen();

      stackedSectionIds.forEach((sectionId) => {
        expect(screen.getByTestId(sectionId)).toBeOnTheScreen();
      });
      expect(
        screen.queryByTestId(PerpsHomeViewSelectorsIDs.EXPLORE_SECTION),
      ).toBeNull();
    });

    it('replaces the stacked sections with Explore in treatment', async () => {
      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: stackedMarkets,
        watchlistSymbols: [btcMarket.symbol],
        productsEnabled: true,
      });

      expect(
        await screen.findByTestId(PerpsHomeViewSelectorsIDs.EXPLORE_SECTION),
      ).toBeOnTheScreen();

      stackedSectionIds.forEach((sectionId) => {
        expect(screen.queryByTestId(sectionId)).toBeNull();
      });
    });

    it('shows a skeleton and does not select Crypto while markets are loading', async () => {
      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: stackedMarkets,
        watchlistSymbols: [btcMarket.symbol],
        deferMarkets: true,
      });

      expect(
        await screen.findByTestId(PerpsHomeViewSelectorsIDs.EXPLORE_SECTION),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId(exploreTab(CRYPTO_TAB_ID))).toBeNull();
      expect(
        screen.queryByTestId(exploreTab(EXPLORE_WATCHLIST_TAB_ID)),
      ).toBeNull();
      expect(
        screen.queryByTestId(
          `${PerpsHomeViewSelectorsIDs.EXPLORE_SECTION}-see-more`,
        ),
      ).toBeNull();
    });

    it('selects Watchlist after load when the watchlist has a market', async () => {
      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [btcMarket, appleMarket],
        watchlistSymbols: [btcMarket.symbol],
      });

      expect(
        await screen.findByTestId(exploreTab(EXPLORE_WATCHLIST_TAB_ID)),
      ).toBeOnTheScreen();

      expectTabSelected(EXPLORE_WATCHLIST_TAB_ID, true);
      expectTabSelected(CRYPTO_TAB_ID, false);
      expect(
        screen.getByTestId(
          getPerpsMarketRowItemSelector.rowItem(btcMarket.symbol),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          getPerpsMarketRowItemSelector.addButton(btcMarket.symbol),
        ),
      ).toBeNull();
      expect(
        screen.getByTestId(PerpsWatchlistSelectorsIDs.SUGGESTED_HEADER),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(
          getPerpsMarketRowItemSelector.rowItem(appleMarket.symbol),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(
          getPerpsMarketRowItemSelector.addButton(appleMarket.symbol),
        ),
      ).toBeOnTheScreen();
    });

    it('shows suggested markets on an empty Watchlist and adds one', async () => {
      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [btcMarket, appleMarket],
      });

      await userEvent.press(
        await screen.findByTestId(exploreTab(EXPLORE_WATCHLIST_TAB_ID)),
      );

      expect(
        screen.queryByText(strings('perps.no_favorites_found')),
      ).toBeNull();
      expect(
        screen.queryByTestId(PerpsWatchlistSelectorsIDs.SUGGESTED_HEADER),
      ).toBeNull();
      expect(
        screen.getByTestId(PerpsWatchlistSelectorsIDs.SUGGESTED_SECTION),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(
          getPerpsMarketRowItemSelector.addButton(btcMarket.symbol),
        ),
      ).toBeOnTheScreen();

      await userEvent.press(
        screen.getByTestId(
          getPerpsMarketRowItemSelector.addButton(btcMarket.symbol),
        ),
      );

      expect(
        Engine.context.PerpsController.toggleWatchlistMarket,
      ).toHaveBeenCalledWith(btcMarket.symbol, undefined, [
        expect.objectContaining({ symbol: btcMarket.symbol }),
      ]);
    });

    it('hides suggestions once the watchlist has five markets', async () => {
      const savedMarkets = [
        btcMarket,
        createEthMarketForViews({ symbol: 'ETH', volume: '$1.8B' }),
        createEthMarketForViews({ symbol: 'SOL', volume: '$1.2B' }),
        createEthMarketForViews({ symbol: 'BNB', volume: '$900M' }),
        createEthMarketForViews({ symbol: 'ARB', volume: '$700M' }),
      ];
      const unsavedMarket = createEthMarketForViews({
        symbol: 'DOGE',
        volume: '$100M',
      });

      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [...savedMarkets, unsavedMarket],
        watchlistSymbols: savedMarkets.map((market) => market.symbol),
      });

      expect(
        await screen.findByTestId(exploreTab(EXPLORE_WATCHLIST_TAB_ID)),
      ).toBeOnTheScreen();

      expectTabSelected(EXPLORE_WATCHLIST_TAB_ID, true);
      savedMarkets.forEach((market) => {
        expect(
          screen.getByTestId(
            getPerpsMarketRowItemSelector.rowItem(market.symbol),
          ),
        ).toBeOnTheScreen();
      });
      expect(
        screen.queryByTestId(
          getPerpsMarketRowItemSelector.rowItem(unsavedMarket.symbol),
        ),
      ).toBeNull();
      expect(
        screen.queryByTestId(PerpsWatchlistSelectorsIDs.SUGGESTED_SECTION),
      ).toBeNull();
    });

    it('selects Crypto when the watchlist is empty', async () => {
      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [btcMarket, appleMarket],
      });

      expect(
        await screen.findByTestId(exploreTab(CRYPTO_TAB_ID)),
      ).toBeOnTheScreen();

      expectTabSelected(CRYPTO_TAB_ID, true);
      expect(
        screen.getByTestId(
          getPerpsMarketRowItemSelector.rowItem(btcMarket.symbol),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          getPerpsMarketRowItemSelector.rowItem(appleMarket.symbol),
        ),
      ).toBeNull();
    });

    it('shows only the volume leaders when Crypto has more markets than the preview cap', async () => {
      const previewLimit = HOME_SCREEN_CONFIG.TrendingMarketsLimit;
      const markets = Array.from({ length: previewLimit + 1 }, (_, index) =>
        createEthMarketForViews({
          symbol: `C${index}`,
          name: `Crypto ${index}`,
          volume: `$${previewLimit + 1 - index}B`,
          price: '$1.00',
        }),
      );
      const hiddenMarket = markets[markets.length - 1];

      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets,
      });

      expect(
        await screen.findByTestId(
          getPerpsMarketRowItemSelector.rowItem(markets[0].symbol),
        ),
      ).toBeOnTheScreen();

      markets.slice(0, previewLimit).forEach((market) => {
        expect(
          screen.getByTestId(
            getPerpsMarketRowItemSelector.rowItem(market.symbol),
          ),
        ).toBeOnTheScreen();
      });
      expect(
        screen.queryByTestId(
          getPerpsMarketRowItemSelector.rowItem(hiddenMarket.symbol),
        ),
      ).toBeNull();
    });

    it('hides the Watchlist tab and defaults to Crypto when watchlist is disabled', async () => {
      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [btcMarket],
        watchlistSymbols: [btcMarket.symbol],
        watchlistEnabled: false,
      });

      expect(
        await screen.findByTestId(exploreTab(CRYPTO_TAB_ID)),
      ).toBeOnTheScreen();

      expect(
        screen.queryByTestId(exploreTab(EXPLORE_WATCHLIST_TAB_ID)),
      ).toBeNull();
      expectTabSelected(CRYPTO_TAB_ID, true);
    });

    it('hides product-only categories when the products flag is off', async () => {
      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [btcMarket, appleMarket, preIpoMarket],
        productsEnabled: false,
      });

      expect(
        await screen.findByTestId(exploreTab(CRYPTO_TAB_ID)),
      ).toBeOnTheScreen();

      expect(screen.getByTestId(exploreTab(STOCK_TAB_ID))).toBeOnTheScreen();
      expect(screen.queryByTestId(exploreTab(PRE_IPO_TAB_ID))).toBeNull();
    });

    it('keeps an explicit tab for the rest of the session', async () => {
      const first = renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [btcMarket, appleMarket],
      });

      await userEvent.press(
        await screen.findByTestId(exploreTab(STOCK_TAB_ID)),
      );

      expect(
        screen.getByTestId(
          getPerpsMarketRowItemSelector.rowItem(appleMarket.symbol),
        ),
      ).toBeOnTheScreen();

      first.unmount();

      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [btcMarket, appleMarket],
      });

      expect(
        await screen.findByTestId(exploreTab(STOCK_TAB_ID)),
      ).toBeOnTheScreen();
      expectTabSelected(STOCK_TAB_ID, true);
      expectTabSelected(CRYPTO_TAB_ID, false);

      clearExploreSessionTab();
      cleanup();

      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [btcMarket, appleMarket],
      });

      expect(
        await screen.findByTestId(exploreTab(CRYPTO_TAB_ID)),
      ).toBeOnTheScreen();
      expectTabSelected(CRYPTO_TAB_ID, true);
    });

    it('opens the market list for the selected category from the header and See more', async () => {
      const headerVisit = renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [btcMarket],
        withRoutes: true,
      });

      await userEvent.press(
        await screen.findByTestId(
          `${PerpsHomeViewSelectorsIDs.EXPLORE_SECTION}-header`,
        ),
      );

      expect(
        await screen.findByTestId(`route-${Routes.PERPS.MARKET_LIST}`),
      ).toBeOnTheScreen();
      expect(screen.getByText(CRYPTO_TAB_ID)).toBeOnTheScreen();
      expect(screen.getByText('browse-all')).toBeOnTheScreen();
      expect(
        screen.getByText(PERPS_EVENT_VALUE.SOURCE.PERPS_HOME),
      ).toBeOnTheScreen();
      expect(screen.getByText('[]')).toBeOnTheScreen();

      headerVisit.unmount();

      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [btcMarket],
        withRoutes: true,
      });

      await userEvent.press(
        await screen.findByTestId(
          `${PerpsHomeViewSelectorsIDs.EXPLORE_SECTION}-see-more`,
        ),
      );

      expect(
        await screen.findByTestId(`route-${Routes.PERPS.MARKET_LIST}`),
      ).toBeOnTheScreen();
      expect(screen.getByText(CRYPTO_TAB_ID)).toBeOnTheScreen();
      expect(
        screen.getByText(PERPS_EVENT_VALUE.SOURCE.PERPS_HOME),
      ).toBeOnTheScreen();
    });

    it('opens the watchlist market list from See more', async () => {
      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [btcMarket],
        watchlistSymbols: [btcMarket.symbol],
        withRoutes: true,
      });

      await userEvent.press(
        await screen.findByTestId(
          `${PerpsHomeViewSelectorsIDs.EXPLORE_SECTION}-see-more`,
        ),
      );

      expect(
        await screen.findByTestId(`route-${Routes.PERPS.MARKET_LIST}`),
      ).toBeOnTheScreen();
      expect(screen.getByText(WATCHLIST_ONLY_LABEL)).toBeOnTheScreen();
      expect(screen.queryByText(CRYPTO_TAB_ID)).toBeNull();
      expect(
        screen.getByText(PERPS_EVENT_VALUE.SOURCE.PERPS_HOME),
      ).toBeOnTheScreen();
    });

    it('forwards transactionActiveAbTests and opens market details', async () => {
      const headerVisit = renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [btcMarket],
        withRoutes: true,
        forwardAbTests: true,
      });

      await userEvent.press(
        await screen.findByTestId(
          `${PerpsHomeViewSelectorsIDs.EXPLORE_SECTION}-header`,
        ),
      );

      expect(
        await screen.findByText(JSON.stringify(transactionActiveAbTests)),
      ).toBeOnTheScreen();
      expect(screen.getByText(CRYPTO_TAB_ID)).toBeOnTheScreen();

      headerVisit.unmount();

      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [btcMarket],
        withRoutes: true,
        forwardAbTests: true,
      });

      await userEvent.press(
        await screen.findByTestId(
          getPerpsMarketRowItemSelector.rowItem(btcMarket.symbol),
        ),
      );

      expect(
        await screen.findByTestId(`route-${Routes.PERPS.MARKET_DETAILS}`),
      ).toBeOnTheScreen();
      expect(screen.getByText(btcMarket.symbol)).toBeOnTheScreen();
      expect(
        screen.getByText(PERPS_EVENT_VALUE.SOURCE.PERPS_HOME),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(PERPS_EVENT_VALUE.SOURCE_SECTION.CRYPTO),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(JSON.stringify(transactionActiveAbTests)),
      ).toBeOnTheScreen();
    });

    it('renders nothing when there are no tabs after markets load', async () => {
      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [],
        watchlistEnabled: false,
      });

      expect(
        await screen.findByTestId(PerpsHomeViewSelectorsIDs.BACK_HOME_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsHomeViewSelectorsIDs.EXPLORE_SECTION),
      ).toBeNull();
    });

    it('shows the empty Watchlist when it is the only tab', async () => {
      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [],
        watchlistEnabled: true,
      });

      expect(
        await screen.findByTestId(exploreTab(EXPLORE_WATCHLIST_TAB_ID)),
      ).toBeOnTheScreen();

      expectTabSelected(EXPLORE_WATCHLIST_TAB_ID, true);
      expect(screen.getByTestId(exploreListEmpty)).toBeOnTheScreen();
      expect(
        screen.getByText(strings('perps.no_favorites_found')),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(
          `${PerpsHomeViewSelectorsIDs.EXPLORE_SECTION}-see-more`,
        ),
      ).toBeOnTheScreen();
    });

    it('lists New rows by listedAt, not isNewMarket', async () => {
      const now = Date.now();
      const recentUnflagged = createEthMarketForViews({
        symbol: 'NEW1',
        name: 'Recent',
        isHip3: true,
        isNewMarket: false,
        marketType: MarketCategory.Stock,
        listedAt: now - 5 * DAY_MS,
        volume: '$10M',
        price: '$10.00',
      });
      const flaggedButOld = createEthMarketForViews({
        symbol: 'OLD1',
        name: 'Old flag',
        isHip3: true,
        isNewMarket: true,
        marketType: MarketCategory.Stock,
        listedAt: now - 40 * DAY_MS,
        volume: '$9B',
        price: '$9.00',
      });

      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [btcMarket, recentUnflagged, flaggedButOld],
        productsEnabled: true,
      });

      await userEvent.press(await screen.findByTestId(exploreTab(NEW_TAB_ID)));

      expect(
        screen.getByTestId(
          getPerpsMarketRowItemSelector.rowItem(recentUnflagged.symbol),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          getPerpsMarketRowItemSelector.rowItem(flaggedButOld.symbol),
        ),
      ).toBeNull();
      expect(
        screen.queryByTestId(
          getPerpsMarketRowItemSelector.rowItem(btcMarket.symbol),
        ),
      ).toBeNull();
    });

    it('hides Explore in treatment when every market is in a gated category', async () => {
      renderExploreHome({
        variant: PerpsHomeExploreVariant.Treatment,
        markets: [preIpoMarket],
        productsEnabled: false,
        watchlistEnabled: false,
      });

      expect(
        await screen.findByTestId(PerpsHomeViewSelectorsIDs.BACK_HOME_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsHomeViewSelectorsIDs.EXPLORE_SECTION),
      ).toBeNull();
      expect(
        screen.queryByTestId(PerpsHomeViewSelectorsIDs.EXPLORE_CRYPTO_SECTION),
      ).toBeNull();
      expect(
        screen.queryByTestId(PerpsHomeViewSelectorsIDs.EXPLORE_STOCKS_SECTION),
      ).toBeNull();
    });
  });
});

describe('Perps home cross margin risk', () => {
  beforeEach(() => {
    clearPerpsControllerCallHistory();
    clearExploreSessionTab();
    setupPerpsOutreachApiMock();
  });

  afterEach(() => {
    cleanup();
    clearExploreSessionTab();
    clearPerpsOutreachApiMocks();
  });

  const fundedCrossAccount = (
    maintenanceMargin: string,
    marginUsed: string,
    notional: string,
  ) =>
    createCrossMarginAccountForViews({
      maintenanceMargin,
      marginUsed,
      notional,
    });

  const renderCrossHome = (
    account: ReturnType<typeof fundedCrossAccount>,
    privacyMode = false,
  ) =>
    renderPerpsHomeView({
      crossMarginEnabled: true,
      overrides: {
        ...eligibleOverrides,
        engine: {
          backgroundState: {
            ...eligibleOverrides.engine.backgroundState,
            PreferencesController: { privacyMode },
          },
        },
      },
      streamOverrides: {
        account,
        positions: [],
        orders: [],
        marketData: [createEthMarketForViews()],
      },
    });

  it('shows a warning banner and opens the balance summary from the available balance', async () => {
    renderCrossHome(fundedCrossAccount('610', '730', '3200'));

    expect(
      await screen.findByTestId(
        PerpsHomeViewSelectorsIDs.CROSS_MARGIN_RATIO_BANNER,
      ),
    ).toHaveTextContent(
      strings('perps.crossMarginRatio.description', { ratio: '61%' }),
    );

    expect(
      screen.getByTestId(PerpsHomeViewSelectorsIDs.AVAILABLE_BALANCE_CHEVRON),
    ).toBeOnTheScreen();

    fireEvent.press(
      screen.getByTestId(PerpsHomeViewSelectorsIDs.AVAILABLE_BALANCE_BUTTON),
    );

    expect(
      await screen.findByTestId(
        PerpsBalanceBottomSheetSelectorsIDs.ACCOUNT_RATIO_VALUE,
      ),
    ).toHaveTextContent('61%');
    expect(
      screen.getByTestId(
        `${PerpsBalanceBottomSheetSelectorsIDs.ACCOUNT_RATIO_VALUE}-tone`,
        { includeHiddenElements: true },
      ),
    ).toBeOnTheScreen();
    // Usage is 73% here, but only the ratio carries a risk tone.
    expect(
      screen.getByTestId(
        PerpsBalanceBottomSheetSelectorsIDs.CROSS_MARGIN_USAGE_VALUE,
      ),
    ).toHaveTextContent('73%');
    expect(
      screen.queryByTestId(
        `${PerpsBalanceBottomSheetSelectorsIDs.CROSS_MARGIN_USAGE_VALUE}-tone`,
        { includeHiddenElements: true },
      ),
    ).not.toBeOnTheScreen();

    fireEvent.press(
      screen.getByTestId(
        getPerpsCrossMarginSummaryLabelSelector('account_ratio'),
      ),
    );

    // The explanation replaces the summary in the open sheet.
    expect(
      await screen.findByText(strings('perps.tooltips.account_ratio.content')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(
        PerpsBalanceBottomSheetSelectorsIDs.ACCOUNT_RATIO_VALUE,
      ),
    ).not.toBeOnTheScreen();

    fireEvent.press(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.INFO_BACK_BUTTON),
    );

    expect(
      await screen.findByTestId(
        PerpsBalanceBottomSheetSelectorsIDs.ACCOUNT_RATIO_VALUE,
      ),
    ).toHaveTextContent('61%');
  });

  it('opens a safe balance summary without a home banner or risk icon', async () => {
    renderCrossHome(fundedCrossAccount('174', '200', '100'));

    fireEvent.press(
      await screen.findByTestId(
        PerpsHomeViewSelectorsIDs.AVAILABLE_BALANCE_BUTTON,
      ),
    );

    expect(
      await screen.findByTestId(
        PerpsBalanceBottomSheetSelectorsIDs.ACCOUNT_RATIO_VALUE,
      ),
    ).toHaveTextContent('17.4%');
    expect(
      screen.queryByTestId(PerpsHomeViewSelectorsIDs.CROSS_MARGIN_RATIO_BANNER),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(
        `${PerpsBalanceBottomSheetSelectorsIDs.ACCOUNT_RATIO_VALUE}-tone`,
        { includeHiddenElements: true },
      ),
    ).not.toBeOnTheScreen();
  });

  it('keeps a high cross margin usage neutral while the account ratio is safe', async () => {
    // Maintenance $100 and margin used $800 on $1,000 of collateral: a healthy
    // account at 10% ratio that has used 80% of its margin.
    renderCrossHome(fundedCrossAccount('100', '800', '2000'));

    fireEvent.press(
      await screen.findByTestId(
        PerpsHomeViewSelectorsIDs.AVAILABLE_BALANCE_BUTTON,
      ),
    );

    expect(
      await screen.findByTestId(
        PerpsBalanceBottomSheetSelectorsIDs.ACCOUNT_RATIO_VALUE,
      ),
    ).toHaveTextContent('10%');
    expect(
      screen.getByTestId(
        PerpsBalanceBottomSheetSelectorsIDs.CROSS_MARGIN_USAGE_VALUE,
      ),
    ).toHaveTextContent('80%');
    expect(
      screen.queryByTestId(
        `${PerpsBalanceBottomSheetSelectorsIDs.CROSS_MARGIN_USAGE_VALUE}-tone`,
        { includeHiddenElements: true },
      ),
    ).not.toBeOnTheScreen();
  });

  it('masks the ratio while privacy mode is on', async () => {
    renderCrossHome(fundedCrossAccount('800', '800', '2000'), true);

    expect(
      await screen.findByTestId(
        PerpsHomeViewSelectorsIDs.CROSS_MARGIN_RATIO_BANNER,
      ),
    ).toHaveTextContent(
      strings('perps.crossMarginRatio.description', { ratio: '••••••' }),
    );

    fireEvent.press(
      await screen.findByTestId(
        PerpsHomeViewSelectorsIDs.AVAILABLE_BALANCE_BUTTON,
      ),
    );

    expect(
      await screen.findByTestId(
        PerpsBalanceBottomSheetSelectorsIDs.ACCOUNT_RATIO_VALUE,
      ),
    ).toHaveTextContent('••••••');
    expect(screen.queryByText('80%')).not.toBeOnTheScreen();
  });

  it('shows the available balance as plain text when the Cross margin flag is off', async () => {
    renderPerpsHomeView({
      overrides: eligibleOverrides,
      streamOverrides: {
        account: fundedCrossAccount('610', '730', '3200'),
        positions: [],
        orders: [],
        marketData: [createEthMarketForViews()],
      },
    });

    expect(
      await screen.findByTestId(
        PerpsMarketBalanceActionsSelectorsIDs.AVAILABLE_BALANCE_ROW,
      ),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PerpsHomeViewSelectorsIDs.AVAILABLE_BALANCE_BUTTON),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(PerpsHomeViewSelectorsIDs.AVAILABLE_BALANCE_CHEVRON),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(PerpsHomeViewSelectorsIDs.CROSS_MARGIN_RATIO_BANNER),
    ).not.toBeOnTheScreen();
  });
});
