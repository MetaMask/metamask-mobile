import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { View } from 'react-native';
import { useSelector } from 'react-redux';
import { Box } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { SectionRefreshHandle } from '../../../Views/Homepage/types';
import { selectPredictEnabledFlag } from '../selectors/featureFlags';
import { usePredictEdgeBlocked } from '../hooks/usePredictEdgeBlocked';
import useHomeViewedEvent, {
  HomeSectionNames,
  type HomeSectionName,
} from '../../../Views/Homepage/hooks/useHomeViewedEvent';
import { useSectionPerformance } from '../../../Views/Homepage/hooks/useSectionPerformance';
import HomepagePredictDiscovery from './components/HomepagePredictDiscovery';
import HomepagePredictTrendingMarkets from './components/HomepagePredictTrendingMarkets';
import HomepagePredictPositions from './components/HomepagePredictPositions';
import {
  usePredictMarketsForHomepage,
  usePredictPositionsForHomepage,
  useHomepagePredictMarketSlots,
  usePredictHomepageDiscoveryExperiment,
} from './hooks';
import {
  MAX_MARKETS_DISPLAYED,
  MAX_POSITIONS_DISPLAYED,
} from './predictionsSectionConstants';
import type { PredictionsSectionProps } from './predictionsSectionTypes';
import {
  usePredictionsCommonSetup,
  usePredictNavigationHandlers,
  useRefreshPredictPositions,
} from './hooks/usePredictionsSectionNavigation';
import { usePredictionsDefaultSectionModel } from './hooks/usePredictionsDefaultSectionModel';
import { selectPrivacyMode } from '../../../../selectors/preferencesController';
import { getPredictHomepageUnrealizedPnlRowState } from './utils/getPredictHomepageUnrealizedPnlRowState';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { PredictEventProperties } from '../constants/eventNames';
import { PredictPositionStatus } from '../types';
import { getOpenPositionsPnl } from '../utils/positions';
import { withLegacyPredictVenue } from '../utils/legacyVenueAnalytics';
import {
  PredictPositionsEmptyStateVariant,
  type PredictEmptyStateCtaName,
} from '../../../Views/Homepage/abTestConfig';
import type { TransactionActiveAbTestEntry } from '../../../../util/transactions/transaction-active-ab-test-attribution-registry';
import { UiSlotRenderer } from '../../UiSlots/UiSlotRenderer';
import { useUiSlotsScreen } from '../../UiSlots/hooks/useUiSlotsScreen';
import { PredictDiscoveryListWidget } from '../uiSlots/widgets/PredictDiscoveryListWidget';
import { PredictDiscoveryListHostContext } from '../uiSlots/widgets/PredictDiscoveryListContext';
import { HOMEPAGE_PREDICT_MARKET_SLOTS } from './constants/homepagePredictMarketSlots';

const usePredictEmptyStateAnalytics = ({
  activeAbTests,
  isAssignmentActive,
  shouldTrackExposure,
  variantName,
}: {
  activeAbTests?: TransactionActiveAbTestEntry[];
  isAssignmentActive: boolean;
  shouldTrackExposure: boolean;
  variantName: string;
}) => {
  const { createEventBuilder, trackEvent } = useAnalytics();
  const viewedAssignmentRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isAssignmentActive || !shouldTrackExposure || !activeAbTests?.length) {
      return;
    }

    const assignmentKey =
      activeAbTests[0].key_value_pair ??
      `${activeAbTests[0].key}=${activeAbTests[0].value}`;

    if (viewedAssignmentRef.current === assignmentKey) {
      return;
    }

    trackEvent(
      createEventBuilder(MetaMetricsEvents.PREDICT_EMPTY_STATE_VIEWED)
        .addProperties(
          withLegacyPredictVenue({
            [PredictEventProperties.SURFACE]: 'predict',
            [PredictEventProperties.VARIANT]: variantName,
            [PredictEventProperties.ACTIVE_AB_TESTS]: activeAbTests,
          }),
        )
        .build(),
    );
    viewedAssignmentRef.current = assignmentKey;
  }, [
    activeAbTests,
    createEventBuilder,
    isAssignmentActive,
    shouldTrackExposure,
    trackEvent,
    variantName,
  ]);

  return useCallback(
    (ctaName: PredictEmptyStateCtaName, categoryName?: string) => {
      if (
        !isAssignmentActive ||
        variantName !== PredictPositionsEmptyStateVariant.Treatment ||
        !activeAbTests?.length
      ) {
        return;
      }

      trackEvent(
        createEventBuilder(MetaMetricsEvents.PREDICT_EMPTY_STATE_CTA_CLICKED)
          .addProperties(
            withLegacyPredictVenue({
              [PredictEventProperties.CTA_NAME]: ctaName,
              ...(categoryName && {
                [PredictEventProperties.CATEGORY_NAME]: categoryName,
              }),
              [PredictEventProperties.ACTIVE_AB_TESTS]: activeAbTests,
            }),
          )
          .build(),
      );
    },
    [
      activeAbTests,
      createEventBuilder,
      isAssignmentActive,
      trackEvent,
      variantName,
    ],
  );
};

