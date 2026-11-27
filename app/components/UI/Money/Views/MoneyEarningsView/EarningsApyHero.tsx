import React from 'react';
import { TextColor } from '@metamask/design-system-react-native';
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

interface EarningsApyHeroProps {
  model: MoneyVaultApysChartModel;
  selectedPoint?: MoneyVaultApysChartPoint;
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
}: EarningsApyHeroProps): React.ReactElement => {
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
  const value = selectedPoint
    ? (formatApyPercentageValue(selectedPoint.apyPercent) ?? '')
    : model.currentApyPercent === undefined
      ? strings('money.earnings.unavailable')
      : (formatApyPercentageValue(model.currentApyPercent) ?? '');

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
