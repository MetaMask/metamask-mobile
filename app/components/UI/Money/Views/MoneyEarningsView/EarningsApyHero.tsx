import React from 'react';
import {
  Box,
  FontFamily,
  FontWeight,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import I18n, { strings } from '../../../../../../locales/i18n';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';
import EarningsMetricHero, {
  type SupportingTextPart,
} from './EarningsMetricHero';
import {
  formatApyDate,
  formatApyDateRange,
  formatApyPercentageValue,
  formatSignedApyPercentageValue,
  isCrossYearApyDateRange,
} from './MoneyVaultApysChart.utils';
import type {
  MoneyVaultApysChartModel,
  MoneyVaultApysChartPoint,
} from './MoneyVaultApysChart.types';

const APY_VALUE_PLACEHOLDER = 'X.X%';
const APY_CHANGE_PLACEHOLDER = '+X.X%';
const APY_DATE_RANGE_PLACEHOLDER = 'MMM DD – MMM DD';

interface EarningsApyHeroProps {
  model?: MoneyVaultApysChartModel;
  selectedPoint?: MoneyVaultApysChartPoint;
  isLoading?: boolean;
  animationsEnabled?: boolean;
}

const getChangeColor = (
  changePercent: number | undefined,
  direction?: MoneyVaultApysChartModel['selectedRangeApyChangeDirection'],
): TextColor | undefined => {
  if (direction === 'increase') {
    return TextColor.SuccessDefault;
  }

  if (direction === 'decrease') {
    return TextColor.ErrorDefault;
  }

  if (direction === 'unchanged') {
    return TextColor.TextAlternative;
  }

  if (changePercent === undefined || changePercent === 0) {
    return TextColor.TextAlternative;
  }

  return changePercent > 0 ? TextColor.SuccessDefault : TextColor.ErrorDefault;
};

const EarningsApyHero = ({
  model,
  selectedPoint,
  isLoading = false,
  animationsEnabled = true,
}: EarningsApyHeroProps): React.ReactElement => {
  if (isLoading) {
    return (
      <Box
        testID={MoneyEarningsViewTestIds.APY_LOADING}
        className="gap-1"
        accessible={false}
      >
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {strings('money.earnings.apy_current')}
        </Text>
        <Skeleton
          hideChildren
          className="rounded-md"
          autoPlay={animationsEnabled}
        >
          <Text
            variant={TextVariant.AmountDisplayLg}
            fontFamily={FontFamily.Hero}
            fontWeight={FontWeight.Bold}
          >
            {APY_VALUE_PLACEHOLDER}
          </Text>
        </Skeleton>
        <Box className="flex-row items-start gap-2">
          <Skeleton
            hideChildren
            className="rounded-md"
            autoPlay={animationsEnabled}
          >
            <Text variant={TextVariant.BodyMd}>{APY_CHANGE_PLACEHOLDER}</Text>
          </Skeleton>
          <Skeleton
            hideChildren
            className="rounded-md"
            autoPlay={animationsEnabled}
          >
            <Text variant={TextVariant.BodyMd}>
              {APY_DATE_RANGE_PLACEHOLDER}
            </Text>
          </Skeleton>
        </Box>
      </Box>
    );
  }

  if (!model) {
    throw new Error('Earnings APY hero requires model data when not loading');
  }

  const selectedRangeChange = formatSignedApyPercentageValue(
    model.selectedRangeApyChangePercent,
    model.selectedRangeApyChangeDirection,
  );
  const includeYear = isCrossYearApyDateRange(model.selectedRangeApyDateRange);
  const selectedRangeDateRange = formatApyDateRange(
    model.selectedRangeApyDateRange,
    I18n.locale,
    includeYear,
  );
  let value: string;
  if (selectedPoint) {
    value = formatApyPercentageValue(selectedPoint.apyPercent) ?? '';
  } else if (model.currentApyPercent === undefined) {
    value = strings('money.earnings.unavailable');
  } else {
    value = formatApyPercentageValue(model.currentApyPercent) ?? '';
  }

  const supportingText: string | readonly SupportingTextPart[] | undefined =
    selectedPoint
      ? formatApyDate(selectedPoint.timestamp, I18n.locale, includeYear)
      : [
          ...(selectedRangeChange
            ? [
                {
                  text: selectedRangeChange,
                  color: getChangeColor(
                    model.selectedRangeApyChangePercent,
                    model.selectedRangeApyChangeDirection,
                  ),
                },
              ]
            : []),
          ...(selectedRangeDateRange ? [{ text: selectedRangeDateRange }] : []),
        ];

  return (
    <EarningsMetricHero
      testID={MoneyEarningsViewTestIds.APY_HERO}
      label={strings(
        selectedPoint
          ? 'money.earnings.apy_past'
          : 'money.earnings.apy_current',
      )}
      value={value}
      valueColor={
        (selectedPoint || model.currentApyPercent !== undefined) && value !== ''
          ? TextColor.SuccessDefault
          : TextColor.TextDefault
      }
      valueTestID={MoneyEarningsViewTestIds.APY_PERCENTAGE}
      supportingText={supportingText}
    />
  );
};

export default EarningsApyHero;
