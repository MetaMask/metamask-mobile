import React, { useCallback, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView } from 'react-native';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import Logger from '../../../../../util/Logger';
import { useHistoricalVaultApys } from '../../hooks/useHistoricalVaultApys';
import EarningsApyHero from './EarningsApyHero';
import MoneyVaultApysChart from './MoneyVaultApysChart';
import MoneyVaultApysChartRangeSelector from './MoneyVaultApysChartRangeSelector';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';
import { buildApyChartModel } from './MoneyVaultApysChart.utils';
import type {
  MoneyVaultApysChartRange,
  MoneyVaultApysChartPoint,
} from './MoneyVaultApysChart.types';

const DEFAULT_APY_RANGE: MoneyVaultApysChartRange = '1M';

const ApyTab = (): React.ReactElement => {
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
    if (isLoading) {
      return (
        <Skeleton
          height={160}
          width="100%"
          testID={MoneyEarningsViewTestIds.APY_LOADING}
        />
      );
    }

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
      {!isError && model ? (
        <>
          <EarningsApyHero model={model} selectedPoint={selectedPoint} />
          <MoneyVaultApysChart
            model={model}
            onActiveIndexChange={setSelectedPointIndex}
            setScrollEnabled={setScrollEnabled}
          />
        </>
      ) : null}
      {renderState()}
      <MoneyVaultApysChartRangeSelector
        selectedRange={selectedRange}
        onRangeChange={handleRangeChange}
      />
    </ScrollView>
  );
};

export default ApyTab;
