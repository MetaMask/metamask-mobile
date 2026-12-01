import React, { useMemo } from 'react';
import { View, NativeSyntheticEvent, NativeScrollEvent } from 'react-native';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { CaipChainId, Transaction } from '@metamask/keyring-api';
import type { TransactionMeta } from '@metamask/transaction-controller';
import { PullToRefresh } from '../../../component-library/components-temp/PullToRefresh';
import { strings } from '../../../../locales/i18n';
import { baseStyles } from '../../../styles/common';
import { getAddressUrl } from '../../../core/Multichain/utils';
import { getBlockExplorerName } from '../../../util/networks';
import { useAnalytics } from '../../hooks/useAnalytics/useAnalytics';
import { trackBlockExplorerLinkClicked } from '../../../util/analytics/externalLinkTracking';
import { selectNonEvmTransactions } from '../../../selectors/multichain/multichain';
import { selectSelectedInternalAccountFormattedAddress } from '../../../selectors/accountsController';
import styles from './MultichainTransactionsView.styles';
import { useBridgeHistoryItemBySrcTxHash } from '../../UI/Bridge/hooks/useBridgeHistoryItemBySrcTxHash';
import MultichainTransactionsFooter from './MultichainTransactionsFooter';
import PriceChartContext, {
  PriceChartProvider,
} from '../../UI/AssetOverview/PriceChart/PriceChart.context';
import { isCrossChain } from '@metamask/bridge-controller';
import { KnownCaipNamespace, parseCaipChainId } from '@metamask/utils';
import { SupportedCaipChainId } from '@metamask/multichain-network-controller';
import { TabEmptyState } from '../../../component-library/components-temp/TabEmptyState';
import { TransactionDetailLocation } from '../../../core/Analytics/events/transactions';
import { useMultichainActivityMaliciousTokenKeys } from '../../hooks/useMultichainActivityMaliciousTokenKeys/useMultichainActivityMaliciousTokenKeys';
import { filterMultichainTransactionsExcludingMaliciousTokenActivity } from '../../../util/multichain/multichainTransactionTokenScan';
import { mapKeyringTransaction } from '@metamask/client-utils';
import {
  classifyKeyringStakingActivity,
  getGroupedActivityListItemKey,
  groupActivityListItems,
  type ActivityListItem,
  type GroupedActivityListItem,
} from '../../../util/activity-adapters';
import ActivityListDateHeader from '../../UI/ActivityListItemRow/ActivityListDateHeader';
import { ActivityListItemRow } from '../../UI/ActivityListItemRow/ActivityListItemRow';
import { Box } from '@metamask/design-system-react-native';
import { selectBridgeHistoryForAccount } from '../../../selectors/bridgeStatusController';
import { findBridgeHistoryItem } from '../../../util/bridge/findBridgeHistoryItem';
import { handleUnifiedSwapsTxHistoryItemClick } from '../../UI/Bridge/utils/transaction-history';
/* eslint-disable import-x/no-restricted-paths -- TODO(ADR-0020): shared activity-details routing; route-isolation backlog */
import { getActivityDetailsRoute } from '../ActivityList/getActivityDetailsRoute';
import { applyBridgeQuote } from '../ActivityList/helpers/apply-bridge-quote';
/* eslint-enable import-x/no-restricted-paths */
import Routes from '../../../constants/navigation/Routes';
import { mapTransactionToActivityItem } from '../../UI/Transactions/AssetDetailsActivityListItem.utils';
import MultichainAssetDetailsActivityListItem from './MultichainAssetDetailsActivityListItem';

