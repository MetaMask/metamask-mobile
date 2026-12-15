import { createFormatters } from '@metamask/client-utils';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Button,
  ButtonIcon,
  ButtonIconSize,
  ButtonSize,
  ButtonVariant,
  SelectButton,
  SelectButtonSize,
  Checkbox,
  FontWeight,
  IconName,
  Tag,
  TagSeverity,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import {
  CHASE_ORDER_STATUS,
  formatPercentage,
  getPerpsDisplaySymbol,
  PERPS_CONSTANTS,
  PERPS_EVENT_PROPERTY,
  type ChaseOrder,
  type Order,
  type PerpsMarketData,
  type PerpsPercentageFormatOptions,
  type Position,
  type TwapOrder,
} from '@metamask/perps-controller';
import { PERPS_EVENT_VALUE } from '@metamask/perps-controller/constants';
import BigNumber from 'bignumber.js';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSelector } from 'react-redux';
import I18n, { strings } from '../../../../../../../locales/i18n';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import Logger from '../../../../../../util/Logger';
import { ensureError } from '../../../../../../util/errorUtils';
import TabsBar from '../../../../../../component-library/components-temp/Tabs/TabsBar';
import type { TabItem } from '../../../../../../component-library/components-temp/Tabs/TabsBar/TabsBar.types';
import { useHaptics } from '../../../../../../util/haptics';
import { usePerpsProPositionsPanelActions } from '../../../hooks/usePerpsProPositionsPanelActions';
import { usePerpsEventTracking } from '../../../hooks/usePerpsEventTracking';
import { usePerpsProOrdersPreferences } from '../../../hooks/usePerpsProOrdersPreferences';
import { usePerpsProPositionsPreferences } from '../../../hooks/usePerpsProPositionsPreferences';
import { usePerpsMarkets } from '../../../hooks/usePerpsMarkets';
import {
  usePerpsLiveOrders,
  usePerpsLivePositions,
} from '../../../hooks/stream';
import type { PerpsMarketDetailSectionState } from '../../../hooks/usePerpsMarketDetailSession';
import {
  getPerpsProActivityViewSelector,
  getPerpsProOrderRowSelector,
  getPerpsProChaseDistanceSelector,
  getPerpsProChaseRowSelector,
  getPerpsProChaseRepriceSelector,
  getPerpsProChaseStatusSelector,
  getPerpsProChaseTerminateSelector,
  getPerpsProChaseHandleSelector,
  getPerpsProPositionRowSelector,
  PerpsProMarketViewSelectorsIDs,
} from '../../../Perps.testIds';
import { getValidPerpsPrice } from '../../../utils/orderUtils';
import { calculatePositionAggregateTotals } from '../../../utils/pnlCalculations';
import {
  formatPerpsFiat,
  formatPositionSize,
  formatProOrderCardTimestamp,
  PRICE_RANGES_UNIVERSAL,
} from '../../../utils/formatUtils';
import { usePerpsTrading } from '../../../hooks/usePerpsTrading';
import {
  isExpectedChaseOrderRequestError,
  usePerpsChaseOrders,
} from '../../../hooks/usePerpsChaseOrders';
import {
  selectPerpsMobileChaseEnabledFlag,
  selectPerpsProTwapEnabledFlag,
} from '../../../selectors/featureFlags';
import {
  selectPerpsNetwork,
  selectPerpsProvider,
} from '../../../selectors/perpsController';
import { selectPerpsSelectedAccountAddress } from '../../../selectors/selectedAccountAddress';
import {
  CHASE_HISTORY_STATUSES,
  PROVIDER_CONFIG,
} from '../../../constants/perpsConfig';
import {
  addBoundedChaseAnalyticsKey,
  CHASE_METAMETRICS_PROPERTY,
} from '../../../constants/chaseAnalytics';
import usePerpsToasts from '../../../hooks/usePerpsToasts';
import { useWatchOnlyGuard } from '../../../../../hooks/useWatchOnlyGuard';
import { registerVisibleChaseOrderHandles } from '../../../services/ChaseOrderVisibility';
import PerpsTokenLogo from '../../../components/PerpsTokenLogo';
import PerpsProActivityFilterSheet from './PerpsProActivityFilterSheet';
import PerpsProHiddenByFiltersCaption from './PerpsProHiddenByFiltersCaption';
import ProPositionSideFilterIcon from './ProPositionSideFilterIcon';
import PerpsProOrderCard from './PerpsProOrderCard';
import PerpsProOrdersEmptyState from './PerpsProOrdersEmptyState';
import PerpsProOrdersSortSheet from './PerpsProOrdersSortSheet';
import PerpsProOrdersSummary from './PerpsProOrdersSummary';
import PerpsProPositionCard from './PerpsProPositionCard';
import PerpsProPositionsEmptyState from './PerpsProPositionsEmptyState';
import PerpsProPositionsSideFilterSheet from './PerpsProPositionsSideFilterSheet';
import PerpsProPositionsSortSheet from './PerpsProPositionsSortSheet';
import PerpsProTabEmptyState from './PerpsProTabEmptyState';
import PerpsProTwapPanel from './PerpsProTwapPanel';
import PerpsProTwapTerminateSheet from './PerpsProTwapTerminateSheet';
import PerpsProUnrealizedPnl from './PerpsProUnrealizedPnl';
import {
  DEFAULT_PRO_ORDER_SIDE_FILTER,
  DEFAULT_PRO_POSITION_SIDE_FILTER,
  filterProOrdersBySide,
  filterProPositionsBySide,
  getProOrderSideFilterEmptyDescriptionKey,
  getProPositionSideFilterButtonLabelKey,
  getProPositionSideFilterEmptyDescriptionKey,
} from '../utils/proPositionSideFilter';
import { sortProOrders } from '../utils/proOrderSort';
import { sortProPositions } from '../utils/proPositionSort';
import { getTwapOrderProviderId } from '../../../utils/twapOrderUtils';
import { usePerpsProTwapManagement } from '../hooks/usePerpsProTwapManagement';
import {
  DEFAULT_PRO_TWAP_VIEW,
  PRO_TWAP_VIEWS,
  type ProTwapView,
} from '../utils/proTwapViews';
import { buildVenueSymbolKey } from '../../../providers/venueKeys';

type ProPositionsPanelTabKey = 'positions' | 'orders' | 'chase' | 'twap';
type ProPositionsPanelTab = TabItem & { key: ProPositionsPanelTabKey };
type ChaseActivityFilter = 'active' | 'history';

/**
 * Chase and TWAP both slice their tab by activity, but over a different number
 * of views — Chase has no fill history. Design gives them one control in the
 * shared filter row rather than a second nav bar inside the tab, so each tab
 * keeps its own selection and offers its own option list.
 */
const CHASE_ACTIVITY_VIEWS: readonly ChaseActivityFilter[] = [
  'active',
  'history',
] as const;

const ACTIVITY_VIEW_LABEL_KEYS: Record<ProTwapView, string> = {
  active: 'perps.pro_positions_panel.twap_views.active',
  history: 'perps.pro_positions_panel.twap_views.history',
  fill_history: 'perps.pro_positions_panel.twap_views.fill_history',
};

