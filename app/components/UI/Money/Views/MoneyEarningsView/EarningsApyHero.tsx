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
  formatSignedApyPercentageValue,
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
): TextColor | undefined => {
  if (changePercent === undefined || changePercent === 0) {
    return TextColor.TextAlternative;
  }

  return changePercent > 0 ? TextColor.SuccessDefault : TextColor.ErrorDefault;
};

const EarningsApyHero = ({
  model,
  selectedPoint,
}: EarningsApyHeroProps): React.ReactElement => {
  const currentChange = formatSignedApyPercentageValue(
    model.currentApyChangePercent,
  );
  const currentDateRange = formatApyDateRange(
    model.currentApyDateRange,
    I18n.locale,
  );
  const value = selectedPoint
    ? strings('money.earnings.apy_percentage', {
        percentage: selectedPoint.apyPercent,
      })
    : model.currentApyPercent === undefined
      ? strings('money.earnings.unavailable')
      : strings('money.earnings.apy_percentage', {
          percentage: model.currentApyPercent,
        });

  const supportingText: string | readonly SupportingTextPart[] | undefined =
    selectedPoint
      ? formatApyDate(selectedPoint.timestamp, I18n.locale)
      : [
          ...(currentChange
            ? [
                {
                  text: strings('money.earnings.apy_change', {
                    change: currentChange,
                  }),
                  color: getChangeColor(model.currentApyChangePercent),
                },
              ]
            : []),
          ...(currentDateRange ? [{ text: currentDateRange }] : []),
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
        !selectedPoint && model.currentApyPercent !== undefined
          ? TextColor.SuccessDefault
          : TextColor.TextDefault
      }
      valueTestID={MoneyEarningsViewTestIds.APY_PERCENTAGE}
      supportingText={supportingText}
    />
  );
};

export default EarningsApyHero;
