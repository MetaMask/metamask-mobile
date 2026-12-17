import { Box } from '@metamask/design-system-react-native';
import { SupportedCaipChainId } from '@metamask/multichain-network-controller';
import {
  hasTransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { numberToHex, type CaipChainId } from '@metamask/utils';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useFloatingTabBarInset } from '../../../component-library/components/Navigation/TabBarFloating';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import {
  FlashList,
  type FlashListProps,
  type FlashListRef,
  type ViewToken,
} from '@shopify/flash-list';
import React, {
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo, ActivityIndicator } from 'react-native';
import { PullToRefresh } from '../../../component-library/components-temp/PullToRefresh';
import Banner, {
  BannerAlertSeverity,
  BannerVariant,
} from '../../../component-library/components/Banners/Banner';
import { PROVIDER_DISPLAY_INFO } from '../../UI/Perps/components/PerpsProviderSelector/PerpsProviderSelector.constants';
import { useSelector } from 'react-redux';
import Animated, {
  runOnJS,
  useAnimatedScrollHandler,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View } from '../../UI/primitives/View';
import { strings } from '../../../../locales/i18n';
import ExtendedKeyringTypes from '../../../constants/keyringTypes';
import Routes from '../../../constants/navigation/Routes';
import { RPC } from '../../../constants/network';
import { selectSelectedInternalAccount } from '../../../selectors/accountsController';
import { selectNonEvmTransactionsForSelectedAccountGroup } from '../../../selectors/multichain/multichain';
import { selectSelectedAccountGroupInternalAccounts } from '../../../selectors/multichainAccounts/accountTreeController';
import {
  selectAllConfiguredEvmChainIds,
  selectEvmNetworkConfigurationsByChainId,
  selectProviderType,
} from '../../../selectors/networkController';
import { selectAllConfiguredNonEvmChainIds } from '../../../selectors/multichainNetworkController';
import {
  selectLocalTransactions,
  selectRelatedChainIdsByTransactionId,
} from '../../../selectors/transactionController';
import { baseStyles } from '../../../styles/common';
import { isHardwareAccount } from '../../../util/address';
import {
  getBlockExplorerAddressUrl,
  getBlockExplorerName,
} from '../../../util/networks';
import { useAnalytics } from '../../hooks/useAnalytics/useAnalytics';
import { trackBlockExplorerLinkClicked } from '../../../util/analytics/externalLinkTracking';
import { useTheme } from '../../../util/theme';
import { useStyles } from '../../hooks/useStyles';
import PriceChartContext, {
  PriceChartProvider,
} from '../../UI/AssetOverview/PriceChart/PriceChart.context';
import {
  useBridgeHistoryItemBySrcTxHash,
  findBridgeHistoryItemBySrcTxHash,
} from '../../UI/Bridge/hooks/useBridgeHistoryItemBySrcTxHash';
import TransactionsFooter from '../../UI/Transactions/TransactionsFooter';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import MultichainTransactionsFooter from '../MultichainTransactionsView/MultichainTransactionsFooter';
import { getAddressUrl } from '../../../core/Multichain/utils';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { CancelSpeedupModal } from '../confirmations/components/modals/cancel-speedup-modal';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import styleSheet from './ActivityList.styles';
import { useUnifiedTxActions } from './useUnifiedTxActions';
import { useTransactionAutoScroll } from './useTransactionAutoScroll';
import useBlockExplorer from '../../hooks/useBlockExplorer';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import ActivityEmptyState from '../ActivityScreen/components/ActivityEmptyState';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { useActivityScreenViewed } from '../ActivityScreen/hooks/useActivityScreenViewed';
import type { ActivityScreenEntryPoint } from '../../../core/Analytics/events/activity';
import { ActivityListSelectorsIDs } from './ActivityList.testIds';
import { useMultichainActivityMaliciousTokenKeys } from '../../hooks/useMultichainActivityMaliciousTokenKeys/useMultichainActivityMaliciousTokenKeys';
import { filterMultichainTransactionsExcludingMaliciousTokenActivity } from '../../../util/multichain/multichainTransactionTokenScan';
import { useTransactionsQuery } from './useTransactionsQuery';
import { type ActivityListItem } from './types';
import {
  getGroupedActivityListItemKey,
  groupActivityListItems,
  PERPS_FUNDING_KINDS,
  PERPS_FUNDS_KINDS,
  PERPS_ORDER_KINDS,
  PERPS_TRADE_KINDS,
  preferLocalOrApiActivityItem,
  type ActivityKind,
  type GroupedActivityListItem,
} from '../../../util/activity-adapters';
import { getLastEvmItemIndex } from '../../../util/activity-adapters/activity-list-helpers';
import {
  mergeTransactionsByTime,
  mapNonEvmTransactions,
} from './helpers/transformations';
import { useLocalActivityItems } from './hooks/useLocalActivityItems';
import { getActivityDetailsRoute } from './getActivityDetailsRoute';
import { useRampActivityItems } from './hooks/useRampActivityItems';
import { useRampsOrders } from '../../UI/Ramp/hooks/useRampsOrders';
import { getOrders } from '../../../reducers/fiatOrders';
import type { FiatOrder } from '../../../reducers/fiatOrders/types';
import {
  navigateToRampOrderTarget,
  resolveRampOrderTarget,
} from './utils/resolveRampOrderTarget';
import { useRampNavigation } from '../../UI/Ramp/hooks/useRampNavigation';
import { RAMPS_BUY_CUF_SURFACE } from '../../UI/Ramp/constants/rampsBuyCufTags';
import { usePerpsActivityItems } from './perps/usePerpsActivityItems';
import {
  selectPredictAvailability,
  usePredictActivityItems,
} from '../../UI/PredictNext';
import { useFilledLimitOrders } from './hooks/useFilledLimitOrders';
import {
  FilledLimitOrdersList,
  type FilledLimitOrderListItem,
} from './FilledLimitOrdersList';
import type { LimitOrder } from '../../UI/Bridge/api/limitOrders/getLimitOrders/types';
import { selectPerpsEnabledFlag } from '../../UI/Perps';
import {
  ActivityTypeFilter,
  activityKindMatchesTypeFilter,
  // eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
} from '../ActivityScreen/types';
import { ActivityListItemRow } from '../../UI/ActivityListItemRow/ActivityListItemRow';
import ActivityListDateHeader from '../../UI/ActivityListItemRow/ActivityListDateHeader';
import { PERPS_TRANSACTION_TYPES } from '../../../util/transactions/perps';