/** Matches the flex row it replaced: gap-2, px-2, pt-3. */
const FILTER_ROW_CONTENT_STYLE = {
  alignItems: 'center',
  gap: 8,
  paddingHorizontal: 8,
  paddingTop: 12,
} as const;

const isChaseHistoryOrder = (order: ChaseOrder) =>
  CHASE_HISTORY_STATUSES.has(order.status);

const CHASE_STATUS_I18N_KEYS: Record<ChaseOrder['status'], string> = {
  [CHASE_ORDER_STATUS.Active]: 'perps.order.chase.running',
  [CHASE_ORDER_STATUS.TerminationPending]:
    'perps.order.chase.status.termination_pending',
  [CHASE_ORDER_STATUS.Backgrounded]: 'perps.order.chase.status.backgrounded',
  [CHASE_ORDER_STATUS.MaxDistanceReached]:
    'perps.order.chase.status.max_distance_reached',
  [CHASE_ORDER_STATUS.DurationReached]:
    'perps.order.chase.status.duration_reached',
  [CHASE_ORDER_STATUS.RepricingLimitReached]:
    'perps.order.chase.status.repricing_limit_reached',
  [CHASE_ORDER_STATUS.Filled]: 'perps.order.chase.status.filled',
  [CHASE_ORDER_STATUS.Canceled]: 'perps.order.chase.status.canceled',
  [CHASE_ORDER_STATUS.Failed]: 'perps.order.chase.status.failed',
};

const CHASE_CANCELED_REASON_I18N_KEYS: Partial<
  Record<ChaseOrder['status'], string>
> = {
  [CHASE_ORDER_STATUS.Backgrounded]:
    'perps.order.chase.status.canceled_backgrounded',
  [CHASE_ORDER_STATUS.DurationReached]:
    'perps.order.chase.status.canceled_duration_reached',
  [CHASE_ORDER_STATUS.MaxDistanceReached]:
    'perps.order.chase.status.canceled_max_distance_reached',
};

const getChaseStatusLabel = (
  order: Pick<
    ChaseOrder,
    'status' | 'stopReason' | 'restingOrderId' | 'restingPrice'
  >,
) => {
  if (order.status === CHASE_ORDER_STATUS.Canceled) {
    const labelKey =
      order.stopReason === undefined
        ? undefined
        : CHASE_CANCELED_REASON_I18N_KEYS[order.stopReason];
    if (labelKey) {
      return strings(labelKey);
    }
    return strings(CHASE_STATUS_I18N_KEYS[order.status]);
  }
  if (
    order.status === CHASE_ORDER_STATUS.Active &&
    order.restingOrderId === null &&
    order.restingPrice === undefined
  ) {
    return strings('perps.order.chase.waiting');
  }
  return strings(CHASE_STATUS_I18N_KEYS[order.status]);
};

const ChaseKeyValueItem = ({
  label,
  value,
  testID,
}: {
  label: string;
  value: string;
  testID?: string;
}) => (
  <Box>
    <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
      {label}
    </Text>
    <Text
      variant={TextVariant.BodyXs}
      fontWeight={FontWeight.Medium}
      testID={testID}
    >
      {value}
    </Text>
  </Box>
);

/** Which Pro panel tab a market-switch row tap came from. */
export type ProPositionsPanelSourceSection =
  | typeof PERPS_EVENT_VALUE.SOURCE_SECTION.POSITIONS
  | typeof PERPS_EVENT_VALUE.SOURCE_SECTION.ORDERS;

interface PerpsProPositionsPanelProps {
  /** Active market symbol, which may carry a `dex:` prefix for HIP-3 markets. */
  symbol: string;
  /** Switches the screen to the market of a tapped position or order row. */
  onSelectMarket?: (
    market: PerpsMarketData | Partial<PerpsMarketData>,
    sourceSection: ProPositionsPanelSourceSection,
  ) => void;
  /** Navigates to the order history screen. */
  onHistoryPress?: () => void;
  onResolvedStateChange?: (
    symbol: string,
    state: PerpsMarketDetailSectionState,
    deliveryRevisions: { positions: number; orders: number },
  ) => void;
  isMarketContextReady?: boolean;
  marketContextKey?: string;
  isScreenFocused?: boolean;
}

/**
 * Pro-mode positions/orders section.
 *
 * Positions, Orders, Chase, and TWAP tabs present the user's live and retained
 * trading state. Position and order preferences persist via PerpsController;
 * Chase and TWAP retain venue state while their side/ticker filters stay local.
 *
 * Summary P&L and position cards always share one data flow: derive
 * `visiblePositions`, compute `aggregateTotals` from that array, and render
 * both from those results so filter state never swaps data freshness sources.
 */
