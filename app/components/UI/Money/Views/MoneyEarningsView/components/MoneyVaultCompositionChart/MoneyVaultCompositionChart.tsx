import React, { useCallback, useMemo, useRef, useState } from 'react';
import type { LayoutChangeEvent, View } from 'react-native';
import {
  Box,
  Skeleton,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../../../locales/i18n';
import { useTheme } from '../../../../../../../util/theme';
import {
  buildVaultCompositionBarModel,
  buildVaultCompositionChartModel,
  COMPOSITION_BAR_HEIGHT,
  COMPOSITION_BAR_GAP,
} from './MoneyVaultCompositionChart.utils';
import type { MoneyVaultCompositionChartProps } from './MoneyVaultCompositionChart.types';
import { MoneyVaultCompositionChartTestIds } from './MoneyVaultCompositionChart.testIds';
import useMoneyVaultCompositionChartInteraction from './useMoneyVaultCompositionChartInteraction';
import MoneyVaultCompositionHero from '../MoneyVaultCompositionHero';

const MoneyVaultCompositionChart = ({
  components,
  isLoading = false,
  setScrollEnabled,
}: MoneyVaultCompositionChartProps): React.ReactElement => {
  const { colors } = useTheme();
  const tw = useTailwind();
  const barRef = useRef<View>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [barX, setBarX] = useState<number | null>(null);
  const compositionModel = useMemo(
    () => buildVaultCompositionChartModel(components),
    [components],
  );
  const barModel = useMemo(
    () => buildVaultCompositionBarModel(compositionModel, width),
    [compositionModel, width],
  );
  const segments = barModel.status === 'ready' ? barModel.segments : [];
  const { activeKey, isInteracting, panHandlers } =
    useMoneyVaultCompositionChartInteraction({
      segments,
      width,
      barX,
      setScrollEnabled,
    });
  const handleLayout = useCallback((event: LayoutChangeEvent): void => {
    const measuredWidth = event.nativeEvent.layout.width;
    setWidth(
      Number.isFinite(measuredWidth) && measuredWidth > 0
        ? measuredWidth
        : null,
    );

    barRef.current?.measureInWindow((x) => {
      setBarX(Number.isFinite(x) ? x : null);
    });
  }, []);

  if (isLoading) {
    return (
      <Box className="w-full gap-6">
        <MoneyVaultCompositionHero
          components={components}
          isLoading
          positionCount={0}
        />
        <Skeleton
          testID={MoneyVaultCompositionChartTestIds.LOADING}
          height={COMPOSITION_BAR_HEIGHT}
          width="100%"
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={strings('money.earnings.allocation_loading')}
          twClassName="rounded-md"
        />
      </Box>
    );
  }

  if (compositionModel.status === 'empty') {
    return (
      <Box
        testID={MoneyVaultCompositionChartTestIds.EMPTY}
        className="items-center justify-center px-4 py-8"
      >
        <Text variant={TextVariant.BodyMd}>
          {strings('money.earnings.chart_empty')}
        </Text>
      </Box>
    );
  }

  if (compositionModel.status === 'invalid' || barModel.status === 'invalid') {
    return (
      <Box
        testID={MoneyVaultCompositionChartTestIds.INVALID}
        accessibilityRole="alert"
        className="items-center justify-center px-4 py-8"
      >
        <Text variant={TextVariant.BodyMd}>
          {strings('money.earnings.chart_invalid')}
        </Text>
      </Box>
    );
  }

  return (
    <Box
      testID={MoneyVaultCompositionChartTestIds.CHART}
      className="w-full gap-6"
    >
      <MoneyVaultCompositionHero
        components={components}
        activeComponentKey={activeKey}
        positionCount={
          compositionModel.status === 'ready'
            ? compositionModel.components.length
            : 0
        }
      />
      <Box
        {...panHandlers}
        ref={barRef}
        testID={MoneyVaultCompositionChartTestIds.BAR}
        accessible={false}
        className="w-full flex-row"
        style={{ height: COMPOSITION_BAR_HEIGHT }}
        onLayout={handleLayout}
      >
        {segments.map((segment) => {
          const isActive = segment.componentKey === activeKey;
          const backgroundColor =
            isInteracting && !isActive
              ? colors.border.muted
              : colors.icon.default;

          return (
            <Box
              key={segment.componentKey}
              testID={MoneyVaultCompositionChartTestIds.SEGMENT(
                segment.componentKey,
              )}
              accessible={false}
              style={tw.style('h-full', {
                width: segment.width,
                marginRight:
                  segment === segments[segments.length - 1]
                    ? 0
                    : COMPOSITION_BAR_GAP,
                backgroundColor,
              })}
            />
          );
        })}
      </Box>
    </Box>
  );
};

export default MoneyVaultCompositionChart;
