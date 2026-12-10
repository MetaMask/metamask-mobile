import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  type RouteProp,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import { Box } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import Engine from '../../../../../core/Engine';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { selectPrivacyMode } from '../../../../../selectors/preferencesController';
import { TraceName } from '../../../../../util/trace';
import { useActivity } from '../../hooks/useActivity';
import { usePortfolioSummary } from '../../hooks/usePortfolioSummary';
import { usePositions } from '../../hooks/usePositions';
import { useHasOpenPositions } from '../../hooks/useHasOpenPositions';
import { usePredictBalanceViewed } from '../../analytics/usePredictBalanceViewed';
import { usePredictNextMeasurement } from '../../hooks/usePredictNextMeasurement';
import { usePredictAnalytics } from '../../analytics';
import { PredictNextRoutes } from '../../navigation/routes';
import { PORTFOLIO_PAGE_LIMIT } from '../../queries/portfolioQueries';
import type { PredictEntityId } from '../../types';
import type {
  PredictNextStackParamList,
  PredictPortfolioTab,
} from '../../navigation/types';
import { PortfolioActivityPanel } from './internal/PortfolioActivityPanel';
import { DepositStatusLine } from '../../components/DepositStatusLine';
import { PortfolioPositionsPanel } from './internal/PortfolioPositionsPanel';
import { PortfolioSummaryCard } from './internal/PortfolioSummaryCard';
import { PortfolioRecoveryPanel } from './internal/PortfolioRecoveryPanel';
import { PortfolioTabs } from './internal/PortfolioTabs';
import {
  buildActivityListViewedProperties,
  buildPositionViewedProperties,
  type PortfolioInteraction,
} from './internal/portfolioAnalytics';
import { PredictPortfolioScreenTestIds } from './PredictPortfolioScreen.testIds';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectPredictBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/predictBrandRefresh';

const PAGE_PARAMS = { limit: PORTFOLIO_PAGE_LIMIT };