interface MultichainTransactionsViewProps {
  /**
   * Override transactions instead of using selector
   */
  transactions?: Transaction[];
  /**
   * Optional header component
   */
  header?: React.ReactElement;
  /**
   * Override navigation instance
   */
  navigation?: AppNavigationProp;
  /**
   * Override selected address
   */
  selectedAddress?: string;
  /**
   * Chain ID for block explorer links
   */
  chainId: SupportedCaipChainId;
  /**
   * Enable refresh functionality
   */
  enableRefresh?: boolean;
  /**
   * Custom empty message
   */
  emptyMessage?: string;
  /**
   * Show disclaimer footer
   */
  showDisclaimer?: boolean;
  /**
   * Scroll event handler
   */
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /**
   * Location context for analytics tracking (home or asset_details)
   */
  location?: TransactionDetailLocation;
  /**
   * EVM bridge transactions
   */
  bridgeArrivalTransactions?: TransactionMeta[];
  /**
   * Bottom padding for the list, e.g. to clear a footer floating over it
   */
  contentBottomInset?: number;
  /** Moves the pull-to-refresh spinner down, e.g. below a floating header. */
  refreshControlOffset?: number;
}

const getMultichainTransactionItemType = (
  item: GroupedActivityListItem,
  bridgeHistoryItemsBySrcTxHash: Readonly<Record<string, unknown>>,
) => {
  if (item.type === 'pending-header' || item.type === 'date-header') {
    return item.type;
  }

  const { hash } = item.item;

  return hash && bridgeHistoryItemsBySrcTxHash[hash]
    ? 'bridge-activity'
    : 'activity-item';
};