interface PredictionsSectionShellProps {
  /** Whether to mount the section View at all. When false, returns `null`. */
  enabled: boolean;
  /**
   * Whether the section is "ready" for the viewed-event fan-out (i.e. real
   * content is on screen). Decoupled from `enabled` because some sections
   * render a loading skeleton without firing analytics.
   */
  viewed: boolean;
  refresh: () => Promise<void>;
  isLoading: boolean;
  isEmpty: boolean;
  itemCount: number;
  analyticsName: HomeSectionName;
  sectionIndex: number;
  totalSectionsLoaded: number;
  children: ReactNode;
}

/**
 * Shared boilerplate for the prediction section variants:
 * mounts/unmounts the section view, wires `useHomeViewedEvent` to the layout,
 * and forwards a `refresh()` imperative handle.
 */
const PredictionsSectionShell = forwardRef<
  SectionRefreshHandle,
  PredictionsSectionShellProps
>(
  (
    {
      enabled,
      viewed,
      refresh,
      isLoading,
      isEmpty,
      itemCount,
      analyticsName,
      sectionIndex,
      totalSectionsLoaded,
      children,
    },
    ref,
  ) => {
    const sectionViewRef = useRef<View>(null);
    const { onLayout } = useHomeViewedEvent({
      sectionRef: viewed ? sectionViewRef : null,
      isLoading,
      sectionName: analyticsName,
      sectionIndex,
      totalSectionsLoaded,
      isEmpty,
      itemCount,
    });
    useImperativeHandle(ref, () => ({ refresh }), [refresh]);
    if (!enabled) {
      return null;
    }
    return (
      <View ref={sectionViewRef} onLayout={onLayout}>
        {children}
      </View>
    );
  },
);

/** Co-located so `usePredictPositionsForHomepage` resolves through `jest.mock('./hooks')` in tests. */
const usePredictPositionsSectionData = (homepageQueriesEnabled: boolean) => {
  const privacyMode = useSelector(selectPrivacyMode);

  const {
    positions,
    allPositions,
    isLoading: isLoadingPositions,
    error: positionsError,
    refetch: refetchPositions,
  } = usePredictPositionsForHomepage({
    maxPositions: MAX_POSITIONS_DISPLAYED,
    enabled: homepageQueriesEnabled,
  });

  const hasPositions = positions.length > 0;
  // Same open positions and live best-bid valuation as the rows and the
  // Balance Breakdown, so the header cannot disagree with them.
  const predictUnrealizedPnL = useMemo(
    () =>
      getOpenPositionsPnl(
        allPositions.filter(
          (position) => position.status === PredictPositionStatus.OPEN,
        ),
      ),
    [allPositions],
  );

  const predictHomepageUnrealizedPnl = useMemo(
    () =>
      getPredictHomepageUnrealizedPnlRowState({
        hasPositions,
        privacyMode,
        isPnlLoading: isLoadingPositions,
        pnl: predictUnrealizedPnL,
      }),
    [hasPositions, privacyMode, isLoadingPositions, predictUnrealizedPnL],
  );

  return {
    privacyMode,
    positions,
    isLoadingPositions,
    positionsError,
    refetchPositions,
    hasPositions,
    predictHomepageUnrealizedPnl,
  };
};

const PredictionsSectionDefault = forwardRef<
  SectionRefreshHandle,
  PredictionsSectionProps