const PerpsProPositionsPanel = ({
  symbol,
  onSelectMarket,
  onHistoryPress,
  onResolvedStateChange,
  isMarketContextReady = true,
  marketContextKey = '',
  isScreenFocused = true,
}: PerpsProPositionsPanelProps) => {
  const perpsNetwork = useSelector(selectPerpsNetwork);
  const activeProvider = useSelector(selectPerpsProvider);
  const selectedAddress = useSelector(selectPerpsSelectedAccountAddress);
  const { playSelection } = useHaptics();
  const { track } = usePerpsEventTracking();
  const { cancelOrder } = usePerpsTrading();
  const { showToast, PerpsToastOptions } = usePerpsToasts();
  const { guard: guardWatchOnly } = useWatchOnlyGuard();
  const isChaseEnabled = useSelector(selectPerpsMobileChaseEnabledFlag);
  const isTwapPlacementEnabled = useSelector(selectPerpsProTwapEnabledFlag);
  const { chaseOrders, reconcileCanceledChaseOrder } = usePerpsChaseOrders({
    isEnabled: isScreenFocused,
    enableDiscovery: false,
  });
  const [activeTabKey, setActiveTabKey] =
    useState<ProPositionsPanelTabKey>('positions');
  const [isTickerOnly, setIsTickerOnly] = useState(false);
  const [chaseSideFilter, setChaseSideFilter] = useState(
    DEFAULT_PRO_ORDER_SIDE_FILTER,
  );
  const [chaseActivityFilter, setChaseActivityFilter] =
    useState<ChaseActivityFilter>('active');
  const [twapView, setTwapView] = useState<ProTwapView>(DEFAULT_PRO_TWAP_VIEW);
  const [isFilledOnly, setIsFilledOnly] = useState(false);
  const [isSortSheetOpen, setIsSortSheetOpen] = useState(false);
  const [isSideFilterSheetOpen, setIsSideFilterSheetOpen] = useState(false);
  const [isActivityFilterSheetOpen, setIsActivityFilterSheetOpen] =
    useState(false);
  const [terminatingChaseHandle, setTerminatingChaseHandle] = useState<
    string | null
  >(null);
  const reportedTerminatedChaseKeysRef = useRef(new Set<string>());
  const shouldShowChaseTab = isChaseEnabled || chaseOrders.length > 0;
  const {
    sideFilter: positionsSideFilter,
    sortConfig,
    setSideFilter: setPositionsSideFilter,
    setSortConfig,
  } = usePerpsProPositionsPreferences();
  const {
    sideFilter: ordersSideFilter,
    sortConfig: orderSortConfig,
    setSideFilter: setOrdersSideFilter,
    setSortConfig: setOrderSortConfig,
  } = usePerpsProOrdersPreferences();
  const handleTickerOnlyChange = useCallback(
    (nextIsTickerOnly: boolean) => {
      if (nextIsTickerOnly === isTickerOnly) {
        return;
      }
      playSelection().catch(() => undefined);
      setIsTickerOnly(nextIsTickerOnly);
    },
    [isTickerOnly, playSelection],
  );
  const {
    positions,
    isInitialLoading,
    deliveryRevision: positionsDeliveryRevision = 0,
  } = usePerpsLivePositions({ throttleMs: 1000, useLivePnl: true });
  const {
    orders,
    isInitialLoading: areOrdersInitiallyLoading,
    deliveryRevision: ordersDeliveryRevision = 0,
  } = usePerpsLiveOrders({ throttleMs: 1000 });
  const reconcileAcceptedChaseCancellation = useCallback(
    async (order: ChaseOrder) => {
      try {
        await reconcileCanceledChaseOrder(order);
      } catch (error) {
        // The exchange already accepted cancellation. A failed follow-up read
        // must not tell the user to retry the completed financial action.
        if (isExpectedChaseOrderRequestError(error)) {
          Logger.log('Chase refresh skipped after accepted cancellation', {
            code: error.code,
          });
        } else {
          Logger.error(
            ensureError(
              error,
              'PerpsProPositionsPanel.refreshAfterTerminateChase',
            ),
            {
              tags: {
                feature: PERPS_CONSTANTS.FeatureName,
                component: 'PerpsProPositionsPanel',
                action: 'refresh_after_terminate_chase',
                provider: order.providerId ?? activeProvider,
                network: perpsNetwork,
              },
              context: {
                name: 'PerpsProPositionsPanel.refreshAfterTerminateChase',
                data: {
                  symbol: order.symbol,
                  provider: order.providerId ?? activeProvider,
                  network: perpsNetwork,
                },
              },
            },
          );
        }
      }
    },
    [activeProvider, perpsNetwork, reconcileCanceledChaseOrder],
  );
  const handleCanceledRestingOrder = useCallback(
    async (order: Order) => {
      const chaseOrder = chaseOrders.find(
        (candidate) => candidate.restingOrderId === order.orderId,
      );
      if (chaseOrder) {
        await reconcileAcceptedChaseCancellation(chaseOrder);
      }
    },
    [chaseOrders, reconcileAcceptedChaseCancellation],
  );
  const {
    handleClosePosition,
    handleReversePosition,
    handleSharePosition,
    handleEditPositionTpSl,
    handleEditPositionMargin,
    handleCancelOrder: handleBaseOrderCancel,
    handleEditOrderPrice,
    handleEditOrderSize,
    handleCloseAllPress,
    handleCancelAllPress,
    cancelingOrderId,
    editingOrderId,
    isOrderCancelable,
    isOrderEditable,
    isOrderSizeEditable,
    isPositionMarginEditable,
    renderActionSheets,
  } = usePerpsProPositionsPanelActions();
  const handleCancelVisibleOrder = useCallback(
    async (order: Order) => {
      await handleBaseOrderCancel(order, handleCanceledRestingOrder);
    },
    [handleBaseOrderCancel, handleCanceledRestingOrder],
  );
  const { markets } = usePerpsMarkets();
  const displaySymbol = getPerpsDisplaySymbol(symbol);
  const isTwapTabSelected = activeTabKey === 'twap';
  const {
    acceptedTerminationOrderIdentityKeys,
    activeOrders: activeTwapOrders,
    clearTerminateSelection,
    emptyMetadataByView: twapEmptyMetadataByView,
    error: twapOrdersError,
    filterScopeKey: twapFilterScopeKey,
    historicalOrders: historicalTwapOrders,
    isLoading: areTwapOrdersInitiallyLoading,
    isRefreshing: areTwapOrdersRefreshing,
    isTerminationInFlight,
    refresh: refreshTwapOrders,
    selectOrderToTerminate: handleSelectTwapToTerminate,
    setSideFilter: setTwapSideFilter,
    shouldShowTab: shouldShowTwapTab,
    sideFilter: twapSideFilter,
    terminateSheetRef: twapTerminateSheetRef,
    terminateTwap,
    terminatingOrder: terminatingTwapOrder,
  } = usePerpsProTwapManagement({
    activeProvider,
    displaySymbol,
    isScreenFocused,
    isTabSelected: isTwapTabSelected,
    isTickerOnly,
    isTwapPlacementEnabled,
    network: perpsNetwork,
    selectedAddress,
    symbol,
  });

  // "Filled orders only" is offered on both history views. A TWAP that ran out
  // its window without filling completely reports `completed_underfilled`, so
  // only `completed` counts as filled here.
  //
  // It applies to the History view alone. Fill history draws its rows from the
  // active and terminal schedules together, and must not inherit a filter the
  // user set on a different view and can no longer see.
  const filledOnlyHistoricalTwapOrders = useMemo(
    () =>
      isFilledOnly && twapView === 'history'
        ? historicalTwapOrders.filter(
            (twapOrder) => twapOrder.status === 'completed',
          )
        : historicalTwapOrders,
    [historicalTwapOrders, isFilledOnly, twapView],
  );

  useEffect(() => {
    if (
      (activeTabKey === 'chase' && !shouldShowChaseTab) ||
      (activeTabKey === 'twap' && !shouldShowTwapTab)
    ) {
      setActiveTabKey('orders');
    }
  }, [activeTabKey, shouldShowChaseTab, shouldShowTwapTab]);

  useEffect(() => {
    const deliveryRevisions = {
      positions: positionsDeliveryRevision,
      orders: ordersDeliveryRevision,
    };
    if (!isMarketContextReady) {
      onResolvedStateChange?.(symbol, 'loading', deliveryRevisions);
      return;
    }
    if (isInitialLoading || areOrdersInitiallyLoading) {
      onResolvedStateChange?.(symbol, 'loading', deliveryRevisions);
      return;
    }
    onResolvedStateChange?.(
      symbol,
      positions.length > 0 || orders.length > 0 ? 'content' : 'empty',
      deliveryRevisions,
    );
  }, [
    areOrdersInitiallyLoading,
    isInitialLoading,
    isMarketContextReady,
    marketContextKey,
    onResolvedStateChange,
    orders.length,
    ordersDeliveryRevision,
    positions.length,
    positionsDeliveryRevision,
    symbol,
  ]);

  const selectMarketBySymbol = useCallback(
    (
      nextSymbol: string,
      sourceSection: ProPositionsPanelSourceSection,
      providerId?: TwapOrder['providerId'],
    ) => {
      const market = markets.find(
        (candidate) =>
          candidate.symbol === nextSymbol &&
          (providerId === undefined ||
            (candidate.providerId ??
              (activeProvider === 'aggregated'
                ? PROVIDER_CONFIG.DefaultProvider
                : activeProvider)) === providerId),
      );
      onSelectMarket?.(
        market ?? {
          symbol: nextSymbol,
          ...(providerId === undefined ? {} : { providerId }),
        },
        sourceSection,
      );
    },
    [activeProvider, markets, onSelectMarket],
  );

  const handleSelectPositionMarket = useCallback(
    (position: Position) =>
      selectMarketBySymbol(
        position.symbol,
        PERPS_EVENT_VALUE.SOURCE_SECTION.POSITIONS,
        position.providerId,
      ),
    [selectMarketBySymbol],
  );

  const handleSelectOrderMarket = useCallback(
    (order: Order) =>
      selectMarketBySymbol(
        order.symbol,
        PERPS_EVENT_VALUE.SOURCE_SECTION.ORDERS,
        order.providerId,
      ),
    [selectMarketBySymbol],
  );

  const handleSelectTwapMarket = useCallback(
    (twapOrder: TwapOrder) =>
      // The controller analytics contract has no TWAP source section yet.
      // TWAP is an order-management surface, so retain ORDERS attribution
      // until Core adds a dedicated enum value that Mobile can emit safely.
      selectMarketBySymbol(
        twapOrder.symbol,
        PERPS_EVENT_VALUE.SOURCE_SECTION.ORDERS,
        getTwapOrderProviderId(twapOrder),
      ),
    [selectMarketBySymbol],
  );

  const handleSelectChaseMarket = useCallback(
    (chaseOrder: ChaseOrder) =>
      // Same attribution rationale as TWAP: the controller analytics contract
      // has no Chase source section yet, and Chase is an order-management
      // surface, so retain ORDERS attribution until Core adds a dedicated
      // enum value that Mobile can emit safely.
      selectMarketBySymbol(
        chaseOrder.symbol,
        PERPS_EVENT_VALUE.SOURCE_SECTION.ORDERS,
        chaseOrder.providerId,
      ),
    [selectMarketBySymbol],
  );

  const fundingRatesBySymbol = useMemo(
    () =>
      Object.fromEntries(
        markets.map((market) => [market.symbol, market.fundingRate]),
      ),
    [markets],
  );
  const locale = I18n.locale;
  const chaseDistanceFormatOptions = useMemo(
    () =>
      ({
        formatters: createFormatters({ locale }),
        sign: 'never',
        stripTrailingZeros: true,
      }) satisfies PerpsPercentageFormatOptions,
    [locale],
  );

  const visiblePositions = useMemo(
    () =>
      isTickerOnly
        ? positions.filter((position) => position.symbol === symbol)
        : positions,
    [isTickerOnly, positions, symbol],
  );

  const visibleOrders = useMemo(
    () =>
      isTickerOnly ? orders.filter((order) => order.symbol === symbol) : orders,
    [isTickerOnly, orders, symbol],
  );

  const isOrdersTab = activeTabKey === 'orders';
  const isChaseTab = activeTabKey === 'chase' && shouldShowChaseTab;
  const isTwapTab = isTwapTabSelected && shouldShowTwapTab;
  let activeSideFilter = positionsSideFilter;
  let setActiveSideFilter = setPositionsSideFilter;
  if (isTwapTab) {
    activeSideFilter = twapSideFilter;
    setActiveSideFilter = setTwapSideFilter;
  } else if (isChaseTab) {
    activeSideFilter = chaseSideFilter;
    setActiveSideFilter = setChaseSideFilter;
  } else if (isOrdersTab) {
    activeSideFilter = ordersSideFilter;
    setActiveSideFilter = setOrdersSideFilter;
  }

  const sideFilteredPositions = useMemo(
    () => filterProPositionsBySide(visiblePositions, positionsSideFilter),
    [positionsSideFilter, visiblePositions],
  );

  const isPositionsFiltered =
    isTickerOnly || positionsSideFilter !== DEFAULT_PRO_POSITION_SIDE_FILTER;

  const sideFilteredOrders = useMemo(
    () => filterProOrdersBySide(visibleOrders, ordersSideFilter),
    [ordersSideFilter, visibleOrders],
  );

  const areOrdersFiltered =
    isTickerOnly || ordersSideFilter !== DEFAULT_PRO_ORDER_SIDE_FILTER;

  const sortedVisiblePositions = useMemo(
    () =>
      sortProPositions(sideFilteredPositions, sortConfig, fundingRatesBySymbol),
    [fundingRatesBySymbol, sideFilteredPositions, sortConfig],
  );

  const sortedVisibleOrders = useMemo(
    () => sortProOrders(sideFilteredOrders, orderSortConfig),
    [orderSortConfig, sideFilteredOrders],
  );

  const hiddenByFiltersCount = isOrdersTab
    ? orders.length - sideFilteredOrders.length
    : positions.length - sideFilteredPositions.length;
  const showHiddenByFiltersCaption =
    !isChaseTab && !isTwapTab && hiddenByFiltersCount > 0;

  const visibleChaseOrders = useMemo(
    () =>
      chaseOrders.filter((order) => {
        if (isTickerOnly && order.symbol !== symbol) {
          return false;
        }
        if (chaseSideFilter === 'all') {
          return true;
        }
        return chaseSideFilter === 'long'
          ? order.side === 'buy'
          : order.side === 'sell';
      }),
    [chaseOrders, chaseSideFilter, isTickerOnly, symbol],
  );
  const activeChaseOrders = useMemo(
    () => visibleChaseOrders.filter((order) => !isChaseHistoryOrder(order)),
    [visibleChaseOrders],
  );
  const historyChaseOrders = useMemo(
    () =>
      visibleChaseOrders.filter(
        (order) =>
          isChaseHistoryOrder(order) &&
          (!isFilledOnly || order.status === CHASE_ORDER_STATUS.Filled),
      ),
    [isFilledOnly, visibleChaseOrders],
  );
  const displayedChaseOrders =
    chaseActivityFilter === 'active' ? activeChaseOrders : historyChaseOrders;
  const displayedChaseHandles = useMemo(
    () => displayedChaseOrders.map((order) => order.handle),
    [displayedChaseOrders],
  );
  useEffect(() => {
    if (!isScreenFocused || !isChaseTab || chaseActivityFilter !== 'active') {
      return;
    }
    return registerVisibleChaseOrderHandles(displayedChaseHandles);
  }, [chaseActivityFilter, displayedChaseHandles, isChaseTab, isScreenFocused]);
  const unfilteredActivityChaseOrders = useMemo(
    () =>
      chaseOrders.filter((order) =>
        chaseActivityFilter === 'active'
          ? !isChaseHistoryOrder(order)
          : isChaseHistoryOrder(order) &&
            (!isFilledOnly || order.status === CHASE_ORDER_STATUS.Filled),
      ),
    [chaseActivityFilter, chaseOrders, isFilledOnly],
  );
  const tickerFilteredActivityChaseOrders = useMemo(
    () =>
      unfilteredActivityChaseOrders.filter(
        (order) => !isTickerOnly || order.symbol === symbol,
      ),
    [isTickerOnly, symbol, unfilteredActivityChaseOrders],
  );
  const isChaseSideFilterEmpty =
    chaseSideFilter !== 'all' &&
    tickerFilteredActivityChaseOrders.length > 0 &&
    displayedChaseOrders.length === 0;
  const chaseSideFilterEmptyDescriptionKey = isChaseSideFilterEmpty
    ? `perps.order.chase.empty_${chaseSideFilter}`
    : undefined;
  const filteredChaseTicker =
    isTickerOnly &&
    unfilteredActivityChaseOrders.length > 0 &&
    tickerFilteredActivityChaseOrders.length === 0
      ? displaySymbol
      : undefined;

  const aggregateTotals = useMemo(
    () => calculatePositionAggregateTotals(sideFilteredPositions),
    [sideFilteredPositions],
  );

  const openPositionsCount = sideFilteredPositions.length;
  const positionsTabLabel =
    openPositionsCount > 0
      ? strings('perps.pro_positions_panel.positions_with_count', {
          count: openPositionsCount,
        })
      : strings('perps.pro_positions_panel.positions');

  const openOrdersCount = sideFilteredOrders.length;
  const ordersTabLabel =
    openOrdersCount > 0
      ? strings('perps.pro_positions_panel.orders_with_count', {
          count: openOrdersCount,
        })
      : strings('perps.pro_positions_panel.orders');

  // Counts the schedules still running: a terminal TWAP is history, not
  // something to monitor. Like the other two tabs it reads from the filtered
  // list, so the badge follows the active filters rather than the whole book.
  const activeTwapCount = activeTwapOrders.length;
  const twapTabLabel =
    activeTwapCount > 0
      ? strings('perps.pro_positions_panel.twap_with_count', {
          count: activeTwapCount,
        })
      : strings('perps.pro_positions_panel.twap');

  const tabs: ProPositionsPanelTab[] = [
    {
      key: 'positions',
      label: positionsTabLabel,
      content: null,
      testID: PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL_TAB_POSITIONS,
    },
    {
      key: 'orders',
      label: ordersTabLabel,
      content: null,
      testID: PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL_TAB_ORDERS,
    },
  ];
  if (shouldShowChaseTab) {
    tabs.push({
      key: 'chase',
      label:
        activeChaseOrders.length > 0
          ? strings('perps.order.chase.tab_with_count', {
              count: activeChaseOrders.length,
            })
          : strings('perps.order.chase.tab'),
      content: null,
      testID: PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL_TAB_CHASE,
    });
  }
  if (shouldShowTwapTab) {
    tabs.push({
      key: 'twap',
      label: twapTabLabel,
      content: null,
      testID: PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL_TAB_TWAP,
    });
  }
  const activeTabIndex = Math.max(
    0,
    tabs.findIndex((tab) => tab.key === activeTabKey),
  );
  const handleTabPress = (tabIndex: number) => {
    const selectedTab = tabs[tabIndex];
    if (selectedTab) {
      setActiveTabKey(selectedTab.key);
    }
  };

  const hasPositions = sortedVisiblePositions.length > 0;
  const hasAnyPositions = positions.length > 0;
  const isSideFilterEmpty =
    positionsSideFilter !== DEFAULT_PRO_POSITION_SIDE_FILTER &&
    sideFilteredPositions.length === 0 &&
    visiblePositions.length > 0;
  const sideFilterEmptyDescriptionKey = isSideFilterEmpty
    ? getProPositionSideFilterEmptyDescriptionKey(positionsSideFilter)
    : undefined;
  const filteredTicker =
    isTickerOnly &&
    hasAnyPositions &&
    visiblePositions.length === 0 &&
    !isSideFilterEmpty
      ? displaySymbol
      : undefined;

  const hasAnyOrders = orders.length > 0;
  const isOrderSideFilterEmpty =
    ordersSideFilter !== DEFAULT_PRO_ORDER_SIDE_FILTER &&
    sideFilteredOrders.length === 0 &&
    visibleOrders.length > 0;
  const orderSideFilterEmptyDescriptionKey = isOrderSideFilterEmpty
    ? getProOrderSideFilterEmptyDescriptionKey(ordersSideFilter)
    : undefined;
  const filteredOrdersTicker =
    isTickerOnly &&
    hasAnyOrders &&
    visibleOrders.length === 0 &&
    !isOrderSideFilterEmpty
      ? displaySymbol
      : undefined;

  const renderPositionsTab = () => {
    if (hasPositions) {
      return (
        <Box testID={PerpsProMarketViewSelectorsIDs.POSITIONS_LIST}>
          <PerpsProUnrealizedPnl
            unrealizedPnl={aggregateTotals.unrealizedPnl}
            returnOnEquity={aggregateTotals.returnOnEquity}
            positionCount={sideFilteredPositions.length}
            isFiltered={isPositionsFiltered}
            onCloseAll={handleCloseAllPress}
          />
          {sortedVisiblePositions.map((position) => (
            <PerpsProPositionCard
              key={buildVenueSymbolKey(position.symbol, position.providerId)}
              position={position}
              testID={getPerpsProPositionRowSelector(
                position.symbol,
                position.providerId,
              )}
              onPress={onSelectMarket ? handleSelectPositionMarket : undefined}
              onClose={handleClosePosition}
              onReverse={handleReversePosition}
              onShare={handleSharePosition}
              onEditTpSl={handleEditPositionTpSl}
              onEditMargin={handleEditPositionMargin}
              isEditMarginDisabled={!isPositionMarginEditable(position)}
            />
          ))}
        </Box>
      );
    }

    // Avoid flashing the empty state while the first stream update is pending.
    if (isInitialLoading) {
      return null;
    }

    return (
      <Box className="items-center justify-center px-2 pt-6">
        <PerpsProPositionsEmptyState
          filteredTicker={filteredTicker}
          filteredSideDescriptionKey={sideFilterEmptyDescriptionKey}
        />
      </Box>
    );
  };

  const renderOrdersTab = () => {
    if (sortedVisibleOrders.length > 0) {
      return (
        <Box testID={PerpsProMarketViewSelectorsIDs.ORDERS_LIST}>
          <PerpsProOrdersSummary
            orderCount={sideFilteredOrders.length}
            onCancelAll={handleCancelAllPress}
          />
          {sortedVisibleOrders.map((order, index) => (
            <PerpsProOrderCard
              key={order.orderId}
              order={order}
              testID={getPerpsProOrderRowSelector(order.symbol, index)}
              onPress={onSelectMarket ? handleSelectOrderMarket : undefined}
              onCancel={handleCancelVisibleOrder}
              onEditPrice={handleEditOrderPrice}
              onEditSize={handleEditOrderSize}
              isCancelDisabled={
                !isOrderCancelable(order) ||
                cancelingOrderId !== null ||
                editingOrderId !== null
              }
              isEditPriceDisabled={
                !isOrderEditable(order) ||
                cancelingOrderId !== null ||
                editingOrderId !== null
              }
              isEditSizeDisabled={
                !isOrderSizeEditable(order) ||
                cancelingOrderId !== null ||
                editingOrderId !== null
              }
            />
          ))}
        </Box>
      );
    }

    if (areOrdersInitiallyLoading) {
      return null;
    }

    return (
      <Box className="items-center justify-center px-2 pt-6">
        <PerpsProOrdersEmptyState
          filteredTicker={filteredOrdersTicker}
          filteredSideDescriptionKey={orderSideFilterEmptyDescriptionKey}
        />
      </Box>
    );
  };

  const renderTwapTab = () => (
    <Box className="pt-3" testID={PerpsProMarketViewSelectorsIDs.TWAP_TAB_BODY}>
      <PerpsProTwapPanel
        view={twapView}
        activeTwapOrders={activeTwapOrders}
        historicalTwapOrders={filledOnlyHistoricalTwapOrders}
        isInitialLoading={areTwapOrdersInitiallyLoading}
        error={twapOrdersError}
        onRetry={refreshTwapOrders}
        isRefreshing={areTwapOrdersRefreshing}
        onSelectMarket={onSelectMarket ? handleSelectTwapMarket : undefined}
        onTerminate={handleSelectTwapToTerminate}
        isTerminationInFlight={isTerminationInFlight}
        filterScopeKey={twapFilterScopeKey}
        acceptedTerminationOrderIdentityKeys={
          acceptedTerminationOrderIdentityKeys
        }
        emptyMetadataByView={twapEmptyMetadataByView}
      />
    </Box>
  );

  const renderTickerOnlyCheckbox = () => (
    <Checkbox
      label={strings('perps.pro_positions_panel.ticker_only', {
        ticker: displaySymbol,
      })}
      labelProps={{ variant: TextVariant.BodySm }}
      isSelected={isTickerOnly}
      onChange={handleTickerOnlyChange}
      testID={PerpsProMarketViewSelectorsIDs.POSITIONS_TICKER_ONLY}
    />
  );

  const handleTerminateChase = useCallback(
    async (order: ChaseOrder) => {
      if (terminatingChaseHandle || guardWatchOnly()) return;
      setTerminatingChaseHandle(order.handle);
      try {
        const result = await cancelOrder({
          orderId: order.handle,
          // Chase rotates ordinary child IDs while repricing, so no one child can
          // provide a stable order-absence confirmation boundary.
          skipCufConfirmationTrace: true,
          symbol: order.symbol,
          orderType: 'chase',
          providerId: order.providerId,
        });
        if (!result.success) {
          showToast(
            PerpsToastOptions.orderManagement.shared.cancellationFailed,
          );
          return;
        }
        // Controller v15 removes a successfully canceled Chase. Any returned
        // row remains authoritative, including a child that filled first.
        await reconcileAcceptedChaseCancellation(order);
        const originalSize = new BigNumber(order.originalSize);
        const remainingSize = new BigNumber(order.remainingSize);
        const fillPctAtTerminate = originalSize.isGreaterThan(0)
          ? BigNumber.maximum(
              0,
              BigNumber.minimum(
                100,
                originalSize
                  .minus(remainingSize)
                  .dividedBy(originalSize)
                  .multipliedBy(100),
              ),
            ).toNumber()
          : undefined;
        const analyticsKey = `${order.providerId ?? activeProvider}:${order.handle}`;
        if (!reportedTerminatedChaseKeysRef.current.has(analyticsKey)) {
          addBoundedChaseAnalyticsKey(
            reportedTerminatedChaseKeysRef.current,
            analyticsKey,
          );
          track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
            [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
              PERPS_EVENT_VALUE.INTERACTION_TYPE.CHASE_TERMINATED,
            [PERPS_EVENT_PROPERTY.ASSET]: order.symbol,
            [CHASE_METAMETRICS_PROPERTY.FILL_PCT_AT_TERMINATE]:
              fillPctAtTerminate,
          });
        }
      } catch (error) {
        Logger.error(
          ensureError(error, 'PerpsProPositionsPanel.handleTerminateChase'),
          {
            tags: {
              feature: PERPS_CONSTANTS.FeatureName,
              component: 'PerpsProPositionsPanel',
              action: 'terminate_chase',
              provider: order.providerId ?? activeProvider,
              network: perpsNetwork,
            },
            context: {
              name: 'PerpsProPositionsPanel.handleTerminateChase',
              data: {
                symbol: order.symbol,
                provider: order.providerId ?? activeProvider,
                network: perpsNetwork,
              },
            },
          },
        );
        showToast(PerpsToastOptions.orderManagement.shared.cancellationFailed);
      } finally {
        setTerminatingChaseHandle(null);
      }
    },
    [
      activeProvider,
      cancelOrder,
      guardWatchOnly,
      perpsNetwork,
      PerpsToastOptions.orderManagement.shared.cancellationFailed,
      reconcileAcceptedChaseCancellation,
      showToast,
      terminatingChaseHandle,
      track,
    ],
  );

  const activityView: ProTwapView = isTwapTab ? twapView : chaseActivityFilter;
  const activityViewOptions = isTwapTab ? PRO_TWAP_VIEWS : CHASE_ACTIVITY_VIEWS;
  const handleActivityViewApply = useCallback(
    (next: ProTwapView) => {
      if (isTwapTab) {
        setTwapView(next);
        return;
      }
      if (next !== 'fill_history') {
        setChaseActivityFilter(next);
      }
    },
    [isTwapTab],
  );
  const handleFilledOnlyChange = useCallback(
    (value: boolean) => {
      if (value === isFilledOnly) return;
      playSelection().catch(() => undefined);
      setIsFilledOnly(value);
    },
    [isFilledOnly, playSelection],
  );

  const renderChaseCard = (order: ChaseOrder, index: number) => {
    const displayOrderSymbol = getPerpsDisplaySymbol(order.symbol);
    const isHistoryOrder = isChaseHistoryOrder(order);
    const isCancelable = !isHistoryOrder;
    const isFilled = order.status === CHASE_ORDER_STATUS.Filled;
    const filledSize = BigNumber(order.originalSize)
      .minus(order.remainingSize)
      .abs()
      .toString();
    const statusLabel = getChaseStatusLabel(order);
    const price =
      !isHistoryOrder && order.restingOrderId === null
        ? null
        : getValidPerpsPrice(order.restingPrice);
    const restingPrice =
      price !== null
        ? formatPerpsFiat(price, {
            ranges: PRICE_RANGES_UNIVERSAL,
          })
        : PERPS_CONSTANTS.FallbackPriceDisplay;
    const maxDistance =
      order.maxDistanceBps === undefined
        ? PERPS_CONSTANTS.FallbackPercentageDisplay
        : formatPercentage(
            order.maxDistanceBps / 100,
            chaseDistanceFormatOptions,
          );
    const distanceChased =
      order.distanceChasedBps === undefined
        ? PERPS_CONSTANTS.FallbackPercentageDisplay
        : formatPercentage(
            order.distanceChasedBps / 100,
            chaseDistanceFormatOptions,
          );
    const displayedDistanceLabel = isHistoryOrder
      ? strings('perps.order.chase.card.max_distance')
      : strings('perps.order.chase.card.distance_chased');
    const displayedDistance = isHistoryOrder
      ? maxDistance
      : order.maxDistanceBps === undefined
        ? distanceChased
        : strings('perps.order.chase.card.distance_chased_with_max', {
            distance: distanceChased,
            max: maxDistance,
          });
    const progressLabel =
      order.status === CHASE_ORDER_STATUS.Active &&
      order.distanceChasedBps !== undefined &&
      order.maxDistanceBps !== undefined
        ? strings('perps.order.chase.running_with_progress', {
            progress: `${Math.min(
              100,
              Math.round(
                (order.distanceChasedBps / order.maxDistanceBps) * 100,
              ),
            )}%`,
          })
        : statusLabel;
    const isCanceling = terminatingChaseHandle === order.handle;
    const handlePress = onSelectMarket
      ? () => handleSelectChaseMarket(order)
      : undefined;

    return (
      // The card owns a cancel button, so this wrapper stays out of the
      // accessibility tree to avoid collapsing it into a single element. The
      // header below repeats the handler as the labelled, screen-reader-reachable
      // entry point for the same action.
      <Pressable
        key={order.handle}
        collapsable={false}
        onPress={handlePress}
        disabled={!handlePress}
        accessible={false}
        testID={getPerpsProChaseRowSelector(
          order.symbol,
          order.handle,
          index === 0,
        )}
      >
        <Box
          className="gap-3 py-3"
          testID={getPerpsProChaseHandleSelector(order.symbol, order.handle)}
        >
          <Pressable
            onPress={handlePress}
            disabled={!handlePress}
            accessibilityRole={handlePress ? 'button' : undefined}
            accessibilityLabel={
              handlePress
                ? strings(
                    'perps.pro_positions_panel.view_market_accessibility',
                    { symbol: displayOrderSymbol },
                  )
                : undefined
            }
          >
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              className="gap-4 p-2"
            >
              <PerpsTokenLogo symbol={order.symbol} size={40} />
              <Box className="flex-1">
                <Box
                  flexDirection={BoxFlexDirection.Row}
                  alignItems={BoxAlignItems.Center}
                  className="gap-1"
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                  >
                    {displayOrderSymbol}
                  </Text>
                  <Tag
                    severity={
                      order.side === 'buy'
                        ? TagSeverity.Success
                        : TagSeverity.Danger
                    }
                  >
                    {strings(
                      order.side === 'buy'
                        ? 'perps.market.long'
                        : 'perps.market.short',
                    )}
                  </Tag>
                </Box>
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.TextAlternative}
                >
                  {formatProOrderCardTimestamp(order.startedAt)}
                </Text>
              </Box>
              <View
                accessible
                accessibilityLabel={progressLabel}
                testID={getPerpsProChaseStatusSelector(
                  order.status,
                  order.symbol,
                  order.handle,
                  index === 0,
                )}
              >
                <Tag
                  severity={
                    isFilled ? TagSeverity.Success : TagSeverity.Neutral
                  }
                >
                  {progressLabel}
                </Tag>
              </View>
            </Box>
          </Pressable>
          <Box className="px-2">
            <Box
              flexDirection={BoxFlexDirection.Row}
              className="gap-4 rounded-xl border border-muted px-4 py-3"
            >
              <Box className="flex-1 gap-3">
                <ChaseKeyValueItem
                  label={strings('perps.order.chase.card.size')}
                  value={`${formatPositionSize(order.originalSize)} ${displayOrderSymbol}`}
                />
                <ChaseKeyValueItem
                  label={strings('perps.order.chase.card.filled_size')}
                  value={`${formatPositionSize(filledSize)} ${displayOrderSymbol}`}
                />
              </Box>
              <Box className="flex-1 gap-3">
                <ChaseKeyValueItem
                  label={strings('perps.order.limit_price')}
                  value={restingPrice}
                  testID={
                    order.repricings > 0
                      ? getPerpsProChaseRepriceSelector(
                          order.symbol,
                          order.handle,
                          index === 0,
                        )
                      : undefined
                  }
                />
                <ChaseKeyValueItem
                  label={displayedDistanceLabel}
                  value={displayedDistance}
                  testID={
                    isHistoryOrder
                      ? undefined
                      : getPerpsProChaseDistanceSelector(
                          order.symbol,
                          order.handle,
                          index === 0,
                        )
                  }
                />
              </Box>
            </Box>
          </Box>
          {isCancelable ? (
            <Box className="px-2">
              <Button
                variant={ButtonVariant.Secondary}
                size={ButtonSize.Sm}
                isDanger
                isFullWidth
                isLoading={isCanceling}
                onPress={() => handleTerminateChase(order)}
                isDisabled={terminatingChaseHandle !== null}
                testID={getPerpsProChaseTerminateSelector(
                  order.status,
                  order.symbol,
                  order.handle,
                  index === 0,
                )}
              >
                {strings('perps.order.chase.cancel')}
              </Button>
            </Box>
          ) : null}
        </Box>
      </Pressable>
    );
  };

  const renderChaseTab = () => (
    <Box className="gap-2 px-2 pt-3">
      {displayedChaseOrders.length === 0 ? (
        <Box
          testID={PerpsProMarketViewSelectorsIDs.CHASE_EMPTY_STATE}
          className="items-center justify-center pt-3"
        >
          <PerpsProTabEmptyState
            filteredTicker={filteredChaseTicker}
            filteredSideDescriptionKey={chaseSideFilterEmptyDescriptionKey}
            emptyDescriptionKey={
              chaseActivityFilter === 'active'
                ? 'perps.order.chase.empty'
                : 'perps.order.chase.empty_history'
            }
            filteredTickerDescriptionKey="perps.order.chase.empty_filtered"
          />
        </Box>
      ) : (
        displayedChaseOrders.map((order, index) =>
          renderChaseCard(order, index),
        )
      )}
    </Box>
  );

  const renderActiveTab = () => {
    if (isTwapTab) {
      return renderTwapTab();
    }
    if (isChaseTab) {
      return renderChaseTab();
    }
    if (isOrdersTab) {
      return renderOrdersTab();
    }
    return renderPositionsTab();
  };

  return (
    <Box
      testID={PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL}
      className="py-3"
    >
      {/* TabsBar hardcodes its own px-4 (16px) internally — 8px more than
          the px-2 (8px) inset the rest of this panel's rows use below, which
          reads as extra padding on the tab labels. Pull it back in with a
          matching negative margin instead of touching the shared component's
          own padding (used by other tab bars across the app). */}
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        className="pr-2"
      >
        <Box className="flex-1">
          <TabsBar
            tabs={tabs}
            activeIndex={activeTabIndex}
            onTabPress={handleTabPress}
            className="-mx-2"
            testID={PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL_TABS}
          />
        </Box>
        {onHistoryPress ? (
          <ButtonIcon
            iconName={IconName.Clock}
            size={ButtonIconSize.Md}
            onPress={onHistoryPress}
            accessibilityLabel={strings(
              'perps.pro_positions_panel.order_history',
            )}
            testID={PerpsProMarketViewSelectorsIDs.POSITIONS_HISTORY_BUTTON}
          />
        ) : null}
      </Box>
      {/* On a TWAP/Chase history view the row carries four controls, which is
          wider than a 390pt screen — the design scrolls it rather than
          wrapping or shrinking the chips. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={FILTER_ROW_CONTENT_STYLE}
        accessible={false}
        testID={PerpsProMarketViewSelectorsIDs.POSITIONS_FILTER_ROW}
      >
        {/* TWAP schedules are venue-ordered. Chase has its own activity
            filters. The sort sheet only knows Positions and Orders. */}
        {!isChaseTab && !isTwapTab ? (
          <Box className="rounded-full bg-muted">
            <ButtonIcon
              iconName={IconName.Customize}
              accessibilityLabel={strings(
                isOrdersTab
                  ? 'perps.pro_positions_panel.sort.orders_settings_accessibility'
                  : 'perps.pro_positions_panel.sort.settings_accessibility',
              )}
              size={ButtonIconSize.Md}
              onPress={() => setIsSortSheetOpen(true)}
              testID={PerpsProMarketViewSelectorsIDs.POSITIONS_SORT_BUTTON}
            />
          </Box>
        ) : null}
        <SelectButton
          size={SelectButtonSize.Sm}
          value={strings(
            getProPositionSideFilterButtonLabelKey(activeSideFilter),
          )}
          startAccessory={
            activeSideFilter === 'all' ? undefined : (
              <ProPositionSideFilterIcon sideFilter={activeSideFilter} />
            )
          }
          onPress={() => setIsSideFilterSheetOpen(true)}
          testID={
            isChaseTab
              ? PerpsProMarketViewSelectorsIDs.CHASE_SIDE_FILTER_BUTTON
              : isTwapTab
                ? PerpsProMarketViewSelectorsIDs.TWAP_SIDE_FILTER_BUTTON
                : PerpsProMarketViewSelectorsIDs.POSITIONS_SIDE_FILTER_BUTTON
          }
        />
        <Box className="rounded-full bg-muted px-2 py-1">
          {renderTickerOnlyCheckbox()}
        </Box>
        {/* Sits after the side and ticker filters, so those two keep the same
            position they hold on Positions and Orders. */}
        {isChaseTab || isTwapTab ? (
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Sm}
            endIconName={IconName.ArrowDown}
            onPress={() => setIsActivityFilterSheetOpen(true)}
            accessibilityLabel={strings(ACTIVITY_VIEW_LABEL_KEYS[activityView])}
            accessibilityHint={strings(
              isTwapTab
                ? 'perps.pro_positions_panel.twap_views.toggle_hint'
                : 'perps.pro_positions_panel.twap_views.toggle_hint_without_fills',
            )}
            testID={PerpsProMarketViewSelectorsIDs.ACTIVITY_VIEW_TOGGLE}
          >
            {/* The state selector goes on a Box, not the Text: a testID on
                text nested inside the button's own label flattens into the
                parent's attributed string and never gets a measurable frame,
                so `expected: visible` can never resolve it. The Box keeps the
                stable toggle testID for pressing and this one for asserting
                which view the toggle switched to. */}
            <Box testID={getPerpsProActivityViewSelector(activityView)}>
              <Text variant={TextVariant.BodySm} fontWeight={FontWeight.Medium}>
                {strings(ACTIVITY_VIEW_LABEL_KEYS[activityView])}
              </Text>
            </Box>
          </Button>
        ) : null}
        {(isChaseTab || isTwapTab) && activityView === 'history' ? (
          <Box className="rounded-full bg-muted px-2 py-1">
            <Checkbox
              label={strings('perps.order.chase.filled_only')}
              labelProps={{ variant: TextVariant.BodySm }}
              isSelected={isFilledOnly}
              onChange={handleFilledOnlyChange}
              testID={PerpsProMarketViewSelectorsIDs.CHASE_FILLED_ONLY}
            />
          </Box>
        ) : null}
      </ScrollView>
      {showHiddenByFiltersCaption ? (
        <PerpsProHiddenByFiltersCaption
          count={hiddenByFiltersCount}
          messageKey={
            isOrdersTab
              ? 'perps.pro_positions_panel.orders_hidden_by_filters'
              : 'perps.pro_positions_panel.positions_hidden_by_filters'
          }
        />
      ) : null}
      {renderActiveTab()}
      {renderActionSheets(
        sideFilteredPositions,
        isPositionsFiltered,
        sideFilteredOrders,
        areOrdersFiltered,
      )}
      {activeTabKey === 'orders' ? (
        <PerpsProOrdersSortSheet
          isVisible={isSortSheetOpen}
          sortConfig={orderSortConfig}
          onApply={setOrderSortConfig}
          onClose={() => setIsSortSheetOpen(false)}
          testID={PerpsProMarketViewSelectorsIDs.ORDERS_SORT_SHEET}
        />
      ) : activeTabKey === 'positions' ? (
        <PerpsProPositionsSortSheet
          isVisible={isSortSheetOpen}
          sortConfig={sortConfig}
          onApply={setSortConfig}
          onClose={() => setIsSortSheetOpen(false)}
          testID={PerpsProMarketViewSelectorsIDs.POSITIONS_SORT_SHEET}
        />
      ) : null}
      {terminatingTwapOrder ? (
        <PerpsProTwapTerminateSheet
          twapOrder={terminatingTwapOrder}
          sheetRef={twapTerminateSheetRef}
          onClose={clearTerminateSelection}
          onConfirm={terminateTwap}
          isTerminating={isTerminationInFlight}
        />
      ) : null}
      {isChaseTab || isTwapTab ? (
        <PerpsProActivityFilterSheet
          isVisible={isActivityFilterSheetOpen}
          options={activityViewOptions}
          activityView={activityView}
          onApply={handleActivityViewApply}
          onClose={() => setIsActivityFilterSheetOpen(false)}
          testID={PerpsProMarketViewSelectorsIDs.ACTIVITY_FILTER_SHEET}
        />
      ) : null}
      <PerpsProPositionsSideFilterSheet
        isVisible={isSideFilterSheetOpen}
        sideFilter={activeSideFilter}
        onApply={setActiveSideFilter}
        onClose={() => setIsSideFilterSheetOpen(false)}
        testID={
          isChaseTab
            ? PerpsProMarketViewSelectorsIDs.CHASE_SIDE_FILTER_SHEET
            : isTwapTab
              ? PerpsProMarketViewSelectorsIDs.TWAP_SIDE_FILTER_SHEET
              : PerpsProMarketViewSelectorsIDs.POSITIONS_SIDE_FILTER_SHEET
        }
      />
    </Box>
  );
};

export default PerpsProPositionsPanel;