const confirmedEvmOverscan = 5;
const visibilityConfig = { itemVisiblePercentThreshold: 1 };
const NO_LIMIT_ORDERS: LimitOrder[] = [];
const PERPS_HISTORY_SOURCE_KINDS = {
  fills: PERPS_TRADE_KINDS,
  orders: PERPS_ORDER_KINDS,
  funding: PERPS_FUNDING_KINDS,
  userHistory: PERPS_FUNDS_KINDS,
};

type ActivityFlashListProps = FlashListProps<GroupedActivityListItem> & {
  ref?: React.Ref<FlashListRef<GroupedActivityListItem>>;
};
const AnimatedFlashList = Animated.createAnimatedComponent(
  FlashList as unknown as React.ComponentType<ActivityFlashListProps>,
) as unknown as React.ComponentType<ActivityFlashListProps>;

const generateGroupedKey = (
  item: GroupedActivityListItem,
  index: number = 0,
): string => getGroupedActivityListItemKey(item, index);

/**
 * Headers and rows share one `data` array but are structurally different
 * cells (different heights, different sub-components). Telling FlashList the
 * type keeps recycling within a type, so a recycled header never mounts as a
 * row (and vice versa).
 */
const getGroupedItemType = (item: GroupedActivityListItem): string => item.type;

const PERPS_WALLET_TX_TYPES = PERPS_TRANSACTION_TYPES;

const isPerpsWalletTransaction = (tx: TransactionMeta) =>
  hasTransactionType(tx, PERPS_WALLET_TX_TYPES) ||
  (tx.originalType !== undefined &&
    PERPS_WALLET_TX_TYPES.includes(tx.originalType));

const getBlockExplorerTrackingText = (url: string, fallbackName?: string) => {
  const blockExplorerName = getBlockExplorerName(url) ?? fallbackName;
  const prefix = strings('transactions.view_full_history_on');

  return blockExplorerName ? `${prefix} ${blockExplorerName}` : prefix;
};

interface ActivityListProps {
  header?: React.ReactElement;
  tabLabel?: string;
  chainId?: string; // used by non-EVM list items for explorer links
  /**
   * Shared value updated on the UI thread with the list's vertical scroll
   * offset, for driving scroll-linked animations in the parent.
   */
  scrollY?: SharedValue<number>;
  /** Height of a header floating over the list; the content and refresh spinner start below it. */
  contentTopInset?: number;
  typeFilter?: ActivityTypeFilter;
  networkFilter?: CaipChainId[] | null;
  subFilterKinds?: ReadonlySet<ActivityKind>;
  /** Collapse each Perps order's fills into one row. Defaults to on. */
  aggregateFills?: boolean;
  trackScreenViewed?: boolean;
  entryPoint?: ActivityScreenEntryPoint;
}

export interface ActivityListHandle {
  /** Scrolls the list back to the top (animated). */
  scrollToTop: () => void;
}