>(
  (
    { sectionIndex, totalSectionsLoaded }: Readonly<PredictionsSectionProps>,
    ref,
  ) => {
    const {
      isPredictEnabled,
      title,
      analyticsName,
      handleViewAllPredictions,
      handleViewAllFromPositions,
      handlePositionPress,
    } = usePredictionsCommonSetup();
    const {
      privacyMode,
      positions,
      isLoadingPositions,
      positionsError,
      refetchPositions,
      hasPositions,
      predictHomepageUnrealizedPnl,
    } = usePredictPositionsSectionData(isPredictEnabled);

    const {
      discoveryLayout,
      isTreatmentDiscovery,
      predictEmptyStateActiveAbTests,
      predictEmptyStateVariantName,
      isPredictEmptyStateAssignmentActive,
    } = usePredictHomepageDiscoveryExperiment();
    const refreshUiSlots = useUiSlotsScreen(
      'wallet-home',
      isPredictEnabled && isTreatmentDiscovery,
    );

    const {
      markets,
      isLoading: isLoadingMarkets,
      error: marketsError,
      refetch: refetchMarkets,
    } = usePredictMarketsForHomepage(MAX_MARKETS_DISPLAYED, {
      enabled: isPredictEnabled && !isTreatmentDiscovery,
    });

    const activeDiscoveryRefetchRef = useRef<
      (() => Promise<unknown>) | undefined
    >(undefined);
    const [isLoadingMarketSlots, setIsLoadingMarketSlots] = useState(true);
    const registerDiscoveryRefetch = useCallback(
      (refetch: (() => Promise<unknown>) | undefined) => {
        activeDiscoveryRefetchRef.current = refetch;
      },
      [],
    );
    const reportDiscoveryLoading = useCallback((isLoading: boolean) => {
      setIsLoadingMarketSlots(isLoading);
    }, []);
    const positionsLayout = hasPositions || isLoadingPositions;

    const {
      hasAnyPositions,
      hasError,
      isEmpty,
      showTrendingAbove,
      predictTimeToContentReady,
      willRender,
      isLoading,
      itemCount,
    } = usePredictionsDefaultSectionModel({
      isPredictEnabled,
      isLoadingPositions,
      isLoadingMarkets,
      isTreatmentDiscovery,
      isLoadingWorldCupHomepage: positionsLayout ? false : isLoadingMarketSlots,
      hasPositions,
      positionsLength: positions.length,
      positionsError,
      marketsError,
      marketsLength: markets.length,
    });

    let cacheState: 'cold' | 'unknown' | 'warm' = 'unknown';
    if (hasPositions || (showTrendingAbove && markets.length > 0)) {
      cacheState = 'warm';
    } else if (isLoading) {
      cacheState = 'cold';
    } else if (!hasError) {
      cacheState = 'warm';
    }

    useSectionPerformance({
      sectionId: analyticsName,
      contentReady: predictTimeToContentReady,
      isEmpty: isEmpty && !hasError,
      contentStateForTrace: hasError ? 'error' : undefined,
      demandStarted: isPredictEnabled,
      cacheState,
      isLoading,
      enabled: isPredictEnabled,
    });

    const shouldTrackEmptyState =
      isPredictEnabled &&
      !hasError &&
      !hasAnyPositions &&
      (isTreatmentDiscovery ? willRender : !isLoading && markets.length > 0);

    const trackEmptyStateTreatmentCtaClick = usePredictEmptyStateAnalytics({
      activeAbTests: predictEmptyStateActiveAbTests,
      isAssignmentActive: isPredictEmptyStateAssignmentActive,
      shouldTrackExposure: shouldTrackEmptyState,
      variantName: predictEmptyStateVariantName,
    });

    const discoveryTransactionActiveAbTests = shouldTrackEmptyState
      ? predictEmptyStateActiveAbTests
      : undefined;

    const refreshPositions = useRefreshPredictPositions({
      refetchPositions,
    });

    const refresh = useCallback(async () => {
      const tasks: Promise<unknown>[] = [refreshPositions(), refetchMarkets()];
      if (isTreatmentDiscovery && activeDiscoveryRefetchRef.current) {
        tasks.push(activeDiscoveryRefetchRef.current());
      }
      if (isTreatmentDiscovery) {
        tasks.push(refreshUiSlots());
      }
      await Promise.all(tasks);
    }, [
      refreshPositions,
      refetchMarkets,
      isTreatmentDiscovery,
      refreshUiSlots,
    ]);

    const discoveryHasNothingToShow =
      !isTreatmentDiscovery && !isLoadingMarkets && markets.length === 0;
    const enabled =
      isPredictEnabled &&
      !hasError &&
      (positionsLayout || !discoveryHasNothingToShow);
    const discoveryHost = useMemo(
      () => ({
        enabled: isPredictEnabled && isTreatmentDiscovery,
        title,
        onViewAll: handleViewAllPredictions,
        headerTestIdKey: 'predictions' as const,
        transactionActiveAbTests: discoveryTransactionActiveAbTests,
        onTreatmentCtaClick: shouldTrackEmptyState
          ? trackEmptyStateTreatmentCtaClick
          : undefined,
        registerDiscoveryRefetch,
        reportDiscoveryLoading,
      }),
      [
        discoveryTransactionActiveAbTests,
        handleViewAllPredictions,
        isPredictEnabled,
        isTreatmentDiscovery,
        registerDiscoveryRefetch,
        reportDiscoveryLoading,
        shouldTrackEmptyState,
        title,
        trackEmptyStateTreatmentCtaClick,
      ],
    );
    const discoveryList = (
      <PredictDiscoveryListHostContext.Provider value={discoveryHost}>
        <UiSlotRenderer
          screenId="wallet-home"
          slotId="wallet-home.predict-empty-state"
          fallback={<PredictDiscoveryListWidget />}
          fallbackOnEmpty
        />
      </PredictDiscoveryListHostContext.Provider>
    );

    return (
      <PredictionsSectionShell
        ref={ref}
        enabled={enabled}
        viewed={willRender}
        refresh={refresh}
        isLoading={isLoading}
        isEmpty={isEmpty || !!hasError}
        itemCount={itemCount}
        analyticsName={analyticsName}
        sectionIndex={sectionIndex}
        totalSectionsLoaded={totalSectionsLoaded}
      >
        {positionsLayout ? (
          <>
            {showTrendingAbove && (
              <Box paddingBottom={3}>
                <HomepagePredictTrendingMarkets
                  title={title}
                  onViewAll={handleViewAllPredictions}
                  headerTestIdKey="predictions"
                  discoveryLayout={discoveryLayout}
                  isLoadingMarkets={isLoadingMarkets}
                  markets={markets}
                  transactionActiveAbTests={discoveryTransactionActiveAbTests}
                  discoveryList={discoveryList}
                />
              </Box>
            )}
            <HomepagePredictPositions
              title={title}
              onViewAll={handleViewAllFromPositions}
              privacyMode={privacyMode}
              isLoadingPositions={isLoadingPositions}
              positions={positions}
              predictHomepageUnrealizedPnl={predictHomepageUnrealizedPnl}
              onPositionPress={handlePositionPress}
              showHeader={!showTrendingAbove}
            />
          </>
        ) : (
          <Box paddingBottom={3}>
            <HomepagePredictTrendingMarkets
              title={title}
              onViewAll={handleViewAllPredictions}
              headerTestIdKey="predictions"
              discoveryLayout={discoveryLayout}
              isLoadingMarkets={isLoadingMarkets}
              markets={markets}
              transactionActiveAbTests={discoveryTransactionActiveAbTests}
              discoveryList={discoveryList}
            />
          </Box>
        )}
      </PredictionsSectionShell>
    );
  },
);

