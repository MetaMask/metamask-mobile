import '../../../../tests/component-view/mocks';
import { createElement } from 'react';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import {
  HistoryDiscoveryError,
  PERPS_ERROR_CODES,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller';
import { TransactionType } from '@metamask/transaction-controller';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../__mocks__/@react-native-community/netinfo';

import Routes from '../../../constants/navigation/Routes';
import Engine from '../../../core/Engine';
import { updateBgState } from '../../../core/redux/slices/engine';
import {
  createRouteParamsProbe,
  getRouteParamsProbeTestId,
  getRouteProbeTestId,
} from '../../../../tests/component-view/render';
import {
  describeForPlatforms,
  itForPlatforms,
} from '../../../../tests/component-view/platform';
import {
  renderActivityScreenView,
  renderActivityScreenViewWithRoutes,
  ActivityDetailsWithProviders,
} from '../../../../tests/component-view/renderers/activity';
import {
  ACTIVITY_CV_ACCOUNT,
  ACTIVITY_CV_NFT_COLLECTION_NAME,
  ACTIVITY_CV_NFT_CONTRACT,
  ACTIVITY_CV_PREDICT_MARKET_TITLE,
  ACTIVITY_CV_RAMP_BUY_TX_HASH,
  ACTIVITY_CV_RAMP_SELL_TX_HASH,
  ACTIVITY_CV_RECIPIENT,
  ACTIVITY_CV_PERPS_DEPOSIT_HASH,
  ACTIVITY_CV_PERPS_WITHDRAWAL_HASH,
  LINEA_ACTIVITY_HASH,
  MAINNET_ACTIVITY_HASH,
  activityCvBridgeHistoryEntry,
  activityCvBridgeMonToBaseHistoryEntry,
  activityCvCrossChainSwapBridgeHistoryEntry,
  activityCvPendingBridgeMonToBaseHistoryEntry,
  activityCvPerpsCanceledTakeProfitRowHash,
  activityCvPerpsFundingRowHash,
  buildActivityCvPerpsPayTransaction,
  activityCvPerpsTradeRowHash,
  activityLineaNetworkOverride,
  activityMonToBaseTokenRatesOverride,
  activityMonadBaseNetworkOverride,
  activityPerpsTradingEnabledFlag,
  activityPredictTradingEnabledFlag,
  buildActivityCvPerpsOverviewEngineSeed,
  buildActivityCvRampBuyMusdOrder,
  buildActivityCvRampSellEthOrder,
  buildConfirmedLocalBridgeMonToBaseTransaction,
  buildConfirmedLocalBridgeTransaction,
  buildConfirmedLocalContractInteractionTransaction,
  buildConfirmedLocalCrossChainSwapTransaction,
  buildConfirmedLocalPredictDepositTransaction,
  buildConfirmedLocalPredictWithdrawTransaction,
  buildConfirmedLocalSendTransaction,
  buildConfirmedLocalUsdcApproveTransaction,
  buildConfirmedLocalUsdcIncreaseAllowanceTransaction,
  buildConfirmedLocalUsdcRevokeTransaction,
  buildConfirmedLocalUsdcSendTransaction,
  buildConfirmedLocalUsdcUnlimitedApproveTransaction,
  buildPendingLocalBridgeMonToBaseTransaction,
  buildPredictBuyActivity,
  buildPredictClaimActivity,
  buildPredictSellActivity,
  initialStateActivity,
  initialStateActivityWithAccountsApi,
  initialStateActivityWithLocalTransactions,
  initialStateActivityWithPerpsDetails,
  initialStateActivityWithRampOrders,
} from '../../../../tests/component-view/presets/activity';
import {
  clearAccountsTransactionsApiMocks,
  setupAccountsTransactionsApiMock,
} from '../../../../tests/component-view/api-mocking/accounts-transactions';
import {
  clearLimitOrdersDataServiceMock,
  setupGetLimitOrderApiMock,
  setupLimitOrdersDataServiceMock,
} from '../../../../tests/component-view/api-mocking/limitOrders';
import { BridgeLimitOrderActivityNavigator } from '../../../../tests/component-view/renderers/bridge';
import { MOCK_LIMIT_FILLED_ORDER } from '../../UI/Bridge/api/limitOrders/getLimitOrders/mock';
import {
  LimitOrderState,
  type LimitOrder,
} from '../../UI/Bridge/api/limitOrders/getLimitOrders/types';
import type { LimitOrdersQueryParams } from '../../UI/Bridge/queries/limitOrders';
import { OpenOrderRowSelectorsIDs } from '../../UI/Bridge/components/OpenOrderRow/OpenOrderRow.testIds';
import { BridgeTabKey } from '../../UI/Bridge/Views/BridgeView/BridgeView.constants';
import { SwapsLimitOrderActivityPageSelectorsIDs } from '../../UI/Bridge/Views/SwapsLimitOrderActivityPage/SwapsLimitOrderActivityPage.testIds';
import { strings } from '../../../../locales/i18n';
import { ActivityScreenSelectorsIDs } from './ActivityScreen.testIds';
import StorageWrapper from '../../../store/storage-wrapper';
import { PERPS_AGGREGATE_FILLS } from '../../../constants/storage';
import { ACTIVITY_TYPE_FILTER_LABEL_KEY } from './components/ActivityTypeFilterSheet';
import { PERPS_ACTIVITY_FILTER_LABEL_KEY } from './components/PerpsActivityFilterSheet';
import { ActivityTypeFilter, PerpsActivityFilter } from './types';

// Details and list testIDs mirrored locally so this route suite does not import
// from the sibling ActivityDetails / ActivityList routes (ADR 0020).
const ACTIVITY_DETAILS_SCREEN = 'activity-details-screen';
const ACTIVITY_DETAILS_AMOUNT_HEADER = 'activity-details-amount-header';
const ACTIVITY_DETAILS_STATUS_PILL = 'activity-details-status-pill';
const ACTIVITY_DETAILS_NETWORK_ROW = 'activity-details-network-row';
const ACTIVITY_DETAILS_FEE_ROW = 'activity-details-fee-row';
const ACTIVITY_DETAILS_TOTAL_ROW = 'activity-details-total-row';
const ACTIVITY_LIST_LOADING_INDICATOR = 'activity-list-loading';
const ACTIVITY_LIST_CONTAINER = 'activity-list';
const AGGREGATED_CHECKBOX_CHECK_ICON = `${ActivityScreenSelectorsIDs.AGGREGATED_CHECKBOX}-check-icon`;

// Activity rows hydrate through a chain of adapter and template reads that
// starts once the transactions land, so waiting for the loading indicator to
// clear or a specific row to appear regularly outlasts the 5s default on a
// loaded CV shard.
const ACTIVITY_LOAD_TIMEOUT_MS = 10000;
// Same chain, but for the first list hydration after a full screen mount,
// which also pays the fixture + render cost.
const ACTIVITY_FIRST_LOAD_TIMEOUT_MS = 15000;

const monToBaseBridgeState = (
  transaction: ReturnType<typeof buildPendingLocalBridgeMonToBaseTransaction>,
  historyEntry:
    | typeof activityCvPendingBridgeMonToBaseHistoryEntry
    | typeof activityCvBridgeMonToBaseHistoryEntry,
) =>
  initialStateActivityWithLocalTransactions([transaction])
    .withOverrides(activityMonadBaseNetworkOverride)
    .withOverrides(activityMonToBaseTokenRatesOverride)
    .withOverrides({
      engine: {
        backgroundState: {
          PreferencesController: {
            privacyMode: false,
          },
          BridgeStatusController: {
            txHistory: {
              [transaction.id]: historyEntry,
            },
          },
        },
      },
    } as never)
    .build();

// Row testIDs mirror ActivityListItemRow markup. Defined locally so this route
// suite does not import from the sibling ActivityList route (ADR 0020).
const activityListRowItemTestId = (index: number): string =>
  `transaction-item-${index}`;
const activityListRowTitleTestId = (hash: string): string =>
  `activity-title-${hash}`;
const activityListRowSubtitleTestId = (hash: string): string =>
  `activity-subtitle-${hash}`;
const activityListRowPrimaryAmountTestId = (hash: string): string =>
  `activity-primary-amount-${hash}`;
const activityListRowSecondaryAmountTestId = (hash: string): string =>
  `activity-secondary-amount-${hash}`;
const activityListRowAvatarSingleTestId = (hash: string): string =>
  `activity-row-avatar-single-${hash}`;
const activityListRowAvatarStackTestId = (hash: string): string =>
  `activity-row-avatar-stack-${hash}`;
// Container wraps the a11y-hidden spinner (PendingActivityListItemRow).
const activityListRowPendingSpinnerTestId = (hash: string): string =>
  `activity-pending-spinner-container-${hash}`;
const activityListLimitOrderRowTestId = (orderId: string): string =>
  `activity-limit-order-${orderId}`;

/** Patch Engine.state then UPDATE_BG_STATE so Redux selectors see live controller updates. */
const syncEngineControllerState = (
  store: ReturnType<typeof renderActivityScreenViewWithRoutes>['store'],
  key: 'TransactionController' | 'BridgeStatusController' | 'PerpsController',
  patch: Record<string, unknown>,
) => {
  const engineWithState = Engine as unknown as {
    state?: Record<string, unknown>;
  };
  const backgroundState = store.getState().engine.backgroundState as Record<
    string,
    unknown
  >;
  const existing =
    (backgroundState[key] as Record<string, unknown> | undefined) ?? {};
  const existingEngine =
    (engineWithState.state?.[key] as Record<string, unknown> | undefined) ?? {};

  engineWithState.state = {
    ...(engineWithState.state ?? {}),
    [key]: {
      ...existing,
      ...existingEngine,
      ...patch,
    },
  };

  store.dispatch(updateBgState({ key }));
};

/**
 * A row's testID is its transaction id, which for a trade fill is now derived from the fill's
 * content - no trailing list index to match loosely.
 */
const activityListRowTitleTestIdPattern = (hash: string): string =>
  `activity-title-${hash}`;
const activityListRowSubtitleTestIdPattern = (hash: string): string =>
  `activity-subtitle-${hash}`;
const activityListRowPrimaryAmountTestIdPattern = (hash: string): string =>
  `activity-primary-amount-${hash}`;
const activityListRowSecondaryAmountTestIdPattern = (hash: string): string =>
  `activity-secondary-amount-${hash}`;

const USDC_MAINNET = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';

const optionTestId = (filter: ActivityTypeFilter) =>
  `${ActivityScreenSelectorsIDs.TYPE_FILTER_OPTION_PREFIX}${filter}`;

const perpsOptionTestId = (filter: PerpsActivityFilter) =>
  `${ActivityScreenSelectorsIDs.PERPS_FILTER_OPTION_PREFIX}${filter}`;

const networkOptionTestId = (caipChainId: string) =>
  `${ActivityScreenSelectorsIDs.NETWORK_FILTER_OPTION_PREFIX}${caipChainId}`;

// Chips now show plain value labels (no "Types:"/"Network:" prefix).
const selectedTypeFilterLabel = (filter: ActivityTypeFilter) =>
  strings(ACTIVITY_TYPE_FILTER_LABEL_KEY[filter]);

const perpsFilterLabel = (filter: PerpsActivityFilter) =>
  strings(PERPS_ACTIVITY_FILTER_LABEL_KEY[filter]);

const emptyActivityStateWithGeo = () =>
  initialStateActivityWithAccountsApi().withOverrides({
    engine: {
      backgroundState: {
        GeolocationController: {
          location: 'us-ca',
        },
      },
    },
  } as never);

const emptyActivityStateFunded = () =>
  initialStateActivityWithAccountsApi().withOverrides({
    engine: {
      backgroundState: {
        AssetsController: {
          selectedCurrency: 'usd',
          assetsInfo: {
            [`eip155:1/erc20:${USDC_MAINNET.toLowerCase()}`]: {
              type: 'erc20' as const,
              symbol: 'USDC',
              name: 'USD Coin',
              decimals: 6,
            },
          },
          assetsBalance: {
            'acc-1': {
              [`eip155:1/erc20:${USDC_MAINNET.toLowerCase()}`]: {
                amount: '100',
              },
            },
          },
        },
      },
    },
  } as never);

describeForPlatforms('ActivityScreen', () => {
  afterEach(() => {
    clearAccountsTransactionsApiMocks();
  });

  const waitForActivityListLoaded = async (
    queryByTestId: (testId: string) => unknown,
  ) => {
    await waitFor(
      () => {
        expect(queryByTestId(ACTIVITY_LIST_LOADING_INDICATOR)).toBeNull();
      },
      { timeout: ACTIVITY_LOAD_TIMEOUT_MS },
    );
  };

  const waitForActivityListRow = async (
    findByTestId: (testId: string) => Promise<unknown>,
    queryByTestId: (testId: string) => unknown,
    transactionHash: string,
  ) => {
    await waitFor(
      () => {
        expect(queryByTestId(ACTIVITY_LIST_LOADING_INDICATOR)).toBeNull();
      },
      { timeout: ACTIVITY_FIRST_LOAD_TIMEOUT_MS },
    );
    expect(
      await findByTestId(activityListRowTitleTestId(transactionHash)),
    ).toBeOnTheScreen();
  };

  it('updates the selected type filter through the real screen controls', async () => {
    const { getByTestId, getAllByText, findByTestId } =
      renderActivityScreenView();

    // The search input is temporarily commented out — TODO(activity-redesign):
    // restore the search-typing assertion with the unified list + filtering.
    fireEvent.press(getByTestId(ActivityScreenSelectorsIDs.TYPE_FILTER_CHIP));

    expect(
      await findByTestId(ActivityScreenSelectorsIDs.TYPE_FILTER_SHEET),
    ).toBeOnTheScreen();

    fireEvent.press(
      await findByTestId(optionTestId(ActivityTypeFilter.MetamaskCard)),
    );

    // The label renders on both the in-list chip and its pinned copy.
    await waitFor(() => {
      expect(
        getAllByText(selectedTypeFilterLabel(ActivityTypeFilter.MetamaskCard))
          .length,
      ).toBeGreaterThan(0);
    });
  });

  it('pre-selects the Type filter from the initialTypeFilter route param', async () => {
    const { getAllByText } = renderActivityScreenView({
      params: { initialTypeFilter: ActivityTypeFilter.Perps },
    });

    // The Perps chip label renders (in-list chip + its pinned copy) without any
    // user interaction, proving the route param drove the initial filter.
    await waitFor(() => {
      expect(
        getAllByText(selectedTypeFilterLabel(ActivityTypeFilter.Perps)).length,
      ).toBeGreaterThan(0);
    });
  });

  it('pre-selects the Perps sub-filter from the initialPerpsFilter route param', async () => {
    const { getAllByText } = renderActivityScreenView({
      params: {
        initialTypeFilter: ActivityTypeFilter.Perps,
        initialPerpsFilter: PerpsActivityFilter.Deposits,
      },
    });

    // Both the Perps type chip and the Deposits sub-filter chip render without
    // any user interaction, proving the route params drove the initial filters.
    await waitFor(() => {
      expect(
        getAllByText(selectedTypeFilterLabel(ActivityTypeFilter.Perps)).length,
      ).toBeGreaterThan(0);
      expect(
        getAllByText(perpsFilterLabel(PerpsActivityFilter.Deposits)).length,
      ).toBeGreaterThan(0);
    });
  });

  it('does not clobber a manual filter change after consuming the route param', async () => {
    const { getByTestId, getAllByText, findByTestId } =
      renderActivityScreenView({
        params: { initialTypeFilter: ActivityTypeFilter.Perps },
      });

    // Starts on Perps (from the param).
    await waitFor(() => {
      expect(
        getAllByText(selectedTypeFilterLabel(ActivityTypeFilter.Perps)).length,
      ).toBeGreaterThan(0);
    });

    // User manually switches to MetaMask Card.
    fireEvent.press(getByTestId(ActivityScreenSelectorsIDs.TYPE_FILTER_CHIP));
    fireEvent.press(
      await findByTestId(optionTestId(ActivityTypeFilter.MetamaskCard)),
    );

    // The re-apply effect is keyed on the param value (which didn't change), so
    // the manual selection sticks instead of snapping back to Perps.
    await waitFor(() => {
      expect(
        getAllByText(selectedTypeFilterLabel(ActivityTypeFilter.MetamaskCard))
          .length,
      ).toBeGreaterThan(0);
    });
  });

  it('maps the legacy redirectToPerpsTransactions param to the Perps filter', async () => {
    const { getAllByText } = renderActivityScreenView({
      params: { redirectToPerpsTransactions: true },
    });

    await waitFor(() => {
      expect(
        getAllByText(selectedTypeFilterLabel(ActivityTypeFilter.Perps)).length,
      ).toBeGreaterThan(0);
    });
  });

  it('updates the selected network filter through the real network sheet', async () => {
    const { getByTestId, getAllByText, findByText } = renderActivityScreenView({
      overrides: activityLineaNetworkOverride,
    });

    fireEvent.press(
      getByTestId(ActivityScreenSelectorsIDs.NETWORK_FILTER_CHIP),
    );
    fireEvent.press(await findByText('Linea'));

    // The label renders on both the in-list chip and its pinned copy.
    await waitFor(() => {
      expect(getAllByText('Linea').length).toBeGreaterThan(0);
    });
  });

  it('filters activity rows when switching between Ethereum and Linea networks', async () => {
    setupAccountsTransactionsApiMock([]);

    try {
      const mainnetTx = buildConfirmedLocalSendTransaction({
        id: 'activity-cv-mainnet-filter-send',
        hash: MAINNET_ACTIVITY_HASH,
      });
      const lineaTx = buildConfirmedLocalSendTransaction({
        id: 'activity-cv-linea-filter-send',
        hash: LINEA_ACTIVITY_HASH,
        chainId: '0xe708',
      });
      const state = initialStateActivityWithLocalTransactions([
        mainnetTx,
        lineaTx,
      ])
        .withOverrides(activityLineaNetworkOverride)
        // The All-filter loader also waits on Predict. The flag defaults on
        // when absent, and this test's accounts nock blocks that fetch, so
        // the spinner can outlive the EVM rows. This case only asserts EVM
        // network filtering.
        .withRemoteFeatureFlags({
          predictTradingEnabled: {
            enabled: false,
            minimumVersion: '0.0.0',
          },
        })
        .build();

      const { getByTestId, findByTestId, queryByTestId } =
        renderActivityScreenView({ state });

      await waitForActivityListLoaded(queryByTestId);

      fireEvent.press(
        getByTestId(ActivityScreenSelectorsIDs.NETWORK_FILTER_CHIP),
      );
      fireEvent.press(await findByTestId(networkOptionTestId('eip155:1')));

      await waitForActivityListRow(
        findByTestId,
        queryByTestId,
        MAINNET_ACTIVITY_HASH,
      );
      expect(
        queryByTestId(activityListRowTitleTestId(LINEA_ACTIVITY_HASH)),
      ).not.toBeOnTheScreen();

      fireEvent.press(
        getByTestId(ActivityScreenSelectorsIDs.NETWORK_FILTER_CHIP),
      );
      fireEvent.press(await findByTestId(networkOptionTestId('eip155:59144')));

      await waitForActivityListRow(
        findByTestId,
        queryByTestId,
        LINEA_ACTIVITY_HASH,
      );
      expect(
        queryByTestId(activityListRowTitleTestId(MAINNET_ACTIVITY_HASH)),
      ).not.toBeOnTheScreen();

      fireEvent.press(
        getByTestId(ActivityScreenSelectorsIDs.NETWORK_FILTER_CHIP),
      );
      fireEvent.press(await findByTestId(networkOptionTestId('eip155:1')));

      await waitForActivityListRow(
        findByTestId,
        queryByTestId,
        MAINNET_ACTIVITY_HASH,
      );
      expect(
        queryByTestId(activityListRowTitleTestId(LINEA_ACTIVITY_HASH)),
      ).not.toBeOnTheScreen();
    } finally {
      clearAccountsTransactionsApiMocks();
    }
  });

  it('removes the network chip and shows the Perps sub-filter when Perps is selected', async () => {
    const { getByTestId, queryByTestId, findByTestId } =
      renderActivityScreenView();

    // Network chip is present by default (type filter is Transactions); the
    // Perps sub-filter chip is not.
    expect(
      getByTestId(ActivityScreenSelectorsIDs.NETWORK_FILTER_CHIP),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(ActivityScreenSelectorsIDs.PERPS_FILTER_CHIP),
    ).toBeNull();

    fireEvent.press(getByTestId(ActivityScreenSelectorsIDs.TYPE_FILTER_CHIP));
    fireEvent.press(await findByTestId(optionTestId(ActivityTypeFilter.Perps)));

    // The network chip is removed (not disabled) and the Perps sub-filter
    // chip takes its place, defaulting to "Trades".
    await waitFor(() => {
      expect(
        queryByTestId(ActivityScreenSelectorsIDs.NETWORK_FILTER_CHIP),
      ).toBeNull();
    });
    expect(
      getByTestId(ActivityScreenSelectorsIDs.PERPS_FILTER_CHIP),
    ).toBeOnTheScreen();
  });

  it('updates the Perps sub-filter label through the perps sheet', async () => {
    const { getByTestId, getAllByText, findByTestId } =
      renderActivityScreenView();

    // Switch to Perps so the sub-filter chip appears (default "Trades").
    fireEvent.press(getByTestId(ActivityScreenSelectorsIDs.TYPE_FILTER_CHIP));
    fireEvent.press(await findByTestId(optionTestId(ActivityTypeFilter.Perps)));

    const perpsChip = await findByTestId(
      ActivityScreenSelectorsIDs.PERPS_FILTER_CHIP,
    );
    fireEvent.press(perpsChip);

    fireEvent.press(
      await findByTestId(perpsOptionTestId(PerpsActivityFilter.Deposits)),
    );

    await waitFor(() => {
      expect(
        getAllByText(perpsFilterLabel(PerpsActivityFilter.Deposits)).length,
      ).toBeGreaterThan(0);
    });
  });

  it('shows the Aggregated checkbox on Perps Trades and hides it on Deposits', async () => {
    const { getByTestId, queryByTestId, findByTestId } =
      renderActivityScreenView();

    fireEvent.press(getByTestId(ActivityScreenSelectorsIDs.TYPE_FILTER_CHIP));
    fireEvent.press(await findByTestId(optionTestId(ActivityTypeFilter.Perps)));

    expect(
      await findByTestId(ActivityScreenSelectorsIDs.AGGREGATED_CHECKBOX),
    ).toBeOnTheScreen();

    fireEvent.press(getByTestId(ActivityScreenSelectorsIDs.PERPS_FILTER_CHIP));
    fireEvent.press(
      await findByTestId(perpsOptionTestId(PerpsActivityFilter.Deposits)),
    );

    await waitFor(() => {
      expect(
        queryByTestId(ActivityScreenSelectorsIDs.AGGREGATED_CHECKBOX),
      ).toBeNull();
    });
  });

  it('saves the Aggregated choice when switching Perps Trades to individual fills', async () => {
    const setItemSpy = jest.spyOn(StorageWrapper, 'setItem');
    try {
      const { getByTestId, queryByTestId, findByTestId } =
        renderActivityScreenView();
      fireEvent.press(getByTestId(ActivityScreenSelectorsIDs.TYPE_FILTER_CHIP));
      fireEvent.press(
        await findByTestId(optionTestId(ActivityTypeFilter.Perps)),
      );
      expect(
        await findByTestId(AGGREGATED_CHECKBOX_CHECK_ICON),
      ).toBeOnTheScreen();

      fireEvent.press(
        getByTestId(ActivityScreenSelectorsIDs.AGGREGATED_CHECKBOX),
      );

      await waitFor(() => {
        expect(queryByTestId(AGGREGATED_CHECKBOX_CHECK_ICON)).toBeNull();
      });
      expect(setItemSpy).toHaveBeenCalledWith(PERPS_AGGREGATE_FILLS, 'false');
    } finally {
      setItemSpy.mockRestore();
    }
  });

  it('restores a saved individual-fills choice on Perps Trades', async () => {
    const getItemSyncSpy = jest
      .spyOn(StorageWrapper, 'getItemSync')
      .mockImplementation((key: string) =>
        key === PERPS_AGGREGATE_FILLS ? 'false' : null,
      );
    try {
      const { getByTestId, queryByTestId, findByTestId } =
        renderActivityScreenView();
      fireEvent.press(getByTestId(ActivityScreenSelectorsIDs.TYPE_FILTER_CHIP));
      fireEvent.press(
        await findByTestId(optionTestId(ActivityTypeFilter.Perps)),
      );

      expect(
        await findByTestId(ActivityScreenSelectorsIDs.AGGREGATED_CHECKBOX),
      ).toBeOnTheScreen();
      expect(queryByTestId(AGGREGATED_CHECKBOX_CHECK_ICON)).toBeNull();
    } finally {
      getItemSyncSpy.mockRestore();
    }
  });

  it('navigates back to home tabs when opened as the root activity route', async () => {
    const { getByTestId, findByTestId } = renderActivityScreenViewWithRoutes({
      extraRoutes: [{ name: Routes.HOME_TABS }],
    });

    fireEvent.press(getByTestId(ActivityScreenSelectorsIDs.BACK_BUTTON));

    expect(
      await findByTestId(getRouteProbeTestId(Routes.HOME_TABS)),
    ).toBeOnTheScreen();
  });
});

describeForPlatforms('ActivityScreen — empty state', () => {
  beforeEach(() => {
    setupAccountsTransactionsApiMock([]);
  });

  afterEach(() => {
    clearAccountsTransactionsApiMocks();
  });

  it('shows unfunded Transactions empty state and Add funds opens ramp token selection', async () => {
    const unfundedDescription = strings(
      'activity_view.empty_state.transactions_unfunded.description',
    );
    const addFundsLabel = strings(
      'activity_view.empty_state.transactions_unfunded.action',
    );

    const { getAllByText, findByTestId, findByText, queryByTestId } =
      renderActivityScreenViewWithRoutes({
        state: emptyActivityStateWithGeo().build(),
        extraRoutes: [{ name: Routes.RAMP.TOKEN_SELECTION }],
      });

    await waitFor(() => {
      expect(
        getAllByText(selectedTypeFilterLabel(ActivityTypeFilter.Transactions))
          .length,
      ).toBeGreaterThan(0);
    });

    await waitFor(
      () => {
        expect(queryByTestId(ACTIVITY_LIST_LOADING_INDICATOR)).toBeNull();
      },
      { timeout: ACTIVITY_LOAD_TIMEOUT_MS },
    );

    // Empty-state copy is the stable signal after the list fetch settles.
    expect(await findByText(unfundedDescription)).toBeOnTheScreen();
    expect(await findByText(addFundsLabel)).toBeOnTheScreen();

    fireEvent.press(await findByText(addFundsLabel));

    expect(
      await findByTestId(getRouteProbeTestId(Routes.RAMP.TOKEN_SELECTION)),
    ).toBeOnTheScreen();
  });

  it('shows funded Transactions empty state and Swap tokens opens bridge', async () => {
    const fundedDescription = strings(
      'activity_view.empty_state.transactions_funded.description',
    );
    const swapTokensLabel = strings(
      'activity_view.empty_state.transactions_funded.action',
    );

    const {
      getAllByText,
      findByTestId,
      findByText,
      queryByTestId,
      queryByText,
    } = renderActivityScreenViewWithRoutes({
      state: emptyActivityStateFunded().build(),
      extraRoutes: [{ name: Routes.BRIDGE.ROOT }],
    });

    await waitFor(() => {
      expect(
        getAllByText(selectedTypeFilterLabel(ActivityTypeFilter.Transactions))
          .length,
      ).toBeGreaterThan(0);
    });

    // The funded copy is the assertion subject. The list spinner is only gone
    // once history has settled; waiting on the spinner alone flakes when that
    // request never leaves `isInitialLoading`.
    await waitFor(
      () => {
        expect(queryByTestId(ACTIVITY_LIST_LOADING_INDICATOR)).toBeNull();
        expect(queryByText(fundedDescription)).toBeOnTheScreen();
      },
      { timeout: ACTIVITY_LOAD_TIMEOUT_MS },
    );

    expect(
      await findByTestId(ActivityScreenSelectorsIDs.EMPTY_STATE),
    ).toBeOnTheScreen();
    expect(await findByText(fundedDescription)).toBeOnTheScreen();

    fireEvent.press(await findByText(swapTokensLabel));

    expect(
      await findByTestId(getRouteProbeTestId(Routes.BRIDGE.ROOT)),
    ).toBeOnTheScreen();
  });

  it('shows unfunded Buy/Sell empty state and Add funds opens ramp token selection', async () => {
    const buySellDescription = strings(
      'activity_view.empty_state.buy_sell.description',
    );
    const addFundsLabel = strings('activity_view.empty_state.buy_sell.action');

    const { getByTestId, getAllByText, findByTestId, findByText } =
      renderActivityScreenViewWithRoutes({
        state: emptyActivityStateWithGeo().build(),
        extraRoutes: [{ name: Routes.RAMP.TOKEN_SELECTION }],
      });

    fireEvent.press(getByTestId(ActivityScreenSelectorsIDs.TYPE_FILTER_CHIP));
    fireEvent.press(
      await findByTestId(optionTestId(ActivityTypeFilter.BuySell)),
    );

    await waitFor(() => {
      expect(
        getAllByText(selectedTypeFilterLabel(ActivityTypeFilter.BuySell))
          .length,
      ).toBeGreaterThan(0);
    });

    expect(
      await findByTestId(ActivityScreenSelectorsIDs.EMPTY_STATE),
    ).toBeOnTheScreen();
    expect(await findByText(buySellDescription)).toBeOnTheScreen();

    fireEvent.press(await findByText(addFundsLabel));

    expect(
      await findByTestId(getRouteProbeTestId(Routes.RAMP.TOKEN_SELECTION)),
    ).toBeOnTheScreen();
  });

  it('shows Make a prediction CTA on the Predictions empty state', async () => {
    const predictionsDescription = strings(
      'activity_view.empty_state.predictions.description',
    );
    const makePredictionLabel = strings(
      'activity_view.empty_state.predictions.action',
    );
    const state = initialStateActivityWithAccountsApi()
      .withRemoteFeatureFlags({
        predictTradingEnabled: {
          enabled: true,
          minimumVersion: '0.0.0',
        },
      })
      .build();

    const {
      getByTestId,
      getAllByText,
      findByTestId,
      findByText,
      queryByTestId,
    } = renderActivityScreenView({
      state,
    });

    fireEvent.press(getByTestId(ActivityScreenSelectorsIDs.TYPE_FILTER_CHIP));
    fireEvent.press(
      await findByTestId(optionTestId(ActivityTypeFilter.Predictions)),
    );

    await waitFor(() => {
      expect(
        getAllByText(selectedTypeFilterLabel(ActivityTypeFilter.Predictions))
          .length,
      ).toBeGreaterThan(0);
    });

    await waitFor(
      () => {
        expect(queryByTestId(ACTIVITY_LIST_LOADING_INDICATOR)).toBeNull();
      },
      { timeout: ACTIVITY_LOAD_TIMEOUT_MS },
    );

    await waitFor(
      () => {
        const emptyState = getByTestId(ActivityScreenSelectorsIDs.EMPTY_STATE);
        const scope = within(emptyState);
        expect(scope.getByText(predictionsDescription)).toBeOnTheScreen();
        expect(scope.getByText(makePredictionLabel)).toBeOnTheScreen();
      },
      { timeout: ACTIVITY_LOAD_TIMEOUT_MS },
    );
  });

  it('shows Perps empty state and Browse markets opens perps market list', async () => {
    const browseMarketsLabel = strings(
      'activity_view.empty_state.perps.action',
    );
    const perpsDescription = strings(
      'activity_view.empty_state.perps.description',
    );
    // Keep Perps disabled so the list does not mount PerpsActivitySource /
    // connection providers (which can stay loading). Empty CTA still resolves
    // from typeFilter alone.
    const state = initialStateActivityWithAccountsApi()
      .withRemoteFeatureFlags({
        perpsPerpTradingEnabled: {
          enabled: false,
          minimumVersion: '0.0.0',
        },
      })
      .build();

    const { getByTestId, findByTestId, findByText } =
      renderActivityScreenViewWithRoutes({
        state,
        extraRoutes: [{ name: Routes.PERPS.ROOT }],
      });

    fireEvent.press(getByTestId(ActivityScreenSelectorsIDs.TYPE_FILTER_CHIP));
    fireEvent.press(await findByTestId(optionTestId(ActivityTypeFilter.Perps)));

    // Wait for Perps-specific copy — EMPTY_STATE may still be the prior
    // Transactions empty until the filter re-render settles.
    expect(await findByText(perpsDescription)).toBeOnTheScreen();
    expect(await findByText(browseMarketsLabel)).toBeOnTheScreen();

    fireEvent.press(await findByText(browseMarketsLabel));

    expect(
      await findByTestId(getRouteProbeTestId(Routes.PERPS.ROOT)),
    ).toBeOnTheScreen();
  });

  it('shows Card empty state and Open MetaMask Card opens card home', async () => {
    const openCardLabel = strings(
      'activity_view.empty_state.metamask_card.action',
    );

    const { getByTestId, findByTestId, findByText } =
      renderActivityScreenViewWithRoutes({
        state: initialStateActivityWithAccountsApi().build(),
        extraRoutes: [{ name: Routes.CARD.ROOT }],
      });

    fireEvent.press(getByTestId(ActivityScreenSelectorsIDs.TYPE_FILTER_CHIP));
    fireEvent.press(
      await findByTestId(optionTestId(ActivityTypeFilter.MetamaskCard)),
    );

    expect(
      await findByTestId(ActivityScreenSelectorsIDs.EMPTY_STATE),
    ).toBeOnTheScreen();
    expect(await findByText(openCardLabel)).toBeOnTheScreen();

    fireEvent.press(await findByText(openCardLabel));

    expect(
      await findByTestId(getRouteProbeTestId(Routes.CARD.ROOT)),
    ).toBeOnTheScreen();
  });
});

describeForPlatforms('ActivityScreen — transaction rows', () => {
  afterEach(() => {
    clearAccountsTransactionsApiMocks();
  });

  // Default type filter is Transactions (`All` is off the sheet for now).
  it('shows send, receive, swap, bridge, approval, contract, and NFT rows under Transactions after load', async () => {
    const sendEth = buildConfirmedLocalSendTransaction();
    const sendUsdc = buildConfirmedLocalUsdcSendTransaction();
    const bridge = buildConfirmedLocalBridgeTransaction();
    const crossChainSwap = buildConfirmedLocalCrossChainSwapTransaction();
    const approve = buildConfirmedLocalUsdcApproveTransaction();
    const increase = buildConfirmedLocalUsdcIncreaseAllowanceTransaction();
    const unlimitedApprove =
      buildConfirmedLocalUsdcUnlimitedApproveTransaction();
    const revoke = buildConfirmedLocalUsdcRevokeTransaction();
    const contract = buildConfirmedLocalContractInteractionTransaction();

    const sendEthHash = sendEth.hash as string;
    const sendUsdcHash = sendUsdc.hash as string;
    const bridgeHash = bridge.hash as string;
    const crossChainSwapHash = crossChainSwap.hash as string;
    const approveHash = approve.hash as string;
    const increaseHash = increase.hash as string;
    const unlimitedApproveHash = unlimitedApprove.hash as string;
    const revokeHash = revoke.hash as string;
    const contractHash = contract.hash as string;
    const receiveEthHash = '0xactivitycvreceiveeth';
    const receiveUsdcHash = '0xactivitycvreceiveusdc';
    const apiSwapHash = '0xactivitycvswapethusdc';
    const mintHash = '0xactivitycvnftmint';
    const zeroAddress = '0x0000000000000000000000000000000000000000';

    setupAccountsTransactionsApiMock([
      {
        hash: receiveEthHash,
        timestamp: new Date(1_716_367_800_000).toISOString(),
        chainId: 1,
        from: ACTIVITY_CV_RECIPIENT,
        to: ACTIVITY_CV_ACCOUNT,
        value: '1000000000000000000',
        valueTransfers: [
          {
            from: ACTIVITY_CV_RECIPIENT,
            to: ACTIVITY_CV_ACCOUNT,
            amount: '1000000000000000000',
            symbol: 'ETH',
            decimal: 18,
          },
        ],
        isError: false,
        transactionCategory: 'STANDARD',
      },
      {
        hash: receiveUsdcHash,
        timestamp: new Date(1_716_367_801_000).toISOString(),
        chainId: 1,
        from: ACTIVITY_CV_RECIPIENT,
        to: ACTIVITY_CV_ACCOUNT,
        value: '0',
        valueTransfers: [
          {
            from: ACTIVITY_CV_RECIPIENT,
            to: ACTIVITY_CV_ACCOUNT,
            amount: '1000000',
            symbol: 'USDC',
            decimal: 6,
            name: 'USD Coin',
            transferType: 'ERC20',
          },
        ],
        isError: false,
        transactionCategory: 'TRANSFER',
      },
      {
        hash: apiSwapHash,
        timestamp: new Date(1_716_367_802_000).toISOString(),
        chainId: 1,
        from: ACTIVITY_CV_ACCOUNT,
        to: ACTIVITY_CV_ACCOUNT,
        value: '0',
        valueTransfers: [
          {
            from: ACTIVITY_CV_ACCOUNT,
            to: ACTIVITY_CV_RECIPIENT,
            amount: '1000000000000000000',
            decimal: 18,
            symbol: 'ETH',
            name: 'Ether',
            transferType: 'normal',
          },
          {
            from: ACTIVITY_CV_RECIPIENT,
            to: ACTIVITY_CV_ACCOUNT,
            amount: '1000000',
            decimal: 6,
            contractAddress: USDC_MAINNET,
            symbol: 'USDC',
            name: 'USD Coin',
            transferType: 'erc20',
          },
        ],
        isError: false,
        transactionCategory: 'EXCHANGE',
      },
      {
        hash: mintHash,
        timestamp: new Date(1_716_367_803_000).toISOString(),
        chainId: 1,
        from: ACTIVITY_CV_ACCOUNT,
        to: ACTIVITY_CV_NFT_CONTRACT,
        value: '0',
        valueTransfers: [
          {
            from: zeroAddress,
            to: ACTIVITY_CV_ACCOUNT,
            contractAddress: ACTIVITY_CV_NFT_CONTRACT,
            tokenId: '1',
            name: ACTIVITY_CV_NFT_COLLECTION_NAME,
            symbol: 'PUNK',
            transferType: 'erc721',
          },
        ],
        isError: false,
        transactionCategory: 'TRANSFER',
      },
    ]);

    const state = initialStateActivityWithLocalTransactions([
      sendEth,
      sendUsdc,
      bridge,
      crossChainSwap,
      approve,
      increase,
      unlimitedApprove,
      revoke,
      contract,
    ])
      .withOverrides({
        engine: {
          backgroundState: {
            PreferencesController: {
              privacyMode: false,
            },
            BridgeStatusController: {
              txHistory: {
                [bridge.id]: activityCvBridgeHistoryEntry,
                [crossChainSwap.id]: activityCvCrossChainSwapBridgeHistoryEntry,
              },
            },
          },
        },
      } as never)
      .build();

    const { findByTestId, queryByTestId, getAllByText } =
      renderActivityScreenView({ state });

    await waitFor(() => {
      expect(
        getAllByText(selectedTypeFilterLabel(ActivityTypeFilter.Transactions))
          .length,
      ).toBeGreaterThan(0);
    });

    const sendEthTitle = await waitFor(
      () => findByTestId(activityListRowTitleTestId(sendEthHash)),
      { timeout: ACTIVITY_LOAD_TIMEOUT_MS },
    );
    expect(sendEthTitle).toHaveTextContent('Sent ETH');
    expect(
      await findByTestId(activityListRowSubtitleTestId(sendEthHash)),
    ).toHaveTextContent('To: 0x80181...229cC');
    expect(
      await findByTestId(activityListRowPrimaryAmountTestId(sendEthHash)),
    ).toHaveTextContent(/^-.*ETH/);
    expect(
      await findByTestId(activityListRowSecondaryAmountTestId(sendEthHash)),
    ).toHaveTextContent(/^-\$2,500\.00/);
    expect(
      await findByTestId(activityListRowAvatarSingleTestId(sendEthHash)),
    ).toBeOnTheScreen();

    const receiveEthTitle = await findByTestId(
      activityListRowTitleTestId(receiveEthHash),
    );
    expect(receiveEthTitle).toHaveTextContent('Received ETH');
    expect(
      await findByTestId(activityListRowSubtitleTestId(receiveEthHash)),
    ).toHaveTextContent('From: 0x80181...229cC');
    expect(
      await findByTestId(activityListRowPrimaryAmountTestId(receiveEthHash)),
    ).toHaveTextContent(/^\+.*ETH/);
    expect(
      await findByTestId(activityListRowAvatarSingleTestId(receiveEthHash)),
    ).toBeOnTheScreen();

    expect(
      await findByTestId(activityListRowTitleTestId(sendUsdcHash)),
    ).toHaveTextContent('Sent USDC');
    expect(
      await findByTestId(activityListRowPrimaryAmountTestId(sendUsdcHash)),
    ).toHaveTextContent(/^-.*USDC/);
    expect(
      await findByTestId(activityListRowAvatarSingleTestId(sendUsdcHash)),
    ).toBeOnTheScreen();

    expect(
      await findByTestId(activityListRowTitleTestId(receiveUsdcHash)),
    ).toHaveTextContent('Received USDC');
    expect(
      await findByTestId(activityListRowPrimaryAmountTestId(receiveUsdcHash)),
    ).toHaveTextContent(/^\+.*USDC/);
    expect(
      await findByTestId(activityListRowAvatarSingleTestId(receiveUsdcHash)),
    ).toBeOnTheScreen();

    expect(
      await findByTestId(activityListRowTitleTestId(apiSwapHash)),
    ).toHaveTextContent('Swapped');
    expect(
      await findByTestId(activityListRowSubtitleTestId(apiSwapHash)),
    ).toHaveTextContent('ETH → USDC');
    expect(
      await findByTestId(activityListRowPrimaryAmountTestId(apiSwapHash)),
    ).toHaveTextContent(/^\+.*USDC/);
    expect(
      await findByTestId(activityListRowSecondaryAmountTestId(apiSwapHash)),
    ).toHaveTextContent(/^-.*ETH/);
    expect(
      await findByTestId(activityListRowAvatarStackTestId(apiSwapHash)),
    ).toBeOnTheScreen();

    expect(
      await findByTestId(activityListRowTitleTestId(bridgeHash)),
    ).toHaveTextContent('Bridged USDC');
    expect(
      await findByTestId(activityListRowSubtitleTestId(bridgeHash)),
    ).toHaveTextContent('Ethereum → Linea');
    expect(
      await findByTestId(activityListRowPrimaryAmountTestId(bridgeHash)),
    ).toHaveTextContent(/^\+.*USDC/);
    expect(
      await findByTestId(activityListRowSecondaryAmountTestId(bridgeHash)),
    ).toHaveTextContent(/^-.*ETH/);
    expect(
      await findByTestId(activityListRowAvatarStackTestId(bridgeHash)),
    ).toBeOnTheScreen();

    expect(
      await findByTestId(activityListRowTitleTestId(crossChainSwapHash)),
    ).toHaveTextContent('Swapped');
    expect(
      await findByTestId(activityListRowSubtitleTestId(crossChainSwapHash)),
    ).toHaveTextContent('ETH → USDC');
    expect(
      await findByTestId(
        activityListRowPrimaryAmountTestId(crossChainSwapHash),
      ),
    ).toHaveTextContent(/^\+.*USDC/);
    expect(
      await findByTestId(
        activityListRowSecondaryAmountTestId(crossChainSwapHash),
      ),
    ).toHaveTextContent(/^-.*ETH/);
    expect(
      await findByTestId(activityListRowAvatarStackTestId(crossChainSwapHash)),
    ).toBeOnTheScreen();

    expect(
      await findByTestId(activityListRowTitleTestId(approveHash)),
    ).toHaveTextContent('Approved spending cap');
    expect(
      await findByTestId(activityListRowSubtitleTestId(approveHash)),
    ).toHaveTextContent('USDC');
    expect(
      await findByTestId(activityListRowPrimaryAmountTestId(approveHash)),
    ).toHaveTextContent('100 USDC');
    expect(
      await findByTestId(activityListRowPrimaryAmountTestId(approveHash)),
    ).not.toHaveTextContent(/^[+-]/);
    expect(
      await findByTestId(activityListRowAvatarSingleTestId(approveHash)),
    ).toBeOnTheScreen();

    expect(
      await findByTestId(activityListRowTitleTestId(increaseHash)),
    ).toHaveTextContent('Increased spending cap');
    expect(
      await findByTestId(activityListRowSubtitleTestId(increaseHash)),
    ).toHaveTextContent('USDC');
    expect(
      await findByTestId(activityListRowPrimaryAmountTestId(increaseHash)),
    ).toHaveTextContent('100 USDC');
    expect(
      await findByTestId(activityListRowPrimaryAmountTestId(increaseHash)),
    ).not.toHaveTextContent(/^[+-]/);
    expect(
      await findByTestId(activityListRowAvatarSingleTestId(increaseHash)),
    ).toBeOnTheScreen();

    expect(
      await findByTestId(activityListRowTitleTestId(contractHash)),
    ).toHaveTextContent(strings('transactions.smart_contract_interaction'));
    expect(
      queryByTestId(activityListRowPrimaryAmountTestId(contractHash)),
    ).toBeNull();
    expect(
      await findByTestId(activityListRowAvatarSingleTestId(contractHash)),
    ).toBeOnTheScreen();

    expect(
      await findByTestId(activityListRowTitleTestId(unlimitedApproveHash)),
    ).toHaveTextContent('Approved spending cap');
    expect(
      await findByTestId(activityListRowSubtitleTestId(unlimitedApproveHash)),
    ).toHaveTextContent('USDC');
    expect(
      await findByTestId(
        activityListRowPrimaryAmountTestId(unlimitedApproveHash),
      ),
    ).toHaveTextContent(`${strings('confirm.unlimited')} USDC`);
    expect(
      await findByTestId(
        activityListRowPrimaryAmountTestId(unlimitedApproveHash),
      ),
    ).not.toHaveTextContent(/^[+-]/);
    expect(
      await findByTestId(
        activityListRowAvatarSingleTestId(unlimitedApproveHash),
      ),
    ).toBeOnTheScreen();

    expect(
      await findByTestId(activityListRowTitleTestId(revokeHash)),
    ).toHaveTextContent(strings('transactions.activity_revoke_spending_cap'));
    expect(
      await findByTestId(activityListRowSubtitleTestId(revokeHash)),
    ).toHaveTextContent('USDC');
    expect(
      await findByTestId(activityListRowPrimaryAmountTestId(revokeHash)),
    ).toHaveTextContent('0 USDC');
    expect(
      await findByTestId(activityListRowPrimaryAmountTestId(revokeHash)),
    ).not.toHaveTextContent(/^[+-]/);
    expect(
      await findByTestId(activityListRowAvatarSingleTestId(revokeHash)),
    ).toBeOnTheScreen();

    expect(
      await findByTestId(activityListRowTitleTestId(mintHash)),
    ).toHaveTextContent(
      `${strings('transactions.activity_nft_mint')} ${ACTIVITY_CV_NFT_COLLECTION_NAME}`,
    );
    expect(
      await findByTestId(activityListRowAvatarSingleTestId(mintHash)),
    ).toBeOnTheScreen();
  });

  it('shows Swapped when Accounts API returns the same hash as Smart contract interaction', async () => {
    const swapTransaction = buildConfirmedLocalCrossChainSwapTransaction();
    const swapHash = swapTransaction.hash as string;
    const aggregator = '0x1111111254eeb25477b68fb85ed929f73a960582';

    setupAccountsTransactionsApiMock([
      {
        hash: swapHash,
        timestamp: new Date(swapTransaction.time).toISOString(),
        chainId: 1,
        from: ACTIVITY_CV_ACCOUNT,
        to: aggregator,
        value: '0',
        valueTransfers: [],
        isError: false,
        transactionCategory: 'CONTRACT_CALL',
      },
    ]);

    const state = initialStateActivityWithLocalTransactions([swapTransaction])
      .withOverrides({
        engine: {
          backgroundState: {
            BridgeStatusController: {
              txHistory: {
                [swapTransaction.id]:
                  activityCvCrossChainSwapBridgeHistoryEntry,
              },
            },
          },
        },
      } as never)
      .build();

    const { findByTestId, getAllByTestId, getAllByText, queryByText } =
      renderActivityScreenView({ state });

    await waitFor(() => {
      expect(
        getAllByText(selectedTypeFilterLabel(ActivityTypeFilter.Transactions))
          .length,
      ).toBeGreaterThan(0);
    });

    const title = await waitFor(
      () => findByTestId(activityListRowTitleTestId(swapHash)),
      { timeout: ACTIVITY_LOAD_TIMEOUT_MS },
    );

    expect(getAllByTestId(activityListRowTitleTestId(swapHash))).toHaveLength(
      1,
    );
    expect(title).toHaveTextContent('Swapped');
    expect(title).not.toHaveTextContent(
      strings('transactions.smart_contract_interaction'),
    );
    expect(
      queryByText(strings('transactions.smart_contract_interaction')),
    ).toBeNull();
    expect(
      await findByTestId(activityListRowSubtitleTestId(swapHash)),
    ).toHaveTextContent('ETH → USDC');
  });
});

describeForPlatforms('ActivityScreen — prediction rows', () => {
  afterEach(() => {
    clearAccountsTransactionsApiMocks();
    (
      Engine.context.PredictController.getActivity as jest.Mock
    ).mockResolvedValue({ activities: [], nextCursor: undefined });
  });

  it('shows deposit, withdrawal, claim, cash-out, and placed rows under Predictions after load', async () => {
    const deposit = buildConfirmedLocalPredictDepositTransaction();
    const withdraw = buildConfirmedLocalPredictWithdrawTransaction();
    const claim = buildPredictClaimActivity();
    const sell = buildPredictSellActivity();
    const buy = buildPredictBuyActivity();
    const depositHash = deposit.hash as string;
    const withdrawHash = withdraw.hash as string;

    setupAccountsTransactionsApiMock([]);
    (
      Engine.context.PredictController.getActivity as jest.Mock
    ).mockResolvedValue({
      activities: [claim, sell, buy],
      nextCursor: undefined,
    });

    const state = initialStateActivityWithLocalTransactions([deposit, withdraw])
      .withRemoteFeatureFlags(activityPredictTradingEnabledFlag)
      .build();

    const { findByTestId, getAllByText, queryByTestId } =
      renderActivityScreenView({
        state,
        params: { initialTypeFilter: ActivityTypeFilter.Predictions },
      });

    await waitFor(() => {
      expect(
        getAllByText(selectedTypeFilterLabel(ActivityTypeFilter.Predictions))
          .length,
      ).toBeGreaterThan(0);
    });

    expect(
      await findByTestId(activityListRowTitleTestId(depositHash)),
    ).toHaveTextContent(
      strings('transactions.activity_prediction_account_funded'),
    );
    expect(
      await findByTestId(activityListRowSubtitleTestId(depositHash)),
    ).toHaveTextContent(strings('transactions.activity_predictions_balance'));

    const depositPrimary = await findByTestId(
      activityListRowPrimaryAmountTestId(depositHash),
    );
    expect(depositPrimary).toHaveTextContent(/^\+/);
    expect(depositPrimary).toHaveTextContent(/USD|\$/);

    const depositSecondary = await findByTestId(
      activityListRowSecondaryAmountTestId(depositHash),
    );
    expect(depositSecondary).toHaveTextContent(/4,?000 USDC/);
    expect(depositSecondary).not.toHaveTextContent(/^\+/);

    expect(
      await findByTestId(activityListRowAvatarSingleTestId(depositHash)),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(activityListRowAvatarStackTestId(depositHash)),
    ).toBeNull();

    expect(
      await findByTestId(activityListRowTitleTestId(withdrawHash)),
    ).toHaveTextContent(strings('transactions.activity_prediction_withdrawal'));
    expect(
      await findByTestId(activityListRowSubtitleTestId(withdrawHash)),
    ).toHaveTextContent(strings('transactions.activity_predictions_balance'));

    const withdrawPrimary = await findByTestId(
      activityListRowPrimaryAmountTestId(withdrawHash),
    );
    expect(withdrawPrimary).toHaveTextContent(/^-/);
    expect(withdrawPrimary).toHaveTextContent(/USD|\$/);

    const withdrawSecondary = await findByTestId(
      activityListRowSecondaryAmountTestId(withdrawHash),
    );
    expect(withdrawSecondary).toHaveTextContent(/^-.*4,?000 USDC/);

    expect(
      await findByTestId(activityListRowAvatarSingleTestId(withdrawHash)),
    ).toBeOnTheScreen();

    const claimTitle = await waitFor(
      () => findByTestId(activityListRowTitleTestId(claim.id)),
      { timeout: ACTIVITY_LOAD_TIMEOUT_MS },
    );
    expect(claimTitle).toHaveTextContent(
      strings('predict.transactions.claim_title'),
    );
    expect(
      await findByTestId(activityListRowSubtitleTestId(claim.id)),
    ).toHaveTextContent(ACTIVITY_CV_PREDICT_MARKET_TITLE);

    const claimPrimary = await findByTestId(
      activityListRowPrimaryAmountTestId(claim.id),
    );
    expect(claimPrimary).toHaveTextContent(/^\+/);
    expect(claimPrimary).toHaveTextContent(/\$/);

    expect(
      queryByTestId(activityListRowSecondaryAmountTestId(claim.id)),
    ).toBeNull();
    expect(
      await findByTestId(activityListRowAvatarSingleTestId(claim.id)),
    ).toBeOnTheScreen();

    expect(
      await findByTestId(activityListRowTitleTestId(sell.id)),
    ).toHaveTextContent(strings('predict.transactions.sell_title'));
    expect(
      await findByTestId(activityListRowSubtitleTestId(sell.id)),
    ).toHaveTextContent(ACTIVITY_CV_PREDICT_MARKET_TITLE);

    const sellPrimary = await findByTestId(
      activityListRowPrimaryAmountTestId(sell.id),
    );
    expect(sellPrimary).toHaveTextContent(/^\+/);
    expect(sellPrimary).toHaveTextContent(/\$/);

    expect(
      queryByTestId(activityListRowSecondaryAmountTestId(sell.id)),
    ).toBeNull();
    expect(
      await findByTestId(activityListRowAvatarSingleTestId(sell.id)),
    ).toBeOnTheScreen();

    expect(
      await findByTestId(activityListRowTitleTestId(buy.id)),
    ).toHaveTextContent(strings('transactions.activity_prediction_placed'));
    expect(
      await findByTestId(activityListRowSubtitleTestId(buy.id)),
    ).toHaveTextContent(ACTIVITY_CV_PREDICT_MARKET_TITLE);

    const buyPrimary = await findByTestId(
      activityListRowPrimaryAmountTestId(buy.id),
    );
    expect(buyPrimary).toHaveTextContent(/^-/);
    expect(buyPrimary).toHaveTextContent(/\$/);

    expect(
      queryByTestId(activityListRowSecondaryAmountTestId(buy.id)),
    ).toBeNull();
    expect(
      await findByTestId(activityListRowAvatarSingleTestId(buy.id)),
    ).toBeOnTheScreen();
  });
});

interface PerpsControllerOverviewStubs {
  getActiveProvider: jest.Mock;
  getActiveProviderOrNull: jest.Mock;
  getOrderFills: jest.Mock;
  getOrders: jest.Mock;
  getFunding: jest.Mock;
}

const stubPerpsOverviewEngine = () => {
  const seed = buildActivityCvPerpsOverviewEngineSeed();
  const perpsController = Engine.context
    .PerpsController as unknown as PerpsControllerOverviewStubs;
  const provider = {
    ping: jest.fn().mockResolvedValue(true),
    getUserHistory: jest.fn().mockResolvedValue(seed.userHistory),
    getFunding: jest.fn().mockResolvedValue(seed.funding),
    getOrderFills: jest.fn().mockResolvedValue(seed.fills),
  };

  perpsController.getActiveProvider.mockReturnValue(provider);
  perpsController.getActiveProviderOrNull.mockReturnValue(provider);
  perpsController.getOrderFills.mockResolvedValue(seed.fills);
  perpsController.getOrders.mockResolvedValue(seed.orders);
  perpsController.getFunding.mockResolvedValue(seed.funding);

  return { perpsController, provider, seed };
};

const restorePerpsOverviewEngine = (
  perpsController: PerpsControllerOverviewStubs,
) => {
  perpsController.getActiveProviderOrNull.mockReturnValue(null);
  perpsController.getOrderFills.mockResolvedValue([]);
  perpsController.getOrders.mockResolvedValue([]);
  perpsController.getFunding.mockResolvedValue([]);
};

const renderPerpsOverview = (
  initialPerpsFilter?: PerpsActivityFilter,
  activeProvider: 'aggregated' | 'hyperliquid' = 'hyperliquid',
) => {
  const state = initialStateActivityWithPerpsDetails()
    .withRemoteFeatureFlags(activityPerpsTradingEnabledFlag)
    .withOverrides({
      engine: { backgroundState: { PerpsController: { activeProvider } } },
    })
    .build();

  return renderActivityScreenView({
    state,
    params: {
      initialTypeFilter: ActivityTypeFilter.Perps,
      ...(initialPerpsFilter ? { initialPerpsFilter } : {}),
    },
  });
};

describeForPlatforms('ActivityScreen — buy/sell rows', () => {
  afterEach(() => {
    clearAccountsTransactionsApiMocks();
  });

  it('shows Bought mUSD and Sold ETH under Buy/Sell after load, and hides a Transactions send', async () => {
    const sendTransaction = buildConfirmedLocalSendTransaction();
    const sendHash = sendTransaction.hash as string;
    setupAccountsTransactionsApiMock([]);
    const state = initialStateActivityWithRampOrders([
      buildActivityCvRampBuyMusdOrder(),
      buildActivityCvRampSellEthOrder(),
    ])
      .withOverrides({
        engine: {
          backgroundState: {
            TransactionController: {
              transactions: [sendTransaction],
              swapsTransactions: {},
            },
          },
        },
      } as never)
      .build();

    const { findByTestId, getAllByText, queryByTestId } =
      renderActivityScreenView({
        state,
        params: { initialTypeFilter: ActivityTypeFilter.BuySell },
      });

    await waitFor(() => {
      expect(
        getAllByText(selectedTypeFilterLabel(ActivityTypeFilter.BuySell))
          .length,
      ).toBeGreaterThan(0);
    });

    const buyTitle = await findByTestId(
      activityListRowTitleTestId(ACTIVITY_CV_RAMP_BUY_TX_HASH),
    );
    expect(buyTitle).toHaveTextContent('Bought mUSD');
    expect(
      await findByTestId(
        activityListRowPrimaryAmountTestId(ACTIVITY_CV_RAMP_BUY_TX_HASH),
      ),
    ).toHaveTextContent(/^\+5\.01 mUSD/);
    expect(
      await findByTestId(
        activityListRowAvatarSingleTestId(ACTIVITY_CV_RAMP_BUY_TX_HASH),
      ),
    ).toBeOnTheScreen();

    const sellTitle = await findByTestId(
      activityListRowTitleTestId(ACTIVITY_CV_RAMP_SELL_TX_HASH),
    );
    expect(sellTitle).toHaveTextContent('Sold ETH');
    expect(
      await findByTestId(
        activityListRowPrimaryAmountTestId(ACTIVITY_CV_RAMP_SELL_TX_HASH),
      ),
    ).toHaveTextContent(/^-0\.085 ETH/);
    expect(
      await findByTestId(
        activityListRowAvatarSingleTestId(ACTIVITY_CV_RAMP_SELL_TX_HASH),
      ),
    ).toBeOnTheScreen();

    expect(
      queryByTestId(activityListRowTitleTestId(sendHash)),
    ).not.toBeOnTheScreen();
  });
});

const netInfoMock = NetInfo as unknown as typeof NetInfoMock;

describeForPlatforms('ActivityScreen — limit orders', () => {
  const OLDER_FILLED_ORDER: LimitOrder = {
    ...MOCK_LIMIT_FILLED_ORDER,
    id: 'mock-limit-order-filled-older',
    timingData: {
      ...MOCK_LIMIT_FILLED_ORDER.timingData,
      closedAt: '2026-09-02T13:00:00.000Z',
    },
  };

  const SEND_HASH = buildConfirmedLocalSendTransaction().hash as string;

  /**
   * Renders Activity with a confirmed send and waits for its row. The list
   * holds local rows back until the accounts API answers, so this also keeps
   * that request from outliving the test.
   */
  const renderLimitOrdersActivity = async ({
    enabled = true,
    enabledChainIds,
    extraRoutes = [],
  }: {
    enabled?: boolean;
    enabledChainIds?: string[];
    extraRoutes?: { name: string; Component?: React.ComponentType<object> }[];
  } = {}) => {
    const view = renderActivityScreenViewWithRoutes({
      state: initialStateActivityWithLocalTransactions([
        buildConfirmedLocalSendTransaction(),
      ])
        .withOverrides(activityLineaNetworkOverride)
        .withRemoteFeatureFlags({
          swapsLimitOrder: {
            enabled,
            ...(enabledChainIds ? { enabledChainIds } : {}),
          },
        })
        .build(),
      extraRoutes,
    });
    expect(
      await view.findByTestId(activityListRowTitleTestId(SEND_HASH)),
    ).toBeOnTheScreen();
    return view;
  };

  const serveLimitOrders = (orders: LimitOrder[]) => {
    const requests: LimitOrdersQueryParams[] = [];
    setupLimitOrdersDataServiceMock({
      limitOrders: async ({ cursor: _cursor, ...params }) => {
        requests.push(params);
        return { orders, total: orders.length };
      },
    });
    return requests;
  };

  const selectLimitOrdersFilter = async (
    view: ReturnType<typeof renderActivityScreenViewWithRoutes>,
  ) => {
    fireEvent.press(
      view.getByTestId(ActivityScreenSelectorsIDs.TYPE_FILTER_CHIP),
    );
    fireEvent.press(
      await view.findByTestId(optionTestId(ActivityTypeFilter.LimitOrders)),
    );
    await waitFor(() => {
      expect(
        view.getAllByText(
          selectedTypeFilterLabel(ActivityTypeFilter.LimitOrders),
        ).length,
      ).toBeGreaterThan(0);
    });
  };

  beforeEach(() => {
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    setupAccountsTransactionsApiMock([]);
  });

  afterEach(() => {
    netInfoMock.__resetMockNetInfo();
    // Also tears down the limit order nock, which shares the nock teardown.
    clearAccountsTransactionsApiMocks();
    clearLimitOrdersDataServiceMock();
  });

  it('shows only filled limit orders, newest first, and hides transaction rows', async () => {
    const requests = serveLimitOrders([
      OLDER_FILLED_ORDER,
      MOCK_LIMIT_FILLED_ORDER,
    ]);
    const view = await renderLimitOrdersActivity();

    await selectLimitOrdersFilter(view);

    const newerRow = await view.findByTestId(
      activityListLimitOrderRowTestId(MOCK_LIMIT_FILLED_ORDER.id),
    );
    expect(
      within(newerRow).getByTestId(OpenOrderRowSelectorsIDs.TITLE),
    ).toHaveTextContent(
      strings('bridge.limit.pair', {
        source: MOCK_LIMIT_FILLED_ORDER.src.asset.symbol,
        dest: MOCK_LIMIT_FILLED_ORDER.dest.asset.symbol,
      }),
    );
    expect(
      within(newerRow).getByTestId(OpenOrderRowSelectorsIDs.PRIMARY),
    ).toHaveTextContent('+220.00 USDC');
    expect(
      within(newerRow).getByTestId(OpenOrderRowSelectorsIDs.SECONDARY),
    ).toHaveTextContent('-0.10 ETH');

    const olderRow = view.getByTestId(
      activityListLimitOrderRowTestId(OLDER_FILLED_ORDER.id),
    );
    const rowIds = view
      .getAllByTestId(/^activity-limit-order-/)
      .map((row) => row.props.testID);
    expect(rowIds).toEqual([
      activityListLimitOrderRowTestId(MOCK_LIMIT_FILLED_ORDER.id),
      activityListLimitOrderRowTestId(OLDER_FILLED_ORDER.id),
    ]);
    expect(olderRow).toBeOnTheScreen();

    expect(
      view.queryByTestId(activityListRowTitleTestId(SEND_HASH)),
    ).not.toBeOnTheScreen();
    expect(requests.at(-1)).toEqual(
      expect.objectContaining({
        walletAddress: ACTIVITY_CV_ACCOUNT.toLowerCase(),
        states: [LimitOrderState.Filled],
      }),
    );
  });

  it('opens the limit order activity page when a filled order is pressed', async () => {
    serveLimitOrders([MOCK_LIMIT_FILLED_ORDER]);
    setupGetLimitOrderApiMock({ order: MOCK_LIMIT_FILLED_ORDER });
    const view = await renderLimitOrdersActivity({
      extraRoutes: [
        {
          name: Routes.BRIDGE.ROOT,
          Component: BridgeLimitOrderActivityNavigator,
        },
      ],
    });
    await selectLimitOrdersFilter(view);

    const row = await view.findByTestId(
      activityListLimitOrderRowTestId(MOCK_LIMIT_FILLED_ORDER.id),
    );
    await act(async () => {
      fireEvent.press(
        within(row).getByTestId(OpenOrderRowSelectorsIDs.CONTAINER),
      );
    });

    expect(
      await view.findByTestId(SwapsLimitOrderActivityPageSelectorsIDs.SCREEN),
    ).toBeOnTheScreen();
  });

  it('shows the Limit orders empty state, whose action opens swaps on the Limit tab', async () => {
    serveLimitOrders([]);
    const view = await renderLimitOrdersActivity({
      extraRoutes: [
        {
          name: Routes.BRIDGE.ROOT,
          Component: createRouteParamsProbe(Routes.BRIDGE.ROOT),
        },
      ],
    });
    await selectLimitOrdersFilter(view);

    expect(
      await view.findByText(
        strings('activity_view.empty_state.limit_orders.description'),
      ),
    ).toBeOnTheScreen();
    expect(view.queryByTestId(/^activity-limit-order-/)).not.toBeOnTheScreen();

    fireEvent.press(
      view.getByText(strings('activity_view.empty_state.limit_orders.action')),
    );

    const paramsProbe = await view.findByTestId(
      getRouteParamsProbeTestId(Routes.BRIDGE.ROOT),
    );
    expect(JSON.parse(paramsProbe.props.children)).toMatchObject({
      screen: Routes.BRIDGE.BRIDGE_VIEW,
      params: {
        initialTab: BridgeTabKey.Limit,
        sourceToken: { chainId: '0x1', symbol: 'ETH' },
      },
    });
  });

  it('opens limit swaps with the selected network default pair from the empty state', async () => {
    serveLimitOrders([]);
    const view = await renderLimitOrdersActivity({
      enabledChainIds: ['eip155:1', 'eip155:59144'],
      extraRoutes: [
        {
          name: Routes.BRIDGE.ROOT,
          Component: createRouteParamsProbe(Routes.BRIDGE.ROOT),
        },
      ],
    });
    await selectLimitOrdersFilter(view);
    fireEvent.press(
      view.getByTestId(ActivityScreenSelectorsIDs.NETWORK_FILTER_CHIP),
    );
    fireEvent.press(
      await view.findByTestId(networkOptionTestId('eip155:59144')),
    );

    fireEvent.press(
      await view.findByText(
        strings('activity_view.empty_state.limit_orders.action'),
      ),
    );

    const paramsProbe = await view.findByTestId(
      getRouteParamsProbeTestId(Routes.BRIDGE.ROOT),
    );
    expect(JSON.parse(paramsProbe.props.children)).toMatchObject({
      screen: Routes.BRIDGE.BRIDGE_VIEW,
      params: {
        initialTab: BridgeTabKey.Limit,
        sourceToken: { chainId: '0xe708' },
      },
    });
  });

  it('offers only limit order networks in the network filter', async () => {
    serveLimitOrders([]);
    const view = await renderLimitOrdersActivity({
      enabledChainIds: ['eip155:59144'],
    });
    await selectLimitOrdersFilter(view);

    fireEvent.press(
      view.getByTestId(ActivityScreenSelectorsIDs.NETWORK_FILTER_CHIP),
    );

    expect(
      await view.findByTestId(networkOptionTestId('eip155:59144')),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(networkOptionTestId('eip155:1')),
    ).not.toBeOnTheScreen();
    expect(view.getByText(strings('trending.all_networks'))).toBeOnTheScreen();
  });

  it('resets a network limit orders do not support to All networks', async () => {
    const requests = serveLimitOrders([]);
    const view = await renderLimitOrdersActivity({
      enabledChainIds: ['eip155:59144'],
    });

    fireEvent.press(
      view.getByTestId(ActivityScreenSelectorsIDs.NETWORK_FILTER_CHIP),
    );
    fireEvent.press(await view.findByTestId(networkOptionTestId('eip155:1')));
    // The closing sheet's "All networks" row shares the chip's label, so
    // assert on the chip.
    await waitFor(() => {
      expect(
        view.getByTestId(ActivityScreenSelectorsIDs.NETWORK_FILTER_CHIP),
      ).not.toHaveTextContent(strings('activity_view.filter_all_networks'));
    });

    await selectLimitOrdersFilter(view);

    await waitFor(() => {
      expect(
        view.getByTestId(ActivityScreenSelectorsIDs.NETWORK_FILTER_CHIP),
      ).toHaveTextContent(strings('activity_view.filter_all_networks'));
    });
    await waitFor(() => {
      expect(requests.length).toBeGreaterThan(0);
    });
    expect(requests.every((params) => params.chainId === undefined)).toBe(true);
  });

  it('does not request limit orders while offline', async () => {
    netInfoMock.__setMockNetInfo({ isInternetReachable: false });
    const requests = serveLimitOrders([MOCK_LIMIT_FILLED_ORDER]);
    const view = await renderLimitOrdersActivity();
    await selectLimitOrdersFilter(view);

    expect(
      await view.findByText(
        strings('activity_view.empty_state.limit_orders.description'),
      ),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(
        activityListLimitOrderRowTestId(MOCK_LIMIT_FILLED_ORDER.id),
      ),
    ).not.toBeOnTheScreen();
    expect(requests).toEqual([]);
  });

  it('does not offer the Limit orders filter when limit orders are disabled', async () => {
    const requests = serveLimitOrders([MOCK_LIMIT_FILLED_ORDER]);
    const view = await renderLimitOrdersActivity({ enabled: false });

    fireEvent.press(
      view.getByTestId(ActivityScreenSelectorsIDs.TYPE_FILTER_CHIP),
    );

    expect(
      await view.findByTestId(optionTestId(ActivityTypeFilter.BuySell)),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(optionTestId(ActivityTypeFilter.LimitOrders)),
    ).not.toBeOnTheScreen();
    expect(requests).toEqual([]);
  });
});

let activityDetailsQueryClient: ReturnType<typeof useQueryClient> | undefined;

/** Captures the shared QueryClient so a test can force the details refetch. */
function ActivityDetailsWithQueryClientProbe() {
  activityDetailsQueryClient = useQueryClient();
  return createElement(ActivityDetailsWithProviders);
}

describeForPlatforms('ActivityScreen — perps funds', () => {
  let overview: ReturnType<typeof stubPerpsOverviewEngine>;

  beforeEach(() => {
    overview = stubPerpsOverviewEngine();
    setupAccountsTransactionsApiMock([]);
  });

  afterEach(() => {
    restorePerpsOverviewEngine(overview.perpsController);
    clearAccountsTransactionsApiMocks();
  });

  const renderWithDepositDetails = (
    walletDeposit?: ReturnType<typeof buildActivityCvPerpsPayTransaction>,
    DetailsComponent: React.ComponentType<object> = ActivityDetailsWithProviders,
  ) =>
    renderActivityScreenViewWithRoutes({
      state: initialStateActivityWithPerpsDetails(
        walletDeposit ? [walletDeposit] : [],
      )
        .withOverrides({
          engine: {
            backgroundState: {
              PerpsController: { activeProvider: 'aggregated' },
            },
          },
        })
        .build(),
      params: {
        initialTypeFilter: ActivityTypeFilter.Perps,
        initialPerpsFilter: PerpsActivityFilter.Deposits,
      },
      extraRoutes: [
        {
          name: Routes.ACTIVITY_DETAILS,
          Component: DetailsComponent,
        },
        {
          name: Routes.WEBVIEW.MAIN,
          Component: createRouteParamsProbe(Routes.WEBVIEW.MAIN),
        },
      ],
    });

  it('shows venue badges on deposits and withdrawals from exchange history', async () => {
    const { provider, seed } = overview;
    provider.getUserHistory.mockResolvedValue([
      { ...seed.userHistory[0], providerId: 'hyperliquid' },
      { ...seed.userHistory[1], providerId: 'lighter' },
    ]);
    const { getByLabelText } = renderPerpsOverview(
      PerpsActivityFilter.Deposits,
      'aggregated',
    );

    await waitFor(() => {
      expect(getByLabelText('HyperLiquid')).toBeOnTheScreen();
      expect(getByLabelText('Lighter')).toBeOnTheScreen();
    });
  });

  it('opens the correct venue details when venue ledger ids collide', async () => {
    const { provider, seed } = overview;
    // Venue ledger ids without an on-chain hash: each venue must keep its own
    // row and resolve its own details.
    const deposit = { ...seed.userHistory[0], txHash: '' };
    provider.getUserHistory.mockResolvedValue([
      { ...deposit, providerId: 'hyperliquid' },
      { ...deposit, providerId: 'lighter' },
    ]);
    const { findByTestId, getByText } = renderWithDepositDetails();

    fireEvent.press(
      await findByTestId(
        activityListRowTitleTestId(`deposit-lighter-${deposit.id}`),
      ),
    );

    await waitFor(() => expect(getByText('Lighter')).toBeOnTheScreen());
  });

  it('renders a matched ledger deposit from the wallet row when a refetch drops the venue history', async () => {
    const { provider, seed } = overview;
    const hash = `0x${'b'.repeat(64)}`;
    provider.getUserHistory.mockResolvedValue([
      { ...seed.userHistory[0], txHash: hash, providerId: 'lighter' },
    ]);
    activityDetailsQueryClient = undefined;
    const { findByTestId, getByText, getByTestId, queryByText } =
      renderWithDepositDetails(
        {
          ...buildActivityCvPerpsPayTransaction(hash),
          type: TransactionType.perpsLighterDeposit,
        },
        ActivityDetailsWithQueryClientProbe,
      );

    fireEvent.press(await findByTestId(activityListRowTitleTestId(hash)));
    await waitFor(() => expect(getByText('Lighter')).toBeOnTheScreen());

    provider.getUserHistory.mockRejectedValue(new Error('history unavailable'));
    await act(async () => {
      await activityDetailsQueryClient?.invalidateQueries({
        predicate: (query) => query.queryKey[0] === 'perpsActivity',
      });
    });

    await waitFor(() => {
      // Only the wallet copy links the timeline steps.
      expect(getByTestId('activity-details-step-0-icon')).toBeOnTheScreen();
      expect(queryByText(strings('activity_details.not_found'))).toBeNull();
      expect(getByText('Lighter')).toBeOnTheScreen();
      expect(getByText(strings('activity_details.status'))).toBeOnTheScreen();
    });
    fireEvent.press(
      getByText(strings('activity_details.view_on_block_explorer')),
    );
    await waitFor(() =>
      expect(
        getByTestId(getRouteParamsProbeTestId(Routes.WEBVIEW.MAIN)),
      ).toHaveTextContent(`https://arbiscan.io/tx/${hash}`, { exact: false }),
    );
  });

  it.each(['lighter', undefined] as const)(
    'opens the verified transaction for a matched ledger deposit (venue: %s)',
    async (providerId) => {
      const { provider, seed } = overview;
      const hash = `0x${'a'.repeat(64)}`;
      const deposit = {
        ...seed.userHistory[0],
        txHash: hash,
        providerId,
      };
      provider.getUserHistory.mockResolvedValue([deposit]);
      const { findByTestId, findByText, getByTestId } =
        renderWithDepositDetails(buildActivityCvPerpsPayTransaction(hash));
      fireEvent.press(await findByTestId(activityListRowTitleTestId(hash)));

      fireEvent.press(
        await findByText(strings('activity_details.view_on_block_explorer')),
      );

      await waitFor(() => {
        expect(
          getByTestId(getRouteParamsProbeTestId(Routes.WEBVIEW.MAIN)),
        ).toHaveTextContent(`https://arbiscan.io/tx/${hash}`, { exact: false });
      });
    },
  );

  it('shows Account funded and Perps withdrawal under Perps Deposits after load, and hides a Perps trade', async () => {
    const { findByTestId, getAllByText, queryByTestId } = renderPerpsOverview(
      PerpsActivityFilter.Deposits,
    );

    await waitFor(() => {
      expect(
        getAllByText(perpsFilterLabel(PerpsActivityFilter.Deposits)).length,
      ).toBeGreaterThan(0);
    });

    const depositTitle = await waitFor(
      () =>
        findByTestId(
          activityListRowTitleTestId(ACTIVITY_CV_PERPS_DEPOSIT_HASH),
        ),
      { timeout: ACTIVITY_LOAD_TIMEOUT_MS },
    );
    expect(depositTitle).toHaveTextContent(
      strings('transactions.activity_perps_account_funded'),
    );
    expect(
      await findByTestId(
        activityListRowSubtitleTestId(ACTIVITY_CV_PERPS_DEPOSIT_HASH),
      ),
    ).toHaveTextContent(strings('transactions.activity_perps_balance'));
    expect(
      await findByTestId(
        activityListRowPrimaryAmountTestId(ACTIVITY_CV_PERPS_DEPOSIT_HASH),
      ),
    ).toHaveTextContent(/^\+/);
    expect(
      await findByTestId(
        activityListRowSecondaryAmountTestId(ACTIVITY_CV_PERPS_DEPOSIT_HASH),
      ),
    ).toHaveTextContent(/1,?000 USDC/);
    expect(
      await findByTestId(
        activityListRowAvatarSingleTestId(ACTIVITY_CV_PERPS_DEPOSIT_HASH),
      ),
    ).toBeOnTheScreen();

    expect(
      await findByTestId(
        activityListRowTitleTestId(ACTIVITY_CV_PERPS_WITHDRAWAL_HASH),
      ),
    ).toHaveTextContent(strings('transactions.activity_perps_withdrawal'));
    expect(
      await findByTestId(
        activityListRowPrimaryAmountTestId(ACTIVITY_CV_PERPS_WITHDRAWAL_HASH),
      ),
    ).toHaveTextContent(/^-/);
    expect(
      await findByTestId(
        activityListRowSecondaryAmountTestId(ACTIVITY_CV_PERPS_WITHDRAWAL_HASH),
      ),
    ).toHaveTextContent(/^-.*1,?000 USDC/);

    expect(
      queryByTestId(
        activityListRowTitleTestIdPattern(
          activityCvPerpsTradeRowHash('openLong'),
        ),
      ),
    ).not.toBeOnTheScreen();
  });
});

describeForPlatforms('ActivityScreen — perps trades', () => {
  let perpsController: PerpsControllerOverviewStubs;
  let announce: jest.SpiedFunction<
    typeof AccessibilityInfo.announceForAccessibility
  >;

  beforeEach(() => {
    ({ perpsController } = stubPerpsOverviewEngine());
    setupAccountsTransactionsApiMock([]);
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  });

  afterEach(() => {
    announce.mockRestore();
    restorePerpsOverviewEngine(perpsController);
    clearAccountsTransactionsApiMocks();
  });

  it.each([true, false])(
    'distinguishes an orders read failure (%s) from a successful empty read',
    async (failed) => {
      if (failed) {
        perpsController.getOrders.mockRejectedValue(
          new Error('Orders unavailable'),
        );
      } else {
        perpsController.getOrders.mockResolvedValue([]);
      }
      const { getByText, queryByText } = renderPerpsOverview(
        PerpsActivityFilter.Orders,
        'aggregated',
      );
      const warning = strings('activity_view.perps_history_unavailable');
      const empty = strings(
        'activity_view.empty_state.perps_sub_filter.description',
      );

      await waitFor(() => {
        expect(getByText(failed ? warning : empty)).toBeOnTheScreen();
        expect(queryByText(failed ? empty : warning)).not.toBeOnTheScreen();
        if (failed) {
          expect(announce).toHaveBeenCalledWith(warning);
        } else {
          expect(announce).not.toHaveBeenCalled();
        }
      });
    },
  );

  const warning = strings('activity_view.perps_history_unavailable');
  const countAnnouncements = (text: string) =>
    announce.mock.calls.filter(([message]) => message === text).length;

  const refreshActivityList = async (
    getByTestId: ReturnType<typeof renderPerpsOverview>['getByTestId'],
  ) => {
    const updated = strings('common.updated');
    const previousRefreshes = countAnnouncements(updated);
    await act(async () => {
      getByTestId(
        ACTIVITY_LIST_CONTAINER,
      ).props.refreshControl.props.onRefresh();
    });
    // The native refresh handler starts the request without returning its promise.
    await waitFor(() =>
      expect(countAnnouncements(updated)).toBe(previousRefreshes + 1),
    );
  };

  const renderFailedOrdersOverview = () => {
    perpsController.getOrders.mockRejectedValue(
      new Error('Orders unavailable'),
    );
    return renderPerpsOverview(PerpsActivityFilter.Orders, 'aggregated');
  };

  it('announces a history warning once and exposes it as an alert', async () => {
    const { getByRole } = renderFailedOrdersOverview();

    await waitFor(() => {
      expect(getByRole('alert')).toHaveTextContent(warning);
      expect(countAnnouncements(warning)).toBe(1);
    });
  });

  it('does not re-announce a history warning on refresh while it stays visible', async () => {
    const { getByText, getByTestId } = renderFailedOrdersOverview();

    await waitFor(() => {
      expect(getByText(warning)).toBeOnTheScreen();
      expect(countAnnouncements(warning)).toBe(1);
    });

    await refreshActivityList(getByTestId);

    await waitFor(() => expect(getByText(warning)).toBeOnTheScreen());
    expect(countAnnouncements(warning)).toBe(1);
  });

  it('re-announces a history warning after it clears and returns', async () => {
    const readError = new Error('Orders unavailable');
    perpsController.getOrders.mockRejectedValue(readError);
    const { getByText, getByTestId, queryByText } = renderPerpsOverview(
      PerpsActivityFilter.Orders,
      'aggregated',
    );

    await waitFor(() => {
      expect(getByText(warning)).toBeOnTheScreen();
      expect(countAnnouncements(warning)).toBe(1);
    });

    perpsController.getOrders.mockResolvedValue([]);
    await refreshActivityList(getByTestId);
    await waitFor(() => expect(queryByText(warning)).not.toBeOnTheScreen());

    perpsController.getOrders.mockRejectedValue(readError);
    await refreshActivityList(getByTestId);
    await waitFor(() => {
      expect(getByText(warning)).toBeOnTheScreen();
      expect(countAnnouncements(warning)).toBe(2);
    });
  });

  it.each([true, false])(
    'shows an incomplete history warning instead of an empty state (healthy venue has trades: %s)',
    async (hasTrades) => {
      const { fills } = buildActivityCvPerpsOverviewEngineSeed();
      const healthyFills = hasTrades
        ? [{ ...fills[2], providerId: 'hyperliquid' as const }]
        : [];
      jest
        .mocked(Engine.context.PerpsController.getOrderFills)
        .mockImplementation(async (params) => {
          if (params?.throwOnUnavailable) {
            throw new HistoryDiscoveryError({
              partial: { method: 'getOrderFills', rows: healthyFills },
              failures: [
                {
                  providerId: 'lighter',
                  errorCode: PERPS_ERROR_CODES.HISTORY_FAILED,
                },
              ],
            });
          }
          return healthyFills;
        });

      const { getByText, queryByText, queryByLabelText } = renderPerpsOverview(
        PerpsActivityFilter.Trades,
        'aggregated',
      );

      const warning = strings('activity_view.perps_venue_unavailable', {
        venue: 'Lighter',
      });
      await waitFor(() => {
        expect(getByText(warning)).toBeOnTheScreen();
        expect(announce).toHaveBeenCalledWith(warning);
        if (hasTrades) {
          expect(queryByLabelText('HyperLiquid')).toBeOnTheScreen();
        } else {
          expect(queryByLabelText('HyperLiquid')).not.toBeOnTheScreen();
        }
        expect(queryByLabelText('Lighter')).not.toBeOnTheScreen();
        expect(
          queryByText(
            strings('activity_view.empty_state.perps_sub_filter.description'),
          ),
        ).toBeNull();
        expect(
          queryByText(strings('activity_view.empty_state.perps.description')),
        ).toBeNull();
      });
    },
  );

  it.each(['explorer', 'trade again'] as const)(
    'opens a Lighter trade detail and routes %s to its venue',
    async (action) => {
      const { fills } = buildActivityCvPerpsOverviewEngineSeed();
      perpsController.getOrderFills.mockResolvedValue([
        { ...fills[2], providerId: 'lighter' },
      ]);
      const state = initialStateActivityWithPerpsDetails()
        .withRemoteFeatureFlags(activityPerpsTradingEnabledFlag)
        .build();
      const explorer = jest.mocked(
        Engine.context.PerpsController.getBlockExplorerUrl,
      );
      const explorerUrl = 'https://app.lighter.xyz/explorer/accounts/test';

      await explorer.withImplementation(
        () => explorerUrl,
        async () => {
          const { findByText, getByText, getByTestId } =
            renderActivityScreenViewWithRoutes({
              state,
              params: {
                initialTypeFilter: ActivityTypeFilter.Perps,
                initialPerpsFilter: PerpsActivityFilter.Trades,
              },
              extraRoutes: [
                {
                  name: Routes.ACTIVITY_DETAILS,
                  Component: ActivityDetailsWithProviders,
                },
                {
                  name: Routes.WEBVIEW.MAIN,
                  Component: createRouteParamsProbe(Routes.WEBVIEW.MAIN),
                },
                {
                  name: Routes.PERPS.ROOT,
                  Component: createRouteParamsProbe(Routes.PERPS.ROOT),
                },
              ],
            });

          fireEvent.press(
            await findByText(strings('transactions.activity_perps_close_long')),
          );
          await waitFor(() => {
            expect(
              getByText(strings('perps.trade_on.label')),
            ).toBeOnTheScreen();
            expect(getByText('Lighter')).toBeOnTheScreen();
          });

          if (action === 'trade again') {
            fireEvent.press(
              getByText(strings('perps.transactions.trade_again')),
            );
            await waitFor(() => {
              expect(
                getByTestId(getRouteParamsProbeTestId(Routes.PERPS.ROOT)),
              ).toHaveTextContent(/"providerId":"lighter"/);
            });
            return;
          }

          fireEvent.press(
            getByText(strings('activity_details.view_on_block_explorer')),
          );
          await waitFor(() => {
            expect(
              getByTestId(getRouteParamsProbeTestId(Routes.WEBVIEW.MAIN)),
            ).toHaveTextContent(
              JSON.stringify({
                screen: Routes.WEBVIEW.SIMPLE,
                params: { url: explorerUrl },
              }),
            );
          });
          expect(explorer).toHaveBeenCalledWith({
            address: ACTIVITY_CV_ACCOUNT,
            providerId: 'lighter',
          });
        },
      );
    },
  );

  it('keeps both trade venues visible when funding fails and refreshes rows when the provider changes', async () => {
    const { fills } = buildActivityCvPerpsOverviewEngineSeed();
    const hyperliquidFill = { ...fills[2], providerId: 'hyperliquid' };
    const lighterFill = { ...fills[2], providerId: 'lighter' };
    perpsController.getOrderFills.mockResolvedValue([
      hyperliquidFill,
      lighterFill,
    ]);
    perpsController.getFunding.mockRejectedValue(
      new Error('Funding unavailable'),
    );

    const { getByLabelText, queryByLabelText, store } = renderPerpsOverview(
      PerpsActivityFilter.Trades,
      'aggregated',
    );

    await waitFor(() => {
      expect(getByLabelText('HyperLiquid')).toBeOnTheScreen();
      expect(getByLabelText('Lighter')).toBeOnTheScreen();
    });

    perpsController.getOrderFills.mockResolvedValue([hyperliquidFill]);
    act(() => {
      syncEngineControllerState(store, 'PerpsController', {
        activeProvider: 'hyperliquid',
      });
    });

    await waitFor(() => {
      expect(getByLabelText('HyperLiquid')).toBeOnTheScreen();
      expect(queryByLabelText('Lighter')).toBeNull();
    });
  });

  it('shows open and close long and short under Perps Trades after load, and hides a Perps order', async () => {
    const openLongHash = activityCvPerpsTradeRowHash('openLong');
    const openShortHash = activityCvPerpsTradeRowHash('openShort');
    const closeLongHash = activityCvPerpsTradeRowHash('closeLong');
    const closeShortHash = activityCvPerpsTradeRowHash('closeShort');
    const orderHash = activityCvPerpsCanceledTakeProfitRowHash();

    const { findByTestId, getAllByText, queryByTestId } = renderPerpsOverview();

    await waitFor(() => {
      expect(
        getAllByText(perpsFilterLabel(PerpsActivityFilter.Trades)).length,
      ).toBeGreaterThan(0);
    });

    const openLongTitle = await waitFor(
      () => findByTestId(activityListRowTitleTestIdPattern(openLongHash)),
      { timeout: ACTIVITY_LOAD_TIMEOUT_MS },
    );
    expect(openLongTitle).toHaveTextContent(
      strings('transactions.activity_perps_open_long'),
    );
    expect(
      await findByTestId(activityListRowSubtitleTestIdPattern(openLongHash)),
    ).toHaveTextContent('0.0001 BTC');
    expect(
      await findByTestId(
        activityListRowPrimaryAmountTestIdPattern(openLongHash),
      ),
    ).toHaveTextContent(/^-\$0\.50/);
    expect(
      queryByTestId(activityListRowSecondaryAmountTestIdPattern(openLongHash)),
    ).toBeNull();

    expect(
      await findByTestId(activityListRowTitleTestIdPattern(openShortHash)),
    ).toHaveTextContent(strings('transactions.activity_perps_open_short'));
    expect(
      await findByTestId(
        activityListRowPrimaryAmountTestIdPattern(openShortHash),
      ),
    ).toHaveTextContent(/^-\$0\.50/);

    expect(
      await findByTestId(activityListRowTitleTestIdPattern(closeLongHash)),
    ).toHaveTextContent(strings('transactions.activity_perps_close_long'));
    expect(
      await findByTestId(
        activityListRowPrimaryAmountTestIdPattern(closeLongHash),
      ),
    ).toHaveTextContent(/^\+\$45\.67/);

    expect(
      await findByTestId(activityListRowTitleTestIdPattern(closeShortHash)),
    ).toHaveTextContent(strings('transactions.activity_perps_close_short'));
    expect(
      await findByTestId(
        activityListRowPrimaryAmountTestIdPattern(closeShortHash),
      ),
    ).toHaveTextContent(/^-\$12\.34/);

    expect(
      queryByTestId(activityListRowTitleTestId(orderHash)),
    ).not.toBeOnTheScreen();
  });
});

describeForPlatforms('ActivityScreen — perps orders', () => {
  let perpsController: PerpsControllerOverviewStubs;

  beforeEach(() => {
    ({ perpsController } = stubPerpsOverviewEngine());
    setupAccountsTransactionsApiMock([]);
  });

  afterEach(() => {
    restorePerpsOverviewEngine(perpsController);
    clearAccountsTransactionsApiMocks();
  });

  it('routes Try again on a canceled Lighter order to the Lighter market even when both venues list the symbol', async () => {
    const {
      orders: [order],
    } = buildActivityCvPerpsOverviewEngineSeed();
    perpsController.getOrders.mockResolvedValue([
      { ...order, orderId: 'other-venue-order', providerId: 'hyperliquid' },
      { ...order, providerId: 'lighter' },
    ]);
    const { findByTestId, findByText } = renderActivityScreenViewWithRoutes({
      state: initialStateActivityWithPerpsDetails()
        .withRemoteFeatureFlags(activityPerpsTradingEnabledFlag)
        .withOverrides({
          engine: {
            backgroundState: {
              PerpsController: { activeProvider: 'aggregated' },
            },
          },
        })
        .build(),
      params: {
        initialTypeFilter: ActivityTypeFilter.Perps,
        initialPerpsFilter: PerpsActivityFilter.Orders,
      },
      extraRoutes: [
        {
          name: Routes.ACTIVITY_DETAILS,
          Component: ActivityDetailsWithProviders,
        },
        {
          name: Routes.PERPS.ROOT,
          Component: createRouteParamsProbe(Routes.PERPS.ROOT),
        },
      ],
    });
    fireEvent.press(
      await findByTestId(
        activityListRowTitleTestId(activityCvPerpsCanceledTakeProfitRowHash()),
      ),
    );
    fireEvent.press(await findByText(strings('perps.transactions.try_again')));
    const route = await findByTestId(
      getRouteParamsProbeTestId(Routes.PERPS.ROOT),
    );
    expect(route).toHaveTextContent(
      JSON.stringify({
        screen: Routes.PERPS.MARKET_DETAILS,
        params: {
          market: {
            symbol: order.symbol,
            name: order.symbol,
            providerId: 'lighter',
          },
          source: PERPS_EVENT_VALUE.SOURCE.TRADE_DETAILS,
        },
      }),
    );
  });

  it('shows canceled take-profit close short under Perps Orders after load, and hides a Perps trade', async () => {
    const orderHash = activityCvPerpsCanceledTakeProfitRowHash();
    const tradeHash = activityCvPerpsTradeRowHash('openLong');

    const { findByTestId, getAllByText, queryByTestId } = renderPerpsOverview(
      PerpsActivityFilter.Orders,
    );

    await waitFor(() => {
      expect(
        getAllByText(perpsFilterLabel(PerpsActivityFilter.Orders)).length,
      ).toBeGreaterThan(0);
    });

    const title = await waitFor(
      () => findByTestId(activityListRowTitleTestId(orderHash)),
      { timeout: ACTIVITY_LOAD_TIMEOUT_MS },
    );
    expect(title).toHaveTextContent(
      strings('transactions.activity_trigger_order_close', {
        orderType: strings('perps.order.type.take_profit_limit.title'),
        direction: strings('perps.market.close_short').toLowerCase(),
      }),
    );
    expect(
      await findByTestId(activityListRowPrimaryAmountTestId(orderHash)),
    ).toHaveTextContent(strings('transactions.activity_order_status_canceled'));

    expect(
      queryByTestId(activityListRowTitleTestIdPattern(tradeHash)),
    ).not.toBeOnTheScreen();
  });
});

describeForPlatforms('ActivityScreen — perps funding', () => {
  let perpsController: PerpsControllerOverviewStubs;

  beforeEach(() => {
    ({ perpsController } = stubPerpsOverviewEngine());
    setupAccountsTransactionsApiMock([]);
  });

  afterEach(() => {
    restorePerpsOverviewEngine(perpsController);
    clearAccountsTransactionsApiMocks();
  });

  it('shows separate funding rows and venue badges for payments on the same market at the same time', async () => {
    const { funding } = buildActivityCvPerpsOverviewEngineSeed();
    perpsController.getFunding.mockResolvedValue([
      { ...funding[0], providerId: 'hyperliquid' },
      { ...funding[0], providerId: 'lighter' },
    ]);

    const { getByLabelText } = renderPerpsOverview(
      PerpsActivityFilter.Fundings,
      'aggregated',
    );

    await waitFor(() => {
      expect(getByLabelText('HyperLiquid')).toBeOnTheScreen();
      expect(getByLabelText('Lighter')).toBeOnTheScreen();
    });
  });

  it('shows Paid and Received funding fees under Perps Fundings after load, and hides a Perps trade', async () => {
    const paidHash = activityCvPerpsFundingRowHash('paid');
    const receivedHash = activityCvPerpsFundingRowHash('received');
    const tradeHash = activityCvPerpsTradeRowHash('openLong');

    const { findByTestId, getAllByText, queryByTestId } = renderPerpsOverview(
      PerpsActivityFilter.Fundings,
    );

    await waitFor(() => {
      expect(
        getAllByText(perpsFilterLabel(PerpsActivityFilter.Fundings)).length,
      ).toBeGreaterThan(0);
    });

    const paidTitle = await waitFor(
      () => findByTestId(activityListRowTitleTestId(paidHash)),
      { timeout: ACTIVITY_LOAD_TIMEOUT_MS },
    );
    expect(paidTitle).toHaveTextContent(
      strings('transactions.activity_perps_paid_funding_fees'),
    );
    expect(
      await findByTestId(activityListRowSubtitleTestId(paidHash)),
    ).toHaveTextContent('BTC');
    expect(
      await findByTestId(activityListRowPrimaryAmountTestId(paidHash)),
    ).toHaveTextContent(/^-/);

    expect(
      await findByTestId(activityListRowTitleTestId(receivedHash)),
    ).toHaveTextContent(
      strings('transactions.activity_perps_received_funding_fees'),
    );
    expect(
      await findByTestId(activityListRowPrimaryAmountTestId(receivedHash)),
    ).toHaveTextContent(/^\+/);

    expect(
      queryByTestId(activityListRowTitleTestIdPattern(tradeHash)),
    ).not.toBeOnTheScreen();
  });
});

describeForPlatforms('ActivityScreen — Monad bridge status', () => {
  afterEach(() => {
    clearAccountsTransactionsApiMocks();
  });

  const assertPendingList = async (
    screen: ReturnType<typeof renderActivityScreenViewWithRoutes>,
    bridgeHash: string,
  ) => {
    expect(
      await screen.findByTestId(activityListRowTitleTestId(bridgeHash)),
    ).toHaveTextContent('Bridging USDC');
    expect(
      await screen.findByTestId(activityListRowSubtitleTestId(bridgeHash)),
    ).toHaveTextContent('Monad → Base');
    expect(
      await screen.findByTestId(
        activityListRowPendingSpinnerTestId(bridgeHash),
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Swapping')).toBeNull();
    expect(screen.queryByText('Swapped')).toBeNull();
  };

  const assertBridgedList = async (
    screen: ReturnType<typeof renderActivityScreenViewWithRoutes>,
    bridgeHash: string,
  ) => {
    expect(
      await screen.findByTestId(activityListRowTitleTestId(bridgeHash)),
    ).toHaveTextContent('Bridged USDC');
    expect(
      await screen.findByTestId(activityListRowSubtitleTestId(bridgeHash)),
    ).toHaveTextContent('Monad → Base');
    expect(
      screen.queryByTestId(activityListRowPendingSpinnerTestId(bridgeHash)),
    ).not.toBeOnTheScreen();
    expect(screen.queryByText('Swapping')).toBeNull();
    expect(screen.queryByText('Swapped')).toBeNull();
  };

  const assertDetailsAmountFeeTotal = async (
    screen: ReturnType<typeof renderActivityScreenViewWithRoutes>,
  ) => {
    expect(
      await screen.findByTestId(ACTIVITY_DETAILS_SCREEN),
    ).toBeOnTheScreen();
    expect(await screen.findByText('Bridged USDC')).toBeOnTheScreen();

    const amountHeader = await screen.findByTestId(
      ACTIVITY_DETAILS_AMOUNT_HEADER,
    );
    expect(
      screen.getByText(strings('activity_details.you_sent')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('activity_details.you_received')),
    ).toBeOnTheScreen();
    expect(within(amountHeader).getByText(/^-.*MON/)).toBeOnTheScreen();
    expect(within(amountHeader).getByText(/^\+.*USDC/)).toBeOnTheScreen();

    expect(
      await screen.findByTestId(ACTIVITY_DETAILS_STATUS_PILL),
    ).toHaveTextContent(strings('transaction.confirmed'));

    const networkRow = screen.getByTestId(ACTIVITY_DETAILS_NETWORK_ROW);
    expect(networkRow).toHaveTextContent('Monad', { exact: false });
    expect(networkRow).toHaveTextContent('Base', { exact: false });

    await waitFor(() => {
      expect(screen.getByTestId(ACTIVITY_DETAILS_FEE_ROW)).toHaveTextContent(
        /\$/,
      );
    });
    expect(screen.getByTestId(ACTIVITY_DETAILS_TOTAL_ROW)).toHaveTextContent(
      /\$/,
    );
  };

  // One tree: pending list → live controller update → Bridged → press → Details
  it('shows Bridging then Bridged after dest completes, not Swap, with Amount Fee Total via details nav', async () => {
    setupAccountsTransactionsApiMock([]);

    const pendingBridge = buildPendingLocalBridgeMonToBaseTransaction();
    const confirmedBridge = buildConfirmedLocalBridgeMonToBaseTransaction();
    const bridgeHash = pendingBridge.hash as string;

    const screen = renderActivityScreenViewWithRoutes({
      state: monToBaseBridgeState(
        pendingBridge,
        activityCvPendingBridgeMonToBaseHistoryEntry,
      ),
      extraRoutes: [
        {
          name: Routes.ACTIVITY_DETAILS,
          Component: ActivityDetailsWithProviders,
        },
      ],
    });

    await assertPendingList(screen, bridgeHash);

    act(() => {
      syncEngineControllerState(screen.store, 'TransactionController', {
        transactions: [confirmedBridge],
        swapsTransactions: {},
      });
      syncEngineControllerState(screen.store, 'BridgeStatusController', {
        txHistory: {
          [confirmedBridge.id]: activityCvBridgeMonToBaseHistoryEntry,
        },
      });
    });

    await assertBridgedList(screen, bridgeHash);

    fireEvent.press(screen.getByTestId(activityListRowItemTestId(1)));

    await assertDetailsAmountFeeTotal(screen);
  });
});

describe('ActivityScreen — glass header', () => {
  const renderWithGlassHeaders = (enabled: boolean) =>
    renderActivityScreenView({
      state: initialStateActivity()
        .withRemoteFeatureFlags({
          glassHeaders: { enabled, minimumVersion: '0.0.0' },
        })
        .build(),
    });

  itForPlatforms(
    'pads the list and its refresh spinner below the floating header',
    async () => {
      const { findByTestId } = renderWithGlassHeaders(true);

      const list = await findByTestId(ACTIVITY_LIST_CONTAINER);
      const { paddingTop } = list.props.contentContainerStyle;

      expect(paddingTop).toBeGreaterThan(0);
      expect(list.props.refreshControl.props.progressViewOffset).toBe(
        paddingTop,
      );
    },
  );

  itForPlatforms(
    'keeps the list at the top edge when glass headers are off',
    async () => {
      const { findByTestId } = renderWithGlassHeaders(false);

      const list = await findByTestId(ACTIVITY_LIST_CONTAINER);

      expect(list.props.contentContainerStyle.paddingTop).toBe(0);
      expect(list.props.refreshControl.props.progressViewOffset).toBe(0);
    },
  );

  itForPlatforms(
    'opens the type filter sheet from a glass filter chip',
    async () => {
      const { getByTestId, findByTestId } = renderWithGlassHeaders(true);

      fireEvent.press(getByTestId(ActivityScreenSelectorsIDs.TYPE_FILTER_CHIP));

      expect(
        await findByTestId(ActivityScreenSelectorsIDs.TYPE_FILTER_SHEET),
      ).toBeOnTheScreen();
    },
  );

  itForPlatforms('keeps both glass filter bars at the list inset', async () => {
    const { getByTestId } = renderWithGlassHeaders(true);

    const inList = getByTestId(ActivityScreenSelectorsIDs.FILTER_BAR_IN_LIST, {
      includeHiddenElements: true,
    });
    const pinned = getByTestId(ActivityScreenSelectorsIDs.FILTER_BAR_PINNED, {
      includeHiddenElements: true,
    });

    const inListPadding = StyleSheet.flatten(
      inList.props.contentContainerStyle,
    );
    const pinnedPadding = StyleSheet.flatten(
      pinned.props.contentContainerStyle,
    );

    expect(inListPadding?.paddingLeft).toBe(16);
    expect(inListPadding?.paddingRight).toBe(16);
    expect(pinnedPadding?.paddingLeft).toBe(16);
    expect(pinnedPadding?.paddingRight).toBe(16);
  });

  itForPlatforms(
    'pads only the pinned glass filter bar to clear the back button',
    async () => {
      const { getByTestId } = renderWithGlassHeaders(true);

      const inList = getByTestId(
        ActivityScreenSelectorsIDs.FILTER_BAR_IN_LIST,
        {
          includeHiddenElements: true,
        },
      );
      const pinned = getByTestId(ActivityScreenSelectorsIDs.FILTER_BAR_PINNED, {
        includeHiddenElements: true,
      });

      const inListPadding = StyleSheet.flatten(
        inList.props.contentContainerStyle,
      );
      const pinnedPadding = StyleSheet.flatten(
        pinned.props.contentContainerStyle,
      );

      expect(inListPadding?.paddingTop ?? 0).toBe(0);
      expect(pinnedPadding?.paddingTop).toBe(4);
    },
  );

  itForPlatforms(
    'keeps 24px between the filter pills and the list below',
    async () => {
      const { getByTestId } = renderWithGlassHeaders(true);

      const inList = getByTestId(
        ActivityScreenSelectorsIDs.FILTER_BAR_IN_LIST,
        {
          includeHiddenElements: true,
        },
      );

      // 8px under the pills + 16px above the date header.
      expect(
        StyleSheet.flatten(inList.props.contentContainerStyle)?.paddingBottom,
      ).toBe(8);
    },
  );

  itForPlatforms(
    'keeps the solid filter bar at the list inset when glass headers are off',
    async () => {
      const { getByTestId } = renderWithGlassHeaders(false);

      const inList = getByTestId(
        ActivityScreenSelectorsIDs.FILTER_BAR_IN_LIST,
        {
          includeHiddenElements: true,
        },
      );

      const solidPadding = StyleSheet.flatten(
        inList.props.contentContainerStyle,
      );

      expect(solidPadding?.paddingLeft).toBe(16);
      expect(solidPadding?.paddingRight).toBe(16);
    },
  );
});
