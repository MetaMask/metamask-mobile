import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { Box } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import I18n from '../../../../../../locales/i18n';
import { useMoneyHistoricalEarnings } from '../../hooks/useMoneyHistoricalEarnings';
import type { InterestHistoryResponse } from '../../types/moneyInterestHistory';
import EarningsChart from './EarningsChart';
import EarningsHero from './EarningsHero';
import EarningsSummary from './EarningsSummary';
import {
  getAuthoritativeRangeTotalUsd,
  getBucketPoints,
  getSelectedRange,
  isAvailableBucket,
  type EarningsRange,
} from './earningsHistory';
import { hasInvalidInterestHistoryResponse } from './earningsHistoryValidation';
import Logger from '../../../../../util/Logger';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import useMountEffect from '../../hooks/useMountEffect';
import {
  COMPONENT_NAMES,
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const RANGE_LABEL_KEYS: Record<EarningsRange, string> = {
  '1W': 'money.earnings.range_1w',
  '30D': 'money.earnings.range_1m',
  '3M': 'money.earnings.range_3m',
  '6M': 'money.earnings.range_6m',
  '1Y': 'money.earnings.range_1y',
};

interface EarningsTabProps {
  animationsEnabled: boolean;
  isScreenTransitionComplete: boolean;
}

const EarningsTab = ({
  animationsEnabled,
  isScreenTransitionComplete,
}: EarningsTabProps): React.ReactElement => {
  const tw = useTailwind();
  const locale = I18n.locale;
  const { trackSurfaceClicked, trackButtonClicked, trackComponentViewed } =
    useMoneyAnalytics({
      screen_name: SCREEN_NAMES.MONEY_EARNINGS,
      component_name: COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_EARNINGS,
    });
  useMountEffect(() => {
    trackComponentViewed();
  });
  const {
    data,
    isLoading,
    isError,
    refetch: refetchHistoricalEarnings,
  } = useMoneyHistoricalEarnings();
  const [selectedRange, setSelectedRange] = useState<EarningsRange>('30D');
  const [activePointIndex, setActivePointIndex] = useState<number | null>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const hasTrackedChartInteraction = useRef(false);
  const setScrollEnabled = useCallback((enabled: boolean): void => {
    scrollViewRef.current?.setNativeProps({ scrollEnabled: enabled });
  }, []);

  const hasMalformedHistory =
    data !== undefined &&
    (!isRecord(data) || hasInvalidInterestHistoryResponse(data));
  const historicalEarningsResponse: InterestHistoryResponse | undefined =
    !hasMalformedHistory && isRecord(data) ? data : undefined;
  const hasNeverParticipated = useMemo(
    () =>
      historicalEarningsResponse !== undefined &&
      historicalEarningsResponse.ranges.length > 0 &&
      historicalEarningsResponse.ranges.every(
        (range) =>
          range.availability.earnings === 'not_applicable' &&
          range.unavailable_reasons.includes('before_user_earnings_inception'),
      ),
    [historicalEarningsResponse],
  );

  const selectedRangeData = useMemo(
    () => getSelectedRange(historicalEarningsResponse, selectedRange),
    [historicalEarningsResponse, selectedRange],
  );

  const chartPoints = useMemo(
    () => getBucketPoints(selectedRangeData),
    [selectedRangeData],
  );
  const activePoint = useMemo(
    () =>
      activePointIndex === null ? undefined : chartPoints[activePointIndex],
    [activePointIndex, chartPoints],
  );
  const selectedRangeTotalUsd = useMemo(
    () => getAuthoritativeRangeTotalUsd(selectedRangeData) ?? Number.NaN,
    [selectedRangeData],
  );
  const hasUnavailableRange =
    selectedRangeData !== undefined &&
    (selectedRangeData.availability.earnings === 'unavailable' ||
      selectedRangeData.availability.usd_pricing === 'unavailable');
  const hasAvailableSelectedRange =
    selectedRangeData?.availability.earnings === 'available' &&
    selectedRangeData.availability.usd_pricing === 'available' &&
    Number.isFinite(selectedRangeTotalUsd);
  const hasValidSelectedRange =
    !isLoading &&
    !isError &&
    !hasMalformedHistory &&
    !hasUnavailableRange &&
    selectedRangeData !== undefined &&
    (hasAvailableSelectedRange || hasNeverParticipated);
  const hasZeroEarnings =
    hasNeverParticipated ||
    (hasAvailableSelectedRange && selectedRangeTotalUsd === 0);

  const hasHistoricalEarnings =
    hasValidSelectedRange &&
    !hasZeroEarnings &&
    chartPoints.some(isAvailableBucket);

  const handleChartInteraction = useCallback((): void => {
    if (hasTrackedChartInteraction.current) {
      return;
    }

    trackSurfaceClicked({
      component_name: COMPONENT_NAMES.MONEY_EARNINGS_HISTORY_CHART,
      redirect_target: SCREEN_NAMES.MONEY_EARNINGS,
    });
    hasTrackedChartInteraction.current = true;
  }, [trackSurfaceClicked]);

  const handleRetry = useCallback((): void => {
    refetchHistoricalEarnings({ throwOnError: true }).catch(
      (error: unknown) => {
        Logger.error(
          error instanceof Error ? error : new Error(String(error)),
          '[EarningsTab] Failed to refetch historical earnings',
        );
      },
    );
  }, [refetchHistoricalEarnings]);

  const handleRangeChange = useCallback(
    (range: EarningsRange): void => {
      // TOOD: Add test coverage for event tracking
      trackButtonClicked({
        button_type: MONEY_BUTTON_TYPES.TEXT,
        button_intent: MONEY_BUTTON_INTENTS.FILTER,
        component_name: COMPONENT_NAMES.MONEY_EARNINGS_HISTORY_RANGE_SELECTOR,
        label_key: RANGE_LABEL_KEYS[range],
      });
      setActivePointIndex(null);
      setSelectedRange(range);
    },
    [trackButtonClicked],
  );

  return (
    <ScrollView
      ref={scrollViewRef}
      style={tw.style('flex-1')}
      contentContainerStyle={tw.style('gap-6 px-4 py-2')}
      showsVerticalScrollIndicator={false}
    >
      {isLoading ? (
        <EarningsHero isLoading animationsEnabled={animationsEnabled} />
      ) : hasValidSelectedRange && selectedRangeData ? (
        <EarningsHero
          totalEarnedUsd={
            activePoint?.amountUsd ??
            (hasNeverParticipated ? 0 : selectedRangeTotalUsd)
          }
          periodStart={activePoint?.start ?? selectedRangeData.range_start}
          periodEndExclusive={
            activePoint?.periodEndExclusive ?? selectedRangeData.range_end
          }
          periodGranularity={
            activePoint?.granularity ?? selectedRangeData.granularity
          }
          rangeStart={selectedRangeData.range_start}
          rangeEndExclusive={selectedRangeData.range_end}
        />
      ) : null}
      <EarningsChart
        historicalEarningsResponse={historicalEarningsResponse}
        isLoading={isLoading}
        isError={isError || hasMalformedHistory || hasUnavailableRange}
        isEmpty={hasZeroEarnings}
        onRetry={handleRetry}
        selectedRange={selectedRange}
        onRangeChange={handleRangeChange}
        onActiveIndexChange={setActivePointIndex}
        setScrollEnabled={setScrollEnabled}
        isScreenTransitionComplete={isScreenTransitionComplete}
        animationsEnabled={animationsEnabled}
        onInteraction={handleChartInteraction}
      />
      {isLoading ? (
        <EarningsSummary isLoading animationsEnabled={animationsEnabled} />
      ) : hasHistoricalEarnings && selectedRangeData ? (
        <Box className="pb-4">
          <EarningsSummary
            points={chartPoints}
            locale={locale}
            rangeStart={selectedRangeData.range_start}
            rangeEndExclusive={selectedRangeData.range_end}
          />
        </Box>
      ) : null}
    </ScrollView>
  );
};

export default EarningsTab;