/** Sports-only section: configured Predict homepage market slots. */
const PredictionsSectionSportsOnly = forwardRef<
  SectionRefreshHandle,
  PredictionsSectionProps
>(
  (
    { sectionIndex, totalSectionsLoaded }: Readonly<PredictionsSectionProps>,
    ref,
  ) => {
    const isPredictFlagEnabled = useSelector(selectPredictEnabledFlag);
    const isEdgeBlocked = usePredictEdgeBlocked();
    const isPredictEnabled = isPredictFlagEnabled && !isEdgeBlocked;
    const title = strings('homepage.sections.predictions');
    const { handleViewAllPredictions } = usePredictNavigationHandlers();

    const homepageMarketSlots = useHomepagePredictMarketSlots({
      enabled: isPredictEnabled,
      slots: HOMEPAGE_PREDICT_MARKET_SLOTS,
    });
    const { refetch: refetchHomepageMarketSlots } = homepageMarketSlots;

    const refresh = useCallback(async () => {
      await refetchHomepageMarketSlots();
    }, [refetchHomepageMarketSlots]);

    return (
      <PredictionsSectionShell
        ref={ref}
        enabled={isPredictEnabled}
        viewed={isPredictEnabled}
        refresh={refresh}
        isLoading={homepageMarketSlots.isFetching}
        isEmpty={false}
        itemCount={1}
        analyticsName={HomeSectionNames.PREDICT}
        sectionIndex={sectionIndex}
        totalSectionsLoaded={totalSectionsLoaded}
      >
        <Box paddingBottom={3}>
          <HomepagePredictDiscovery
            title={title}
            onViewAll={handleViewAllPredictions}
            headerTestIdKey="predictions"
            slots={HOMEPAGE_PREDICT_MARKET_SLOTS}
            marketSlots={homepageMarketSlots}
          />
        </Box>
      </PredictionsSectionShell>
    );
  },
);

const PredictionsSection = forwardRef<
  SectionRefreshHandle,
  PredictionsSectionProps
>(({ mode = 'default', ...props }, ref) => {
  if (mode === 'sports') {
    return <PredictionsSectionSportsOnly {...props} ref={ref} />;
  }
  return <PredictionsSectionDefault {...props} ref={ref} />;
});

export default PredictionsSection;