const ActivityList = forwardRef<ActivityListHandle, ActivityListProps>(
  (
    {
      header,
      chainId,
      scrollY,
      contentTopInset = 0,
      typeFilter,
      networkFilter,
      subFilterKinds,
      aggregateFills = true,
      trackScreenViewed = false,
      entryPoint,
    },
    ref,
  ) => {
    const navigation = useNavigation<AppNavigationProp>();
    const isFocused = useIsFocused();
    const { trackEvent, createEventBuilder } = useAnalytics();
    const { colors } = useTheme();
    const { styles } = useStyles(styleSheet, {});
    const { bridgeHistoryItemsBySrcTxHash } = useBridgeHistoryItemBySrcTxHash();

    const getBridgeHistoryItemByHash = useCallback(
      (hash?: string) =>
        findBridgeHistoryItemBySrcTxHash(bridgeHistoryItemsBySrcTxHash, hash),
      [bridgeHistoryItemsBySrcTxHash],
    );

    const {
      data: evmTransactions,
      fetchNextPage,
      hasNextPage,
      isInitialLoading,
      isFetchingNextPage,
      refetch,
    } = useTransactionsQuery();

    const allConfirmedFiltered = useMemo<ActivityListItem[]>(
      () => evmTransactions?.pages.flatMap((page) => page.data) ?? [],
      [evmTransactions],
    );

    // Local EVM transactions mapped through the shared adapter
    const localActivityItems = useLocalActivityItems();
    const rampActivityItems = useRampActivityItems();
    const { goToBuy } = useRampNavigation();
    const legacyFiatOrders = useSelector(getOrders);
    const { orders: v2RampsOrders } = useRampsOrders();

    const isPerpsEnabled = useSelector(selectPerpsEnabledFlag);
    const perps = usePerpsActivityItems({
      enabled:
        isPerpsEnabled &&
        (typeFilter === ActivityTypeFilter.Perps ||
          typeFilter === ActivityTypeFilter.All),
      aggregateFills,
    });
    const isPredictEnabled = useSelector(selectPredictAvailability);
    const predictFilterActive =
      typeFilter === ActivityTypeFilter.Predictions ||
      typeFilter === ActivityTypeFilter.All;
    const predictActivatedRef = useRef(false);
    if (isPredictEnabled && predictFilterActive) {
      predictActivatedRef.current = true;
    }
    const shouldMountPredictSource =
      isPredictEnabled && predictActivatedRef.current;
    const predictSource = usePredictActivityItems({
      enabled: shouldMountPredictSource,
    });
    const isInactivePredictVenueItem = predictSource.isInactiveVenueItem;
    const localTransactions = useSelector(selectLocalTransactions);
    const localTransactionByLookupKey = useMemo(() => {
      const byKey = new Map<string, TransactionMeta>();
      for (const tx of localTransactions) {
        if (!('id' in tx) || !('txParams' in tx) || !tx.txParams) {
          continue;
        }
        if (tx.id) {
          byKey.set(String(tx.id).toLowerCase(), tx);
        }
        if (tx.hash) {
          byKey.set(tx.hash.toLowerCase(), tx);
        }
      }
      return byKey;
    }, [localTransactions]);

    const nonEvmState = useSelector(
      selectNonEvmTransactionsForSelectedAccountGroup,
    );
    const nonEvmTransactions = useMemo(
      () => nonEvmState?.transactions ?? [],
      [nonEvmState?.transactions],
    );

    const selectedInternalAccount = useSelector(selectSelectedInternalAccount);
    const selectedAccountGroupInternalAccounts = useSelector(
      selectSelectedAccountGroupInternalAccounts,
    );
    const isQRHardwareAccount = useMemo(
      () =>
        isHardwareAccount(selectedInternalAccount?.address ?? '', [
          ExtendedKeyringTypes.qr,
        ]),
      [selectedInternalAccount?.address],
    );
    const isLedgerAccount = useMemo(
      () =>
        isHardwareAccount(selectedInternalAccount?.address ?? '', [
          ExtendedKeyringTypes.ledger,
        ]),
      [selectedInternalAccount?.address],
    );
    const selectedAccountGroupEvmAddress = useMemo(() => {
      const evmAccount = selectedAccountGroupInternalAccounts.find(
        (account) =>
          account.type === 'eip155:eoa' || account.type === 'eip155:erc4337',
      );
      return evmAccount?.address ?? '';
    }, [selectedAccountGroupInternalAccounts]);

    const selectedAccountGroupSolanaAddress = useMemo(() => {
      const solanaAccount = selectedAccountGroupInternalAccounts.find(
        (account) => account.type === 'solana:data-account',
      );
      return solanaAccount?.address ?? '';
    }, [selectedAccountGroupInternalAccounts]);

    const isLimitOrdersFilter = typeFilter === ActivityTypeFilter.LimitOrders;
    const filledLimitOrders = useFilledLimitOrders({
      walletAddress: selectedAccountGroupEvmAddress,
      chainId: networkFilter?.[0],
      enabled: isLimitOrdersFilter,
    });

    // All configured networks (not "enabled"): the Activity feed shows every
    // network the account has, decoupled from NetworkEnablementController so a
    // single-network enable/disable (e.g. Predict enabling Polygon) can't
    // collapse the list to one network.
    const configuredEVMChainIds = useSelector(selectAllConfiguredEvmChainIds);
    const configuredNonEVMChainIds = useSelector(
      selectAllConfiguredNonEvmChainIds,
    );

    const relatedChainIdsByTransactionId = useSelector(
      selectRelatedChainIdsByTransactionId,
    );

    /** Drop confirmed EVM rows not on a configured chain (guards stale query pages / removed networks). */
    const allConfirmedForConfiguredChains = useMemo<ActivityListItem[]>(() => {
      const chains = configuredEVMChainIds ?? [];
      if (chains.length === 0) return [];
      const allowed = new Set(chains.map((c) => c.toLowerCase()));
      return allConfirmedFiltered.filter((item) => {
        // chainId is a CaipChainId like eip155:1 — extract hex part
        const hexChainId = item.chainId.split(':')[1];
        if (!hexChainId) return false;
        const hexFormatted = `0x${Number.parseInt(hexChainId, 10).toString(16)}`;
        return allowed.has(hexFormatted.toLowerCase());
      });
    }, [allConfirmedFiltered, configuredEVMChainIds]);

    const { maliciousTokenKeys } =
      useMultichainActivityMaliciousTokenKeys(nonEvmTransactions);

    const providerType = useSelector(selectProviderType);
    const evmNetworkConfigurationsByChainId = useSelector(
      selectEvmNetworkConfigurationsByChainId,
    );

    const unifiedTransactionSource = useMemo<{
      localItems: ActivityListItem[];
      confirmedEvmItems: ActivityListItem[];
      nonEvmItems: ActivityListItem[];
    }>(() => {
      const configuredEvmSet = new Set(
        (configuredEVMChainIds ?? []).map((id) => id.toLowerCase()),
      );
      const configuredNonEvmSet = new Set(configuredNonEVMChainIds);

      // Filter local items to configured EVM chains only, also deduplicate against confirmed
      const confirmedHashes = new Set(
        allConfirmedForConfiguredChains
          .map((item) => item.hash?.toLowerCase())
          .filter(Boolean) as string[],
      );
      const confirmedItemByHash = new Map<string, ActivityListItem>();
      for (const confirmed of allConfirmedForConfiguredChains) {
        const hash = confirmed.hash?.toLowerCase();
        if (hash && !confirmedItemByHash.has(hash)) {
          confirmedItemByHash.set(hash, confirmed);
        }
      }

      const localDomainKindHashes = new Set(
        localActivityItems
          .filter(
            (item) =>
              item.type === 'predictionsAddFunds' ||
              item.type === 'predictionsWithdrawFunds' ||
              item.type === 'deposit' ||
              item.type === 'smartAccountUpgrade',
          )
          .map((item) => item.hash?.toLowerCase())
          .filter(Boolean) as string[],
      );

      const localWinsHashes = new Set(localDomainKindHashes);
      for (const localItem of localActivityItems) {
        const hash = localItem.hash?.toLowerCase();
        if (!hash) continue;
        const confirmed = confirmedItemByHash.get(hash);
        if (!confirmed) continue;
        if (preferLocalOrApiActivityItem(localItem, confirmed) === localItem) {
          localWinsHashes.add(hash);
        }
      }

      // localActivityItems are already mapped from TransactionMeta via the adapter;
      // here we apply the same chain-filter and EVM-confirmed dedup that existed before.
      const filteredLocalItems = localActivityItems.filter((item) => {
        const lookupKey = item.hash?.toLowerCase();
        const tx = lookupKey
          ? localTransactionByLookupKey.get(lookupKey)
          : undefined;

        if (tx && isPerpsEnabled && isPerpsWalletTransaction(tx)) {
          return false;
        }

        const hexChainId = item.chainId.split(':')[1]
          ? `0x${Number.parseInt(item.chainId.split(':')[1], 10).toString(16)}`
          : '';
        const txChainId = (tx?.chainId ?? hexChainId).toLowerCase();
        const relatedChainIds = tx
          ? (relatedChainIdsByTransactionId.get(tx.id) ?? [txChainId])
          : [txChainId];

        if (!relatedChainIds.some((id) => configuredEvmSet.has(id))) {
          return false;
        }

        const hash = item.hash?.toLowerCase() ?? tx?.hash?.toLowerCase();
        const localWins = !!hash && localWinsHashes.has(hash);
        if (hash && confirmedHashes.has(hash) && !localWins) return false;

        return true;
      });

      // Non-EVM: filter to configured chains, include bridge txns whose dest chain is configured
      const seenNonEvmTransactionIds = new Set<string>();
      const filteredNonEvmTransactions = nonEvmTransactions.filter((tx) => {
        if (seenNonEvmTransactionIds.has(tx.id)) return false;

        const bridge = getBridgeHistoryItemByHash(tx.id);
        const shouldInclude =
          configuredNonEvmSet.has(tx.chain) ||
          (bridge?.quote?.destChainId !== undefined &&
            configuredEvmSet.has(
              numberToHex(bridge.quote.destChainId).toLowerCase(),
            ));

        if (shouldInclude) {
          seenNonEvmTransactionIds.add(tx.id);
        }
        return shouldInclude;
      });

      const filteredNonEvmForMalicious =
        filterMultichainTransactionsExcludingMaliciousTokenActivity(
          filteredNonEvmTransactions,
          maliciousTokenKeys,
        );

      const accountAddressById = new Map(
        selectedAccountGroupInternalAccounts.map((account) => [
          account.id,
          account.address,
        ]),
      );
      const nonEvmItems = mapNonEvmTransactions(
        filteredNonEvmForMalicious,
        getBridgeHistoryItemByHash,
        (transaction) => accountAddressById.get(transaction.account),
      );

      // Drop confirmed copies whose local copy won above, so the winning local
      // copy isn't rendered alongside a duplicate confirmed row.
      const confirmedEvmItems =
        localWinsHashes.size === 0
          ? allConfirmedForConfiguredChains
          : allConfirmedForConfiguredChains.filter((item) => {
              const hash = item.hash?.toLowerCase();
              return !(hash && localWinsHashes.has(hash));
            });

      return {
        localItems: filteredLocalItems,
        confirmedEvmItems,
        nonEvmItems,
      };
    }, [
      allConfirmedForConfiguredChains,
      localActivityItems,
      nonEvmTransactions,
      configuredEVMChainIds,
      configuredNonEVMChainIds,
      getBridgeHistoryItemByHash,
      relatedChainIdsByTransactionId,
      maliciousTokenKeys,
      isPerpsEnabled,
      selectedAccountGroupInternalAccounts,
      localTransactionByLookupKey,
    ]);

    const data = useMemo<ActivityListItem[]>(() => {
      const { localItems, confirmedEvmItems, nonEvmItems } =
        unifiedTransactionSource;
      const merged = mergeTransactionsByTime(
        localItems,
        confirmedEvmItems,
        nonEvmItems,
        isPerpsEnabled ? perps.items : [],
        isPredictEnabled ? predictSource.items : [],
        rampActivityItems,
      );

      let filtered = merged;
      if (typeFilter !== undefined) {
        filtered = filtered.filter((item) =>
          activityKindMatchesTypeFilter(item.type, typeFilter),
        );
      }
      if (subFilterKinds) {
        filtered = filtered.filter((item) => subFilterKinds.has(item.type));
      }
      // Predictions shows only the Active Venue. Other filters keep every
      // wallet transaction, including another Venue's funding.
      if (isPredictEnabled && typeFilter === ActivityTypeFilter.Predictions) {
        filtered = filtered.filter((item) => !isInactivePredictVenueItem(item));
      }
      if (networkFilter && networkFilter.length > 0) {
        const allowedChains = new Set(
          networkFilter.map((caipChainId) => caipChainId.toLowerCase()),
        );
        filtered = filtered.filter((item) =>
          allowedChains.has(item.chainId.toLowerCase()),
        );
      }

      return filtered;
    }, [
      unifiedTransactionSource,
      typeFilter,
      subFilterKinds,
      networkFilter,
      isPerpsEnabled,
      perps.items,
      isPredictEnabled,
      predictSource.items,
      isInactivePredictVenueItem,
      rampActivityItems,
    ]);
    const groupedData = useMemo(() => groupActivityListItems(data), [data]);

    const pendingActivityCount = useMemo(
      () => data.filter((item) => item.status === 'pending').length,
      [data],
    );

    const hasConfiguredEvmChains = configuredEVMChainIds.length > 0;
    const popularListBlockExplorer = useBlockExplorer(
      hasConfiguredEvmChains ? configuredEVMChainIds[0] : undefined,
    );

    const configBlockExplorerUrl = useMemo(() => {
      if (
        !configuredEVMChainIds?.length ||
        configuredEVMChainIds.length !== 1
      ) {
        return undefined;
      }
      const selectedChainId = configuredEVMChainIds[0];
      const config = evmNetworkConfigurationsByChainId?.[selectedChainId];
      if (!config) return undefined;
      const index = config.defaultBlockExplorerUrlIndex ?? 0;
      return config.blockExplorerUrls?.[index];
    }, [configuredEVMChainIds, evmNetworkConfigurationsByChainId]);

    const blockExplorerUrl = useMemo(() => {
      if (configBlockExplorerUrl) {
        return configBlockExplorerUrl;
      }
      return hasConfiguredEvmChains
        ? popularListBlockExplorer.getBlockExplorerUrl(
            selectedAccountGroupEvmAddress,
          ) || undefined
        : undefined;
    }, [
      configBlockExplorerUrl,
      popularListBlockExplorer,
      selectedAccountGroupEvmAddress,
      hasConfiguredEvmChains,
    ]);

    const hasConfiguredNonEvmChains = configuredNonEVMChainIds.length > 0;

    const showEvmFooter = hasConfiguredEvmChains && !hasConfiguredNonEvmChains;
    const showNonEvmFooter =
      hasConfiguredNonEvmChains && !hasConfiguredEvmChains;

    const onViewBlockExplorer = useCallback(() => {
      if (!selectedAccountGroupEvmAddress) {
        return;
      }

      let url;
      let title;
      if (configBlockExplorerUrl) {
        const result = getBlockExplorerAddressUrl(
          RPC,
          selectedAccountGroupEvmAddress,
          blockExplorerUrl,
        );
        url = result.url;
        title = result.title;
        if (!url) return;
      } else {
        url = blockExplorerUrl;
        title = hasConfiguredEvmChains
          ? popularListBlockExplorer.getBlockExplorerName(
              configuredEVMChainIds[0],
            )
          : undefined;
      }

      if (!url) {
        return;
      }

      trackBlockExplorerLinkClicked(trackEvent, createEventBuilder, {
        location: 'activity_tab',
        text: getBlockExplorerTrackingText(url, title),
        url,
      });

      navigation.navigate('Webview', {
        screen: 'SimpleWebview',
        params: { url, title },
      });
    }, [
      navigation,
      blockExplorerUrl,
      selectedAccountGroupEvmAddress,
      popularListBlockExplorer,
      configuredEVMChainIds,
      configBlockExplorerUrl,
      hasConfiguredEvmChains,
      trackEvent,
      createEventBuilder,
    ]);

    const allNonEvmChainsAreSolana = useMemo(
      () =>
        configuredNonEVMChainIds.every((chain) =>
          chain.toLowerCase().startsWith('solana:'),
        ),
      [configuredNonEVMChainIds],
    );

    const nonEvmExplorerChainId = useMemo(() => {
      if (configuredNonEVMChainIds.length) return configuredNonEVMChainIds[0];
      if (chainId?.includes(':')) return chainId;
      return undefined;
    }, [configuredNonEVMChainIds, chainId]);

    const nonEvmExplorerUrl = useMemo(() => {
      if (!selectedAccountGroupSolanaAddress || !nonEvmExplorerChainId)
        return '';
      return getAddressUrl(
        selectedAccountGroupSolanaAddress,
        nonEvmExplorerChainId as SupportedCaipChainId,
      );
    }, [nonEvmExplorerChainId, selectedAccountGroupSolanaAddress]);

    const showNonEvmExplorerLink =
      showNonEvmFooter &&
      allNonEvmChainsAreSolana &&
      Boolean(nonEvmExplorerUrl);

    const onViewNonEvmExplorer = useCallback(() => {
      if (!nonEvmExplorerUrl) return;
      trackBlockExplorerLinkClicked(trackEvent, createEventBuilder, {
        location: 'activity_tab',
        text: getBlockExplorerTrackingText(nonEvmExplorerUrl),
        url: nonEvmExplorerUrl,
      });
      navigation.navigate('Webview', {
        screen: 'SimpleWebview',
        params: { url: nonEvmExplorerUrl },
      });
    }, [navigation, nonEvmExplorerUrl, trackEvent, createEventBuilder]);

    const perpsRelevantForFilter =
      typeFilter === undefined ||
      typeFilter === ActivityTypeFilter.All ||
      typeFilter === ActivityTypeFilter.Perps;
    const predictRelevantForFilter =
      typeFilter === undefined ||
      typeFilter === ActivityTypeFilter.All ||
      typeFilter === ActivityTypeFilter.Predictions;

    const isFetchingMoreActivity =
      isFetchingNextPage ||
      (isPerpsEnabled &&
        perpsRelevantForFilter &&
        Boolean(perps.isFetchingMore)) ||
      (isPredictEnabled &&
        predictRelevantForFilter &&
        Boolean(predictSource.isFetchingMore));

    const footerComponent = useMemo(() => {
      if (isFetchingMoreActivity) {
        return (
          <View
            className="items-center justify-center py-4"
            testID={ActivityListSelectorsIDs.LOAD_MORE_INDICATOR}
          >
            <ActivityIndicator />
          </View>
        );
      }

      if (showEvmFooter) {
        return (
          <TransactionsFooter
            chainId={configuredEVMChainIds[0]}
            providerType={configBlockExplorerUrl ? providerType : undefined}
            rpcBlockExplorer={blockExplorerUrl}
            onViewBlockExplorer={onViewBlockExplorer}
          />
        );
      }

      if (showNonEvmFooter) {
        return (
          <MultichainTransactionsFooter
            url={nonEvmExplorerUrl}
            hasTransactions={
              (unifiedTransactionSource.nonEvmItems?.length ?? 0) > 0
            }
            showDisclaimer
            showExplorerLink={showNonEvmExplorerLink}
            onViewMore={onViewNonEvmExplorer}
          />
        );
      }

      return null;
    }, [
      configuredEVMChainIds,
      unifiedTransactionSource.nonEvmItems?.length,
      onViewBlockExplorer,
      onViewNonEvmExplorer,
      providerType,
      blockExplorerUrl,
      nonEvmExplorerUrl,
      showEvmFooter,
      isFetchingMoreActivity,
      showNonEvmExplorerLink,
      showNonEvmFooter,
      configBlockExplorerUrl,
    ]);

    const [refreshing, setRefreshing] = useState(false);
    const {
      speedUpIsOpen,
      cancelIsOpen,
      confirmDisabled,
      existingTx,
      onSpeedUpAction,
      onCancelAction,
      onSpeedUpCancelCompleted,
      speedUpTransaction,
      cancelTransaction,
      signQRTransaction,
      signLedgerTransaction,
      cancelUnsignedQRTransaction,
    } = useUnifiedTxActions();

    const perpsRefetch = perps.refetch;
    const predictRefetch = predictSource.refetch;
    const limitOrdersRefetch = filledLimitOrders.refetch;
    const onRefresh = useCallback(async () => {
      setRefreshing(true);
      try {
        await Promise.all([
          refetch(),
          perpsRefetch?.(),
          predictRefetch?.(),
          // `refetch` ignores `enabled`, so only refresh while the filter shows it.
          isLimitOrdersFilter ? limitOrdersRefetch() : undefined,
        ]);
      } finally {
        setRefreshing(false);
      }
    }, [
      refetch,
      perpsRefetch,
      predictRefetch,
      isLimitOrdersFilter,
      limitOrdersRefetch,
    ]);

    const handleActivityItemPress = useCallback(
      async (item: ActivityListItem) => {
        // Ramp rows own their redesign gate: flag ON → ActivityDetails /
        // TemplateLoader; flag OFF → OrdersList destinations. Kept ahead of the
        // shared redesign early-return so CREATED deposits always resume buy and
        // flag-OFF never accidentally hits ActivityDetails.
        // Sell/offramp always uses legacy OrderDetails — that screen owns the
        // Continue → Send Transaction flow which ActivityDetails does not.
        if (item.type === 'buy' || item.type === 'sell') {
          const hash = item.hash?.toLowerCase();
          const rawOrder:
            | FiatOrder
            | (typeof v2RampsOrders)[number]
            | undefined =
            (legacyFiatOrders as FiatOrder[]).find(
              (o) =>
                // Sell orders key their on-chain hash under sellTxHash, not txHash.
                // Check every candidate because placeholders such as `0x` are
                // truthy but are rejected by the activity mapper.
                o.sellTxHash?.toLowerCase() === hash ||
                o.txHash?.toLowerCase() === hash ||
                o.id?.toLowerCase() === hash,
            ) ??
            v2RampsOrders.find(
              (o) =>
                o.txHash?.toLowerCase() === hash ||
                o.id?.toLowerCase() === hash,
            );

          if (rawOrder) {
            if (resolveRampOrderTarget(rawOrder) === 'deposit-resume-buy') {
              void goToBuy(undefined, {
                surface: RAMPS_BUY_CUF_SURFACE.ACTIVITY,
              });
              return;
            }

            if (item.type === 'sell') {
              navigateToRampOrderTarget({
                data: rawOrder,
                navigation,
                goToBuy,
              });
              return;
            }
          }

          const detailsRoute = getActivityDetailsRoute(item);
          if (detailsRoute) {
            navigation.navigate(Routes.ACTIVITY_DETAILS, detailsRoute);
          }
          return;
        }

        const detailsRoute = getActivityDetailsRoute(item);
        if (detailsRoute) {
          navigation.navigate(Routes.ACTIVITY_DETAILS, detailsRoute);
        }
      },
      [goToBuy, legacyFiatOrders, navigation, v2RampsOrders],
    );

    // Index of the last API-confirmed EVM item — used to trigger pagination.
    const lastConfirmedEvmIndex = useMemo(
      () =>
        getLastEvmItemIndex(
          groupedData,
          unifiedTransactionSource.confirmedEvmItems,
        ),
      [groupedData, unifiedTransactionSource.confirmedEvmItems],
    );

    const lastConfirmedEvmKey =
      lastConfirmedEvmIndex >= 0
        ? generateGroupedKey(groupedData[lastConfirmedEvmIndex])
        : undefined;

    const onViewableItemsChanged = useCallback(
      ({
        viewableItems,
      }: {
        viewableItems: ViewToken<GroupedActivityListItem>[];
      }) => {
        const maxVisibleIndex = viewableItems.reduce(
          (max, { index }) =>
            typeof index === 'number' && index > max ? index : max,
          -1,
        );
        if (maxVisibleIndex < 0) return;

        // EVM (API) pagination — prefetch when nearing the last confirmed EVM row.
        if (
          hasNextPage &&
          !isFetchingNextPage &&
          lastConfirmedEvmKey &&
          lastConfirmedEvmIndex >= 0 &&
          maxVisibleIndex >=
            Math.max(lastConfirmedEvmIndex - confirmedEvmOverscan, 0)
        ) {
          void fetchNextPage();
        }

        // Domain sources interleave with EVM by time, so the trigger is nearing
        // the bottom of the whole list. Each source guards its own in-flight
        // state, so a redundant call here is a no-op.
        const isNearListBottom =
          maxVisibleIndex >=
          Math.max(groupedData.length - 1 - confirmedEvmOverscan, 0);
        if (!isNearListBottom) return;

        if (
          isPerpsEnabled &&
          perpsRelevantForFilter &&
          perps.hasMore &&
          !perps.isFetchingMore
        ) {
          void perps.loadMore();
        }
        if (
          isPredictEnabled &&
          predictRelevantForFilter &&
          predictSource.hasMore &&
          !predictSource.isFetchingMore
        ) {
          predictSource.loadMore?.();
        }
      },
      [
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
        lastConfirmedEvmIndex,
        lastConfirmedEvmKey,
        groupedData.length,
        isPerpsEnabled,
        perpsRelevantForFilter,
        perps,
        isPredictEnabled,
        predictRelevantForFilter,
        predictSource,
      ],
    );

    const listRef = useRef<FlashListRef<GroupedActivityListItem>>(null);

    const { bottom: bottomInset } = useSafeAreaInsets();
    const tabBarHeight = useContext(BottomTabBarHeightContext);
    const floatingTabBarInset = useFloatingTabBarInset();
    const listContentStyle = useMemo(
      () => ({
        paddingTop: contentTopInset,
        paddingBottom: floatingTabBarInset || (tabBarHeight ? 0 : bottomInset),
      }),
      [contentTopInset, floatingTabBarInset, tabBarHeight, bottomInset],
    );

    const isPerpsLoading = perps.isLoading;
    const isPredictLoading =
      shouldMountPredictSource && predictSource.isLoading;
    const isRelevantActivityLoading = (() => {
      switch (typeFilter) {
        case ActivityTypeFilter.Perps:
          return isPerpsLoading;
        case ActivityTypeFilter.Predictions:
          return isPredictLoading;
        case ActivityTypeFilter.LimitOrders:
          return filledLimitOrders.isLoading;
        // No filter / "All" depends on every source; the remaining filters
        // (Transactions, Buy/Sell, Money, …) are EVM-backed.
        case undefined:
        case ActivityTypeFilter.All:
          return isInitialLoading || isPerpsLoading || isPredictLoading;
        default:
          return isInitialLoading;
      }
    })();

    const isDomainFilter =
      typeFilter === ActivityTypeFilter.Perps ||
      typeFilter === ActivityTypeFilter.Predictions ||
      isLimitOrdersFilter;

    const { handleScroll } = useTransactionAutoScroll(data, listRef, {
      enabled: !isDomainFilter && !isRelevantActivityLoading,
      keyExtractor: (item) =>
        item.hash ?? `${item.chainId}-${item.timestamp}-${item.type}`,
    });

    const limitOrdersListRef =
      useRef<FlashListRef<FilledLimitOrderListItem>>(null);

    useImperativeHandle(
      ref,
      () => ({
        scrollToTop: () => {
          listRef.current?.scrollToOffset({ offset: 0, animated: true });
          limitOrdersListRef.current?.scrollToOffset({
            offset: 0,
            animated: true,
          });
        },
      }),
      [],
    );

    const internalScrollY = useSharedValue(0);
    const internalScrollYRef = useRef(internalScrollY);
    internalScrollYRef.current = internalScrollY;

    // Reset to the top whenever the filter changes — the list contents are
    // different, so keeping the prior scroll depth is disorienting. (Don't rely
    // on useTransactionAutoScroll's "new item" heuristic, which fires
    // inconsistently across filter switches.)
    //
    // This is the reset the list used to get from a `key` on the FlashList. The
    // `key` reset the offset too, but it also tore down and rebuilt every
    // mounted cell on each filter change. `networkFilterKey` collapses the
    // array to its content, so a new array identity with the same ids is not a
    // filter change.
    const networkFilterKey = networkFilter?.join(',') ?? '';
    const isInitialFilterRender = useRef(true);
    useEffect(() => {
      if (isInitialFilterRender.current) {
        isInitialFilterRender.current = false;
        return;
      }
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
      limitOrdersListRef.current?.scrollToOffset({
        offset: 0,
        animated: false,
      });

      internalScrollYRef.current.value = 0;
      if (scrollY) {
        scrollY.value = 0;
      }
    }, [typeFilter, networkFilterKey, subFilterKinds, scrollY]);

    const runAutoScroll = useCallback(() => {
      handleScroll();
    }, [handleScroll]);

    const scrollHandler = useAnimatedScrollHandler({
      onScroll: (event) => {
        internalScrollY.value = event.contentOffset.y;
        if (scrollY) {
          scrollY.value = event.contentOffset.y;
        }
        runOnJS(runAutoScroll)();
      },
    });

    const perpsSubFilterActive =
      typeFilter === ActivityTypeFilter.Perps &&
      Boolean(subFilterKinds) &&
      isPerpsEnabled &&
      perps.items.length > 0;

    const perpsHistoryWarnings = useMemo(() => {
      if (
        typeFilter !== ActivityTypeFilter.Perps ||
        isRelevantActivityLoading
      ) {
        return [];
      }

      const providers = new Set(
        perps.historyFailures
          ?.filter(
            ({ source }) =>
              !subFilterKinds ||
              PERPS_HISTORY_SOURCE_KINDS[source].some((kind) =>
                subFilterKinds.has(kind),
              ),
          )
          .map(({ providerId }) => providerId),
      );
      if (perps.error) {
        providers.add(undefined);
      }
      return [...providers].map((providerId) => ({
        key: providerId ?? 'perps-history',
        title: providerId
          ? strings('activity_view.perps_venue_unavailable', {
              venue: PROVIDER_DISPLAY_INFO[providerId].name,
            })
          : strings('activity_view.perps_history_unavailable'),
      }));
    }, [
      isRelevantActivityLoading,
      perps.error,
      perps.historyFailures,
      subFilterKinds,
      typeFilter,
    ]);

    const announcedPerpsWarnings = useRef(new Set<string>());
    useEffect(() => {
      if (!isFocused) {
        return;
      }

      const newTitles = perpsHistoryWarnings
        .filter(({ key }) => !announcedPerpsWarnings.current.has(key))
        .map(({ title }) => title);
      announcedPerpsWarnings.current = new Set(
        perpsHistoryWarnings.map(({ key }) => key),
      );

      if (newTitles.length > 0) {
        // Announce together so one venue warning doesn't interrupt another.
        AccessibilityInfo.announceForAccessibility(newTitles.join(' '));
      }
    }, [isFocused, perpsHistoryWarnings]);

    const activityListHeader = perpsHistoryWarnings.length ? (
      <>
        {header}
        {perpsHistoryWarnings.map(({ key, title }) => (
          <Box key={key} className="px-4 py-2" accessible={false}>
            <Banner
              variant={BannerVariant.Alert}
              severity={BannerAlertSeverity.Warning}
              title={title}
            />
          </Box>
        ))}
      </>
    ) : (
      header
    );

    const renderEmptyList = () => (
      <View style={styles.emptyList}>
        <ActivityEmptyState
          typeFilter={typeFilter ?? ActivityTypeFilter.All}
          perpsSubFilterActive={perpsSubFilterActive}
          networkFilter={networkFilter}
        />
      </View>
    );

    const renderInitialLoading = () => (
      <View style={styles.emptyList}>
        <ActivityIndicator
          color={colors.icon.default}
          testID={ActivityListSelectorsIDs.LOADING_INDICATOR}
        />
      </View>
    );

    const shouldShowTransactionList =
      !isRelevantActivityLoading && data.length > 0;
    const items = shouldShowTransactionList ? groupedData : [];

    const haveRelevantSourcesReported = (() => {
      switch (typeFilter) {
        case ActivityTypeFilter.Perps:
          return true;
        case ActivityTypeFilter.Predictions:
          return !isPredictEnabled || shouldMountPredictSource;
        case undefined:
        case ActivityTypeFilter.All:
          return !isPredictEnabled || shouldMountPredictSource;
        default:
          return true;
      }
    })();

    const limitOrders = isRelevantActivityLoading
      ? NO_LIMIT_ORDERS
      : filledLimitOrders.orders;

    useActivityScreenViewed({
      enabled: trackScreenViewed,
      isSettled: !isRelevantActivityLoading && haveRelevantSourcesReported,
      isEmpty: isLimitOrdersFilter
        ? limitOrders.length === 0
        : !shouldShowTransactionList,
      pendingCount: pendingActivityCount,
      typeFilter,
      networkFilter,
      entryPoint,
    });

    const renderItem = ({
      item: groupedItem,
      index,
    }: {
      item: GroupedActivityListItem;
      index: number;
    }) => {
      if (groupedItem.type === 'pending-header') {
        return (
          <ActivityListDateHeader label={strings('transaction.pending')} />
        );
      }

      if (groupedItem.type === 'date-header') {
        return <ActivityListDateHeader timestamp={groupedItem.date} />;
      }

      const { item } = groupedItem;

      const bridgeHistoryItem = getBridgeHistoryItemByHash(item.hash);

      return (
        <ActivityListItemRow
          bridgeHistoryItem={bridgeHistoryItem}
          item={item}
          index={index}
          onPress={handleActivityItemPress}
          isQRHardwareAccount={isQRHardwareAccount}
          isLedgerAccount={isLedgerAccount}
          onSpeedUpAction={onSpeedUpAction}
          onCancelAction={onCancelAction}
          signQRTransaction={signQRTransaction}
          signLedgerTransaction={signLedgerTransaction}
          cancelUnsignedQRTransaction={cancelUnsignedQRTransaction}
        />
      );
    };

    return (
      <PriceChartProvider>
        <View style={styles.container}>
          <PriceChartContext.Consumer>
            {({ isChartBeingTouched }) => (
              <PullToRefresh
                refreshing={refreshing}
                onRefresh={onRefresh}
                scrollY={internalScrollY}
                indicatorTopInset={contentTopInset}
                refreshControlTopInset={contentTopInset}
              >
                {({ scrollProps, refreshControl, renderScrollComponent }) =>
                  isLimitOrdersFilter ? (
                    <View collapsable={false} style={baseStyles.flexGrow}>
                      <FilledLimitOrdersList
                        ref={limitOrdersListRef}
                        orders={limitOrders}
                        ListHeaderComponent={header}
                        ListEmptyComponent={
                          isRelevantActivityLoading
                            ? renderInitialLoading
                            : renderEmptyList
                        }
                        ListFooterComponent={
                          filledLimitOrders.isFetchingNextPage ? (
                            <View
                              className="items-center justify-center py-4"
                              testID={
                                ActivityListSelectorsIDs.LOAD_MORE_INDICATOR
                              }
                            >
                              <ActivityIndicator />
                            </View>
                          ) : null
                        }
                        onEndReached={filledLimitOrders.fetchNextPage}
                        style={baseStyles.flexGrow}
                        contentContainerStyle={listContentStyle}
                        {...scrollProps}
                        renderScrollComponent={renderScrollComponent}
                        refreshControl={refreshControl}
                        onScroll={scrollHandler}
                      />
                    </View>
                  ) : (
                    <AnimatedFlashList
                      ref={listRef}
                      data={items}
                      testID={ActivityListSelectorsIDs.CONTAINER}
                      renderItem={renderItem}
                      keyExtractor={generateGroupedKey}
                      getItemType={getGroupedItemType}
                      ListHeaderComponent={activityListHeader}
                      ListEmptyComponent={
                        isRelevantActivityLoading
                          ? renderInitialLoading
                          : perpsHistoryWarnings.length === 0
                            ? renderEmptyList
                            : undefined
                      }
                      ListFooterComponent={footerComponent}
                      maintainVisibleContentPosition={{
                        autoscrollToTopThreshold: 100,
                      }}
                      style={baseStyles.flexGrow}
                      contentContainerStyle={listContentStyle}
                      {...scrollProps}
                      renderScrollComponent={renderScrollComponent}
                      refreshControl={refreshControl}
                      onScroll={scrollHandler}
                      onViewableItemsChanged={onViewableItemsChanged}
                      viewabilityConfig={visibilityConfig}
                      scrollEventThrottle={16}
                      scrollEnabled={!isChartBeingTouched}
                    />
                  )
                }
              </PullToRefresh>
            )}
          </PriceChartContext.Consumer>
          {/* Speed up / Cancel modals */}
          <CancelSpeedupModal
            isVisible={speedUpIsOpen || cancelIsOpen}
            isCancel={cancelIsOpen}
            tx={existingTx}
            onConfirm={cancelIsOpen ? cancelTransaction : speedUpTransaction}
            onClose={onSpeedUpCancelCompleted}
            confirmDisabled={confirmDisabled}
          />
        </View>
      </PriceChartProvider>
    );
  },
);

ActivityList.displayName = 'ActivityList';

export default ActivityList;
