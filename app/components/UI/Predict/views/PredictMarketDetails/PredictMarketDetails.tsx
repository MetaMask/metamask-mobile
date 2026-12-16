import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { PullToRefreshScrollView } from '../../../../../component-library/components-temp/PullToRefresh';
import { SafeAreaView } from 'react-native-safe-area-context';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import { TraceName } from '../../../../../util/trace';
import { rethrowDeferredError } from '../../../../../util/rethrowDeferredError';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { PredictNavigationParamList } from '../../types/navigation';
import { PredictEventValues } from '../../constants/eventNames';
import { usePredictMeasurement } from '../../hooks/usePredictMeasurement';
import Engine from '../../../../../core/Engine';
import { PredictMarketDetailsSelectorsIDs } from '../../Predict.testIds';
import {
  Box,
  BoxFlexDirection,
  BoxAlignItems,
  BoxJustifyContent,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import PredictDetailsChart from '../../components/PredictDetailsChart/PredictDetailsChart';

import { usePredictMarket } from '../../hooks/usePredictMarket';
import {
  OPEN_PREDICT_OUTCOME_STATUS,
  PredictMarketStatus,
  PredictOutcomeToken,
} from '../../types';
import { usePredictPositions } from '../../hooks/usePredictPositions';
import { usePredictClaim } from '../../hooks/usePredictClaim';
import { usePredictActionGuard } from '../../hooks/usePredictActionGuard';
import { useCurrentPredictMarketFromSeries } from '../../hooks/useCurrentPredictMarketFromSeries';
import PredictDetailsContentSkeleton from '../../components/PredictDetailsContentSkeleton';
import PredictGameDetailsContent from '../../components/PredictGameDetailsContent';
import PredictCryptoUpDownDetails from '../../components/PredictCryptoUpDownDetails';
import { isCryptoUpDown } from '../../utils/cryptoUpDown';
import { isActionableClaimablePosition } from '../../utils/positions';
import {
  selectPredictUpDownEnabledFlag,
  selectPredictFeeCollectionFlag,
  selectNonRegTimeSportsMarketTypes,
} from '../../selectors/featureFlags';
import PredictMarketDetailsStatus from './components/PredictMarketDetailsStatus';
import PredictMarketDetailsHeader from './components/PredictMarketDetailsHeader';
import PredictMarketDetailsTabBar from './components/PredictMarketDetailsTabBar';
import PredictMarketDetailsActions from './components/PredictMarketDetailsActions';
import PredictMarketDetailsTabContent from './components/PredictMarketDetailsTabContent';
import { useChartData } from './hooks/useChartData';
import { useOutcomeResolution } from './hooks/useOutcomeResolution';
import { useOpenOutcomes } from './hooks/useOpenOutcomes';
import { useSelector } from 'react-redux';
import { usePredictPreviewSheet } from '../../contexts';
import PredictOffline from '../../components/PredictOffline';
import { useScreenTransitionComplete } from '../../../../hooks/useScreenTransitionComplete';

// Use theme tokens instead of hex values for multi-series charts

interface PredictMarketDetailsProps {}

type TabContentState = 'hidden' | 'skeleton' | 'content';

const getTabContentState = ({
  isLoading,
  isUnavailable,
  hasMarket,
  isReady,
}: {
  isLoading: boolean;
  isUnavailable: boolean;
  hasMarket: boolean;
  isReady: boolean;
}): TabContentState => {
  if (isLoading || isUnavailable || !hasMarket) {
    return 'hidden';
  }
  return isReady ? 'content' : 'skeleton';
};

const PredictMarketDetails: React.FC<PredictMarketDetailsProps> = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { openBuySheet, isBuySheetOpen } = usePredictPreviewSheet();
  const { claim, isClaimPending } = usePredictClaim();
  const route =
    useRoute<RouteProp<PredictNavigationParamList, 'PredictMarketDetails'>>();
  const tw = useTailwind();
  const [activeTab, setActiveTab] = useState<number | null>(null);
  const [userSelectedTab, setUserSelectedTab] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [isResolvedExpanded, setIsResolvedExpanded] = useState<boolean>(false);
  // Hold the tab content (outcome rows) out of the opening transition.
  const isDeferredReady = useScreenTransitionComplete();

  const upDownEnabled = useSelector(selectPredictUpDownEnabledFlag);
  const nonRegTimeSportsMarketTypes = useSelector(
    selectNonRegTimeSportsMarketTypes,
  );
  const {
    marketId,
    series,
    seriesId,
    seriesRecurrence,
    entryPoint,
    predictFeedTab,
    predictScreen,
    title,
    image,
    transactionActiveAbTests,
  } = route.params || {};
  const shouldResolveMarketFromSeries =
    !marketId && Boolean(series?.id ?? seriesId);
  const {
    market: currentSeriesMarket,
    marketId: currentSeriesMarketId,
    isLoading: isCurrentSeriesMarketLoading,
    isFetching: isCurrentSeriesMarketFetching,
    error: currentSeriesMarketError,
    refetch: refetchCurrentSeriesMarket,
  } = useCurrentPredictMarketFromSeries({
    series,
    seriesId,
    seriesRecurrence,
    enabled: shouldResolveMarketFromSeries,
  });
  const resolvedMarketId = marketId ?? currentSeriesMarketId;

  const { executeGuardedAction } = usePredictActionGuard({
    navigation,
  });

  const {
    data: marketData,
    isPending: isMarketPending,
    isFetching: isMarketFetching,
    error: marketError,
    refetch: refetchMarket,
  } = usePredictMarket({
    id: resolvedMarketId ?? '',
    enabled: Boolean(resolvedMarketId),
  });
  const market = marketData ?? currentSeriesMarket ?? null;
  const isResolvingMarketFromSeries =
    shouldResolveMarketFromSeries &&
    !resolvedMarketId &&
    isCurrentSeriesMarketLoading;
  const isResolvedMarketLoading =
    isMarketPending || isResolvingMarketFromSeries;
  const isResolvedMarketFetching =
    isMarketFetching || isCurrentSeriesMarketFetching;

  // Track screen load performance (market details + chart)
  usePredictMeasurement({
    traceName: TraceName.PredictMarketDetailsView,
    conditions: [!isResolvedMarketFetching, !!market, !isRefreshing],
    debugContext: {
      marketId: market?.id,
      hasMarket: !!market,
      loadingStates: {
        isMarketFetching: isResolvedMarketFetching,
        isRefreshing,
      },
    },
  });

  const isMarketUnresolved = !isResolvedMarketLoading && !resolvedMarketId;

  // calculate sticky header indices based on content structure
  const stickyHeaderIndices = useMemo(() => {
    if (isResolvedMarketLoading || isMarketUnresolved) {
      return [];
    }
    return [1];
  }, [isResolvedMarketLoading, isMarketUnresolved]);

  // active positions
  const {
    data: activePositions = [],
    isLoading: isActivePositionsLoading,
    refetch: refetchActivePositions,
  } = usePredictPositions({
    marketId: resolvedMarketId,
    childMarketIds: market?.childMarketIds,
    claimable: false,
    enabled: !isResolvedMarketLoading && Boolean(resolvedMarketId),
    livePriceUpdates: true,
  });

  // "claimable" positions
  const {
    data: claimablePositions = [],
    isLoading: isClaimablePositionsLoading,
    refetch: refetchClaimablePositions,
  } = usePredictPositions({
    marketId: resolvedMarketId,
    childMarketIds: market?.childMarketIds,
    claimable: true,
    enabled: !isResolvedMarketLoading && Boolean(resolvedMarketId),
  });

  const feeCollectionConfig = useSelector(selectPredictFeeCollectionFlag);
  const isFeeExemption =
    market?.tags?.some((slug) =>
      feeCollectionConfig.waiveList?.includes(slug),
    ) ?? false;

  // Tabs become ready when both market and positions queries have resolved
  const tabsReady = useMemo(
    () =>
      !isResolvedMarketLoading &&
      !isActivePositionsLoading &&
      !isClaimablePositionsLoading,
    [
      isResolvedMarketLoading,
      isActivePositionsLoading,
      isClaimablePositionsLoading,
    ],
  );

  const {
    winningOutcomeToken,
    losingOutcomeToken,
    resolutionStatus,
    winningOutcome,
    losingOutcome,
    hasAnyOutcomeToken,
    multipleOutcomes,
    singleOutcomeMarket,
    multipleOpenOutcomesPartiallyResolved,
  } = useOutcomeResolution({ market });

  const {
    chartOpenOutcomes,
    chartData,
    chartEmptyLabel,
    selectedTimeframe,
    handleTimeframeChange,
    isPriceHistoryFetching,
    refetchPriceHistory,
    timeframes,
  } = useChartData({ market, hasAnyOutcomeToken });

  // The game branch (PredictGameDetailsContent) does not consume openOutcomes /
  // yesPercentage and runs its own live price subscriptions internally. Keeping
  // this hook live for game markets only adds a redundant high-frequency price
  // subscription that re-renders this whole screen on every tick. The crypto
  // up/down branch (PredictCryptoUpDownDetails) also mounts its own
  // useOpenOutcomes for the selected market, so keeping this one live would
  // request the same token prices twice.
  const isCryptoUpDownDetail =
    upDownEnabled && market !== null && isCryptoUpDown(market);
  const shouldRefreshOpenOutcomePrices =
    market?.status === PredictMarketStatus.OPEN &&
    !isBuySheetOpen &&
    !market?.game &&
    !isCryptoUpDownDetail;

  const { closedOutcomes, openOutcomes } = useOpenOutcomes({
    market,
    enabled: shouldRefreshOpenOutcomePrices,
  });

  const handleBackPress = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      // If we can't go back, navigate to the main predict screen
      navigation.navigate(Routes.PREDICT.ROOT);
    }
  }, [navigation]);

  const handleBuyPress = useCallback(
    (token: PredictOutcomeToken, selectedMarket: typeof market = market) => {
      if (!selectedMarket) {
        return;
      }
      executeGuardedAction(
        () => {
          const selectedOpenOutcomes =
            selectedMarket.id === market?.id
              ? openOutcomes
              : selectedMarket.outcomes.filter(
                  (outcome) => outcome.status === OPEN_PREDICT_OUTCOME_STATUS,
                );
          const matchingOutcome =
            selectedMarket.outcomes.find((o) =>
              o.tokens.some((marketToken) => marketToken.id === token.id),
            ) ??
            selectedOpenOutcomes[0] ??
            selectedMarket.outcomes?.[0];
          openBuySheet({
            market: selectedMarket,
            outcome: matchingOutcome,
            outcomeToken: token,
            entryPoint:
              entryPoint ||
              PredictEventValues.ENTRY_POINT.PREDICT_MARKET_DETAILS,
            ...(predictFeedTab && { predictFeedTab }),
            ...(predictScreen && { predictScreen }),
            ...(transactionActiveAbTests?.length && {
              transactionActiveAbTests,
            }),
          });
        },
        {
          attemptedAction: PredictEventValues.ATTEMPTED_ACTION.PREDICT,
        },
      );
    },
    [
      executeGuardedAction,
      openOutcomes,
      market,
      openBuySheet,
      entryPoint,
      predictFeedTab,
      predictScreen,
      transactionActiveAbTests,
    ],
  );

  const handleClaimPress = useCallback(async () => {
    await executeGuardedAction(
      async () => {
        // Claims are aggregate (all claimable positions), so market_id/title are
        // intentionally omitted here; the controller derives them when exactly
        // one market is claimed.
        await claim({
          entryPoint: PredictEventValues.ENTRY_POINT.PREDICT_MARKET_DETAILS,
          ...(predictScreen && { predictScreen }),
          ...(predictFeedTab && { predictFeedTab }),
        });
      },
      { attemptedAction: PredictEventValues.ATTEMPTED_ACTION.CLAIM },
    );
  }, [executeGuardedAction, claim, predictScreen, predictFeedTab]);

  const handleTabPress = (tabIndex: number) => {
    if (!tabsReady) return;
    setUserSelectedTab(true);
    setActiveTab(tabIndex);
  };

  const handleRefresh = useCallback(async () => {
    setRefreshFailed(false);
    setIsRefreshing(true);
    try {
      const [marketResult, seriesResult] = await Promise.allSettled([
        (async () => (resolvedMarketId ? refetchMarket() : undefined))(),
        (async () =>
          shouldResolveMarketFromSeries
            ? refetchCurrentSeriesMarket()
            : undefined)(),
        refetchPriceHistory(),
        refetchActivePositions(),
        refetchClaimablePositions({ cancelRefetch: false }),
      ]);
      setRefreshFailed(
        marketResult.status === 'rejected' ||
          marketResult.value?.isError === true ||
          seriesResult.status === 'rejected' ||
          seriesResult.value?.isError === true,
      );
    } finally {
      setIsRefreshing(false);
    }
  }, [
    refetchActivePositions,
    refetchCurrentSeriesMarket,
    refetchMarket,
    refetchPriceHistory,
    resolvedMarketId,
    refetchClaimablePositions,
    shouldResolveMarketFromSeries,
  ]);

  const handlePolymarketResolution = useCallback(() => {
    setImmediate(() => {
      try {
        navigation.navigate(Routes.WEBVIEW.MAIN, {
          screen: Routes.WEBVIEW.SIMPLE,
          params: {
            url: 'https://docs.polymarket.com/polymarket-learn/markets/how-are-markets-resolved',
            title: strings('predict.market_details.resolution_details'),
          },
        });
      } catch (error) {
        rethrowDeferredError(error);
      }
    });
  }, [navigation]);

  type TabKey = 'positions' | 'outcomes' | 'about';

  const trackMarketDetailsOpened = useCallback(
    (tabKey: TabKey) => {
      if (!market) return;

      Engine.context.PredictController.trackMarketDetailsOpened({
        marketId: market.id,
        marketTitle: market.title,
        marketCategory: market.category,
        marketTags: market.tags,
        entryPoint: entryPoint || PredictEventValues.ENTRY_POINT.PREDICT_FEED,
        ...(predictFeedTab && { predictFeedTab }),
        ...(predictScreen && { predictScreen }),
        marketDetailsViewed: tabKey,
        marketSlug: market.slug,
        gameId: market.game?.id,
        gameStartTime: market.game?.startTime,
        gameLeague: market.game?.league,
        gameStatus: market.game?.status,
        gamePeriod: market.game?.period,
        gameClock: market.game?.elapsed,
        activeAbTests: transactionActiveAbTests,
      });
    },
    [
      market,
      entryPoint,
      predictFeedTab,
      predictScreen,
      transactionActiveAbTests,
    ],
  );
  const tabs = useMemo(() => {
    const result: { label: string; key: TabKey }[] = [];
    // positions first if user has any
    if (activePositions.length > 0 || claimablePositions.length > 0) {
      result.push({
        label: strings('predict.tabs.positions'),
        key: 'positions',
      });
    }
    // outcomes next if market has multiple outcomes or is closed
    if (multipleOutcomes || market?.status === PredictMarketStatus.CLOSED) {
      result.push({ label: strings('predict.tabs.outcomes'), key: 'outcomes' });
    }
    // about last (always present)
    result.push({ label: strings('predict.tabs.about'), key: 'about' });
    return result;
  }, [
    activePositions.length,
    claimablePositions.length,
    multipleOutcomes,
    market?.status,
  ]);

  useEffect(() => {
    if (!tabsReady) return;

    const outcomesIndex = tabs.findIndex((t) => t.key === 'outcomes');

    // for closed markets, display 'outcomes' by default until the user selects a tab
    if (market?.status === PredictMarketStatus.CLOSED) {
      if (!userSelectedTab) {
        setActiveTab(outcomesIndex >= 0 ? outcomesIndex : 0);
        return;
      }
      // if user selected but current index is out of bounds after tabs change
      if (activeTab !== null && activeTab >= tabs.length) {
        setActiveTab(outcomesIndex >= 0 ? outcomesIndex : 0);
      }
      return;
    }

    // non-closed markets: initialize to first tab if not set yet
    if (activeTab === null) {
      setActiveTab(0);
      return;
    }

    // Guard against out-of-bounds when tabs change
    if (activeTab >= tabs.length) {
      setActiveTab(0);
    }
  }, [tabsReady, tabs, activeTab, market?.status, userSelectedTab]);

  // Track market details opened on initial load and tab changes
  useEffect(() => {
    if (!tabsReady || activeTab === null || !market) return;

    const tabKey = tabs[activeTab]?.key;
    if (tabKey) {
      trackMarketDetailsOpened(tabKey);
    }
  }, [market, tabsReady, activeTab, tabs, trackMarketDetailsOpened]);

  const actionableClaimablePositions = claimablePositions.filter(
    isActionableClaimablePosition,
  );
  const hasPositivePnl = actionableClaimablePositions.length > 0;

  const isMarketUnavailable = isMarketUnresolved;
  const resolvedMarketError = marketError ?? currentSeriesMarketError;
  const updatedAnnouncement = refreshFailed
    ? strings('predict.error.description_short')
    : undefined;

  if (resolvedMarketError && !market) {
    return (
      <SafeAreaView
        style={tw.style('flex-1 bg-default')}
        edges={['left', 'right', 'bottom']}
        testID={PredictMarketDetailsSelectorsIDs.SCREEN}
      >
        <PredictMarketDetailsHeader
          isLoading={false}
          market={null}
          title={title}
          image={image}
          onBackPress={handleBackPress}
        />
        <PredictOffline onRetry={handleRefresh} />
      </SafeAreaView>
    );
  }

  if (upDownEnabled && market && isCryptoUpDown(market)) {
    return (
      <PredictCryptoUpDownDetails
        market={market}
        onBack={handleBackPress}
        onRefresh={handleRefresh}
        refreshing={isRefreshing}
        updatedAnnouncement={updatedAnnouncement}
        onBetPress={handleBuyPress}
        onClaimPress={handleClaimPress}
        isClaimablePositionsLoading={isClaimablePositionsLoading}
        hasPositivePnl={hasPositivePnl}
        isMarketLoading={isResolvedMarketLoading}
        isClaimPending={isClaimPending}
      />
    );
  }
  if (market?.game) {
    return (
      <PredictGameDetailsContent
        market={market}
        onBack={handleBackPress}
        onRefresh={handleRefresh}
        refreshing={isRefreshing}
        updatedAnnouncement={updatedAnnouncement}
        onBetPress={handleBuyPress}
        onClaimPress={handleClaimPress}
        claimableAmount={actionableClaimablePositions.reduce(
          (sum, p) => sum + (p.currentValue ?? 0),
          0,
        )}
        isLoading={isClaimablePositionsLoading}
        isClaimPending={isClaimPending}
        nonRegTimeSportsMarketTypes={nonRegTimeSportsMarketTypes}
      />
    );
  }

  const tabContentState = getTabContentState({
    isLoading: isResolvedMarketLoading,
    isUnavailable: isMarketUnavailable,
    hasMarket: Boolean(market),
    isReady: isDeferredReady,
  });

  return (
    <SafeAreaView
      style={tw.style('flex-1 bg-default', isFeeExemption ? 'pb-6' : '')}
      edges={['left', 'right', 'bottom']}
      testID={PredictMarketDetailsSelectorsIDs.SCREEN}
    >
      <PredictMarketDetailsHeader
        isLoading={isResolvedMarketLoading}
        market={market}
        title={title}
        image={image}
        onBackPress={handleBackPress}
      />

      <PullToRefreshScrollView
        refreshing={isRefreshing}
        onRefresh={handleRefresh}
        updatedAnnouncement={updatedAnnouncement}
        scrollViewProps={{
          testID: PredictMarketDetailsSelectorsIDs.SCROLLABLE_TAB_VIEW,
          stickyHeaderIndices,
          showsVerticalScrollIndicator: false,
          style: tw.style('flex-1'),
        }}
      >
        {/* Header content - scrollable */}
        <Box className="gap-4 px-3">
          <PredictMarketDetailsStatus
            winningOutcomeToken={winningOutcomeToken}
            multipleOpenOutcomesPartiallyResolved={
              multipleOpenOutcomesPartiallyResolved
            }
            resolutionStatus={resolutionStatus}
            marketStatus={market?.status as PredictMarketStatus | undefined}
          />
          {chartOpenOutcomes.length > 0 && (
            <PredictDetailsChart
              data={chartData}
              timeframes={timeframes}
              selectedTimeframe={selectedTimeframe}
              onTimeframeChange={handleTimeframeChange}
              isLoading={isPriceHistoryFetching}
              emptyLabel={chartEmptyLabel}
            />
          )}
        </Box>

        {/* Show content skeleton while initial market data is fetching */}
        {isResolvedMarketLoading ? (
          <Box className="px-3">
            <PredictDetailsContentSkeleton />
          </Box>
        ) : isMarketUnavailable ? (
          <Box
            testID={PredictMarketDetailsSelectorsIDs.MARKET_UNAVAILABLE}
            className="items-center justify-center gap-2 px-3 py-8"
          >
            <Text
              variant={TextVariant.HeadingMd}
              color={TextColor.TextDefault}
              className="font-medium"
            >
              {strings('predict.market_details.market_unavailable')}
            </Text>
          </Box>
        ) : (
          /* Sticky tab bar */
          <PredictMarketDetailsTabBar
            tabs={tabs}
            activeTab={activeTab}
            onTabPress={handleTabPress}
          />
        )}

        {tabContentState === 'content' && (
          <PredictMarketDetailsTabContent
            activeTab={activeTab}
            tabsReady={tabsReady}
            tabs={tabs}
            market={market}
            activePositions={activePositions}
            claimablePositions={claimablePositions}
            onPolymarketResolution={handlePolymarketResolution}
            singleOutcomeMarket={singleOutcomeMarket}
            multipleOutcomes={multipleOutcomes}
            multipleOpenOutcomesPartiallyResolved={
              multipleOpenOutcomesPartiallyResolved
            }
            winningOutcome={winningOutcome}
            losingOutcome={losingOutcome}
            winningOutcomeToken={winningOutcomeToken}
            losingOutcomeToken={losingOutcomeToken}
            openOutcomes={openOutcomes}
            closedOutcomes={closedOutcomes}
            entryPoint={entryPoint}
            isResolvedExpanded={isResolvedExpanded}
            onResolvedExpandedToggle={setIsResolvedExpanded}
          />
        )}
        {tabContentState === 'skeleton' && (
          <Box className="px-3">
            <PredictDetailsContentSkeleton />
          </Box>
        )}
      </PullToRefreshScrollView>

      {!isMarketUnavailable && (
        <PredictMarketDetailsActions
          isClaimablePositionsLoading={isClaimablePositionsLoading}
          hasPositivePnl={hasPositivePnl}
          marketStatus={market?.status as PredictMarketStatus | undefined}
          singleOutcomeMarket={singleOutcomeMarket}
          isMarketLoading={isResolvedMarketLoading}
          market={market}
          openOutcomes={openOutcomes}
          onClaimPress={handleClaimPress}
          onBuyPress={handleBuyPress}
          isClaimPending={isClaimPending}
        />
      )}
      {isFeeExemption && (
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          justifyContent={BoxJustifyContent.Center}
          className="absolute inset-x-0 bottom-4 gap-1 pb-3"
        >
          <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
            {strings('predict.market_details.fee_exemption')}
          </Text>
        </Box>
      )}
    </SafeAreaView>
  );
};

export default PredictMarketDetails;
