import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import type {
  ApyDirection,
  ApyHistoryPeriod,
  ApyHistoryPeriods,
} from '@metamask/money-account-api-data-service';
import { strings } from '../../../../../../locales/i18n';
import Logger from '../../../../../util/Logger';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import useMountEffect from '../../hooks/useMountEffect';
import { useHistoricalVaultApys } from '../../hooks/useHistoricalVaultApys';
import {
  COMPONENT_NAMES,
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import EarningsApyHero from './EarningsApyHero';
import MoneyVaultApysChart, {
  MoneyVaultApysChartEmptyState,
  MoneyVaultApysChartSkeleton,
} from './MoneyVaultApysChart';
import MoneyVaultApysChartRangeSelector from './MoneyVaultApysChartRangeSelector';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';
import {
  buildApyChartModel,
  formatApyPercent,
  formatSignedApyChange,
} from './MoneyVaultApysChart.utils';
import type {
  MoneyVaultApysChartRange,
  MoneyVaultApysChartPoint,
} from './MoneyVaultApysChart.types';

const DEFAULT_APY_RANGE: MoneyVaultApysChartRange = '1M';
const APY_VALUE_PLACEHOLDER = 'X.X%';
const APY_CHANGE_PLACEHOLDER = '+X.X%';

const RANGE_LABEL_KEYS: Record<MoneyVaultApysChartRange, string> = {
  '1W': 'money.earnings.range_1w',
  '1M': 'money.earnings.range_1m',
  '3M': 'money.earnings.range_3m',
  '6M': 'money.earnings.range_6m',
  All: 'money.earnings.range_1y',
};

const AVERAGE_APY_PERIODS: {
  key: keyof ApyHistoryPeriods;
  labelKey:
    | 'money.earnings.apy_period_7d'
    | 'money.earnings.apy_period_30d'
    | 'money.earnings.apy_period_90d'
    | 'money.earnings.apy_period_180d';
}[] = [
  { key: '7d', labelKey: 'money.earnings.apy_period_7d' },
  { key: '30d', labelKey: 'money.earnings.apy_period_30d' },
  { key: '90d', labelKey: 'money.earnings.apy_period_90d' },
  { key: '180d', labelKey: 'money.earnings.apy_period_180d' },
];

const getApyValueColor = (period: ApyHistoryPeriod): TextColor =>
  period.status === 'available'
    ? TextColor.SuccessDefault
    : TextColor.TextAlternative;

const getApyChangeColor = (direction: ApyDirection | null): TextColor => {
  if (direction === 'increase') {
    return TextColor.SuccessDefault;
  }

  if (direction === 'decrease') {
    return TextColor.ErrorDefault;
  }

  return TextColor.TextAlternative;
};

interface AverageApySectionProps {
  periods?: ApyHistoryPeriods;
  isLoading?: boolean;
  animationsEnabled?: boolean;
}

const AverageApySection = ({
  periods,
  isLoading = false,
  animationsEnabled = true,
}: AverageApySectionProps): React.ReactElement => (
  <Box testID={MoneyEarningsViewTestIds.AVERAGE_APY_SECTION} className="gap-2">
    <Text
      testID={MoneyEarningsViewTestIds.AVERAGE_APY_HEADER}
      variant={TextVariant.HeadingMd}
      color={TextColor.TextDefault}
      accessibilityRole="header"
      className="pt-4"
    >
      {strings('money.earnings.apy_average_title')}
    </Text>
    <Box>
      {AVERAGE_APY_PERIODS.map(({ key, labelKey }) => {
        const period = periods?.[key];
        const averageApy =
          period?.status === 'available'
            ? formatApyPercent(period.average_apy)
            : undefined;
        const absoluteChange =
          period?.status === 'available'
            ? formatSignedApyChange(period.absolute_change, period.direction)
            : undefined;
        const renderApyChange = (): React.ReactElement => {
          if (isLoading) {
            return (
              <Skeleton
                testID={MoneyEarningsViewTestIds.AVERAGE_APY_CHANGE_LOADING(
                  key,
                )}
                hideChildren
                className="rounded-md"
                autoPlay={animationsEnabled}
              >
                <Text variant={TextVariant.BodySm}>
                  {APY_CHANGE_PLACEHOLDER}
                </Text>
              </Skeleton>
            );
          }

          if (absoluteChange && period) {
            return (
              <Text
                testID={MoneyEarningsViewTestIds.AVERAGE_APY_CHANGE(key)}
                variant={TextVariant.BodySm}
                color={getApyChangeColor(period.direction)}
                numberOfLines={1}
              >
                {absoluteChange}
              </Text>
            );
          }

          return <Box className="h-4" />;
        };

        return (
          <Box
            key={key}
            testID={MoneyEarningsViewTestIds.AVERAGE_APY_ROW(key)}
            className="flex-row items-center py-3"
          >
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextDefault}
              numberOfLines={1}
              className="min-w-0 flex-1"
            >
              {strings(labelKey)}
            </Text>
            <Box className="min-h-5 items-end gap-1">
              {isLoading ? (
                <Skeleton
                  testID={MoneyEarningsViewTestIds.AVERAGE_APY_VALUE_LOADING(
                    key,
                  )}
                  hideChildren
                  className="rounded-md"
                  autoPlay={animationsEnabled}
                >
                  <Text variant={TextVariant.BodyMd}>
                    {APY_VALUE_PLACEHOLDER}
                  </Text>
                </Skeleton>
              ) : (
                <Text
                  testID={MoneyEarningsViewTestIds.AVERAGE_APY_VALUE(key)}
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  color={
                    period === undefined
                      ? TextColor.TextAlternative
                      : getApyValueColor(period)
                  }
                  numberOfLines={1}
                >
                  {averageApy ?? strings('money.earnings.unavailable')}
                </Text>
              )}
              {renderApyChange()}
            </Box>
          </Box>
        );
      })}
    </Box>
    <Text
      testID={MoneyEarningsViewTestIds.AVERAGE_APY_DISCLAIMER}
      variant={TextVariant.BodySm}
      color={TextColor.TextAlternative}
      className="py-4"
    >
      {strings('money.earnings.apy_average_disclaimer')}
    </Text>
  </Box>
);