const MultichainTransactionsView = ({
  transactions,
  header,
  navigation,
  selectedAddress,
  chainId,
  enableRefresh = false,
  emptyMessage,
  showDisclaimer = false,
  onScroll,
  location,
  bridgeArrivalTransactions,
  contentBottomInset,
  refreshControlOffset,
}: MultichainTransactionsViewProps) => {
  const style = styles();
  const defaultNavigation = useNavigation<AppNavigationProp>();
  const nav = navigation ?? defaultNavigation;
  const { trackEvent, createEventBuilder } = useAnalytics();
  const { namespace } = parseCaipChainId(chainId as CaipChainId);
  const isBitcoinNetwork = namespace === KnownCaipNamespace.Bip122;

  const defaultSelectedAddress = useSelector(
    selectSelectedInternalAccountFormattedAddress,
  );
  const address = selectedAddress ?? defaultSelectedAddress;

  const nonEvmTransactions = useSelector(selectNonEvmTransactions);

  const txList = useMemo(
    () => transactions ?? nonEvmTransactions?.transactions,
    [transactions, nonEvmTransactions],
  );

  const { maliciousTokenKeys } = useMultichainActivityMaliciousTokenKeys(
    txList ?? [],
  );

  const visibleMultichainTransactions = useMemo(
    () =>
      filterMultichainTransactionsExcludingMaliciousTokenActivity(
        txList ?? [],
        maliciousTokenKeys,
      ),
    [txList, maliciousTokenKeys],
  );

  const { bridgeHistoryItemsBySrcTxHash, bridgeHistoryItemsByDestTxHash } =
    useBridgeHistoryItemBySrcTxHash();
  const bridgeHistory = useSelector(selectBridgeHistoryForAccount);
  const {
    bridgeArrivalItems,
    arrivalDestTxHashes,
    bridgeTransactionByActivityItem,
  } = useMemo(() => {
    const items: ActivityListItem[] = [];
    const destTxHashes = new Set<string>();
    const sourceTransactions = new WeakMap<ActivityListItem, TransactionMeta>();

    for (const tx of bridgeArrivalTransactions ?? []) {
      const bridgeHistoryItem = findBridgeHistoryItem({
        bridgeHistory,
        transactionMetaId: tx.id,
        // eslint-disable-next-line @typescript-eslint/no-deprecated -- Older persisted bridge history can still be keyed by actionId.
        transactionActionId: tx.actionId,
        transactionHash: tx.hash,
      });

      const destTxHash = bridgeHistoryItem?.status?.destChain?.txHash;
      if (destTxHash) {
        destTxHashes.add(destTxHash.toLowerCase());
      }

      const activityItem = mapTransactionToActivityItem({
        transaction: tx,
        currentChainId: tx.chainId,
        bridgeHistoryItem,
      });
      items.push(activityItem);
      sourceTransactions.set(activityItem, tx);
    }

    return {
      bridgeArrivalItems: items,
      arrivalDestTxHashes: destTxHashes,
      bridgeTransactionByActivityItem: sourceTransactions,
    };
  }, [bridgeArrivalTransactions, bridgeHistory]);

  const { activityListData, transactionByActivityItem } = useMemo(() => {
    const sourceTransactions = new WeakMap<ActivityListItem, Transaction>();

    const activityItems = visibleMultichainTransactions
      .filter(
        (transaction) =>
          !arrivalDestTxHashes.has(transaction.id?.toLowerCase()),
      )
      .map((transaction) => {
        let activity = classifyKeyringStakingActivity(
          transaction,
          mapKeyringTransaction({
            transaction: {
              ...transaction,
              chain: transaction.chain ?? chainId,
              fees: transaction.fees ?? [],
            },
            subjectAddress: address,
          }) as ActivityListItem,
        );
        const bridgeHistoryItem =
          bridgeHistoryItemsBySrcTxHash[transaction.id] ??
          bridgeHistoryItemsByDestTxHash[transaction.id];
        const quote = bridgeHistoryItem?.quote;

        if (quote && isCrossChain(quote.srcChainId, quote.destChainId)) {
          activity = applyBridgeQuote(activity, bridgeHistoryItem, address);
        }

        sourceTransactions.set(activity, transaction);
        return activity;
      });

    return {
      activityListData: groupActivityListItems([
        ...bridgeArrivalItems,
        ...activityItems,
      ]),
      transactionByActivityItem: sourceTransactions,
    };
  }, [
    address,
    arrivalDestTxHashes,
    bridgeArrivalItems,
    bridgeHistoryItemsByDestTxHash,
    bridgeHistoryItemsBySrcTxHash,
    chainId,
    visibleMultichainTransactions,
  ]);

  const handleBridgeArrivalPress = React.useCallback(
    (item: ActivityListItem) => {
      const detailsRoute = getActivityDetailsRoute(item);
      if (detailsRoute) {
        nav.navigate(Routes.ACTIVITY_DETAILS, detailsRoute);
        return;
      }

      const evmTxMeta = bridgeTransactionByActivityItem.get(item);

      if (!evmTxMeta) {
        return;
      }

      handleUnifiedSwapsTxHistoryItemClick({
        navigation: nav,
        evmTxMeta,
        bridgeTxHistoryItem: findBridgeHistoryItem({
          bridgeHistory,
          transactionMetaId: evmTxMeta.id,
          // eslint-disable-next-line @typescript-eslint/no-deprecated -- Older persisted bridge history can still be keyed by actionId.
          transactionActionId: evmTxMeta.actionId,
          transactionHash: evmTxMeta.hash,
        }),
      });
    },
    [bridgeHistory, bridgeTransactionByActivityItem, nav],
  );

  const [refreshing, setRefreshing] = React.useState(false);

  const onRefresh = React.useCallback(async () => {
    if (!enableRefresh) return;
    setRefreshing(true);
    setRefreshing(false);
  }, [enableRefresh]);

  const renderEmptyList = () => (
    <View style={style.emptyContainer}>
      <TabEmptyState
        description={emptyMessage ?? strings('wallet.no_transactions')}
      />
    </View>
  );

  const url = getAddressUrl(address ?? '', chainId as CaipChainId);

  const footer = (
    <MultichainTransactionsFooter
      url={url}
      hasTransactions={(visibleMultichainTransactions?.length ?? 0) > 0}
      showDisclaimer={showDisclaimer}
      showExplorerLink={!isBitcoinNetwork}
      onViewMore={() => {
        if (!url) {
          return;
        }
        trackBlockExplorerLinkClicked(trackEvent, createEventBuilder, {
          location: 'multichain_activity_tab',
          text: `${strings('transactions.view_full_history_on')} ${getBlockExplorerName(url)}`,
          url,
        });
        nav.navigate('Webview', {
          screen: 'SimpleWebview',
          params: { url },
        });
      }}
    />
  );

  const renderGroupedActivityItem = ({
    item,
    index,
  }: {
    item: GroupedActivityListItem;
    index: number;
  }) => {
    if (item.type === 'pending-header') {
      return <ActivityListDateHeader label={strings('transaction.pending')} />;
    }

    if (item.type === 'date-header') {
      return <ActivityListDateHeader timestamp={item.date} />;
    }

    if (bridgeTransactionByActivityItem.has(item.item)) {
      return (
        <Box twClassName="px-4">
          <ActivityListItemRow
            item={item.item}
            index={index}
            onPress={handleBridgeArrivalPress}
          />
        </Box>
      );
    }

    const srcTxHash = item.item.hash;
    return (
      <MultichainAssetDetailsActivityListItem
        item={item.item}
        transaction={transactionByActivityItem.get(item.item)}
        bridgeHistoryItem={
          srcTxHash
            ? (bridgeHistoryItemsBySrcTxHash[srcTxHash] ??
              bridgeHistoryItemsByDestTxHash[srcTxHash])
            : undefined
        }
        navigation={nav}
        index={index}
        chainId={chainId}
        location={location}
      />
    );
  };

  return (
    <PriceChartProvider>
      <View style={style.wrapper}>
        <PriceChartContext.Consumer>
          {({ isChartBeingTouched }) => {
            const listContentStyle = [
              style.listContentContainer,
              contentBottomInset !== undefined && {
                paddingBottom: contentBottomInset,
              },
            ];

            if (!enableRefresh) {
              return (
                <FlashList
                  data={activityListData}
                  renderItem={renderGroupedActivityItem}
                  keyExtractor={getGroupedActivityListItemKey}
                  getItemType={(item) =>
                    getMultichainTransactionItemType(
                      item,
                      bridgeHistoryItemsBySrcTxHash,
                    )
                  }
                  ListHeaderComponent={header}
                  ListEmptyComponent={renderEmptyList}
                  ListFooterComponent={footer}
                  style={baseStyles.flexGrow}
                  contentContainerStyle={listContentStyle}
                  onScroll={onScroll}
                  scrollEnabled={!isChartBeingTouched}
                  showsVerticalScrollIndicator={false}
                />
              );
            }

            return (
              <PullToRefresh
                refreshing={refreshing}
                onRefresh={onRefresh}
                indicatorTopInset={refreshControlOffset}
                refreshControlTopInset={refreshControlOffset}
                onScroll={onScroll}
              >
                {({ scrollProps, refreshControl, renderScrollComponent }) => (
                  <FlashList
                    data={activityListData}
                    renderItem={renderGroupedActivityItem}
                    keyExtractor={getGroupedActivityListItemKey}
                    getItemType={(item) =>
                      getMultichainTransactionItemType(
                        item,
                        bridgeHistoryItemsBySrcTxHash,
                      )
                    }
                    ListHeaderComponent={header}
                    ListEmptyComponent={renderEmptyList}
                    ListFooterComponent={footer}
                    style={baseStyles.flexGrow}
                    contentContainerStyle={listContentStyle}
                    {...scrollProps}
                    renderScrollComponent={renderScrollComponent}
                    refreshControl={refreshControl}
                    scrollEnabled={!isChartBeingTouched}
                    showsVerticalScrollIndicator={false}
                  />
                )}
              </PullToRefresh>
            );
          }}
        </PriceChartContext.Consumer>
      </View>
    </PriceChartProvider>
  );
};

export default MultichainTransactionsView;