export const PredictPortfolioScreen = () => {
  const isGlassHeader = useSelector(selectPredictBrandRefreshEnabled) === true;
  const navigation =
    useNavigation<NativeStackNavigationProp<PredictNextStackParamList>>();
  const route =
    useRoute<RouteProp<PredictNextStackParamList, 'PredictNextPortfolio'>>();
  const tw = useTailwind();
  const privacyMode = useSelector(selectPrivacyMode);
  const venueId = route.params.venueId;
  const summaryQuery = usePortfolioSummary(venueId);
  usePredictBalanceViewed({
    availableBalance: summaryQuery.data?.availableBalance,
    isFetching: summaryQuery.isFetching,
    hasOpenPositions: useHasOpenPositions(venueId),
    component: 'portfolio_summary_card',
  });
  const [activeTab, setActiveTab] = useState<PredictPortfolioTab>(
    route.params.initialTab ?? 'positions',
  );
  const positionsActive = activeTab === 'positions';
  const activityActive = activeTab === 'activity';
  const positionsQuery = usePositions(venueId, PAGE_PARAMS, {
    enabled: positionsActive,
  });
  const activityQuery = useActivity(venueId, PAGE_PARAMS, {
    enabled: activityActive,
  });
  const activeListQuery = positionsActive ? positionsQuery : activityQuery;

  useEffect(() => {
    setActiveTab(route.params.initialTab ?? 'positions');
  }, [route.params.initialTab]);

  usePredictNextMeasurement({
    traceName: TraceName.PredictNextPortfolioView,
    conditions: [!summaryQuery.isPending, !activeListQuery.isPending],
    debugContext: {
      hasSummary: Boolean(summaryQuery.data),
      error: summaryQuery.isError || activeListQuery.isError,
      tab: activeTab,
    },
  });

  const { trackEvent } = usePredictAnalytics();
  const trackInteraction = useCallback(
    (interaction: PortfolioInteraction) =>
      trackEvent(MetaMetricsEvents.PREDICT_PORTFOLIO_INTERACTED, interaction),
    [trackEvent],
  );

  // One view per opening and per tab change, sent once the tab's list and the
  // summary have an answer the screen shows, so the values are the ones the
  // user sees. Cached data counts only after its refetch lands, or a reopen
  // would report the last visit's values. Offline, cached data counts (it is
  // what the screen shows), but a first read paused with nothing to show
  // waits for the connection, so the view is never sent from skeletons.
  const viewedTabRef = useRef<PredictPortfolioTab | undefined>(undefined);
  const isSettled = (query: {
    isPending: boolean;
    fetchStatus: 'fetching' | 'paused' | 'idle';
  }) => !query.isPending && query.fetchStatus !== 'fetching';
  const summarySettled = isSettled(summaryQuery);
  const listSettled = isSettled(activeListQuery);
  useEffect(() => {
    if (!summarySettled || !listSettled || viewedTabRef.current === activeTab) {
      return;
    }
    viewedTabRef.current = activeTab;
    trackEvent(
      MetaMetricsEvents.PREDICT_POSITION_VIEWED,
      buildPositionViewedProperties({
        tab: activeTab,
        summary: summaryQuery.data,
        positionsPages: positionsQuery.data?.pages,
        recovery:
          Engine.controllerMessenger.call(
            'PredictOrderService:getRecovery',
            venueId,
          ) ?? [],
      }),
    );
    if (activeTab === 'activity') {
      trackEvent(
        MetaMetricsEvents.PREDICT_ACTIVITY_VIEWED,
        buildActivityListViewedProperties(
          activityQuery.data?.pages,
          activityQuery.isError,
        ),
      );
    }
  }, [
    activeTab,
    activityQuery.data,
    activityQuery.isError,
    listSettled,
    positionsQuery.data,
    summaryQuery.data,
    summarySettled,
    trackEvent,
    venueId,
  ]);

  const browseMarkets = useCallback(() => {
    trackInteraction({ interaction_type: 'browse_markets_clicked' });
    if (navigation.canGoBack()) {
      navigation.popToTop();
      return;
    }
    navigation.navigate(PredictNextRoutes.HOME);
  }, [navigation, trackInteraction]);

  const openEvent = useCallback(
    (eventId: PredictEntityId, titleSnapshot: string) => {
      navigation.navigate(PredictNextRoutes.EVENT, {
        venueId,
        eventId,
        titleSnapshot,
      });
    },
    [navigation, venueId],
  );

  const openPositionEvent = useCallback(
    (eventId: PredictEntityId, titleSnapshot: string, itemPosition: number) => {
      trackInteraction({
        interaction_type: 'position_clicked',
        event_id: eventId,
        item_position: itemPosition,
      });
      openEvent(eventId, titleSnapshot);
    },
    [openEvent, trackInteraction],
  );

  const openActivityEvent = useCallback(
    (eventId: PredictEntityId, titleSnapshot: string, itemPosition: number) => {
      trackInteraction({
        interaction_type: 'activity_item_clicked',
        event_id: eventId,
        item_position: itemPosition,
      });
      openEvent(eventId, titleSnapshot);
    },
    [openEvent, trackInteraction],
  );

  return (
    <SafeAreaView
      edges={['left', 'right', 'bottom']}
      style={tw.style('flex-1 bg-default')}
      testID={PredictPortfolioScreenTestIds.CONTAINER}
    >
      <Box testID={PredictPortfolioScreenTestIds.HEADER}>
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          includesTopInset
          title={strings('predict_next.portfolio.title')}
          onBack={() => navigation.goBack()}
          backButtonProps={{ testID: PredictPortfolioScreenTestIds.BACK }}
        />
      </Box>
      <Box className="flex-1 px-4">
        <PortfolioSummaryCard
          summary={summaryQuery.data}
          isLoading={summaryQuery.isPending}
          isPrivacyMode={Boolean(privacyMode)}
          onRetry={() => summaryQuery.refetch()}
          depositStatus={
            <DepositStatusLine
              venueId={venueId}
              testID={PredictPortfolioScreenTestIds.DEPOSIT_STATUS}
            />
          }
        />
        <PortfolioRecoveryPanel
          venueId={venueId}
          onRefreshPress={() =>
            trackInteraction({ interaction_type: 'recovery_refresh_clicked' })
          }
        />
        <PortfolioTabs activeTab={activeTab} onTabPress={setActiveTab} />
        <Box className="flex-1">
          <Box
            accessibilityElementsHidden={!positionsActive}
            importantForAccessibility={
              positionsActive ? 'auto' : 'no-hide-descendants'
            }
            pointerEvents={positionsActive ? 'auto' : 'none'}
            style={tw.style('flex-1', !positionsActive && 'hidden')}
            testID={PredictPortfolioScreenTestIds.POSITIONS_CONTENT}
          >
            <PortfolioPositionsPanel
              query={positionsQuery}
              isPrivacyMode={Boolean(privacyMode)}
              onOpenEvent={openPositionEvent}
              onBrowseMarkets={browseMarkets}
            />
          </Box>
          <Box
            accessibilityElementsHidden={!activityActive}
            importantForAccessibility={
              activityActive ? 'auto' : 'no-hide-descendants'
            }
            pointerEvents={activityActive ? 'auto' : 'none'}
            style={tw.style('flex-1', !activityActive && 'hidden')}
            testID={PredictPortfolioScreenTestIds.ACTIVITY_CONTENT}
          >
            <PortfolioActivityPanel
              query={activityQuery}
              isPrivacyMode={Boolean(privacyMode)}
              onOpenEvent={openActivityEvent}
              onBrowseMarkets={browseMarkets}
              onLoadMore={() =>
                trackInteraction({ interaction_type: 'activity_more_loaded' })
              }
            />
          </Box>
        </Box>
      </Box>
    </SafeAreaView>
  );
};
