import React, { useCallback, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView } from 'react-native';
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
import { strings } from '../../../../../../locales/i18n';
import Logger from '../../../../../util/Logger';
import { useHistoricalVaultApys } from '../../hooks/useHistoricalVaultApys';
import type {
  VaultApyHistoryDirection,
  VaultApyHistoryPeriod,
  VaultApyHistoryPeriods,
  VaultApyHistoryPeriodKey,
} from '../../types/moneyHistoricalVaultApys';
import EarningsApyHero from './EarningsApyHero';
import MoneyVaultApysChart, {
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

const AVERAGE_APY_PERIODS: {
  key: VaultApyHistoryPeriodKey;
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

const getApyValueColor = (period: VaultApyHistoryPeriod): TextColor =>
  period.status === 'available'
    ? TextColor.SuccessDefault
    : TextColor.TextAlternative;

const getApyChangeColor = (
  direction: VaultApyHistoryDirection | null,
): TextColor => {
  if (direction === 'increase') {
    return TextColor.SuccessDefault;
  }

  if (direction === 'decrease') {
    return TextColor.ErrorDefault;
  }

  return TextColor.TextAlternative;
};

interface AverageApySectionProps {
  periods?: VaultApyHistoryPeriods;
  isLoading?: boolean;
}

const AverageApySection = ({
  periods,
  isLoading = false,
}: AverageApySectionProps): React.ReactElement => (
  <Box
    testID={MoneyEarningsViewTestIds.AVERAGE_APY_SECTION}
    twClassName="gap-2"
  >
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
        const period = isLoading
          ? undefined
          : (periods?.[key] ??
            (() => {
              throw new Error(
                `Missing average APY period data for ${key} when not loading`,
              );
            })());
        const averageApy =
          period?.status === 'available'
            ? formatApyPercent(period.average_apy)
            : undefined;
        const absoluteChange =
          period?.status === 'available'
            ? formatSignedApyChange(period.absolute_change, period.direction)
            : undefined;

        return (
          <Box
            key={key}
            testID={MoneyEarningsViewTestIds.AVERAGE_APY_ROW(key)}
            twClassName="flex-row items-center py-3"
          >
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextDefault}
              numberOfLines={1}
              className="min-w-0 flex-1"
            >
              {strings(labelKey)}
            </Text>
            <Box twClassName="min-h-5 items-end gap-1">
              {isLoading ? (
                <Skeleton
                  testID={MoneyEarningsViewTestIds.AVERAGE_APY_VALUE_LOADING(
                    key,
                  )}
                  hideChildren
                  twClassName="rounded-md"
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
              {isLoading ? (
                <Skeleton
                  testID={MoneyEarningsViewTestIds.AVERAGE_APY_CHANGE_LOADING(
                    key,
                  )}
                  hideChildren
                  twClassName="rounded-md"
                >
                  <Text variant={TextVariant.BodySm}>
                    {APY_CHANGE_PLACEHOLDER}
                  </Text>
                </Skeleton>
              ) : absoluteChange && period ? (
                <Text
                  testID={MoneyEarningsViewTestIds.AVERAGE_APY_CHANGE(key)}
                  variant={TextVariant.BodySm}
                  color={getApyChangeColor(period.direction)}
                  numberOfLines={1}
                >
                  {absoluteChange}
                </Text>
              ) : (
                <Box twClassName="h-4" />
              )}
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
  isScreenTransitionComplete?: boolean;
}

const ApyTab = ({
  isScreenTransitionComplete = true,
}: ApyTabProps): React.ReactElement => {
  const tw = useTailwind();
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

  const model = useMemo(
    () => buildApyChartModel(data, selectedRange),
    [data, selectedRange],
  );
  const selectedPoint: MoneyVaultApysChartPoint | undefined =
    selectedPointIndex === null ? undefined : model?.points[selectedPointIndex];

  const setScrollEnabled = useCallback((enabled: boolean): void => {
    scrollViewRef.current?.setNativeProps({ scrollEnabled: enabled });
  }, []);

  const handleRangeChange = useCallback(
    (range: MoneyVaultApysChartRange): void => {
      setSelectedPointIndex(null);
      setSelectedRange(range);
    },
    [],
  );

  const handleRetry = useCallback(() => {
    refetchHistoricalVaultApys({ throwOnError: true }).catch(
      (error: unknown) => {
        const retryError =
          error instanceof Error ? error : new Error(String(error));
        AccessibilityInfo.announceForAccessibility(
          strings('money.earnings.apy_error'),
        );
        Logger.error(
          retryError,
          '[ApyTab] Failed to refetch historical vault APYs',
        );
      },
    );
  }, [refetchHistoricalVaultApys]);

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

    if (!model) {
      return (
        <Box
          testID={MoneyEarningsViewTestIds.APY_EMPTY}
          className="items-center justify-center px-4 py-8"
        >
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings('money.earnings.apy_empty')}
          </Text>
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
      {isLoading ? (
        <>
          <EarningsApyHero isLoading />
          <MoneyVaultApysChartSkeleton />
        </>
      ) : !isError && model ? (
        <>
          <EarningsApyHero model={model} selectedPoint={selectedPoint} />
          <MoneyVaultApysChart
            model={model}
            onActiveIndexChange={setSelectedPointIndex}
            setScrollEnabled={setScrollEnabled}
            isScreenTransitionComplete={isScreenTransitionComplete}
          />
        </>
      ) : null}
      {renderState()}
      <MoneyVaultApysChartRangeSelector
        selectedRange={selectedRange}
        onRangeChange={handleRangeChange}
      />
      {!isError && (isLoading || data?.vaults[0]?.periods) ? (
        <AverageApySection
          periods={data?.vaults[0]?.periods}
          isLoading={isLoading}
        />
      ) : null}
    </ScrollView>
  );
};

export default ApyTab;