interface ApyTabProps {
  animationsEnabled: boolean;
  isScreenTransitionComplete?: boolean;
}

const ApyTab = ({
  animationsEnabled,
  isScreenTransitionComplete = true,
}: ApyTabProps): React.ReactElement => {
  const tw = useTailwind();
  const { trackComponentViewed, trackSurfaceClicked, trackButtonClicked } =
    useMoneyAnalytics({
      screen_name: SCREEN_NAMES.MONEY_EARNINGS,
      component_name: COMPONENT_NAMES.MONEY_EARNINGS_VIEW_TAB_APY,
    });
  useMountEffect(() => {
    trackComponentViewed();
  });
  const {
    data,
    isError,
    isLoading,
    refetch: refetchHistoricalVaultApys,
  } = useHistoricalVaultApys();
  const [selectedRange, setSelectedRange] =
    useState<MoneyVaultApysChartRange>(DEFAULT_APY_RANGE);
  const [selectedPointIndex, setSelectedPointIndex] = useState<number | null>(
    null,
  );
  const scrollViewRef = useRef<ScrollView>(null);
  const hasTrackedChartInteraction = useRef(false);

  const model = useMemo(
    () => buildApyChartModel(data, selectedRange),
    [data, selectedRange],
  );
  const selectedPoint: MoneyVaultApysChartPoint | undefined =
    selectedPointIndex === null ? undefined : model?.points[selectedPointIndex];

  const setScrollEnabled = useCallback((enabled: boolean): void => {
    scrollViewRef.current?.setNativeProps({ scrollEnabled: enabled });
  }, []);

  const handleChartInteraction = useCallback((): void => {
    if (hasTrackedChartInteraction.current) {
      return;
    }

    trackSurfaceClicked({
      component_name: COMPONENT_NAMES.MONEY_APY_CHART,
      redirect_target: SCREEN_NAMES.MONEY_EARNINGS,
    });
    hasTrackedChartInteraction.current = true;
  }, [trackSurfaceClicked]);

  const handleActiveIndexChange = useCallback(
    (index: number | null): void => {
      setSelectedPointIndex(index);
      if (index !== null) {
        handleChartInteraction();
      }
    },
    [handleChartInteraction],
  );

  const handleRangeChange = useCallback(
    (range: MoneyVaultApysChartRange): void => {
      trackButtonClicked({
        button_type: MONEY_BUTTON_TYPES.TEXT,
        button_intent: MONEY_BUTTON_INTENTS.FILTER,
        component_name: COMPONENT_NAMES.MONEY_APY_RANGE_SELECTOR,
        label_key: RANGE_LABEL_KEYS[range],
      });
      setSelectedPointIndex(null);
      setSelectedRange(range);
    },
    [trackButtonClicked],
  );

  const handleRetry = useCallback(() => {
    trackButtonClicked({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      button_intent: MONEY_BUTTON_INTENTS.REFRESH_DATA,
      label_key: 'money.earnings.apy_retry',
    });
    refetchHistoricalVaultApys({ throwOnError: true }).catch(
      (error: unknown) => {
        const retryError =
          error instanceof Error ? error : new Error(String(error));
        Logger.error(
          retryError,
          '[ApyTab] Failed to refetch historical vault APYs',
        );
      },
    );
  }, [refetchHistoricalVaultApys, trackButtonClicked]);

  const renderApyContent = (): React.ReactElement | null => {
    if (isLoading) {
      return (
        <>
          <EarningsApyHero isLoading animationsEnabled={animationsEnabled} />
          <MoneyVaultApysChartSkeleton animationsEnabled={animationsEnabled} />
        </>
      );
    }

    if (!isError && model) {
      return (
        <>
          <EarningsApyHero model={model} selectedPoint={selectedPoint} />
          <MoneyVaultApysChart
            model={model}
            onActiveIndexChange={handleActiveIndexChange}
            setScrollEnabled={setScrollEnabled}
            isScreenTransitionComplete={isScreenTransitionComplete}
            animationsEnabled={animationsEnabled}
          />
        </>
      );
    }

    if (!isError) {
      return <MoneyVaultApysChartEmptyState />;
    }

    return null;
  };

  const renderState = (): React.ReactElement | null => {
    if (isError) {
      return (
        <Box
          testID={MoneyEarningsViewTestIds.APY_ERROR}
          accessibilityRole="alert"
          className="items-center justify-center gap-3 px-4 py-8"
        >
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings('money.earnings.apy_error')}
          </Text>
          <Button
            testID={MoneyEarningsViewTestIds.APY_RETRY}
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Sm}
            onPress={handleRetry}
            className="justify-center self-center"
          >
            {strings('money.earnings.apy_retry')}
          </Button>
        </Box>
      );
    }

    return null;
  };

  return (
    <ScrollView
      ref={scrollViewRef}
      style={tw.style('flex-1')}
      contentContainerStyle={tw.style('gap-6 px-4 py-2')}
      showsVerticalScrollIndicator={false}
    >
      {renderApyContent()}
      {renderState()}
      <MoneyVaultApysChartRangeSelector
        selectedRange={selectedRange}
        onRangeChange={handleRangeChange}
      />
      {!isError && (isLoading || data?.vaults[0]?.periods) ? (
        <AverageApySection
          periods={data?.vaults[0]?.periods}
          isLoading={isLoading}
          animationsEnabled={animationsEnabled}
        />
      ) : null}
    </ScrollView>
  );
};

export default ApyTab;
